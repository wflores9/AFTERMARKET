import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.mjs';
import {collectVelocityMarket,decodeVelocityMarket} from '../src/velocity-native.mjs';
import {DERIVATIVES_SCOPE as scope} from '../src/derivatives.mjs';
import {derivativeReport} from '../src/derivatives-research.mjs';
import {readSqliteDerivatives,reserveDerivative,writeSqliteDerivatives} from '../src/derivatives-sqlite.mjs';

const blockTime=1796439600;
const clock=()=>blockTime*1000+45000;
const account='FDejXbUrSy6zayBCL5xuk2SXLHZgr8ppfFTLcHbyJorY';
const program='vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P';
const env={AM_COMPETITION:scope,AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',
  AM_VELOCITY_ONCHAIN_AUTHORIZED:'yes',AM_HELIUS_RPC_KEY:'fixture'};
function snapshot(slot=5000,modify=()=>{}){
  const raw=Buffer.alloc(1560);
  raw.write('0adf0c2c6bf537f7',0,'hex');
  raw.write('d3414074a6c58d2f7debc5720cccf24c7cff5a4156a24cdaebd91a33b5608199',8,'hex');
  raw.writeBigUInt64LE(9007199254740993n,40);
  raw.writeBigUInt64LE(BigInt.asUintN(64,-500n),56);
  raw.writeBigInt64LE(-1n,64);
  raw.write('SOL-PERP',424);
  raw.writeBigInt64LE(-2091333n,496);
  raw.writeBigInt64LE(BigInt(blockTime-60),520);
  raw[642]=1;
  raw.writeBigUInt64LE(56375800n,656);
  raw.writeBigUInt64LE(BigInt(slot-1),1208);
  modify(raw);
  return {context:{slot},value:{owner:program,space:1560,executable:false,data:[raw.toString('base64'),'base64']}};
}
const decode=(result,overrides={})=>decodeVelocityMarket({market:'0',result,blockTime,receivedAt:clock(),...overrides});
test('native collection verifies genesis and binds finalized evidence to slot time',async()=>{
  const seen=[];
  const [row]=await collectVelocityMarket({market:'0',env,clock,authorize:()=>{},reserve:async(source,now)=>{
    assert.equal(source,'velocity-onchain');assert.equal(now,clock());
  },fetchImpl:async(url,options)=>{
    assert.equal(new URL(url).hostname,'mainnet.helius-rpc.com');
    assert.equal(options.redirect,'error');
    const {method,params}=JSON.parse(options.body);
    seen.push(method);
    if(method==='getAccountInfo')assert.deepEqual(params,[account,{commitment:'finalized',encoding:'base64'}]);
    if(method==='getBlockTime')assert.deepEqual(params,[5000]);
    return Response.json({id:1,jsonrpc:'2.0',result:method==='getAccountInfo'?snapshot():
      method==='getBlockTime'?blockTime:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'});
  }});
  assert.deepEqual(seen,['getGenesisHash','getAccountInfo','getBlockTime']);
  assert.equal(row.metrics.openInterest.value,'9007199254740993');
  assert.equal(row.metrics.funding.value,'-2091333');
  assert.equal(row.metrics.lastFill.value,'56375800');
  assert.equal(row.finality,'finalized');
  assert.match(row.reference,new RegExp('^'+account+':[a-f0-9]{64}:4999$'));
});

test('wrong program, account layout, market, stale slot or timestamp fails closed',()=>{
  for(const result of [
    {...snapshot(),value:{...snapshot().value,owner:'wrong'}},
    snapshot(5000,b=>b[8]^=1),snapshot(5000,b=>b[640]=1),snapshot(5000,b=>b[642]=2),
    snapshot(5000,b=>b.writeBigUInt64LE(1n,1208)),snapshot(5000,b=>b.writeBigInt64LE(BigInt(blockTime+1),520))
  ]) assert.throws(()=>decode(result),/Invalid Velocity/);
  assert.throws(()=>decode(snapshot(),{receivedAt:clock()+120000}),/Invalid Velocity/);
});

test('native history respects knowledge cutoff and exact arithmetic without synthetic substitutes',()=>{
  const store=new Store(':memory:',{scope});
  try{
    const first=decode(snapshot()),newer=decode(snapshot(5001,b=>b.writeBigUInt64LE(9007199254740994n,40)),{blockTime:blockTime+1});
    reserveDerivative(store,'velocity-onchain',clock());
    assert.throws(()=>reserveDerivative(store,'velocity-onchain',clock()+1799999),/budget/);
    assert.deepEqual(writeSqliteDerivatives(store,[first,newer]),{inserted:2,replayed:0});
    assert.deepEqual(writeSqliteDerivatives(store,[first]),{inserted:0,replayed:1});
    const asOf=new Date(clock()).toISOString();
    const cutoff={asOf,knowledgeAsOf:asOf};
    const policy={scope,oldest:0};
    assert.deepEqual(readSqliteDerivatives(store.db,{...cutoff,knowledgeAsOf:first.observedAt},policy),[]);
    const report=derivativeReport(readSqliteDerivatives(store.db,cutoff,policy),cutoff);
    const views=report.dislocation.markets[0].views;
    assert.equal(views.funding.metrics.protocolFunding.value,'-0.002091333');
    assert.equal(views.depth.metrics.openInterestChange.value,'0.000000001');
    assert.equal(views.depth.metrics.lastFillNotional.value,'507788063.7454273295452');
    assert.equal(views.basis.metrics.latest.state,'unavailable');
    assert.equal(views.depth.metrics.depthChange.state,'unavailable');
    assert.deepEqual(views.stress.scenarios,[]);
  }finally{store.close();}
});

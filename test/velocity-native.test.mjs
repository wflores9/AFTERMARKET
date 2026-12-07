import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.mjs';
import {collectVelocityMarket,collectVelocityMarkets,decodeVelocityMarket} from '../src/velocity-native.mjs';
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


test('three instruments share a finalized context and consume one collection reservation',async()=>{
  const values=[snapshot().value,...[
    ['BTC','65fa422769d6234252fb43526cfd1f13dbaba528ea2dfd90f20242e19b0252cf'],
    ['ETH','a2b2f1f7be459034ad5e2cdba5cfb508bafbd3246ae529d627d759a17f8377cb']
  ].map(([asset,identity],index)=>snapshot(5000,raw=>{
    raw.write(identity,8,'hex');
    raw.write(asset+'-PERP',424);
    raw.writeUInt16LE(index+1,640);
  }).value)];
  const seen=[];
  let reservations=0;
  const collect=accounts=>collectVelocityMarkets({env,clock,authorize:()=>{},reserve:async()=>{
    reservations++;
  },fetchImpl:async(_url,options)=>{
    const {method,params}=JSON.parse(options.body);
    seen.push(method);
    if(method==='getMultipleAccounts'){
      assert.equal(params[0].length,3);
      assert.deepEqual(params[1],{commitment:'finalized',encoding:'base64'});
    }
    const result={getGenesisHash:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
      getMultipleAccounts:{context:{slot:5000},value:accounts},getBlockTime:blockTime}[method];
    return Response.json({id:1,jsonrpc:'2.0',result});
  }});
  const rows=await collect(values);
  assert.equal(reservations,1);
  assert.deepEqual(seen,['getGenesisHash','getMultipleAccounts','getBlockTime']);
  assert.deepEqual(rows.map(row=>[row.asset,row.slot,row.knownAt]),['SOL','BTC','ETH'].map(asset=>
    [asset,5000,new Date(clock()).toISOString()]));
  await assert.rejects(collect([values[1],values[0],values[2]]),/identity or state/);
  await assert.rejects(collect(values.slice(0,2)),/Invalid finalized account batch/);
});

test('block-time failures distinguish safe diagnostics without an extra RPC call',async()=>{
  const cases=[
    {response:()=>new Response('not JSON'),stage:'rpc-response-body'},
    {response:()=>Response.json({id:2,jsonrpc:'2.0',result:blockTime}),stage:'rpc-response-envelope'},
    {response:()=>Response.json({id:1,jsonrpc:'2.0',error:{code:-32004,message:'private detail'}}),
      stage:'rpc-provider-error',code:-32004},
    {response:()=>Response.json({id:1,jsonrpc:'2.0',result:null}),stage:'finalized-block-time'},
    {response:()=>new Response(null,{status:429,headers:{'Retry-After':'120'}}),
      stage:'rpc-response-status',status:429,cooldown:120000},
    {response:()=>new Response(null,{status:503}),stage:'rpc-response-status',status:503,cooldown:60000}
  ];
  for(const item of cases){
    const seen=[],cooldowns=[];
    let diagnostic;
    await assert.rejects(collectVelocityMarket({market:'0',env,clock,authorize:()=>{},reserve:async()=>{},
      progress:(...args)=>{diagnostic=args;},
      onCooldown:(...args)=>cooldowns.push(args),
      fetchImpl:async(_url,options)=>{
        const {method}=JSON.parse(options.body);
        seen.push(method);
        if(method==='getBlockTime')return item.response();
        const result=method==='getGenesisHash'?'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d':snapshot();
        return Response.json({id:1,jsonrpc:'2.0',result});
      }}));
    assert.deepEqual(seen,['getGenesisHash','getAccountInfo','getBlockTime']);
    assert.deepEqual(diagnostic,[item.stage,item.status??200,'getBlockTime',...(item.code?[item.code]:[])]);
    assert.deepEqual(cooldowns,item.cooldown?[['velocity-onchain',clock(),item.cooldown]]:[]);
  }
});

test('raw protocol funding change compares distinct funding timestamps at exact scale',()=>{
  const first=decode(snapshot());
  const repeat=decode(snapshot(5001),{blockTime:blockTime+1});
  const next=decode(snapshot(5002,bytes=>{
    bytes.writeBigInt64LE(-2091332n,496);
    bytes.writeBigInt64LE(BigInt(blockTime+2),520);
  }),{blockTime:blockTime+2});
  const asOf=new Date(clock()).toISOString();
  const options={asOf,knowledgeAsOf:asOf};
  const view=rows=>derivativeReport(rows,options).dislocation.markets[0].views.funding.metrics.protocolFundingChange;
  assert.equal(view([first,repeat]).state,'unavailable');
  const change=view([first,repeat,next]);
  assert.equal(change.value,'0.000000001');
  assert.equal(change.unit,'quote / base');
  assert.equal(change.at,next.fundingAt);
  assert.deepEqual(change.sources,[repeat.receiptDigest,next.receiptDigest]);
  const conflict=decode(snapshot(5001,bytes=>bytes.writeBigInt64LE(-9n,496)),{blockTime:blockTime+1});
  assert.equal(view([first,conflict,next]).state,'unavailable');
});

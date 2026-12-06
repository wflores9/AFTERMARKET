import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {driftOrderbook} from '../src/drift-orderbook.mjs';
import {collectDerivative} from '../src/derivatives-providers.mjs';
import {qualifiedDerivativeMetric} from '../src/derivatives.mjs';
import {collectJupiterSpot} from '../src/jupiter-spot.mjs';
import {corroborateFinalizedTransaction} from '../src/solana-finality.mjs';
import {providerHealth} from '../src/provider-health.mjs';
import {Store} from '../src/store.mjs';
import {recordDerivativeCooldown,writeSqliteDerivatives} from '../src/derivatives-sqlite.mjs';

const now=Date.UTC(2026,11,4);
const level=(price,size,extra={})=>({price,size,sources:{dlob:size,...extra}});
const book={marketName:'SOL-PERP',marketType:'perp',marketIndex:0,ts:now-1000,slot:12,
  bids:[level('99500000','2000000000'),level('98000000','1000000000')],
  asks:[level('100500000','3000000000'),level('102000000','1000000000')]};
const config={market:'0',receivedAt:now};

test('matched book uses exact resting notional and refuses truncated or stale observations',()=>{
  const row=driftOrderbook(book,config);
  assert.equal(row.metrics.bidDepth.value,'199000000000000000');
  assert.equal(row.metrics.askDepth.value,'301500000000000000');
  assert.equal(row.metrics.bidDepth.scale,15);
  assert.equal(row.finality,'unverified');
  assert.ok(qualifiedDerivativeMetric(row,'bidDepth'));
  assert.equal(driftOrderbook({...book,bids:book.bids.slice(0,1)},config),null);
  assert.throws(()=>driftOrderbook({...book,ts:now-60001},config),/stale/);
  assert.throws(()=>driftOrderbook({...book,bids:book.asks},config),/order|Crossed/);
  assert.throws(()=>driftOrderbook({...book,bids:[level('99500000','2',{vamm:'1'}),book.bids[1]]},config),/sizes disagree/);
});

test('DLOB endpoint requires its own license and uses the Drift budget',async()=>{
  const env={AM_COMPETITION:'solana-competition',AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',AM_DRIFT_DATA_APPROVAL:'fixture'};
  const options={source:'drift-dlob',market:'0',env,clock:()=>now,authorize(){},
    reserve(source){assert.equal(source,'drift');},
    fetchImpl:async url=>{
      assert.equal(new URL(url).origin,'https://dlob.velocity.exchange');
      return Response.json(book);
    }};
  await assert.rejects(collectDerivative(options),/unauthorized/);
  assert.equal((await collectDerivative({...options,env:{...env,AM_DRIFT_DLOB_DATA_APPROVAL:'fixture'}})).length,1);
});

const env={AM_RESEARCH_NETWORK_AUTHORIZED:'yes',AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',
  AM_JUP_SPOT_NETWORK_AUTHORIZED:'yes',AM_JUP_SPOT_DATA_APPROVAL:'fixture',JUP_API_KEY:'a'.repeat(24),
  AM_FINALITY_EVIDENCE_AUTHORIZED:'yes'};

test('Jupiter spot requires agreeing block time and never uses token creation or receiver time as observation',async()=>{
  const mint='So11111111111111111111111111111111111111112';
  const options={mint,env,clock:()=>now,fetchImpl:async(url,options)=>{
    if(url.startsWith('https://api.jup.ag/'))return Response.json({[mint]:{
      usdPrice:100.125,decimals:9,blockId:10,createdAt:'2024-01-01T00:00:00Z'}});
    assert.deepEqual(JSON.parse(options.body).params,[10]);
    return Response.json({jsonrpc:'2.0',id:1,result:now/1000-15});
  }};
  const row=await collectJupiterSpot(options);
  assert.equal(row.state,'provider-reported');
  assert.equal(row.spot.value,'100125000000');
  assert.equal(row.observedAt,new Date(now-15000).toISOString());
  assert.match(row.receiptSha256,/^[0-9a-f]{64}$/);
  assert.equal((await collectJupiterSpot({...options,clock:()=>now+60000})).reason,'stale-or-future-price');
});

test('finalized transaction agreement pins signature and bytes while leaving settlement unverified',async()=>{
  const signature='1'.repeat(64);
  const bytes=Buffer.concat([Buffer.from([1]),Buffer.alloc(64),Buffer.from([1])]);
  const options={signature,env,fetchImpl:async(url,opts)=>{
    assert.equal(JSON.parse(opts.body).params[1].commitment,'finalized');
    return Response.json({jsonrpc:'2.0',id:1,result:{slot:10,blockTime:now/1000,
      transaction:[bytes.toString('base64'),'base64'],meta:{err:null}}});
  }};
  const receipt=await corroborateFinalizedTransaction(options);
  assert.equal(receipt.finality,'rpc-agreement');
  assert.equal(receipt.settlement,'unverified');
  assert.equal(receipt.liquidation,'unverified');
  assert.equal((await corroborateFinalizedTransaction({...options,signature:'2'.repeat(64)})).finality,'unverified');
});

test('read-only health is scope gated and reports a persisted provider cooldown',t=>{
  const dir=mkdtempSync(join(tmpdir(),'am-health-')),path=join(dir,'market.sqlite');
  const store=new Store(path,{scope:'solana-competition'});
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  writeSqliteDerivatives(store,[driftOrderbook(book,config)]);
  recordDerivativeCooldown(store,'drift',now,120000);
  const health=providerHealth(path,'solana-competition',now);
  assert.equal(health.cooldowns[0].state,'unavailable');
  assert.equal(health.receiptAgeSeconds,0);
  assert.throws(()=>providerHealth(path,'coingecko-hackathon',now),/competition mismatch/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,symlinkSync,rmSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/store.mjs';
import {writeSqliteDerivatives} from '../src/derivatives-sqlite.mjs';
import {assertCollectorCapacity} from '../src/collector-capacity.mjs';
import {decodeDriftPerpLiquidation} from '../src/drift-liquidation-decode.mjs';
import {collectComparableSpot} from '../src/jupiter-spot.mjs';
import {driftOrderbook} from '../src/drift-orderbook.mjs';
import {dislocationReport} from '../src/dislocation.mjs';

const now=Date.UTC(2026,11,4);
const scope='solana-competition';
const mint='So11111111111111111111111111111111111111112';
const env={AM_COMPETITION:scope,AM_RESEARCH_NETWORK_AUTHORIZED:'yes',AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',
  AM_JUP_SPOT_NETWORK_AUTHORIZED:'yes',AM_JUP_SPOT_DATA_APPROVAL:'fixture',JUP_API_KEY:'f'.repeat(24)};
const iso=ms=>new Date(ms).toISOString();

test('collector preflight rejects a capacity overrun, permissive directory and symlink',t=>{
  const dir=mkdtempSync(join(tmpdir(),'am-capacity-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const limits={maxBytes:1048576,minFreeBytes:1048576};
  assert.equal(assertCollectorCapacity(dir,limits).used,0);
  const path=join(dir,'market.sqlite');
  writeFileSync(path,Buffer.alloc(1048576),{mode:0o600});
  assert.throws(()=>assertCollectorCapacity(dir,limits),/budget/);
  rmSync(path);
  symlinkSync('/dev/null',path);
  assert.throws(()=>assertCollectorCapacity(dir,limits),/Unsafe/);
  chmodSync(dir,0o755);
  assert.throws(()=>assertCollectorCapacity(dir,limits),/private/);
});

test('reviewed SOL spot is persisted and matches provider mark with both cutoffs',async t=>{
  const store=new Store(':memory:',{scope});
  t.after(()=>store.close());
  const options={market:'0',env,clock:()=>now,authorize(){},reserve(source){assert.equal(source,'jupiter-spot');},
    fetchImpl:async url=>url.startsWith('https://api.jup.ag/')?
      Response.json({[mint]:{usdPrice:98,blockId:30,decimals:9}}):
      Response.json({jsonrpc:'2.0',id:1,result:now/1000-15})};
  await assert.rejects(collectComparableSpot({...options,market:'1'}),/mapping/);
  const [spot]=await collectComparableSpot(options);
  const make=price=>({price,sources:{dlob:'1000000000'},size:'1000000000'});
  const mark=driftOrderbook({marketName:'SOL-PERP',marketType:'perp',marketIndex:0,slot:45,ts:now-1000,
    markPrice:'100000000',bids:[make('99500000'),make('98000000')],asks:[make('100500000'),make('102000000')]},
  {market:'0',receivedAt:now});
  assert.deepEqual(writeSqliteDerivatives(store,[spot,mark]),{inserted:2,replayed:0});
  assert.deepEqual(writeSqliteDerivatives(store,[spot]),{inserted:0,replayed:1});
  const rows=store.db.prepare('SELECT payload FROM derivative_evidence').all().map(row=>JSON.parse(row.payload));
  const report=dislocationReport(rows,{asOf:iso(now),knowledgeAsOf:iso(now),market:'0'},{demo:false,staleMs:60000});
  assert.equal(report.markets.length,1);
  assert.equal(report.markets[0].views.basis.metrics.latest.value,'204.08163265');
  assert.equal(report.markets[0].views.basis.metrics.latest.verification,'unverified');
  assert.equal(dislocationReport(rows,{asOf:iso(now),knowledgeAsOf:iso(now-1)},{demo:false,staleMs:60000}).markets.length,0);
});

test('pinned perp decoder preserves signed quote amount exactly and rejects altered wire layouts',()=>{
  const id=createHash('sha256').update('event:LiquidationRecord').digest().subarray(0,8);
  const header=Buffer.alloc(8+1+64+16+16+8+2+1+4);
  header.writeBigInt64LE(BigInt(now/1000));
  header.writeUInt32LE(1,header.length-4);
  const perp=Buffer.alloc(2+8+8+8+8+8+4+4+8+8);
  perp.writeBigInt64LE(123n,2);
  perp.writeBigInt64LE(-456n,10);
  perp.writeBigInt64LE(-9007199254740993n,18);
  const remainder=Buffer.alloc(60+52+52+34+2+16+50+1);
  const event=Buffer.concat([id,header,Buffer.alloc(4),perp,remainder]);
  const receipt=decodeDriftPerpLiquidation(event.toString('base64'));
  assert.equal(receipt.quoteNotional.value,'9007199254740993');
  assert.equal(receipt.state,'decoded-unverified');
  assert.throws(()=>decodeDriftPerpLiquidation(event.subarray(0,-1).toString('base64')),/Truncated/);
  assert.throws(()=>decodeDriftPerpLiquidation(Buffer.concat([event,Buffer.alloc(1)]).toString('base64')),/suffix/);
});

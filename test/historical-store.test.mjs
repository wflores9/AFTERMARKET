import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.mjs';
const pool='11111111111111111111111111111111',now=Date.UTC(2026,11,1),limits={dailyLimit:1,minIntervalMs:3000};
const bar={pool,timestamp:now/1000-3600,open:1,high:2,low:1,close:2,volume:3,currency:'usd',token:'base',interval:'hour',source:'coingecko',endpoint:'fixture',receivedAt:now,digest:'a'.repeat(64)};
test('historical and discovery share budget',()=>{const s=new Store(':memory:');try{const id=s.reserve('historical',pool,now,limits);assert.ok(id);assert.equal(s.reserve('discover','1',now+3000,limits),null);s.completeHistorical(id,[bar],now);assert.equal(s.historical(pool).length,1);assert.equal(s.history(pool).length,0);}finally{s.close();}});
test('invalid historical batch rolls back',()=>{const s=new Store(':memory:');try{const id=s.reserve('historical',pool,now,limits);assert.throws(()=>s.completeHistorical(id,[bar,{...bar,pool:'wrong'}],now));assert.deepEqual(s.historical(pool),[]);}finally{s.close();}});
test('historical attempt cannot complete as market snapshot',()=>{const s=new Store(':memory:');try{const id=s.reserve('historical',pool,now,limits);assert.throws(()=>s.complete(id,{source:'coingecko',network:'solana',pools:[],received:0,rejected:0,observedAt:new Date(now).toISOString()},now));}finally{s.close();}});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/store.mjs';
import {collect,retryDelay} from '../src/collector.mjs';
const pool='11111111111111111111111111111111',mint='So11111111111111111111111111111111111111112';
const row=()=>({id:'solana_'+pool,type:'pool',attributes:{address:pool,pool_created_at:'2026-11-30T00:00:00Z',reserve_in_usd:'1000',transactions:{h24:{buys:1,sells:2}}},relationships:{base_token:{data:{id:'solana_'+mint}},quote_token:{data:{id:'solana_'+pool}}}});
const fixture=()=>{const dir=mkdtempSync(join(tmpdir(),'am-'));const path=join(dir,'market.sqlite');let now=Date.parse('2026-12-01T00:00:00Z');return {dir,path,clock:()=>now,sleep:async ms=>{now+=ms;},advance:ms=>{now+=ms;}};};
const ok=data=>new Response(JSON.stringify({data}));
async function using(fn){const f=fixture();let store=new Store(f.path);try{await fn(f,store);}finally{try{store.close();}catch{}rmSync(f.dir,{recursive:true,force:true});}}
const config=(f,store,fetchImpl,extra={})=>({store,apiKey:'fixture',clock:f.clock,sleep:f.sleep,fetchImpl,pages:1,refreshLimit:1,minIntervalMs:1000,...extra});
test('discovery persists after reopening and refresh adds history',()=>using(async(f,s)=>{
  await collect(config(f,s,async()=>ok([row()])));
  const second=new Store(f.path);try{assert.equal(second.history(pool).length,1);f.advance(3600000);
  const r=await collect(config(f,second,async url=>url.includes('/pools/')?ok(row()):ok([])));
  assert.equal(r.errors,0);assert.equal(second.history(pool).length,2);}finally{second.close();}
}));
test('daily quota persists across connections',()=>using(async(f,s)=>{
  await collect(config(f,s,async()=>ok([row()]),{dailyLimit:1}));f.advance(10000);
  const other=new Store(f.path);try{const r=await collect(config(f,other,async()=>{throw Error('must not call');},{dailyLimit:1}));assert.equal(r.attempted,0);assert.equal(r.halted,'budget_or_cooldown');}finally{other.close();}
}));
test('429 persists cooldown and never creates a zero observation',()=>using(async(f,s)=>{
  const r=await collect(config(f,s,async()=>new Response('',{status:429,headers:{'Retry-After':'120'}})));
  assert.equal(r.halted,'rate_limited');assert.equal(s.coverage().observations,0);f.advance(60000);
  const r2=await collect(config(f,s,async()=>ok([])));assert.equal(r2.attempted,0);
}));
test('invalid refresh cannot overwrite pool identity',()=>using(async(f,s)=>{
  await collect(config(f,s,async()=>ok([row()])));f.advance(3600000);
  const changed=row();changed.relationships.base_token.data.id='solana_'+pool;
  const r=await collect(config(f,s,async()=>ok(changed)));assert.equal(r.errors,1);assert.equal(s.history(pool).length,1);
}));
test('discovery paginates with bounded request count',()=>using(async(f,s)=>{
  const seen=[];await collect(config(f,s,async url=>{seen.push(url);return ok([row()]);},{pages:2}));
  assert.equal(seen.length,2);assert.match(seen[1],/page=2$/);
}));
test('transport failure is recorded and halts',()=>using(async(f,s)=>{
  const r=await collect(config(f,s,async()=>{throw Error('network');}));assert.equal(r.errors,1);assert.equal(s.coverage().attempts[0].outcome,'error');
}));
test('observation immutability enforced by database',()=>using(async(f,s)=>{
  await collect(config(f,s,async()=>ok([row()])));assert.throws(()=>s.db.exec('DELETE FROM observations'),/immutable/);
}));
test('rate limit fallback and numeric retry delay',()=>{assert.equal(retryDelay(null,0),60000);assert.equal(retryDelay('120',0),120000);});
test('pending attempts count against budget after restart',()=>using(async(f,s)=>{
  assert.ok(s.reserve('discover','1',f.clock(),{dailyLimit:1,minIntervalMs:1000}));f.advance(5000);
  assert.equal(s.reserve('discover','1',f.clock(),{dailyLimit:1,minIntervalMs:1000}),null);
}));

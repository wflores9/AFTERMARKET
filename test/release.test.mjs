import test from 'node:test';
import assert from 'node:assert/strict';
import {demoHistories,DEMO_CUTOFF,DEMO_POOL} from '../src/demo.mjs';
import {researchParams,researchResponse} from '../src/research-api.mjs';
import {importObservations} from '../src/postgres-write.mjs';
import {edgeHandler} from '../edge/worker.mjs';
import {rightsEnv,now} from './rights-fixture.mjs';
const u=s=>new URL('https://example.test'+s);
test('synthetic demo is deterministic',()=>assert.deepEqual(demoHistories(),demoHistories()));
test('demo is labeled and never calls observed loader',async()=>{const p=researchParams(u('/api/atlas'),{demo:true});const r=await researchResponse('/api/atlas',p,{demo:true,load:()=>{throw Error('unexpected');}});assert.equal(r.datasetMode,'synthetic-demo');assert.match(r.scope,/SYNTHETIC/);assert.equal(r.poolCount,9);});
test('observed data is not silently replaced by demo',async()=>{const p=researchParams(u('/api/atlas'));await assert.rejects(researchResponse('/api/atlas',p,{load:async()=>{throw Error('no data');}}));});
test('demo autopsy carries labeled chronological observations',async()=>{const path='/api/autopsy',p=researchParams(u(path+'?pool='+DEMO_POOL),{demo:true});const r=await researchResponse(path,p,{demo:true});assert.equal(r.state,'observed');assert.equal(r.datasetMode,'synthetic-demo');assert.equal(r.series.length,6);});
test('historical query rejects duplicate and future cutoff',()=>{assert.throws(()=>researchParams(u('/api/studio?days=1&days=2')));assert.throws(()=>researchParams(u('/api/atlas?asOf=2099-01-01T00:00:00.000Z'),{demo:true}));});
test('studio rejects malformed parameters before data read',()=>{assert.throws(()=>researchParams(u('/api/studio?days=1e1')));assert.throws(()=>researchParams(u('/api/studio?band=bad')));});
test('edge disabled by default and observed data remains gated',async()=>{const f=edgeHandler({load:()=>{throw Error('must not run');}});assert.equal((await f(new Request(u('/api/atlas')),{})).status,503);assert.equal((await f(new Request(u('/api/atlas')),{AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'observed',AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_REDISTRIBUTION_AUTHORIZED:'yes',MARKET_READ:{connectionString:'fixture'}})).status,503);});
test('edge synthetic mode operates with no credentials',async()=>{const f=edgeHandler(),r=await f(new Request(u('/api/atlas')),{AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'synthetic-demo'});assert.equal(r.status,200);assert.equal((await r.json()).datasetMode,'synthetic-demo');});
test('PostgreSQL writer rejects malformed observations before transaction',async()=>{let calls=0;await assert.rejects(importObservations({query:async()=>{calls++;}},demoHistories()[0]));assert.equal(calls,0);});
const row={network:'solana',pool:'11111111111111111111111111111111',baseMint:'So11111111111111111111111111111111111111112',quoteMint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',createdAt:'2026-11-01T00:00:00.000Z',observedAt:'2026-11-02T00:00:00.000Z',liquidityUsd:1000,volume24hUsd:500,trades24h:2};
test('import uses transaction and parameterized observation insert',async()=>{const calls=[];const r=await importObservations({query:async(sql,args)=>{calls.push([sql,args]);return {rowCount:1};}},[row]);assert.equal(r.inserted,1);assert.equal(calls[0][0],'BEGIN');assert.equal(calls.at(-1)[0],'COMMIT');assert.ok(calls.some(([sql,args])=>sql.includes('$3::jsonb')&&args?.[2]===JSON.stringify(row)));});
test('import rolls back on pool identity conflict',async()=>{const calls=[];await assert.rejects(importObservations({query:async sql=>{calls.push(sql);return {rowCount:sql.startsWith('SELECT 1')?0:1};}},[row]),/identity conflict/);assert.equal(calls.at(-1),'ROLLBACK');});
test('identical existing observation is replayed not updated',async()=>{const r=await importObservations({query:async sql=>({rowCount:sql.startsWith('INSERT INTO aftermarket.observations')?0:1})},[row]);assert.deepEqual(r,{inserted:0,replayed:1});});

test('observed private edge path requires exact operator token and rate binding',async()=>{
 const token='a'.repeat(43),env={...rightsEnv,AM_HYPERDRIVE_ORIGIN_VERIFIED:'yes',AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'observed',AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_REDISTRIBUTION_AUTHORIZED:'yes',AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',MARKET_READ:{connectionString:'fixture'},AM_RESEARCH_TOKEN:token,RESEARCH_LIMIT:{limit:async()=>({success:true})}};
 let calls=0;const f=edgeHandler({clock:()=>now,load:async()=>{calls++;return {histories:[],observationCount:0};}});
 assert.equal((await f(new Request(u('/api/atlas')),env)).status,403);assert.equal(calls,0);
 const r=await f(new Request(u('/api/atlas'),{headers:{Authorization:'Bearer '+token}}),env);assert.equal(r.status,200);assert.equal((await r.json()).datasetMode,'observed');assert.equal(calls,1);
});
test('private edge path fails closed on exhausted or unavailable rate limiter',async()=>{
 const token='a'.repeat(43),env={...rightsEnv,AM_HYPERDRIVE_ORIGIN_VERIFIED:'yes',AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'observed',AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_REDISTRIBUTION_AUTHORIZED:'yes',AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',MARKET_READ:{connectionString:'fixture'},AM_RESEARCH_TOKEN:token,RESEARCH_LIMIT:{limit:async()=>({success:false})}};
 const f=edgeHandler({clock:()=>now,load:async()=>{throw Error('must not read');}}),r=new Request(u('/api/atlas'),{headers:{Authorization:'Bearer '+token}});assert.equal((await f(r,env)).status,429);env.RESEARCH_LIMIT={limit:async()=>{throw Error('unavailable');}};assert.equal((await f(r,env)).status,503);
});

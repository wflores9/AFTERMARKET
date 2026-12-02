import test from 'node:test';
import assert from 'node:assert/strict';
import {researchParams,researchResponse} from '../src/research-api.mjs';
import {dislocationReport} from '../src/dislocation.mjs';
import {syntheticDerivatives} from '../src/derivatives-research.mjs';
import {evidence,atomic} from '../src/derivatives.mjs';
import {DEMO_CUTOFF} from '../src/demo.mjs';

const end=Date.parse(DEMO_CUTOFF);
const at=ago=>new Date(end-ago).toISOString();
const options={asOf:DEMO_CUTOFF,knowledgeAsOf:DEMO_CUTOFF};
const rows=syntheticDerivatives();
const calc=(records,staleMs=3600000)=>dislocationReport(records,options,{demo:true,staleMs});
const market=(data)=>data.markets.find(m=>m.market==='fixture-perp').views;

test('extended ISO years cannot bypass cutoff comparison',()=>{
  for(const field of ['asOf','knowledgeAsOf']){
    const url=new URL('https://fixture.invalid/api/derivatives');
    url.searchParams.set(field,'+010000-01-01T00:00:00.000Z');
    assert.throws(()=>researchParams(url,{demo:true}),/cutoff/);
  }
});

test('CoinGecko attribution scope is preserved on observed responses and absent in demo',async()=>{
  const run=demo=>researchResponse('/api/atlas',{asOf:DEMO_CUTOFF},{demo,
    load:async()=>({histories:[],observationCount:0,competition:'coingecko-hackathon'})});
  assert.equal((await run(false)).competition,'coingecko-hackathon');
  assert.equal((await run(true)).competition,null);
});

test('aligned basis and sensitivity are stale when either contemporaneous input is stale',()=>{
  const spot=evidence({...rows[0],observedAt:at(60001),knownAt:at(60001),metrics:{spot:rows[0].metrics.spot}});
  const mark=evidence({...rows[1],metrics:{mark:rows[1].metrics.mark}});
  const result=market(calc([spot,mark],60000));
  assert.equal(result.basis.metrics.latest.value,'200');
  assert.equal(result.basis.metrics.latest.state,'stale');
  assert.ok(result.stress.scenarios.every(s=>s.state==='stale'));
});

test('extreme scales normalize deterministically and nonpositive references stay unavailable',()=>{
  const max='9'.repeat(30);
  const large=evidence({...rows[1],metrics:{funding:atomic(max,0,'quote/base'),
    indexTwap:atomic('1',18,'quote/base')}});
  const result=market(calc([large]));
  assert.equal(result.funding.metrics.latest.value,max+'0'.repeat(18));
  const zero=evidence({...large,metrics:{...large.metrics,indexTwap:atomic('0',0,'quote/base')}});
  assert.equal(market(calc([zero])).funding.metrics.latest.state,'unavailable');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,appendFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectDerivative} from '../src/derivatives-providers.mjs';
import {basis,visibleEvidence,evidence,atomic,liquidations,DERIVATIVES_SCOPE as scope} from '../src/derivatives.mjs';
import {syntheticDerivatives,derivativeReport} from '../src/derivatives-research.mjs';
import {DEMO_CUTOFF} from '../src/demo.mjs';
import {Store} from '../src/store.mjs';
import {reserveDerivative,readSqliteDerivatives,writeSqliteDerivatives} from '../src/derivatives-sqlite.mjs';
import {purgeSqlite} from '../src/sqlite-retention.mjs';
import {createBackup,verifyRestore} from '../src/recovery.mjs';
import {edgeHandler} from '../edge/worker.mjs';
import {rightsEnv,now} from './rights-fixture.mjs';

const at=ms=>new Date(now+ms).toISOString();
const env={AM_COMPETITION:scope,AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',AM_DRIFT_DATA_APPROVAL:'fixture',
  AM_JUP_PREDICTION_DATA_APPROVAL:'fixture',AM_JUP_PREDICTION_KEY:'f'.repeat(30)};
const drift={marketIndex:0,symbol:'SOL-PERP',ts:(now-3600000)/1000,txSigIndex:0,txSig:'2'.repeat(88),recordId:'1',slot:50,
  fundingRate:'-12000000',markPriceTwap:'101000000',oraclePriceTwap:'100000000'};
const quote={marketId:'fixture-yes',eventId:'fixture-event',provider:'gx',status:'open',result:null,
  openTime:now/1000-500,closeTime:now/1000+500,resolveAt:null,pricing:{buyYesPriceUsd:620000,sellNoPriceUsd:350000}};
const input={source:'drift',market:'0',env,authorize:()=>{},reserve:()=>{},clock:()=>now};
const mock=body=>async()=>Response.json(body);

test('Drift documented endpoint preserves raw precision, history and receipt',async()=>{
  const [r]=await collectDerivative({...input,fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://data.velocity.exchange/market/SOL-PERP/fundingRates?limit=20');
    assert.equal(opts.method,'GET');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers['x-api-key'],undefined);
    return Response.json({success:true,records:[drift]});
  }});
  assert.equal(r.observedAt,at(-3600000));
  assert.equal(r.knownAt,at(0));
  assert.equal(r.finality,'unverified');
  assert.equal(r.metrics.funding.value,'-12000000');
  assert.equal(r.metrics.mark,undefined);
  const opts={asOf:at(0),knowledgeAsOf:at(-1000),oldest:0};
  assert.deepEqual(visibleEvidence([r],opts),[]);
  assert.throws(()=>visibleEvidence([{...r,market:'spoofed'}],opts),/digest/);
});

test('Drift accepts explicit BTC and ETH market identities without changing precision',async()=>{
  for(const [index,asset] of [[1,'BTC'],[2,'ETH']]){
    const [row]=await collectDerivative({...input,market:String(index),fetchImpl:async url=>{
      assert.equal(new URL(url).pathname, '/market/'+asset+'-PERP/fundingRates');
      return Response.json({success:true,records:[{...drift,marketIndex:index,symbol:asset+'-PERP'}]});
    }});
    assert.equal(row.asset,asset);
    assert.equal(row.finality,'unverified');
    assert.equal(row.metrics.funding.value,drift.fundingRate);
  }
});

test('Velocity rejects malformed pages, market substitutions, timestamps and lossy units',async()=>{
  const valid={success:true,records:[drift]};
  for(const page of [
    {fundingRates:[drift]}, {...valid,success:false}, {...valid,meta:{nextPage:12}},
    {...valid,records:Array(21).fill(drift)}
  ]) await assert.rejects(collectDerivative({...input,fetchImpl:mock(page)}),/funding response/);

  for(const [row,error] of [
    [{symbol:'BTC-PERP'},/identity/], [{txSigIndex:-1},/identity/], [{ts:now},/timestamp/],
    [{ts:String(drift.ts)},/timestamp/], [{ts:now/1000+1},/timestamp/],
    [{fundingRate:9007199254740992},/measure/], [{fundingRate:'1.2'},/measure/],
    [{markPriceTwap:'-1'},/measure/]
  ]) await assert.rejects(collectDerivative({...input,fetchImpl:mock({...valid,records:[{...drift,...row}]})}),error);

  const fundingRate='-9223372036854775808';
  const [row]=await collectDerivative({...input,fetchImpl:mock({
    ...valid,records:[{...drift,fundingRate}],meta:{nextPage:'opaque-cursor'}
  })});
  assert.deepEqual(row.metrics.funding,atomic(fundingRate,9,'quote/base'));
  assert.deepEqual(row.metrics.indexTwap,atomic(drift.oraclePriceTwap,6,'quote/base'));
  assert.equal(row.record,drift.txSig+':'+drift.recordId);
  assert.equal(row.reference,drift.txSig);
  assert.equal(row.slot,drift.slot);
});

test('Jupiter quote units, response identity and outcome are validated',async()=>{
  const config={...input,source:'jupiter-prediction',market:quote.marketId};
  const [r]=await collectDerivative({...config,fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://api.jup.ag/prediction/v1/markets/fixture-yes');
    assert.equal(opts.headers['x-api-key'],env.AM_JUP_PREDICTION_KEY);
    return Response.json(quote);
  }});
  assert.deepEqual(r.metrics.buyYes,atomic('620000',6,'USD/contract'));
  assert.equal(r.outcome,null);
  assert.equal(r.metrics.volume,undefined);
  const closed={...quote,status:'closed',result:'yes',resolveAt:at(-1000),marketResultPubkey:'1'.repeat(32)};
  const [done]=await collectDerivative({...config,fetchImpl:mock(closed)});
  assert.equal(done.outcome.state,'unverified');
  assert.deepEqual(done.metrics,{});
  await assert.rejects(collectDerivative({...config,fetchImpl:mock({...quote,marketId:'different'})}),/identity|response/);
  await assert.rejects(collectDerivative({...config,fetchImpl:mock({...quote,pricing:{buyYesPriceUsd:1000001}})}),/quote/);
});

test('providers reject unauthorized scope, destinations, budgets and oversized responses',async()=>{
  const unreachable=async()=>assert.fail('request must not execute');
  for(const config of [{env:{...env,AM_COMPETITION:'coingecko-hackathon'}},{market:'../url'},{source:'coinGecko'},{market:'3'},
    {authorize(){throw Error('policy expired');}},{reserve(){throw Error('rate limited');}}]){
    await assert.rejects(collectDerivative({...input,...config,fetchImpl:unreachable}));
  }
  await assert.rejects(collectDerivative({...input,fetchImpl:async()=>new Response('x'.repeat(530000))}),/body limit/);
  await assert.rejects(collectDerivative({...input,fetchImpl:async()=>new Response('',{status:429})}),/429/);
  await assert.rejects(collectDerivative({...input,fetchImpl:mock({success:true,records:[{...drift,marketIndex:2}]})}),/identity/);
});

test('calculations separate alignment, evidence and payout pricing',()=>{
  const rows=syntheticDerivatives();
  const options={asOf:DEMO_CUTOFF,knowledgeAsOf:DEMO_CUTOFF,oldest:0};
  const report=derivativeReport(rows,options,{demo:true});
  const perp=report.markets.find(m=>m.market==='fixture-perp');
  assert.equal(perp.measurements.funding.value,.0018);
  assert.equal(perp.measurements.basis.value,200);
  assert.equal(perp.measurements.openInterestChange.value,200);
  assert.equal(perp.measurements.liquidations.value,200);
  assert.equal(perp.measurements.depth.value,2000);
  assert.equal(basis(rows[1],{...rows[1],asset:'OTHER'}).state,'unavailable');
  assert.equal(liquidations([rows[0],rows[0]]).value,200);
  assert.equal(liquidations([{...rows[0],finality:'unverified'}]).state,'unavailable');
  const prediction=report.markets.find(m=>m.kind==='prediction');
  assert.equal(prediction.measurements.impliedYes.state,'unavailable');
  assert.equal(prediction.measurements.lastQuotedYes.value,.625);
  assert.equal(derivativeReport(rows,options,{demo:true,staleMs:10}).markets[0].measurements.funding.state,'stale');
});

test('SQLite writes are atomic, scope-bound, replayable and included in recovery and retention',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'am-derivatives-'));
  const path=join(dir,'market.sqlite');
  const [r]=await collectDerivative({...input,fetchImpl:mock({success:true,records:[drift]})});
  const key='1'.repeat(64),rights={scope,approval:'fixture',oldest:now-7200000,
    checkedAt:now,expiresAt:now+7200000,maxAgeMs:7200000};
  let store;
  try{
    store=new Store(path,{scope});
    await chmod(path,0o600);
    reserveDerivative(store,'drift',now);
    assert.throws(()=>reserveDerivative(store,'drift',now+100),/budget/);
    assert.deepEqual(writeSqliteDerivatives(store,[r]),{inserted:1,replayed:0});
    assert.deepEqual(writeSqliteDerivatives(store,[evidence({...r,knownAt:at(1000)})]),{inserted:0,replayed:1});
    assert.throws(()=>writeSqliteDerivatives(store,[evidence({...r,record:'new'}),
      evidence({...r,metrics:{funding:atomic('1',9,'quote/base')}})]),/conflict/);
    assert.throws(()=>writeSqliteDerivatives(store,syntheticDerivatives()),/rejected/);
    assert.throws(()=>readSqliteDerivatives(store.db,{asOf:at(0),knowledgeAsOf:at(0)},{...rights,scope:'coingecko-hackathon'}),/mismatch/);
    assert.equal(readSqliteDerivatives(store.db,{asOf:at(0),knowledgeAsOf:at(-1)},rights).length,0);
    const visible=readSqliteDerivatives(store.db,{asOf:at(0),knowledgeAsOf:at(0)},rights);
    assert.equal(visible.length,1);
    const research=derivativeReport(visible,{asOf:at(0),knowledgeAsOf:at(0)}).dislocation;
    assert.equal(research.markets[0].views.funding.metrics.latest.verification,'unverified');
    assert.equal(research.markets[0].views.stress.scenarios.length,0);
    store.close();store=undefined;
    const bundle=await createBackup({kind:'sqlite',root:dir,source:path,key,rights,clock:()=>now});
    const restored=await verifyRestore({bundle,key,rights,clock:()=>now});
    assert.equal(restored.facts.derivatives,1);
    t.diagnostic('Derivatives SQLite archive SHA-256 '+restored.sha256);
    await appendFile(join(bundle,'market.sqlite'),'altered');
    await assert.rejects(verifyRestore({bundle,key,rights,clock:()=>now}),/digest/);
    purgeSqlite(path,{scope,oldest:now,now});
    store=new Store(path,{scope});
    assert.equal(readSqliteDerivatives(store.db,{asOf:at(0),knowledgeAsOf:at(0)},rights).length,0);
  }finally{store?.close();await rm(dir,{recursive:true,force:true});}
});

test('Worker serves labelled synthetic derivatives and denies observed cross-scope reads',async()=>{
  const handler=edgeHandler({clock:()=>now,load:async()=>assert.fail('must not load')});
  const request=new Request('https://fixture.invalid/api/derivatives');
  const base={AM_PREVIEW_AUTHORIZED:'yes'};
  assert.equal((await handler(request,{...base,...rightsEnv,AM_DERIVATIVES_RESEARCH_AUTHORIZED:'yes'})).status,503);
  const response=await handler(request,{...base,AM_DATASET_MODE:'synthetic-demo'});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal((await response.json()).datasetMode,'synthetic-demo');
  assert.equal((await handler(new Request(request.url+'?market=x&market=y'),{...base,AM_DATASET_MODE:'synthetic-demo'})).status,400);
});

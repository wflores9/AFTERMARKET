import test from 'node:test';
import assert from 'node:assert/strict';
import {dislocationReport} from '../src/dislocation.mjs';
import {syntheticDerivatives} from '../src/derivatives-research.mjs';
import {evidence,atomic} from '../src/derivatives.mjs';
import {DEMO_CUTOFF as at} from '../src/demo.mjs';
import {fingerprint} from '../src/intelligence.mjs';
import {edgeHandler} from '../edge/worker.mjs';

const options={asOf:at,knowledgeAsOf:at},policy={demo:true,staleMs:86400000};
const rows=syntheticDerivatives();
const report=(input=rows,opts=options,p=policy)=>dislocationReport(input,opts,p);
const view=(result,key,market='fixture-perp')=>result.markets.find(r=>r.market===market).views[key];
const before=ms=>new Date(Date.parse(at)-ms).toISOString();

test('six deterministic research views and receipt fingerprint',()=>{
  const result=report();
  const {fingerprint:hash,...body}=result;
  assert.equal(hash,fingerprint(body));
  assert.equal(hash,report([...rows].reverse()).fingerprint);
  assert.equal(view(result,'funding').metrics.change.value,'0.0006');
  assert.equal(view(result,'funding').metrics.persistence.value,'90');
  assert.equal(view(result,'basis').metrics.latest.value,'200');
  assert.equal(view(result,'basis').comparisons[0].value,'99.00990099');
  assert.equal(view(result,'liquidations').metrics.largestHourShare.value,'100');
  assert.equal(view(result,'depth').metrics.openInterestChange.value,'200');
  assert.equal(view(result,'depth').metrics.depthChange.value,'-40.78947368');
  assert.equal(view(result,'probability','fixture-prediction').metrics.quoteChange.value,'10.5');
  assert.equal(view(result,'probability','fixture-prediction').outcome.state,'unverified');
  assert.equal(view(result,'stress').metrics.historicalExtreme.value,'500');
  assert.equal(view(result,'stress').scenarios[0].value,'736.84210526');
  const receipts=new Set(result.evidence.map(row=>row.receiptDigest));
  assert.ok(view(result,'basis').metrics.latest.sources.every(id=>receipts.has(id)));
});

test('fixed-point differences retain units below Number significance',()=>{
  const changed=rows.map((r,i)=>i<=1?evidence({...r,metrics:{...r.metrics,
    openInterest:atomic(i===0?'999999999999999999999':'999999999999999999998',0,'base')}}):r);
  assert.equal(view(report(changed),'depth').metrics.openInterestChange.value,'-1');
});

test('later knowledge and observations are excluded and stale anchors are marked',()=>{
  const newer=evidence({...rows[1],knownAt:before(500)});
  const input=[rows[0],newer,...rows.slice(2)];
  const cutoff=before(1000);
  assert.equal(view(report(input,{asOf:at,knowledgeAsOf:cutoff}),'funding').metrics.latest.at,rows[0].observedAt);
  const oldOnly=report(rows,{asOf:before(90000),knowledgeAsOf:before(90000)});
  assert.equal(view(oldOnly,'basis').metrics.latest.at,rows[0].observedAt);
  assert.equal(view(report(rows,options,{...policy,staleMs:10}),'funding').metrics.latest.state,'stale');
  assert.throws(()=>report(rows,{asOf:cutoff,knowledgeAsOf:at}),/cutoff/);
});

test('basis rejects future spot, wrong asset and stale alignment candidate',()=>{
  const mark=evidence({...rows[1],metrics:{mark:rows[1].metrics.mark}});
  const future=evidence({...rows[0],record:'future',observedAt:before(5000),knownAt:before(5000),metrics:{spot:rows[0].metrics.spot}});
  const other=evidence({...rows[0],asset:'OTHER',market:'other-market',record:'other',observedAt:mark.observedAt,knownAt:mark.knownAt});
  assert.equal(view(report([mark,future,other]),'basis').metrics.latest.state,'unavailable');
  assert.equal(view(report([rows[0],mark]),'basis').metrics.latest.state,'unavailable');
});

test('ambiguous timestamps, altered receipts and record conflicts are handled explicitly',()=>{
  const alternative=evidence({...rows[1],record:'alternative'});
  const r=report([...rows,alternative]);
  assert.equal(view(r,'funding').metrics.latest.state,'unavailable');
  assert.equal(view(r,'funding').excluded.length,2);
  assert.throws(()=>report([...rows,evidence({...rows[1],metrics:{...rows[1].metrics,funding:atomic('1',2,'quote/base')}})]),/conflict/);
  assert.throws(()=>report([{...rows[0],knownAt:at}]),/digest/);
  assert.equal(report(rows,options,{...policy,demo:false}).markets.length,0);
});

test('funding reversals and sampling gaps reset persistence',()=>{
  const negative=evidence({...rows[0],metrics:{...rows[0].metrics,funding:atomic('-12',2,'quote/base')}});
  assert.equal(view(report([negative,rows[1]]),'funding').metrics.persistence.value,'0');
  const old=evidence({...rows[0],observedAt:before(3*3600000),knownAt:before(3*3600000)});
  assert.equal(view(report([old,rows[1]]),'funding').metrics.persistence.value,'0');
});

test('incompatible depth bands and prediction venue provenance cannot create changes',()=>{
  const changed=evidence({...rows[1],depthBandBps:50});
  assert.equal(view(report([rows[0],changed]),'depth').metrics.depthChange.state,'unavailable');
  const other=evidence({...rows[3],reference:'another-provider'});
  const result=report([other,rows[5]]);
  assert.ok(result.markets.every(m=>m.views.probability.metrics.quoteChange.state==='unavailable'));
});

test('duplicate finalized events count once and unverified events do not claim a total',()=>{
  const a=rows[0];
  const b=evidence({...a,record:'second-hour',observedAt:before(2*3600000),knownAt:before(2*3600000),
    metrics:{liquidation:atomic('800',0,'USD')}});
  const result=report([a,a,b,evidence({...a,finality:'unverified',record:'uncorroborated'})]);
  assert.equal(view(result,'liquidations').metrics.sampleNotional.value,'1000');
  assert.equal(view(result,'liquidations').metrics.largestHourShare.value,'80');
  assert.equal(view(report([evidence({...a,finality:'unverified'})]),'liquidations').metrics.sampleNotional.state,'unavailable');
});

test('private derivatives research fails closed before loading or exposing fixtures',async()=>{
  let loads=0;
  const edge=edgeHandler({clock:()=>Date.parse(at),load:async()=>{loads++;return {derivatives:[]};}});
  const base={AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'observed',AM_COMPETITION:'coingecko-hackathon',
    AM_DERIVATIVES_RESEARCH_AUTHORIZED:'yes'};
  const request=new Request('https://fixture.invalid/api/derivatives');
  assert.equal((await edge(request,base)).status,503);
  assert.equal(loads,0);
  const response=await edge(request,{...base,AM_DATASET_MODE:'synthetic-demo'});
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal((await response.json()).dislocation.datasetMode,'synthetic-demo');
  assert.equal(loads,0);
});

test('unqualified provider fields do not activate live basis, depth, OI or stress',()=>{
  const input=rows.slice(0,2).map(r=>evidence({...r,source:'drift',finality:'unverified'}));
  const r=report(input,options,{...policy,demo:false});
  assert.equal(view(r,'funding').metrics.latest.verification,'unverified');
  assert.equal(view(r,'basis').metrics.latest.state,'unavailable');
  assert.equal(view(r,'depth').metrics.openInterestChange.state,'unavailable');
  assert.equal(view(r,'depth').metrics.depthChange.state,'unavailable');
  assert.equal(view(r,'liquidations').metrics.sampleNotional.state,'unavailable');
  assert.deepEqual(view(r,'stress').scenarios,[]);
});

test('private observed data requires token, read quota and continuing retention',async()=>{
  const token='A'.repeat(43),scope='solana-competition';
  let time=Date.parse(at),loads=0;
  const expiresAt=new Date(time+1000).toISOString();
  const config={
    AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'observed',AM_COMPETITION:scope,
    AM_DERIVATIVES_RESEARCH_AUTHORIZED:'yes',AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_REDISTRIBUTION_AUTHORIZED:'yes',
    AM_HYPERDRIVE_ORIGIN_VERIFIED:'yes',AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',AM_RESEARCH_TOKEN:token,
    MARKET_READ:{connectionString:'offline-fixture'},RESEARCH_LIMIT:{limit:async()=>({success:true})},
    AM_RETENTION_POLICY:JSON.stringify({scope,approval:'offline-fixture',approvedAt:before(86400000),
      expiresAt,maxAgeDays:30,staleHours:24,permissions:{research:true}})
  };
  const row=evidence({...rows[1],source:'drift',finality:'unverified'});
  const handle=edgeHandler({clock:()=>time,load:async()=>{
    loads++;
    return {histories:[],derivatives:[row]};
  }});
  const url='https://fixture.invalid/api/derivatives';
  const request=new Request(url,{headers:{Authorization:'Bearer '+token}});
  assert.equal((await handle(new Request(url),config)).status,403);
  assert.equal((await handle(request,{...config,RESEARCH_LIMIT:{limit:async()=>({success:false})}})).status,429);
  assert.equal(loads,0);
  const response=await handle(request,config);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.validUntil,expiresAt);
  assert.equal(data.dislocation.markets[0].views.basis.metrics.latest.state,'unavailable');
  time+=1000;
  assert.equal((await handle(request,config)).status,503);
  assert.equal(loads,1);
});

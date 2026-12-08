import test from 'node:test';
import assert from 'node:assert/strict';
import {fullLiveAcceptance} from '../scripts/full-live-acceptance.mjs';

const pool='11111111111111111111111111111111';
const days=Array.from({length:7},(_,i)=>new Date(Date.UTC(2026,11,5,3,i)).toISOString());
const observations=days.map((date,i)=>({scope:'solana-competition',source:'velocity-onchain',
  finality:'finalized',market:i<2?'0':i<5?'1':'2',record:'helius:'+(477000000+i),
  observedAt:date,knownAt:new Date(Date.parse(date)+1200).toISOString(),slot:477000000+i,
  receiptDigest:'a'.repeat(63)+i}));
function mockFetch({datasetMode='observed',anonymousStatus=403,receipts=observations}={}){
  return async (url,{headers}={})=>{
    const u=new URL(url),authorized=!!headers?.Cookie;
    if(!authorized)return new Response('denied',{status:anonymousStatus});
    const path=u.pathname;
    const good={datasetMode};
    const statuses=Object.fromEntries(['Market Fingerprint','Lifecycle Observatory','Liquidity Resilience',
      'Comparable Markets','Launchpad Intelligence','Research Ledger'].map(x=>[x,{observed:true,calculated:true}]));
    const allViews={};
    for(const key of ['funding','basis','liquidations','probability','depth','stress'])
      allViews[key]={metrics:{value:{state:'calculated'}}};
    let value;
    if(path==='/api/account')value={signedIn:true,ownerAccess:true,privateResearch:true,workspace:'research'};
    else if(path==='/')return new Response('<html>AFTERMARKET<div id="atlas"></div><div id="derivatives"></div><div id="intelligence"></div></html>');
    else if(path==='/api/atlas')value={...good,observationCount:7,poolCount:1};
    else if(path==='/api/autopsy')value={...good,state:'observed',series:[{at:days[0]}]};
    else if(path==='/api/studio')value={...good,report:{cohorts:[]}};
    else if(path==='/api/intelligence')value={...good,recordSha256:'a'.repeat(64),report:{...good,evidence:{status:statuses}}};
    else if(path==='/api/derivatives')value={...good,markets:[{market:'0',source:'velocity-onchain',finality:'finalized'}],dislocation:{...good,markets:[{views:allViews}]}};
    else if(path==='/api/derivatives/history')value={rows:receipts.filter(x=>x.market===u.searchParams.get('market')&&
      x.observedAt<=u.searchParams.get('asOf')&&x.knownAt<=u.searchParams.get('knowledgeAsOf')),next:null};
    else return Response.json({error:'not found'},{status:404});
    return Response.json(value);
  };
}
const cfg={url:'https://qualify.invalid/',cookie:'owner=signed',verifiedPool:pool,
  now:new Date('2026-12-06T00:00:00.000Z')};
test('Complete observed application is accepted only with independent API evidence',async()=>{
  const report=await fullLiveAcceptance({...cfg,fetchImpl:mockFetch()});
  assert.equal(report.result,'PASS');assert.equal(report.checks.length,11);
  assert.ok(report.checks.every(x=>x.result==='PASS'));
});
test('Synthetic responses cannot pass the full product gate',async()=>{
  const report=await fullLiveAcceptance({...cfg,fetchImpl:mockFetch({datasetMode:'synthetic-demo'})});
  assert.equal(report.result,'BLOCKED');
  assert.ok(report.checks.some(x=>x.name==='Observed lifecycle dataset'&&x.result==='BLOCKED'));
  assert.ok(report.checks.some(x=>x.name==='Observed perpetual/prediction market research'&&x.result==='BLOCKED'));
});
test('Incomplete receipt import fails even when routes answer HTTP 200',async()=>{
  const report=await fullLiveAcceptance({...cfg,fetchImpl:mockFetch({receipts:observations.slice(0,4)})});
  assert.equal(report.result,'BLOCKED');
  assert.ok(report.checks.some(x=>x.name==='Verified finalized receipts from three markets'&&x.result==='BLOCKED'));
});
test('Public exposure of private market data blocks acceptance',async()=>{
  const report=await fullLiveAcceptance({...cfg,fetchImpl:mockFetch({anonymousStatus:200})});
  assert.equal(report.result,'BLOCKED');
  assert.ok(report.checks.some(x=>x.name==='Signed-out private research denied'&&x.result==='BLOCKED'));
});
test('Missing identity never returns a false positive',async()=>{
  const report=await fullLiveAcceptance({...cfg,cookie:undefined,fetchImpl:mockFetch()});
  assert.equal(report.result,'BLOCKED');
  assert.ok(report.checks.some(x=>x.name==='Authorized owner session'&&x.result==='BLOCKED'));
});

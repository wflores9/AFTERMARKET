import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCoverage} from '../edge/observed/coverage.mjs';
const t='2026-12-05T04:47:52.000Z';
const rows=[['0','477636835'],['0','477647826'],['1','477647829'],['2','477647830']].map(([market,slot])=>({market,record:'helius:'+slot,slot:Number(slot),scope:'solana-competition',source:'velocity-onchain',finality:'finalized',receiptDigest:'a'.repeat(64),observedAt:t,knownAt:t}));
const fake=(set=rows,mode='observed')=>async u=>{
 const url=new URL(u);
 if(url.pathname==='/api/derivatives')return Response.json({datasetMode:mode,dislocation:{datasetMode:mode,markets:[{views:{depth:{metrics:{openInterest:{state:'stale'}}}}}]}});
 if(url.pathname==='/api/derivatives/history')return Response.json({rows:set.filter(x=>x.market===url.searchParams.get('market') &&
   x.observedAt<=url.searchParams.get('asOf')&&x.knownAt<=url.searchParams.get('knowledgeAsOf')),next:null});
 return Response.json({error:'Not found'},{status:404});
};
const now=()=>Date.parse('2026-12-06T18:00:00.000Z');
test('Observed D1 replay yields exact four-receipt coverage',async()=>{
 const report=await buildCoverage({clock:now,fetchInternal:fake()});
 assert.equal(report.finalizedReceiptCount,4);
 assert.deepEqual(Object.values(report.markets).map(x=>x.count),[2,1,1]);
 assert.equal(report.derivativeProducts['Market Depth'].status,'stale');
 assert.equal(report.lifecycleProducts['Market Fingerprint'].status,'unavailable');
 assert.equal(report.complete,false);
 assert.equal(report.receiptsComplete,false);
 assert.equal(report.collector,'inactive');
 assert.equal(report.access,'owner-only');
});
test('Public coverage reads the public scope and derives an active collector from evidence',async()=>{
 const seen=[];
 const fresh=rows.map(x=>({...x,observedAt:'2026-12-06T17:30:00.000Z',knownAt:'2026-12-06T17:30:01.000Z'}));
 const report=await buildCoverage({clock:now,access:'public',origin:'http://public.internal',fetchInternal:async u=>{seen.push(new URL(u).origin);return fake(fresh)(u);}});
 assert.equal(report.access,'public');
 assert.equal(report.collector,'active');
 assert.ok(seen.length>0&&seen.every(o=>o==='http://public.internal'));
 assert.ok(report.limitations.some(x=>x.includes('excludes provider-licensed inputs')));
 await assert.rejects(buildCoverage({clock:now,access:'public',origin:'https://evil.example',fetchInternal:fake()}),/Invalid coverage scope/);
});
test('Synthetic provenance cannot count as finalized evidence',async()=>{
 const report=await buildCoverage({clock:now,fetchInternal:fake(rows.map(x=>({...x,source:'synthetic'})),'synthetic-demo')});
 assert.equal(report.finalizedReceiptCount,0);
 assert.ok(Object.values(report.derivativeProducts).every(x=>x.status==='unavailable'));
});
test('Internal outage fails closed without fabricating observations',async()=>{
 const report=await buildCoverage({clock:now,fetchInternal:async()=>Response.json({}, {status:503})});
 assert.equal(report.finalizedReceiptCount,0);
 assert.ok(report.limitations.some(x=>x.includes('Receipt history unavailable')));
 assert.equal(report.complete,false);
});
test('No data never qualifies commercial or public access',async()=>{
 const report=await buildCoverage({clock:now});
 assert.equal(report.commercialReady,false);
 assert.equal(report.publicJudgeReady,false);
 assert.equal(report.finalizedReceiptCount,0);
});

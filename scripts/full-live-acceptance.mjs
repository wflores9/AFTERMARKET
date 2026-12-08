// Full production release acceptance. No fixtures, simulated market values or demo mode.
// Run only against the exact protected release candidate and with an authorized session.
const lifecycle=['Market Fingerprint','Lifecycle Observatory','Liquidity Resilience',
  'Comparable Markets','Launchpad Intelligence','Research Ledger'];
const derivatives={
  'Funding Intelligence':'funding','Basis Monitor':'basis',
  'Liquidation Intelligence':'liquidations','Probability Intelligence':'probability',
  'Market Depth':'depth','Stress Lab':'stress'
};
const jsonPath=async (fetchImpl,origin,path,cookie)=>{
  const headers={Accept:'application/json'};
  if(cookie)headers.Cookie=cookie;
  const response=await fetchImpl(new URL(path,origin),{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(9000)});
  if(response.status!==200)throw Error('HTTP '+response.status+' on '+new URL(path,origin).pathname);
  const body=await response.json();
  if(body===null||typeof body!=='object')throw Error('Invalid JSON response');
  return body;
};
const verify=(condition,message)=>{if(!condition)throw Error(message);};
const iso=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;

export async function fullLiveAcceptance({url,cookie,verifiedPool,fetchImpl=fetch,now=new Date(),minimumReceipts=7}={}){
  const origin=new URL(url);
  verify(origin.protocol==='https:'||origin.hostname==='127.0.0.1', 'Release origin must use HTTPS');
  verify(origin.username===''&&origin.password===''&&origin.pathname==='/'&&origin.search==='',
    'Release URL must be the origin root without userinfo or query');
  const checks=[];
  const run=async(name,fn)=>{
    try{const evidence=await fn();checks.push({name,result:'PASS',evidence:evidence??null});}
    catch(error){checks.push({name,result:'BLOCKED',reason:error.message});}
  };
  await run('Signed-out private research denied',async()=>{
    const r=await fetchImpl(new URL('/api/derivatives?market=0',origin),{
      method:'GET',redirect:'manual',signal:AbortSignal.timeout(9000)});
    verify([301,302,303,307,308,401,403].includes(r.status),'Unauthenticated data response '+r.status);
    return {status:r.status};
  });
  await run('Authorized owner session',async()=>{
    verify(typeof cookie==='string'&&cookie.length>0,'No authorized session cookie supplied');
    const a=await jsonPath(fetchImpl,origin,'/api/account',cookie);
    verify(a.signedIn===true&&a.ownerAccess===true&&a.privateResearch===true,
      'Research owner session was not verified');
    return {workspace:a.workspace??null};
  });
  let html;
  await run('Actual unified application HTML',async()=>{
    verify(cookie,'No authorized session');
    const r=await fetchImpl(new URL('/',origin),{headers:{Cookie:cookie},redirect:'manual',signal:AbortSignal.timeout(9000)});
    verify(r.status===200,'Application HTTP '+r.status);
    html=await r.text();
    for(const marker of ['AFTERMARKET','id="atlas"','id="derivatives"','id="intelligence"'])
      verify(html.includes(marker),'Missing application navigation: '+marker);
    return {bytes:html.length};
  });
  let atlas;
  await run('Observed lifecycle dataset',async()=>{
    verify(cookie,'No authorized session');
    atlas=await jsonPath(fetchImpl,origin,'/api/atlas',cookie);
    verify(atlas.datasetMode==='observed','Live lifecycle data is absent or synthetic');
    verify(Number.isInteger(atlas.observationCount)&&atlas.observationCount>0,'No observed pools or history');
    verify(Number.isInteger(atlas.poolCount)&&atlas.poolCount>0,'No observed pools');
    return {pools:atlas.poolCount,observations:atlas.observationCount};
  });
  await run('Historical pool inspection',async()=>{
    verify(cookie,'No authorized session');
    verify(typeof verifiedPool==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(verifiedPool),
      'A verified observed pool address is required for exact inspection');
    const result=await jsonPath(fetchImpl,origin,'/api/autopsy?pool='+verifiedPool,cookie);
    verify(result.datasetMode==='observed','Autopsy lacks observed data');
    verify(result.state==='observed'&&Array.isArray(result.series)&&result.series.length>0,
      'Pool autopsy did not return observed history');
    return {observations:result.series.length};
  });
  await run('Observed comparison and cohorts',async()=>{
    verify(cookie,'No authorized session');
    const result=await jsonPath(fetchImpl,origin,'/api/studio',cookie);
    verify(result.datasetMode==='observed','Cohort analysis is not observed');
    verify(result.report&&typeof result.report==='object','No comparable-market research report');
    return {datasetMode:result.datasetMode};
  });
  await run('Six observed lifecycle products',async()=>{
    verify(cookie,'No authorized session');
    const query=verifiedPool?'?pool='+verifiedPool:'';
    const result=await jsonPath(fetchImpl,origin,'/api/intelligence'+query,cookie);
    verify(result.datasetMode==='observed'&&result.report?.datasetMode==='observed',
      'Lifecycle research is synthetic or unavailable');
    const status=result.report?.evidence?.status;
    verify(status&&typeof status==='object','No provenance coverage per product');
    const missing=lifecycle.filter(name=>status[name]?.observed!==true||status[name]?.calculated!==true);
    verify(missing.length===0,'Unusable lifecycle products: '+missing.join(', '));
    verify(typeof result.recordSha256==='string'&&/^[a-f0-9]{64}$/.test(result.recordSha256),
      'Missing hashed research ledger');
    return {products:lifecycle};
  });
  let research;
  await run('Observed perpetual/prediction market research',async()=>{
    verify(cookie,'No authorized session');
    research=await jsonPath(fetchImpl,origin,'/api/derivatives',cookie);
    verify(research.datasetMode==='observed'&&research.dislocation?.datasetMode==='observed',
      'Derivative market data is synthetic or unavailable');
    verify(Array.isArray(research.markets)&&research.markets.length>0,'No observed markets');
    verify(research.markets.every(m=>m.source!=='synthetic'&&m.finality==='finalized'),
      'Market summaries lack finalized observed origin');
    return {markets:research.markets.map(m=>m.market)};
  });
  await run('Six functioning derivatives products',async()=>{
    verify(research,'Derivative market API unavailable');
    const marketViews=research.dislocation?.markets??[];
    const missing=Object.entries(derivatives).filter(([,key])=>!marketViews.some(m=>{
      const v=m.views?.[key];
      return v&&(Array.isArray(v.series)&&v.series.length>0||
        Object.values(v.metrics??{}).some(metric=>metric?.state==='calculated'||metric?.state==='stale'));
    })).map(([name])=>name);
    verify(missing.length===0,'No supported observed calculation: '+missing.join(', '));
    return {products:Object.keys(derivatives)};
  });
  const receipts=[];
  await run('Verified finalized receipts from three markets',async()=>{
    verify(cookie,'No authorized session');
    const cutoff=now.toISOString(),markets=['0','1','2'];
    for(const market of markets){
      const query=new URLSearchParams({market,asOf:cutoff,knowledgeAsOf:cutoff});
      let next=null,loops=0;
      do{
        verify(++loops<=15,'History pagination exceeds safety bound');
        const p=new URLSearchParams(query);
        if(next){p.set('beforeAt',next.observedAt);p.set('beforeRecord',next.record);}
        const page=await jsonPath(fetchImpl,origin,'/api/derivatives/history?'+p,cookie);
        verify(Array.isArray(page.rows),'Invalid receipt page');
        receipts.push(...page.rows);
        next=page.next;
      }while(next);
      verify(receipts.some(r=>r.market===market),'No receipts for market '+market);
    }
    const unique=new Set();
    for(const row of receipts){
      verify(row.scope==='solana-competition'&&row.source==='velocity-onchain'&&
        row.finality==='finalized'&&Number.isSafeInteger(row.slot)&&row.slot>0&&
        iso(row.observedAt)&&iso(row.knownAt)&&/^[a-f0-9]{64}$/.test(row.receiptDigest??''),
        'Unqualified, incomplete, or fictional receipt');
      verify(!unique.has(row.market+':'+row.record),'Duplicated receipt');
      unique.add(row.market+':'+row.record);
    }
    verify(receipts.length>=minimumReceipts,
      'Only '+receipts.length+' genuine receipts; require at least '+minimumReceipts);
    return {count:receipts.length,marketCounts:Object.fromEntries(['0','1','2'].map(m=>[m,receipts.filter(r=>r.market===m).length]))};
  });
  await run('No-look-ahead observation and knowledge cutoffs',async()=>{
    verify(cookie,'No authorized session');
    verify(receipts.length>=2,'Not enough genuine receipts for independent cutoff checks');
    const last=receipts.toSorted((a,b)=>a.knownAt.localeCompare(b.knownAt)).at(-1);
    const beforeKnown=new Date(Date.parse(last.knownAt)-1).toISOString();
    const q=new URLSearchParams({market:last.market,asOf:now.toISOString(),knowledgeAsOf:beforeKnown});
    const early=await jsonPath(fetchImpl,origin,'/api/derivatives/history?'+q,cookie);
    verify(Array.isArray(early.rows),'Missing knowledge-cutoff history');
    verify(!early.rows.some(x=>x.record===last.record),'Knowledge-cutoff look-ahead leak');
    const o=new URLSearchParams({market:last.market,asOf:new Date(Date.parse(last.observedAt)-1).toISOString(),knowledgeAsOf:new Date(Date.parse(last.observedAt)-1).toISOString()});
    const old=await jsonPath(fetchImpl,origin,'/api/derivatives/history?'+o,cookie);
    verify(Array.isArray(old.rows),'Missing observation-cutoff history');
    verify(!old.rows.some(x=>x.record===last.record),'Observation-cutoff look-ahead leak');
    return {excludedReceiptAt:last.observedAt};
  });
  return {origin:origin.origin,checkedAt:new Date().toISOString(),result:checks.every(x=>x.result==='PASS')?'PASS':'BLOCKED',checks};
}

if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
  const url=process.argv[2]??process.env.AM_RELEASE_URL;
  if(!url){console.error('Usage: AM_RELEASE_COOKIE=<private session> AM_RELEASE_POOL=<address> node scripts/full-live-acceptance.mjs https://release.example.com/');process.exitCode=2;}
  else{
    const report=await fullLiveAcceptance({url,cookie:process.env.AM_RELEASE_COOKIE,
      verifiedPool:process.env.AM_RELEASE_POOL});
    console.log(JSON.stringify(report,null,2));
    if(report.result!=='PASS')process.exitCode=1;
  }
}

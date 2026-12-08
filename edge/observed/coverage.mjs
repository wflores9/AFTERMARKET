// Private, observed-only product coverage. No fixture or inferred observations.
const lifecycle = [
  'Market Fingerprint','Lifecycle Observatory','Liquidity Resilience',
  'Comparable Markets','Launchpad Intelligence','Research Ledger'
];
const derivatives = {
  'Funding Intelligence':'funding',
  'Basis Monitor':'basis',
  'Liquidation Intelligence':'liquidations',
  'Probability Intelligence':'probability',
  'Market Depth':'depth',
  'Stress Lab':'stress'
};
const markets = {'0':'SOL-PERP','1':'BTC-PERP','2':'ETH-PERP'};
const source='solana-competition';
const evidence = r => r?.scope===source && r?.source==='velocity-onchain' &&
  r?.finality==='finalized' && Number.isSafeInteger(r.slot) && r.slot>0 &&
  typeof r.receiptDigest==='string' && /^[0-9a-f]{64}$/.test(r.receiptDigest) &&
  typeof r.observedAt==='string' && Number.isFinite(Date.parse(r.observedAt)) &&
  typeof r.knownAt==='string' && Number.isFinite(Date.parse(r.knownAt));
const states = metric => metric && typeof metric==='object' &&
  ['calculated','stale'].includes(metric.state) ? metric.state : null;
const observedStatus = (views,key) => {
  const v = views.filter(x=>x?.[key]).map(x=>x[key]);
  const metrics = v.flatMap(x=>Object.values(x.metrics||{}));
  const series = v.flatMap(x=>x.series||[]);
  const inputs = [...metrics,...series].map(states).filter(Boolean);
  if(inputs.includes('calculated'))return 'observed';
  if(inputs.includes('stale'))return 'stale';
  return 'unavailable';
};
const unavailable=reason=>({status:'unavailable',reason});

export async function buildCoverage({fetchInternal,clock=Date.now,access='owner-only',origin='http://research.internal'}={}) {
  if(!['owner-only','public'].includes(access)||!['http://research.internal','http://public.internal'].includes(origin))
    throw Error('Invalid coverage scope');
  const generatedAt = new Date(clock()).toISOString();
  const lifecycleProducts = Object.fromEntries(lifecycle.map(name=>[name,unavailable('No licensed observed pool history is deployed')]));
  const derivativeProducts = Object.fromEntries(Object.keys(derivatives).map(name=>[name,unavailable('No qualifying observed input at this time')]));
  const perMarket = Object.fromEntries(Object.entries(markets).map(([id,name])=>[name,{id,count:0,latestObservedAt:null}]));
  const result={schema:'aftermarket-coverage-v1',generatedAt,sourceMode:'observed-only',
    competitionScope:source,access,collector:'unverified',
    lifecycleProducts,derivativeProducts,markets:perMarket,
    finalizedReceiptCount:0,receiptsComplete:false,complete:false,
    commercialReady:false,publicJudgeReady:false,
    limitations:['No observed lifecycle dataset',
      'No commercial provider rights confirmed','No independent judge account qualified']};
  if(access==='public')result.limitations.push('Public view excludes provider-licensed inputs: Jupiter spot, Jupiter prediction and provider-discovered liquidations');
  if(typeof fetchInternal!=='function')return result;
  const request=async path=>{
    const response=await fetchInternal(origin+path);
    if(!response?.ok)throw Error('Internal read unavailable');
    return response.json();
  };
  const query=new URLSearchParams({asOf:generatedAt,knowledgeAsOf:generatedAt});
  let report=null;
  try { report=await request('/api/derivatives?'+query); }catch{}
  if(report?.datasetMode==='observed' && report?.dislocation?.datasetMode==='observed'){
    const views=(report.dislocation.markets||[]).map(m=>m?.views||{});
    for(const [name,key] of Object.entries(derivatives)) {
      const status=observedStatus(views,key);
      derivativeProducts[name]=status==='unavailable'
        ? unavailable('Required observed samples or aligned inputs missing')
        : {status,source:'finalized-research',historical:status==='stale'};
    }
  }
  for(const [id,name] of Object.entries(markets)){
    try{
      const seen=new Set();let next=null;
      for(let pageNumber=0;pageNumber<11;pageNumber++){
        const args=new URLSearchParams(query);args.set('market',id);
        if(next){args.set('beforeAt',next.observedAt);args.set('beforeRecord',next.record);}
        const page=await request('/api/derivatives/history?'+args);
        if(!Array.isArray(page.rows))throw Error('Invalid history response');
        for(const r of page.rows){
          if(!evidence(r)||r.market!==id||seen.has(r.record))continue;
          seen.add(r.record);
          perMarket[name].count++;
          result.finalizedReceiptCount++;
          if(!perMarket[name].latestObservedAt||perMarket[name].latestObservedAt<r.observedAt)
            perMarket[name].latestObservedAt=r.observedAt;
        }
        if(!page.next)break;
        if(pageNumber===10)throw Error('History exceeds bounded page capacity');
        next=page.next;
      }
    } catch {
      result.finalizedReceiptCount-=perMarket[name].count;
      perMarket[name]={id,count:0,latestObservedAt:null,status:'unavailable'};
      result.limitations.push('Receipt history unavailable for '+name);
    }
  }
  // Collection status is read from the evidence: a finalized receipt in every market within two hours.
  const recent=Object.values(perMarket).map(m=>m.latestObservedAt?Date.parse(generatedAt)-Date.parse(m.latestObservedAt):Infinity);
  result.collector=recent.every(age=>age>=0&&age<=7200000)?'active':'inactive';
  if(result.collector==='inactive')result.limitations.push('No finalized receipt in every market within the last two hours');
  result.receiptsComplete=result.finalizedReceiptCount>=7 &&
    Object.values(perMarket).every(m=>m.count>0);
  return result;
}

import {derivativeReport,syntheticDerivatives} from './derivatives-research.mjs';
import {identifier} from './derivatives.mjs';
import {makeRecord} from './research-ledger.mjs';
import {intelligence, fingerprint} from './intelligence.mjs';
import {atlasFromHistories,ADDRESS} from './atlas-core.mjs';
import {autopsy,studio} from './research.mjs';
import {demoHistories,DEMO_CUTOFF,DEMO_POOL,DEMO_MINT} from './demo.mjs';
const allowed=new Map([['/api/derivatives',['asOf','knowledgeAsOf','market']],['/api/atlas',['asOf','mint']],['/api/autopsy',['asOf','pool']],['/api/studio',['asOf','days','venue','band','quoteMint']],['/api/intelligence',['asOf','knowledgeAsOf','days','pool']]]);
const iso=s=>typeof s==='string'&&s.length===24&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
export function researchParams(url,{now=Date.now(),demo=false}={}){
  const keys=allowed.get(url.pathname);
  if(!keys||url.search.length>512||[...url.searchParams.keys()].some(k=>!keys.includes(k)||url.searchParams.getAll(k).length!==1))throw Error('invalid query');
  const cutoff=demo?DEMO_CUTOFF:new Date(now).toISOString();
  const asOf=url.searchParams.get('asOf')??cutoff;
  if(!iso(asOf)||asOf>cutoff)throw Error('invalid cutoff');
  const knowledgeAsOf=url.searchParams.get('knowledgeAsOf')??asOf;
  if(!iso(knowledgeAsOf)||knowledgeAsOf>asOf)throw Error('invalid knowledge cutoff');
  const mint=url.searchParams.get('mint'),pool=url.searchParams.get('pool'),quoteMint=url.searchParams.get('quoteMint');
  for(const v of [mint,pool,quoteMint])if(v!==null&&!ADDRESS.test(v))throw Error('invalid address');
  if(url.pathname==='/api/autopsy'&&!pool)throw Error('pool required');
  const rawDays=url.searchParams.get('days')??'7',days=Number(rawDays),venue=url.searchParams.get('venue'),band=url.searchParams.get('band');
  if(!/^\d{1,2}$/.test(rawDays)||days<1||days>90||venue!==null&&venue.length>120||band!==null&&!['under-1k','1k-10k','10k-100k','100k-plus','unknown'].includes(band))throw Error('invalid research filters');
  const market=url.searchParams.get('market');
  if(market!==null&&!identifier(market))throw Error('invalid derivatives market');
  return {asOf,knowledgeAsOf,market,mint,pool,quoteMint,horizonDays:days,venue,band};
}
export async function researchResponse(path,params,{load,demo=false}){
  if(!allowed.has(path))throw Error('invalid route');
  if(path==='/api/derivatives'){
    const source=demo?{derivatives:syntheticDerivatives()}:await load({...params,derivatives:true});
    return derivativeReport(source.derivatives,params,{demo,staleMs:source.staleMs});
  }
  const source=demo?{histories:demoHistories(),observationCount:null}:await load({...params,includeEvidence:path==='/api/intelligence'});
  const histories=source.histories.map(history=>history.filter(p=>p.observedAt<=(params.knowledgeAsOf??params.asOf))).filter(history=>history.length);
  let result;
  if(path==='/api/atlas')result=atlasFromHistories(histories,{asOf:params.asOf,mint:params.mint});
  if(path==='/api/autopsy'){
    const h=histories.find(h=>h[0]?.pool===params.pool)??[];
    result={...autopsy(h,{asOf:params.asOf}),series:h.filter(p=>p.observedAt<=params.asOf).map(p=>({at:p.observedAt,liquidityUsd:p.liquidityUsd,trades24h:p.trades24h})).sort((a,b)=>a.at.localeCompare(b.at))};
  }
  if(path==='/api/studio')result=studio(histories,{asOf:params.asOf,horizonDays:params.horizonDays,venue:params.venue,band:params.band,quoteMint:params.quoteMint});
  if(path==='/api/intelligence'){
    const attributions=demo?histories.map((h,i)=>({pool:h[0].pool,launchpad:i<2?'FICTIONAL-LAUNCHPAD-A':'FICTIONAL-LAUNCHPAD-B',evidenceId:'synthetic-fixture-'+i,observedAt:h[0].observedAt,mode:'synthetic-demo'})).filter(a=>a.observedAt<=params.asOf):(source.attributions??[]);
    result=intelligence(histories,{asOf:params.asOf,pool:params.pool,horizonDays:params.horizonDays,demo,attributions});
    const historical=source.historical??null;
    const newest=rows=>rows.reduce((latest,p)=>Math.max(latest,Date.parse(p.observedAt)),0);
    const target=histories.find(h=>h[0]?.pool===params.pool)??[];
    const coverage=(latest,available,verification='unverified')=>({
      observed:latest>0,calculated:available,unavailable:!available,
      stale:latest>0&&Date.parse(params.asOf)-latest>(source.staleMs??86400000),
      verification
    });
    const latestMarket=newest(histories.flat());
    const latestTarget=newest(target);
    const observedAttribution=result.observatory.attributedPools>0;
    const latestAttribution=result.observatory.attributionEvidence
      .reduce((latest,a)=>Math.max(latest,Date.parse(a.observedAt)),0);
    const status={
      'Market Fingerprint':coverage(latestTarget,!!result.marketFingerprint),
      'Lifecycle Observatory':coverage(latestMarket,histories.length>0),
      'Liquidity Resilience':coverage(latestTarget,target.some(p=>Number.isFinite(p.liquidityUsd))),
      'Comparable Markets':coverage(latestTarget,result.comparables?.percentile!=null),
      'Launchpad Intelligence':coverage(latestAttribution,observedAttribution,
        demo?'synthetic':observedAttribution?'reviewed-attribution':'unverified'),
      'Research Ledger':coverage(latestMarket,true,'hash-linked-record')
    };
    const {reportSha256:previousDigest,...body}=result;
    const enriched={...body,knowledgeAsOf:params.knowledgeAsOf??params.asOf,
      competition:source.competition??null,retentionApproval:source.retentionApproval??null,
      evidence:{status,historical,rpc:source.rpc??null,holderRetention:'unavailable',poolMintBinding:'unverified'}};
    const report={...enriched,reportSha256:fingerprint(enriched)};
    return {datasetMode:report.datasetMode,report,recordSha256:makeRecord(report).recordSha256,
      ...(demo?{demoPool:DEMO_POOL,demoCutoff:DEMO_CUTOFF}:{})};
  }
  return {...result,competition:demo?null:source.competition??null,observationCount:demo?histories.flat().filter(p=>p.observedAt<=params.asOf).length:source.observationCount,datasetMode:demo?'synthetic-demo':'observed',...(demo?{scope:'SYNTHETIC DEMONSTRATION — not real Solana or CoinGecko observations',demoPool:DEMO_POOL,demoMint:DEMO_MINT,demoCutoff:DEMO_CUTOFF}:{})};
}

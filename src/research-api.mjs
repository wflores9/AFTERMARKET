import {intelligence} from './intelligence.mjs';
import {atlasFromHistories,ADDRESS} from './atlas-core.mjs';
import {autopsy,studio} from './research.mjs';
import {demoHistories,DEMO_CUTOFF,DEMO_POOL,DEMO_MINT} from './demo.mjs';
const allowed=new Map([['/api/atlas',['asOf','mint']],['/api/autopsy',['asOf','pool']],['/api/studio',['asOf','days','venue','band','quoteMint']],['/api/intelligence',['asOf','days','pool']]]);
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
export function researchParams(url,{now=Date.now(),demo=false}={}){
  const keys=allowed.get(url.pathname);
  if(!keys||url.search.length>512||[...url.searchParams.keys()].some(k=>!keys.includes(k)||url.searchParams.getAll(k).length!==1))throw Error('invalid query');
  const cutoff=demo?DEMO_CUTOFF:new Date(now).toISOString();
  const asOf=url.searchParams.get('asOf')??cutoff;
  if(!iso(asOf)||asOf>cutoff)throw Error('invalid cutoff');
  const mint=url.searchParams.get('mint'),pool=url.searchParams.get('pool'),quoteMint=url.searchParams.get('quoteMint');
  for(const v of [mint,pool,quoteMint])if(v!==null&&!ADDRESS.test(v))throw Error('invalid address');
  if(url.pathname==='/api/autopsy'&&!pool)throw Error('pool required');
  const rawDays=url.searchParams.get('days')??'7',days=Number(rawDays),venue=url.searchParams.get('venue'),band=url.searchParams.get('band');
  if(!/^\d{1,2}$/.test(rawDays)||days<1||days>90||venue!==null&&venue.length>120||band!==null&&!['under-1k','1k-10k','10k-100k','100k-plus','unknown'].includes(band))throw Error('invalid research filters');
  return {asOf,mint,pool,quoteMint,horizonDays:days,venue,band};
}
export async function researchResponse(path,params,{load,demo=false}){
  if(!allowed.has(path))throw Error('invalid route');
  const source=demo?{histories:demoHistories(),observationCount:null}:await load({asOf:params.asOf});
  const histories=source.histories;
  let result;
  if(path==='/api/atlas')result=atlasFromHistories(histories,{asOf:params.asOf,mint:params.mint});
  if(path==='/api/autopsy'){
    const h=histories.find(h=>h[0]?.pool===params.pool)??[];
    result={...autopsy(h,{asOf:params.asOf}),series:h.filter(p=>p.observedAt<=params.asOf).map(p=>({at:p.observedAt,liquidityUsd:p.liquidityUsd,trades24h:p.trades24h})).sort((a,b)=>a.at.localeCompare(b.at))};
  }
  if(path==='/api/studio')result=studio(histories,{asOf:params.asOf,horizonDays:params.horizonDays,venue:params.venue,band:params.band,quoteMint:params.quoteMint});
  if(path==='/api/intelligence'){
    const attributions=demo?histories.map((h,i)=>({pool:h[0].pool,launchpad:i<2?'FICTIONAL-LAUNCHPAD-A':'FICTIONAL-LAUNCHPAD-B',evidenceId:'synthetic-fixture-'+i,observedAt:h[0].observedAt,mode:'synthetic-demo'})).filter(a=>a.observedAt<=params.asOf):[];
    result=intelligence(histories,{asOf:params.asOf,pool:params.pool,horizonDays:params.horizonDays,demo,attributions});
    // Preserve the exact hashed report body; transport metadata stays outside it.
    return {datasetMode:result.datasetMode,report:result,...(demo?{demoPool:DEMO_POOL,demoCutoff:DEMO_CUTOFF}:{})};
  }
  return {...result,observationCount:demo?histories.flat().filter(p=>p.observedAt<=params.asOf).length:source.observationCount,datasetMode:demo?'synthetic-demo':'observed',...(demo?{scope:'SYNTHETIC DEMONSTRATION — not real Solana or CoinGecko observations',demoPool:DEMO_POOL,demoMint:DEMO_MINT,demoCutoff:DEMO_CUTOFF}:{})};
}

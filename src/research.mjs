import {createHash} from 'node:crypto';
import {cohortReport,lifecycle} from './lifecycle.mjs';
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const ts=s=>{if(typeof s!=='string'||!Number.isFinite(Date.parse(s))||new Date(s).toISOString()!==s)throw Error('invalid timestamp');return Date.parse(s);};
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const identity=p=>JSON.stringify([p.network,p.pool,p.baseMint,p.quoteMint,p.dex,p.createdAt]);
export function autopsy(history,{asOf,maxGapHours=24}){
  const cutoff=ts(asOf);
  if(!Number.isInteger(maxGapHours)||maxGapHours<1||maxGapHours>168||!Array.isArray(history))throw Error('invalid autopsy options');
  const rows=history.filter(p=>ts(p.observedAt)<=cutoff).sort((a,b)=>ts(a.observedAt)-ts(b.observedAt));
  if(!rows.length)return {state:'no-observations',asOf};
  const first=rows[0],id=identity(first);
  if(first.network!=='solana'||!first.pool)throw Error('invalid identity');
  let prev=null,peak=null,peakAt=null,maxDrawdown=null,gaps=0,validLiquidity=0,validTrades=0;
  const events=[];
  for(const p of rows){
    const t=ts(p.observedAt);
    if(identity(p)!==id||t<ts(p.createdAt)||prev&&t<=ts(prev.observedAt))throw Error('inconsistent history');
    const gap=prev?(t-ts(prev.observedAt))/3600000:null;
    if(gap!==null&&gap>maxGapHours)gaps++;
    if(valid(p.liquidityUsd)){
      validLiquidity++;
      if(peak===null||p.liquidityUsd>peak){peak=p.liquidityUsd;peakAt=p.observedAt;}
      if(peak>0){const dd=(1-p.liquidityUsd/peak)*100;if(maxDrawdown===null||dd>maxDrawdown)maxDrawdown=dd;}
    }
    if(Number.isSafeInteger(p.trades24h)&&p.trades24h>=0)validTrades++;
    if(prev&&gap<=maxGapHours&&valid(prev.liquidityUsd)&&prev.liquidityUsd>0&&valid(p.liquidityUsd)){
      const change=(p.liquidityUsd/prev.liquidityUsd-1)*100;
      if(Number.isFinite(change)&&change<=-50)events.push({type:'observed-reserve-decline',from:prev.observedAt,to:p.observedAt,changePct:change});
    }
    if(prev&&gap<=maxGapHours&&Number.isSafeInteger(prev.trades24h)&&prev.trades24h>0&&p.trades24h===0)events.push({type:'reported-trading-activity-ceased',from:prev.observedAt,to:p.observedAt});
    prev=p;
  }
  const latest=rows.at(-1);
  return {state:'observed',methodology:'autopsy-v0.1',pool:first.pool,asOf,observations:rows.length,validLiquidity,validTrades,peakLiquidityUsd:peak,peakAt,maxObservedDrawdownPct:maxDrawdown,latestAt:latest.observedAt,latestLiquidityUsd:valid(latest.liquidityUsd)?latest.liquidityUsd:null,latestTrades24h:Number.isSafeInteger(latest.trades24h)&&latest.trades24h>=0?latest.trades24h:null,stale:(cutoff-ts(latest.observedAt))/3600000>maxGapHours,gaps,events,scope:'Observed USD reserves and rolling trade counts; no causal or project-failure inference'};
}
export function studio(histories,{asOf,horizonDays=7,venue=null,band=null,quoteMint=null}){
  ts(asOf);
  if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||venue!==null&&(typeof venue!=='string'||venue.length>120)||band!==null&&!['under-1k','1k-10k','10k-100k','100k-plus','unknown'].includes(band)||quoteMint!==null&&!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(quoteMint))throw Error('invalid studio parameters');
  const options={asOf,horizonDays,baselineHours:24,toleranceHours:6};
  const normalized=histories.map(h=>h.filter(p=>ts(p.observedAt)<=ts(asOf)).sort((a,b)=>ts(a.observedAt)-ts(b.observedAt))).filter(h=>h.length).sort((a,b)=>a[0].pool<b[0].pool?-1:a[0].pool>b[0].pool?1:0);
  const all=cohortReport(normalized,options);
  const selected=normalized.filter(h=>{const r=lifecycle(h,options);return (venue===null||r.dex===venue)&&(band===null||r.band===band)&&(quoteMint===null||r.quoteMint===quoteMint);});
  const report=cohortReport(selected,options);
  const evidence={methodology:'studio-v0.1',parameters:{...options,venue,band,quoteMint},datasetSha256:digest(normalized),universePools:all.discoveredPools,report};
  return {...evidence,reportSha256:digest(evidence),scope:'Discovered pool sample only; hash is a reproducibility identifier, not a signature'};
}

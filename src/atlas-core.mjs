import {cohortReport,lifecycle,METHODOLOGY} from './lifecycle.mjs';
export const AGES=Object.freeze([1,3,7,14,30]);
export const ADDRESS=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function atlasFromHistories(histories,{asOf,mint=null}){
  if(typeof asOf!=='string'||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf)throw Error('invalid cutoff');
  if(mint!==null&&!ADDRESS.test(mint))throw Error('invalid mint');
  const reports=AGES.map(horizonDays=>cohortReport(histories,{asOf,horizonDays}));
  const match= mint===null ? [] : histories.flatMap(h=>{
    const first=h.find(p=>p.observedAt<=asOf);
    if(!first||first.baseMint!==mint&&first.quoteMint!==mint)return [];
    return [{pool:first.pool,baseMint:first.baseMint,quoteMint:first.quoteMint,dex:first.dex,ages:AGES.map(horizonDays=>lifecycle(h,{asOf,horizonDays}))}];
  });
  const groups=new Map();
  for(const report of reports)for(const row of report.cohorts){
    const key=JSON.stringify(row.key);
    if(!groups.has(key))groups.set(key,{key:row.key,cells:[]});
    groups.get(key).cells.push({day:report.horizonDays,...row});
  }
  return {methodology:METHODOLOGY,asOf,ages:AGES,scope:'CoinGecko-discovered Solana pools; not distinct tokens or the full market',poolCount:reports[0].discoveredPools,groups:[...groups.values()],matches:match,searchMint:mint};
}

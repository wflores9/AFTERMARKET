import {createHash} from 'node:crypto';
export function historicalContext(rows,{pool,cutoff,knowledgeCutoff=cutoff}){
 if(!Array.isArray(rows)||!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(knowledgeCutoff))throw Error('Invalid research scope');
 const byTime=new Map();
 for(const b of rows){
 if(b.pool!==pool||b.source!=='coingecko'||b.interval!=='hour'||b.currency!=='usd'||b.token!=='base'||!Number.isSafeInteger(b.timestamp)||b.timestamp<0||b.timestamp%3600!==0||!Number.isSafeInteger(b.receivedAt)||b.receivedAt>knowledgeCutoff||b.timestamp*1000+3600000>cutoff||b.timestamp*1000+3600000>b.receivedAt||!/^[a-f0-9]{64}$/.test(b.digest)||![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.low<0||b.volume<0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close))continue;
 const p=byTime.get(b.timestamp)||[];
 p.push({timestamp:b.timestamp,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume,digest:b.digest});byTime.set(b.timestamp,p);
 }
 const bars=[],conflicts=[];
 for(const [t,versions] of [...byTime].sort((a,b)=>a[0]-b[0])){
 if(new Set(versions.map(b=>JSON.stringify([b.open,b.high,b.low,b.close,b.volume]))).size!==1){conflicts.push(t);continue;}
 bars.push({...versions.sort((a,b)=>a.digest.localeCompare(b.digest))[0]});
 }
 const context={pool,cutoff,knowledgeCutoff,bars,conflicts,liquidity:{state:'not-provided-by-ohlcv'},holderRetention:{state:'not-provided-by-ohlcv'},launchpadAttribution:{state:'not-provided-by-ohlcv'}};
 return {...context,fingerprint:createHash('sha256').update(JSON.stringify(context)).digest('hex')};
}
export const products=['Market Fingerprint','Lifecycle Observatory','Liquidity Resilience','Comparable Markets','Launchpad Intelligence','Research Ledger'];
export function researchEvidenceByProduct(context){
 return Object.fromEntries(products.map(name=>[name,{historicalContext:context,scope:'Supplementary price and volume evidence only; no inferred liquidity, holder retention or launchpad identity.'}]));
}

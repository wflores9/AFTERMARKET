import {boundedJSON} from './provider.mjs';
import {createHash} from 'node:crypto';
import {retention} from './retention.mjs';
import {policy} from './hackathon-live.mjs';
const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function normalizeBars(raw,{pool,receivedAt,before,endpoint}){
 if(!address.test(pool)||!Number.isSafeInteger(receivedAt)||!Number.isSafeInteger(before)||before>receivedAt/1000)throw Error('Invalid provenance');
 const rows=raw?.data?.attributes?.ohlcv_list;
 if(!Array.isArray(rows)||rows.length>168)throw Error('Missing OHLCV');
 const digest=createHash('sha256').update(JSON.stringify(raw)).digest('hex');
 const seen=new Set();
 return rows.map(row=>{
 if(!Array.isArray(row)||row.length!==6||!row.every(Number.isFinite))throw Error('Invalid bar');
 const [timestamp,open,high,low,close,volume]=row;
 if(!Number.isSafeInteger(timestamp)||timestamp<0||timestamp%3600!==0||timestamp+3600>before||seen.has(timestamp)||low<0||volume<0||high<Math.max(open,close,low)||low>Math.min(open,close))throw Error('Invalid or incomplete bar');
 seen.add(timestamp);
 return {pool,timestamp,open,high,low,close,volume,currency:'usd',token:'base',interval:'hour',source:'coingecko',endpoint,receivedAt,digest};
 }).sort((a,b)=>a.timestamp-b.timestamp);
}
export async function fetchHistorical({env,store,pool,before,clock=Date.now,fetchImpl=fetch}){
 const limits=policy(env,clock());
 if(!address.test(pool)||!Number.isSafeInteger(before)||before<=0||before>Math.floor(clock()/1000))throw Error('Invalid historical request');
 const endpoint='/api/v3/onchain/networks/solana/pools/'+pool+'/ohlcv/hour?aggregate=1&limit=168&currency=usd&token=base&before_timestamp='+before;
 // Shared durable reservation must be supplied by the governed store.
 const id=await store.reserve('historical',pool,clock(),limits);
 if(!id)return {state:'budget_or_cooldown'};
 try{
 policy(env,clock());
 const response=await fetchImpl('https://pro-api.coingecko.com'+endpoint,{headers:{'x-cg-pro-api-key':env.CG_API_KEY,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok){await store.fail(id,clock(),86400000);return {state:'upstream_rejected'};}
 const parsed=await boundedJSON(response);
 policy(env,clock());
 const rights=retention(env,'collect',clock());
 const bars=normalizeBars(parsed,{pool,receivedAt:clock(),before,endpoint}).filter(b=>b.timestamp*1000>=rights.oldest);
 await store.completeHistorical(id,bars,clock());
 return {state:'stored',count:bars.length};
 }catch{await store.fail(id,clock(),86400000);return {state:'failed'};}
}

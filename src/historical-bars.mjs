import {boundedJSON,retryDelay} from './provider.mjs';
import {createHash} from 'node:crypto';
import {assertCurrentPolicy,retention} from './retention.mjs';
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
export async function fetchHistorical({env,store,pool,before,clock=Date.now,fetchImpl=fetch,cacheMs=0}){
 if(!Number.isSafeInteger(cacheMs)||cacheMs<0||cacheMs>3600000)throw Error('Invalid historical cache lifetime');
 const limits=policy(env,clock());
 const initialRights=retention(env,'collect',clock());
 if(!address.test(pool)||!Number.isSafeInteger(before)||before<=0||before>Math.floor(clock()/1000))throw Error('Invalid historical request');
 const endpoint='/api/v3/onchain/networks/solana/pools/'+pool+'/ohlcv/hour?aggregate=1&limit=168&currency=usd&token=base&before_timestamp='+before;
 if(cacheMs){
   const current=assertCurrentPolicy(env,'collect',initialRights,clock);
   const prior=store.historicalPage(pool,endpoint,current.oldest,current.checkedAt,Math.min(cacheMs,current.staleMs));
   if(prior)return {state:'stored',cached:true,...prior};
 }
 // Shared durable reservation must be supplied by the governed store.
 const id=await store.reserve('historical',pool,clock(),limits);
 if(!id)return {state:'budget_or_cooldown'};
 try{
 policy(env,clock());
 const url='https://pro-api.coingecko.com'+endpoint;
 const response=await fetchImpl(url,{headers:{'x-cg-pro-api-key':env.CG_API_KEY,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(response.redirected||response.url&&response.url!==url)throw Error('Unexpected provider response origin');
 if(!response.ok){
   const cooldown=response.status===429||response.status===503?retryDelay(response.headers.get('retry-after'),clock()):60000;
   await store.fail(id,clock(),cooldown);
   return {state:'upstream_rejected'};
 }
 const parsed=await boundedJSON(response);
 policy(env,clock());
 const rights=assertCurrentPolicy(env,'collect',initialRights,clock);
 const bars=normalizeBars(parsed,{pool,receivedAt:clock(),before,endpoint}).filter(b=>b.timestamp*1000>=rights.oldest);
 await store.completeHistorical(id,bars,clock());
 return {state:'stored',count:bars.length,nextBefore:bars[0]?.timestamp??null};
 }catch{await store.fail(id,clock(),60000);return {state:'failed'};}
}

export async function collectHistoricalPages({pages=1,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),clock=Date.now,...input}){
  if(!Number.isInteger(pages)||pages<1||pages>10)throw Error('Invalid historical page limit');
  let before=input.before;
  const result={state:'stored',pages:0,cachedPages:0,count:0,nextBefore:before};
  for(let page=0;page<pages;page++){
    const current=await fetchHistorical({...input,before,clock});
    if(current.state!=='stored')return {...result,state:current.state};
    result.pages++;
    if(current.cached)result.cachedPages++;
    result.count+=current.count;
    result.nextBefore=current.nextBefore;
    if(current.nextBefore===null)break;
    before=current.nextBefore;
    if(!current.cached&&page+1<pages)await sleep(policy(input.env,clock()).minIntervalMs);
  }
  return result;
}

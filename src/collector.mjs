import {boundedJSON,retryDelay} from './provider.mjs';
export {retryDelay} from './provider.mjs';
import {normalizePools} from './market.mjs';
const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export async function collect({store,apiKey,plan='demo',pages=2,refreshLimit=10,dailyLimit=200,monthlyLimit=500000,minIntervalMs=3000,refreshMs=3600000,fetchImpl=fetch,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
  if(!apiKey||!['demo','pro'].includes(plan)||!Number.isSafeInteger(pages)||pages<1||pages>10||!Number.isSafeInteger(refreshLimit)||refreshLimit<0||refreshLimit>100||!Number.isSafeInteger(refreshMs)||refreshMs<60000)throw new Error('Invalid collector configuration');
  const host=plan==='pro'?'https://pro-api.coingecko.com':'https://api.coingecko.com';
  const header=plan==='pro'?'x-cg-pro-api-key':'x-cg-demo-api-key';
  const summary={attempted:0,accepted:0,rejected:0,errors:0,halted:null};
  async function request(kind,subject){
    const id=store.reserve(kind,subject,clock(),{dailyLimit,minIntervalMs,monthlyLimit});
    if(!id){summary.halted='budget_or_cooldown';return null;}
    summary.attempted++;
    const endpoint=kind==='discover'?'new_pools?page='+subject:'pools/'+subject;
    let cooldown=0;
    try {
      const url=host+'/api/v3/onchain/networks/solana/'+endpoint;
      const response=await fetchImpl(url,{headers:{[header]:apiKey,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
      if(response.redirected||response.url&&response.url!==url)throw Error('Unexpected provider response origin');
      if(response.status===429||response.status===503){cooldown=retryDelay(response.headers.get('retry-after'),clock());throw new Error('rate limit');}
      if(!response.ok)throw new Error('upstream error');
      const raw=await boundedJSON(response);
      const payload=kind==='refresh'?{data:[raw.data]}:raw;
      const snapshot=normalizePools(payload,new Date(clock()).toISOString());
      store.complete(id,snapshot,clock());
      summary.accepted+=snapshot.pools.length;summary.rejected+=snapshot.rejected;
      return snapshot.received;
    }catch{
      store.fail(id,clock(),cooldown);
      summary.errors++;
      summary.halted=cooldown?'rate_limited':'request_failed';
      return null;
    }
  }
  // Refresh tracked history first, reserving a portion of the run for discovery.
  for(const pool of store.due(clock(),refreshMs,refreshLimit)){
    if(!address.test(pool))throw new Error('Invalid stored pool address');
    if(await request('refresh',pool)===null)return summary;
    await sleep(minIntervalMs);
  }
  for(let page=1;page<=pages;page++){
    const count=await request('discover',String(page));
    if(count===null||count===0)break;
    if(page<pages)await sleep(minIntervalMs);
  }
  return summary;
}

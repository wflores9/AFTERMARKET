import {createHash} from 'node:crypto';
import {boundedJSON,publicKey} from './provider.mjs';
import {atomic} from './derivatives.mjs';

const priceApi='https://api.jup.ag/price/v3';
const rpc=['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com/'];

async function read(url,options,fetchImpl){
  const response=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(8000)});
  if(response.redirected||response.url&&response.url.replace(/\/$/,'')!==url.replace(/\/$/,''))throw Error('Unexpected provider origin');
  return boundedJSON(response,65536);
}

export async function collectJupiterSpot({mint,env={},fetchImpl=fetch,clock=Date.now}){
  if(!publicKey(mint)||env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes'||env.AM_SOLANA_RPC_NETWORK!=='solana-mainnet-beta'||
     env.AM_JUP_SPOT_NETWORK_AUTHORIZED!=='yes'||!env.AM_JUP_SPOT_DATA_APPROVAL?.trim()||
     !/^[A-Za-z0-9_-]{20,256}$/.test(env.JUP_API_KEY??''))throw Error('Spot collection unauthorized or invalid');
  const price=await read(priceApi+'?ids='+encodeURIComponent(mint),{headers:{'x-api-key':env.JUP_API_KEY}},fetchImpl);
  const raw=price?.[mint];
  if(raw==null)return {state:'unavailable',reason:'provider-omitted-price'};
  if(!Number.isSafeInteger(raw.blockId)||raw.blockId<1||!Number.isFinite(raw.usdPrice)||
     raw.usdPrice<1e-9||raw.usdPrice>=1e12||!Number.isInteger(raw.decimals)||raw.decimals<0||raw.decimals>255)
    throw Error('Invalid Jupiter spot price');

  // createdAt is token metadata. Establish the observation time from the returned block reference.
  const checks=await Promise.allSettled(rpc.map(async url=>{
    const response=await read(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBlockTime',params:[raw.blockId]})},fetchImpl);
    if(response?.jsonrpc!=='2.0'||response.id!==1||response.error||!Number.isSafeInteger(response.result)||response.result<1)
      throw Error('Invalid block time');
    return response.result;
  }));
  const [left,right]=checks;
  if(left.status!=='fulfilled'||right.status!=='fulfilled'||left.value!==right.value)
    return {state:'unavailable',reason:'block-time-unconfirmed'};
  const knownAt=clock(),observedAt=left.value*1000;
  if(!Number.isSafeInteger(knownAt)||!Number.isSafeInteger(observedAt)||observedAt>knownAt||knownAt-observedAt>60000)
    return {state:'unavailable',reason:'stale-or-future-price'};
  const amount=raw.usdPrice.toFixed(9).replace('.','').replace(/^0+(?=\d)/,'');
  const evidence={state:'provider-reported',source:'jupiter-price-v3',mint,slot:raw.blockId,
    observedAt:new Date(observedAt).toISOString(),knownAt:new Date(knownAt).toISOString(),
    spot:atomic(amount,9,'USD/base'),precision:'rounded to nine decimal places',
    timeEvidence:'two RPC destinations agreed; operational independence unqualified'};
  return {...evidence,receiptSha256:createHash('sha256').update(JSON.stringify(evidence)).digest('hex')};
}

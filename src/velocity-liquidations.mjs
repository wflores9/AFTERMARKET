import {boundedJSON} from './provider.mjs';
import {attributeVelocityLiquidations} from './velocity-liquidation-attribution.mjs';
import {DERIVATIVES_SCOPE,evidence,atomic} from './derivatives.mjs';

// Discovery: the credential-free Velocity Data API liquidation feed (newest first, last 31 days).
// Provider records are candidates only. Every persisted event is decoded from the finalized
// transaction, read independently from two RPC destinations that must agree byte for byte.
export const discoveryUrl='https://data.velocity.exchange/stats/liquidations';
const rpc=['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com/'];
// The shorter-retention destination kept finalized transactions back to slot 478299501 on
// December 8, 2026, about 32 hours. Candidates older than 24 hours are never requested.
export const verificationWindowMs=24*3600000;
export const candidatesPerRun=4;
const signatureFormat=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const assets=['SOL','BTC','ETH'];
const decimal=(text,scale)=>{
  const m=/^(-?)(0|[1-9]\d{0,19})(?:\.(\d{1,18}))?$/.exec(text??'');
  if(!m||(m[3]??'').length>scale)return null;
  return (m[1]?-1n:1n)*BigInt(m[2]+(m[3]??'').padEnd(scale,'0'));
};

export function assertLiquidationRequest(env){
  if(env?.AM_COMPETITION!==DERIVATIVES_SCOPE||env.AM_VELOCITY_LIQUIDATION_AUTHORIZED!=='yes'||
     env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes'||env.AM_SOLANA_RPC_NETWORK!=='solana-mainnet-beta'||
     !env.AM_VELOCITY_LIQUIDATION_DATA_APPROVAL?.trim())throw Error('Liquidation collection unauthorized');
}

async function read(url,init,fetchImpl,limit){
  const response=await fetchImpl(url,{...init,redirect:'error',signal:AbortSignal.timeout(8000)});
  if(response.redirected||response.url&&response.url.replace(/\/$/,'')!==url.replace(/\/$/,''))throw Error('Unexpected provider origin');
  return boundedJSON(response,limit);
}

// Returns perp liquidation candidates for the reviewed markets, newest first. Fields are
// validated so a malformed provider record can never reach verification or storage.
export async function discoverVelocityLiquidations({env,fetchImpl=fetch,clock=Date.now}){
  assertLiquidationRequest(env);
  const page=await read(discoveryUrl,{headers:{Accept:'application/json'}},fetchImpl,4194304);
  if(page?.success!==true||!Array.isArray(page.records)||page.records.length>1000)throw Error('Invalid liquidation discovery page');
  const candidates=[];
  for(const r of page.records){
    if(r?.liquidationType!=='liquidatePerp')continue;
    const market=String(r.liquidatePerp_marketIndex);
    if(!['0','1','2'].includes(market))continue;
    const quote=decimal(r.liquidatePerp_quoteAssetAmount,6),id=Number(r.liquidationId);
    if(!signatureFormat.test(r.txSig??'')||!Number.isSafeInteger(r.slot)||r.slot<1||!Number.isSafeInteger(r.ts)||r.ts<1||
       !Number.isInteger(id)||id<0||id>65535||quote===null||quote===0n)throw Error('Invalid liquidation discovery record');
    if(r.ts*1000<clock()-verificationWindowMs||r.ts*1000>clock()+60000)continue;
    candidates.push({signature:r.txSig,slot:r.slot,ts:r.ts,market,liquidationId:id,quote:quote<0n?-quote:quote});
  }
  return candidates;
}

async function finalizedTransaction(url,signature,fetchImpl){
  const body=await read(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,
    method:'getTransaction',params:[signature,{commitment:'finalized',encoding:'json',maxSupportedTransactionVersion:0}]})},fetchImpl,1048576);
  if(body?.jsonrpc!=='2.0'||body.id!==1||body.error||!Object.hasOwn(body,'result'))throw Error('Invalid finalized transaction response');
  return body.result;
}

// Verifies one candidate. Returns evidence rows for events that match the provider claim, or [].
export async function verifyVelocityLiquidation(candidate,{env,fetchImpl=fetch,clock=Date.now}){
  assertLiquidationRequest(env);
  const decoded=[];
  for(const url of rpc){
    const transaction=await finalizedTransaction(url,candidate.signature,fetchImpl);
    if(transaction===null)return {rows:[],reason:'transaction-unavailable'};
    decoded.push(attributeVelocityLiquidations(transaction,{signature:candidate.signature,slot:candidate.slot}));
  }
  const key=rows=>JSON.stringify(rows.map(e=>e.eventSha256).sort());
  if(key(decoded[0])!==key(decoded[1]))throw Error('Finalized transaction destinations disagree');
  const knownAt=clock();
  const rows=decoded[0].filter(e=>e.market===candidate.market&&e.liquidationId===candidate.liquidationId&&
    e.observedAt===new Date(candidate.ts*1000).toISOString()&&BigInt(e.quoteNotional.value)===candidate.quote)
    .map(e=>evidence({scope:DERIVATIVES_SCOPE,source:'velocity-liquidation',kind:'perpetual',market:e.market,
      asset:assets[Number(e.market)],record:e.record,reference:e.record+':'+e.liquidationId,finality:'finalized',
      slot:candidate.slot,observedAt:e.observedAt,knownAt:new Date(knownAt).toISOString(),outcome:null,depthBandBps:null,
      // USD notional at the on-chain oracle: |quote| = floor(|base| × oracle), enforced by the decoder.
      metrics:{liquidation:atomic(e.quoteNotional.value,6,'USD')}}));
  return {rows,reason:rows.length?null:'provider-claim-not-in-transaction'};
}

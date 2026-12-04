import {boundedJSON,publicKey,retryDelay} from './provider.mjs';
import {atomic,DERIVATIVES_SCOPE,evidence,identifier} from './derivatives.mjs';
import {driftMarkets,driftOrderbook} from './drift-orderbook.mjs';
const orderbook='https://dlob.velocity.exchange/l2';
const drift='https://data.api.drift.trade/fundingRates';
const prediction='https://api.jup.ag/prediction/v1/markets/';
const seconds=s=>typeof s==='string'&&/^\d{1,10}$/.test(s)?Number(s):s;

export async function collectDerivative({source,market,env,authorize,reserve,onCooldown=()=>{},clock=Date.now,fetchImpl=fetch}){
  const approvals={drift:'AM_DRIFT_DATA_APPROVAL','drift-dlob':'AM_DRIFT_DLOB_DATA_APPROVAL',
    'jupiter-prediction':'AM_JUP_PREDICTION_DATA_APPROVAL'};
  const config=env?.[approvals[source]];
  if(env?.AM_DERIVATIVES_NETWORK_AUTHORIZED!=='yes'||env.AM_COMPETITION!==DERIVATIVES_SCOPE||
     typeof config!=='string'||!config.trim()||!identifier(market)||!Object.hasOwn(approvals,source))throw Error('Derivative collection unauthorized');
  if(source!=='jupiter-prediction'&&!driftMarkets.has(market))throw Error('Unsupported Drift market mapping');
  if(source==='jupiter-prediction'&&!/^[A-Za-z0-9_-]{20,256}$/.test(env.AM_JUP_PREDICTION_KEY??''))throw Error('Prediction API key required');
  authorize();
  await reserve(source==='drift-dlob'?'drift':source,clock());
  authorize();
  const url=source==='drift'?drift+'?marketIndex='+market:
    source==='drift-dlob'?orderbook+'?marketName='+driftMarkets.get(market)+'-PERP&depth=100&includeIndicative=false':
    prediction+encodeURIComponent(market);
  const response=await fetchImpl(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{accept:'application/json',...(source==='jupiter-prediction'?{'x-api-key':env.AM_JUP_PREDICTION_KEY}:{})}});
  if(response.redirected||response.url&&response.url!==url)throw Error('Unexpected provider response origin');
  if(response.status===429||response.status===503){
    const now=clock();
    await onCooldown(source==='drift-dlob'?'drift':source,now,retryDelay(response.headers.get('retry-after'),now));
  }
  const raw=await boundedJSON(response,512*1024);
  authorize();
  if(source==='drift-dlob'){
    const row=driftOrderbook(raw,{market,receivedAt:clock()});
    return row?[row]:[];
  }
  const knownAt=new Date(clock()).toISOString();
  const common={scope:DERIVATIVES_SCOPE,source,market,knownAt,finality:'unverified',slot:null,outcome:null,depthBandBps:null};
  if(source==='drift'){
    if(!Array.isArray(raw?.fundingRates)||raw.fundingRates.length>500)throw Error('Invalid Drift funding response');
    return raw.fundingRates.map(r=>{
      const epoch=seconds(r.ts);
      if(r.marketIndex!==Number(market)||!Number.isSafeInteger(epoch)||epoch<1||
        typeof r.txSig!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(r.txSig)||
        typeof r.recordId!=='string'||!/^\d{1,24}$/.test(r.recordId)||
        !Number.isSafeInteger(r.slot)||r.slot<1)throw Error('Invalid Drift event identity');
      return evidence({...common,kind:'perpetual',asset:driftMarkets.get(market),observedAt:new Date(epoch*1000).toISOString(),
        record:r.txSig+':'+r.recordId,reference:r.txSig,slot:r.slot,metrics:{
          funding:atomic(r.fundingRate,9,'quote/base'),markTwap:atomic(r.markPriceTwap,6,'quote/base'),
          indexTwap:atomic(r.oraclePriceTwap,6,'quote/base')
        }});
    });
  }
  if(raw?.marketId!==market||!['gx','polymarket','bisonfi'].includes(raw.provider)||
    !identifier(raw.eventId)||!['open','closed','cancelled'].includes(raw.status)||
    !Number.isSafeInteger(raw.openTime)||!Number.isSafeInteger(raw.closeTime)||raw.openTime>raw.closeTime||
    ![null,'yes','no'].includes(raw.result)||raw.result!==null&&raw.status==='open'||
    raw.marketResultPubkey!=null&&!publicKey(raw.marketResultPubkey))throw Error('Invalid prediction market response');
  const metrics={};
  for(const key of ['buyYes','sellYes','buyNo','sellNo']){
    const rawPrice=raw.pricing?.[key+'PriceUsd'];
    if(rawPrice==null)continue;
    if(!Number.isInteger(rawPrice)||rawPrice<0||rawPrice>1000000)throw Error('Invalid prediction quote');
    if(raw.status==='open')metrics[key]=atomic(String(rawPrice),6,'USD/contract');
  }
  const outcome=raw.result===null?null:{
    result:raw.result,resolvedAt:new Date(typeof raw.resolveAt==='number'?raw.resolveAt*1000:raw.resolveAt??NaN).toISOString(),
    reference:raw.marketResultPubkey??null
  };
  return [evidence({...common,kind:'prediction',asset:raw.eventId,observedAt:knownAt,
    record:knownAt,reference:raw.provider+':'+raw.eventId,metrics,outcome})];
}

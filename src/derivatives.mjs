import {fingerprint} from './intelligence.mjs';

export const DERIVATIVES_SCOPE='solana-competition';
export const NATIVE_SOL_MINT='So11111111111111111111111111111111111111112';
export const VERSION='derivatives-evidence-v1';
export const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(value);
const digits=/^(?:0|-?[1-9]\d{0,29})$/;
export const atomic=(value,scale,unit)=>({value,scale,unit});
const contracts={
  funding:['quote/base',true],lastFill:['quote/base'],markTwap:['quote/base'],indexTwap:['quote/base'],
  mark:['USD/base'],spot:['USD/base'],openInterest:['base'],liquidation:['USD'],
  bidDepth:['USD'],askDepth:['USD'],volume:['USD'],buyYes:['USD/contract'],sellYes:['USD/contract'],
  buyNo:['USD/contract'],sellNo:['USD/contract']
};
const configuredMetrics={
  'velocity-onchain':new Set(['funding','openInterest','lastFill']),
  'jupiter-spot':new Set(['spot']),
  'velocity-liquidation':new Set(['liquidation']),
  drift:new Set(['funding','markTwap','indexTwap']),
  'jupiter-prediction':new Set(['buyYes','sellYes','buyNo','sellNo'])
};

export function qualifiedDerivativeMetric(row,key){
  const restingDepth=row.source==='drift'&&row.slot!==null&&row.record==='dlob:'+row.slot+':'+row.depthBandBps&&
    row.reference==='velocity-dlob:'+row.slot&&['bidDepth','askDepth','mark'].includes(key);
  return row.metrics[key]&&(row.source==='synthetic'||restingDepth||configuredMetrics[row.source]?.has(key));
}

const perp=new Set(['lastFill','funding','markTwap','indexTwap','mark','spot','openInterest','liquidation','bidDepth','askDepth','volume']);
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value);
const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
export function evidence(input){
  const {scope,source,kind,market,asset,record,observedAt,knownAt,reference,finality,slot,metrics,outcome,depthBandBps,fundingAt}=input;
  if(scope!==DERIVATIVES_SCOPE||!['drift','jupiter-prediction','jupiter-spot','velocity-onchain','velocity-liquidation','synthetic'].includes(source)||
    !['perpetual','prediction'].includes(kind)||['drift','jupiter-spot','velocity-onchain','velocity-liquidation'].includes(source)&&kind!=='perpetual'||
    source==='jupiter-prediction'&&kind!=='prediction'||
    !identifier(market)||!identifier(asset)||!text(record,180)||!text(reference,256)||
    !date(observedAt)||!date(knownAt)||observedAt>knownAt||
    !['unverified','finalized','not-applicable'].includes(finality)||
    source!=='synthetic'&&finality!==(['velocity-onchain','velocity-liquidation'].includes(source)?'finalized':'unverified')||
    slot!==null&&(!Number.isSafeInteger(slot)||slot<1)||!metrics||Array.isArray(metrics)||typeof metrics!=='object')throw Error('Invalid derivative evidence');
  const normalized={};
  for(const [key,m] of Object.entries(metrics)){
    if(!Object.hasOwn(contracts,key)||key!=='volume'&&(kind==='perpetual')!==perp.has(key)||
      !m||typeof m.value!=='string'||!digits.test(m.value)||!Number.isInteger(m.scale)||m.scale<0||m.scale>18||
      m.unit!==contracts[key][0]||!contracts[key][1]&&m.value.startsWith('-')||
      m.unit==='USD/contract'&&BigInt(m.value)>10n**BigInt(m.scale))throw Error('Invalid derivative measure');
    normalized[key]=atomic(m.value,m.scale,m.unit);
  }
  if(source==='velocity-onchain'){
    if(!['0','1','2'].includes(market)||asset!==['SOL','BTC','ETH'][Number(market)]||
      slot===null||record!=='helius:'+slot||
      !/^[1-9A-HJ-NP-Za-km-z]{32,44}:[a-f0-9]{64}:[1-9]\d{0,19}$/.test(reference)||
      !date(fundingAt)||fundingAt>observedAt||outcome!==null||depthBandBps!==null||
      normalized.funding?.scale!==9||normalized.openInterest?.scale!==9||
      Object.keys(normalized).some(key=>!configuredMetrics[source].has(key))||
      (normalized.lastFill&&(normalized.lastFill.scale!==6||normalized.lastFill.value==='0')))
      throw Error('Invalid Velocity native evidence');
  }else if(fundingAt!==undefined)throw Error('Unexpected funding timestamp');
  if(source==='jupiter-spot'&&(market!=='0'||asset!=='SOL'||slot===null||record!=='spot:'+slot||
    reference!==NATIVE_SOL_MINT+':'+slot||Object.keys(normalized).length!==1||!normalized.spot||
    normalized.spot.scale!==9||normalized.spot.value==='0'||outcome!==null||depthBandBps!==null))
    throw Error('Invalid mapped spot evidence');
  // Provider-discovered, finalized-transaction-verified liquidation event. The record is the
  // transaction signature plus the event bytes digest; the reference adds the protocol liquidation id.
  if(source==='velocity-liquidation'){
    const match=/^([1-9A-HJ-NP-Za-km-z]{64,88}):([a-f0-9]{64})$/.exec(record);
    if(!['0','1','2'].includes(market)||asset!==['SOL','BTC','ETH'][Number(market)]||slot===null||!match||
      !new RegExp('^'+record+':[0-9]{1,5}$').test(reference)||outcome!==null||depthBandBps!==null||
      Object.keys(normalized).length!==1||normalized.liquidation?.scale!==6||!/^[1-9]/.test(normalized.liquidation.value))
      throw Error('Invalid Velocity liquidation evidence');
  }
  if(depthBandBps!==null&&(!Number.isInteger(depthBandBps)||depthBandBps<1||depthBandBps>10000)||
      ('bidDepth'in normalized||'askDepth'in normalized)&&depthBandBps===null)throw Error('Depth band required');
  let result=null;
  if(outcome!==null){
    if(kind!=='prediction'||!['yes','no'].includes(outcome.result)||!date(outcome.resolvedAt)||
      outcome.resolvedAt>observedAt||outcome.reference!==null&&!identifier(outcome.reference))throw Error('Invalid resolution evidence');
    result={result:outcome.result,resolvedAt:outcome.resolvedAt,reference:outcome.reference,state:'unverified'};
  }
  const row={version:VERSION,scope,source,kind,market,asset,record,observedAt,knownAt,reference,finality,slot,metrics:normalized,outcome:result,depthBandBps,...(source==='velocity-onchain'?{fundingAt}:{})};
  // A replay may have a later receipt. Preserve the original recorded knowledge time.
  const {knownAt:receipt,...fact}=row;
  return {...row,digest:fingerprint(fact),receiptDigest:fingerprint(row)};
}

export function visibleEvidence(rows,{asOf,knowledgeAsOf,oldest}){
  if(!date(asOf)||!date(knowledgeAsOf)||knowledgeAsOf>asOf||!Number.isSafeInteger(oldest))throw Error('Invalid derivatives cutoff');
  const visible=[];
  for(const row of rows){
    const checked=evidence(row);
    if(row.version!==VERSION||checked.digest!==row.digest||checked.receiptDigest!==row.receiptDigest)throw Error('Derivatives evidence digest mismatch');
    if(checked.observedAt<=asOf&&checked.knownAt<=knowledgeAsOf&&Date.parse(checked.observedAt)>=oldest)visible.push(checked);
  }
  return visible.sort((a,b)=>a.observedAt.localeCompare(b.observedAt)||a.digest.localeCompare(b.digest));
}

const value=m=>m?Number(m.value)/10**m.scale:null;
const missing=()=>({state:'unavailable',value:null});
const derived=(value,unit,rows)=>Number.isFinite(value)?{state:'calculated',value,unit,sources:rows.map(row=>row.digest)}:missing();
const same=(a,b)=>a.scope===b.scope&&a.source===b.source&&a.market===b.market&&a.kind===b.kind&&a.asset===b.asset;
export function align(left,right,maxSkewMs=60000){
  if(!Number.isSafeInteger(maxSkewMs)||maxSkewMs<0||maxSkewMs>3600000)throw Error('Invalid alignment tolerance');
  return !!left&&!!right&&left.scope===right.scope&&left.asset===right.asset&&
    Math.abs(Date.parse(left.observedAt)-Date.parse(right.observedAt))<=maxSkewMs;
}
export function funding(row){
  const rate=value(row?.metrics.funding),index=value(row?.metrics.indexTwap);
  return rate!==null&&index>0?derived(rate/index,'fraction per funding record',[row]):missing();
}
export function basis(mark,spot,maxSkewMs){
  const m=value(mark?.metrics.mark),s=value(spot?.metrics.spot);
  return align(mark,spot,maxSkewMs)&&m>0&&s>0?derived((m-s)/s*10000,'bps',[mark,spot]):missing();
}
export function openInterestChange(before,after){
  const a=value(before?.metrics.openInterest),b=value(after?.metrics.openInterest);
  return before&&after&&same(before,after)&&before.observedAt<after.observedAt&&a!==null&&b!==null?
    derived(b-a,'base',[before,after]):missing();
}
export function liquidations(rows){
  const accepted=rows.filter(r=>r.metrics.liquidation&&r.finality==='finalized');
  if(!accepted.length||!accepted.every(r=>same(r,accepted[0])))return missing();
  const byRecord=new Map();
  for(const row of accepted){
    if(byRecord.has(row.record)&&byRecord.get(row.record).digest!==row.digest)return missing();
    byRecord.set(row.record,row);
  }
  const unique=[...byRecord.values()];
  return {...derived(unique.reduce((sum,r)=>sum+value(r.metrics.liquidation),0),'USD',unique),coverage:'observed finalized events only'};
}
export function depth(left,right,maxSkewMs){
  if(!align(left,right,maxSkewMs)||left.kind!==right.kind||left.depthBandBps===null||left.depthBandBps!==right.depthBandBps||
    ![left,right].every(r=>r.metrics.bidDepth&&r.metrics.askDepth))return missing();
  return {...derived(value(left.metrics.bidDepth)+value(left.metrics.askDepth)-value(right.metrics.bidDepth)-value(right.metrics.askDepth),'USD',[left,right]),bandBps:left.depthBandBps};
}
export function implied(row){
  const p=value(row?.metrics.buyYes);
  return row?.kind==='prediction'&&p!==null&&p>=0&&p<=1?
    {...derived(p,'USD per $1 payout',[row]),interpretation:'Quoted YES buy price relative to payout. No probability calibration.'}:missing();
}

export function derivativeBatch(rows){
  if(!Array.isArray(rows)||rows.length>500)throw Error('Derivative batch limit');
  return rows.map(row=>{
    const normalized=evidence(row);
    if(normalized.source==='synthetic'||normalized.digest!==row.digest||normalized.receiptDigest!==row.receiptDigest)throw Error('Derivative evidence rejected');
    return normalized;
  });
}

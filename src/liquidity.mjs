import {boundedJSON,publicKey,atomic} from './provider.mjs';
export async function quoteLadder({inputMint,outputMint,amounts,apiKey,authorized=false,fetchImpl=fetch,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
  if(authorized!==true||typeof apiKey!=='string'||!apiKey||!publicKey(inputMint)||!publicKey(outputMint)||inputMint===outputMint||!Array.isArray(amounts)||amounts.length<1||amounts.length>5||amounts.some(a=>!atomic(a))||new Set(amounts).size!==amounts.length)throw Error('invalid or unauthorized quote request');
  const sorted=[...amounts].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1),quotes=[];
  for(const amount of sorted){
    const started=clock();
    try{
      const url=new URL('https://api.jup.ag/swap/v2/order');
      url.search=new URLSearchParams({inputMint,outputMint,amount,swapMode:'ExactIn'}).toString();
      const r=await fetchImpl(url,{headers:{'x-api-key':apiKey,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
      const q=await boundedJSON(r);
      if(q.transaction!=null||q.taker!=null||q.error||q.errorCode!=null||q.inputMint!==inputMint||q.outputMint!==outputMint||q.inAmount!==amount||q.swapMode!=='ExactIn'||!atomic(q.outAmount)||!Array.isArray(q.routePlan)||q.routePlan.length===0||q.routePlan.length>100)throw Error('invalid quote');
      quotes.push({state:'quoted',amount,outAmount:q.outAmount,minimumOut:atomic(q.otherAmountThreshold)&&BigInt(q.otherAmountThreshold)<=BigInt(q.outAmount)?q.otherAmountThreshold:null,providerPriceImpactPct:typeof q.priceImpactPct==='string'&&/^-?\d+(\.\d+)?$/.test(q.priceImpactPct)?q.priceImpactPct:null,router:typeof q.router==='string'?q.router.slice(0,80):null,venues:q.routePlan.map(x=>typeof x?.swapInfo?.label==='string'?x.swapInfo.label.slice(0,80):'unknown'),requestedAt:new Date(started).toISOString(),observedAt:new Date(clock()).toISOString(),providerExpiry:typeof q.expireAt==='string'&&Number.isFinite(Date.parse(q.expireAt))?new Date(q.expireAt).toISOString():null});
    }catch{quotes.push({state:'unavailable',amount,requestedAt:new Date(started).toISOString()});break;}
    if(quotes.length<sorted.length)await sleep(1500);
  }
  const attempted=new Set(quotes.map(q=>q.amount));for(const amount of sorted)if(!attempted.has(amount))quotes.push({state:'not-requested',amount});
  return {methodology:'quote-ladder-v0.1',inputMint,outputMint,units:'atomic token units',quotes,scope:'Independent point-in-time route quotes, not simultaneous depth, guaranteed execution or a maximum exit capacity. No transaction built or signed.'};
}

import {atomic,evidence,DERIVATIVES_SCOPE} from './derivatives.mjs';

export const driftMarkets=new Map([['0','SOL'],['1','BTC'],['2','ETH']]);
const positive=raw=>typeof raw==='string'&&/^[1-9]\d{0,19}$/.test(raw);
const size=raw=>typeof raw==='string'&&/^(0|[1-9]\d{0,19})$/.test(raw);

export function driftOrderbook(book,{market,receivedAt,depthBandBps=100}){
  const asset=driftMarkets.get(market);
  if(!asset||book?.marketName!==asset+'-PERP'||book.marketType!=='perp'||book.marketIndex!==Number(market)||
     !Number.isSafeInteger(book.slot)||book.slot<1||!Number.isSafeInteger(book.ts)||
     !Number.isSafeInteger(receivedAt)||book.ts>receivedAt||receivedAt-book.ts>60000||
     !Number.isInteger(depthBandBps)||depthBandBps<1||depthBandBps>500)throw Error('Invalid or stale Drift book identity');

  const read=(levels,descending)=>{
    if(!Array.isArray(levels)||levels.length>100)throw Error('Invalid Drift book levels');
    let previous=null;
    const resting=[];
    for(const level of levels){
      if(!positive(level?.price)||!positive(level.size)||!level.sources||Array.isArray(level.sources)||
         Object.keys(level.sources).length===0||
         Object.entries(level.sources).some(([key,value])=>!['dlob','vamm','indicative'].includes(key)||!size(value)))
        throw Error('Invalid Drift book level');
      const price=BigInt(level.price);
      if(previous!==null&&(descending?price>=previous:price<=previous))throw Error('Invalid Drift book order');
      previous=price;
      if(Object.values(level.sources).reduce((total,n)=>total+BigInt(n),0n)!==BigInt(level.size))
        throw Error('Drift book source sizes disagree');
      const firm=BigInt(level.sources.dlob??'0');
      if(firm>0n)resting.push({price,firm});
    }
    return resting;
  };
  const bids=read(book.bids,true),asks=read(book.asks,false);
  if(!bids.length||!asks.length)return null;
  if(bids[0].price>=asks[0].price)throw Error('Crossed Drift resting book');
  // Compare against twice the resting midpoint to preserve half-tick precision.
  const midpoint=bids[0].price+asks[0].price;
  const band=BigInt(depthBandBps);
  const inBand=({price})=>{
    const difference=2n*price-midpoint;
    return (difference<0n?-difference:difference)*10000n<=band*midpoint;
  };
  // A truncated return cannot establish the entire requested band on either side.
  if(inBand(bids.at(-1))||inBand(asks.at(-1)))return null;
  const notional=levels=>levels.filter(inBand).reduce((n,{price,firm})=>n+price*firm,0n);
  const bid=notional(bids),ask=notional(asks);
  if(bid===0n||ask===0n)return null;
  const metrics={bidDepth:atomic(String(bid),15,'USD'),askDepth:atomic(String(ask),15,'USD')};
  // Accept the provider mark only within the eligible resting spread.
  if(positive(book.markPrice)&&BigInt(book.markPrice)>=bids[0].price&&BigInt(book.markPrice)<=asks[0].price)
    metrics.mark=atomic(book.markPrice,6,'USD/base');
  return evidence({scope:DERIVATIVES_SCOPE,source:'drift',kind:'perpetual',market,asset,
    record:'dlob:'+book.slot+':'+depthBandBps,reference:'velocity-dlob:'+book.slot,
    observedAt:new Date(book.ts).toISOString(),knownAt:new Date(receivedAt).toISOString(),
    finality:'unverified',slot:book.slot,outcome:null,depthBandBps,
    metrics});
}

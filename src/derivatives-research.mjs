import {dislocationReport} from './dislocation.mjs';
import {DERIVATIVES_SCOPE,atomic,evidence,visibleEvidence,qualifiedDerivativeMetric,funding,basis,openInterestChange,liquidations,depth,implied} from './derivatives.mjs';
import {DEMO_CUTOFF} from './demo.mjs';

const at=offset=>new Date(Date.parse(DEMO_CUTOFF)-offset).toISOString();
function fixture(kind,market,asset,record,offset,metrics,depthBandBps=null,outcome=null){
  return evidence({scope:DERIVATIVES_SCOPE,source:'synthetic',kind,market,asset,record,
    observedAt:at(offset),knownAt:at(offset),reference:'synthetic-fixture',finality:'finalized',slot:null,
    metrics,depthBandBps,outcome});
}
export function syntheticDerivatives(){
  const usd=(value,unit='USD')=>atomic(String(value),0,unit);
  return [
    fixture('perpetual','fixture-perp','FIXTURE','old',120000,{openInterest:usd(1000,'base'),liquidation:usd(200),funding:atomic('12',2,'quote/base'),indexTwap:usd(100,'quote/base'),mark:usd(105,'USD/base'),spot:usd(100,'USD/base'),bidDepth:usd(4200),askDepth:usd(3400)},100),
    fixture('perpetual','fixture-perp','FIXTURE','new',30000,{funding:atomic('18',2,'quote/base'),
      indexTwap:usd(100,'quote/base'),mark:usd(102,'USD/base'),spot:usd(100,'USD/base'),
      openInterest:usd(1200,'base'),bidDepth:usd(2500),askDepth:usd(2000),volume:usd(30000)},100),
    fixture('perpetual','fixture-peer','FIXTURE','peer',30000,{bidDepth:usd(1000),askDepth:usd(1500),mark:usd(101,'USD/base')},100),
    fixture('prediction','fixture-prediction','FIXTURE-EVENT','quote',60000,
      {buyYes:atomic('625000',6,'USD/contract'),sellYes:atomic('585000',6,'USD/contract')}),
    fixture('prediction','fixture-prediction','FIXTURE-EVENT','resolve',1000,{},
      null,{result:'yes',resolvedAt:at(2000),reference:'fixture-proof'}),
    fixture('prediction','fixture-prediction','FIXTURE-EVENT','first-quote',100000,{buyYes:atomic('520000',6,'USD/contract')})
  ];
}
export function derivativeReport(rows,options,{demo=false,staleMs=86400000}={}){
  const visible=visibleEvidence(rows,{...options,oldest:Math.max(0,Date.parse(options.asOf)-7*86400000)})
    .filter(r=>(r.source==='synthetic')===demo&&(!options.market||r.market===options.market));
  const qualified=visible.map(row=>({...row,metrics:Object.fromEntries(
    Object.entries(row.metrics).filter(([key])=>qualifiedDerivativeMetric(row,key)))}));
  const groups=new Map();
  for(const row of qualified){
    const key=row.source+':'+row.market;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const markets=[];
  const byDigest=new Map(visible.map(row=>[row.digest,row]));
  for(const history of groups.values()){
    const latest=history.at(-1);
    const fresh=Date.parse(options.asOf)-Date.parse(latest.observedAt)<=staleMs;
    const origin=latest.finality==='finalized'?'observed':'unverified';
    const oi=history.filter(r=>r.metrics.openInterest);
    const candidates=qualified.filter(r=>r.kind===latest.kind&&r.market!==latest.market&&r.asset===latest.asset&&r.metrics.bidDepth&&r.metrics.askDepth);
    // Current quotes use the latest snapshot. A closed market retains history separately.
    const spots=qualified.filter(r=>r.asset===latest.asset&&r.metrics.spot&&r.observedAt<=latest.observedAt);
    const measurements=latest.kind==='perpetual'?{
      funding:funding(latest),basis:basis(latest,spots.at(-1)),openInterestChange:latest.source==='velocity-onchain'?{state:'unavailable',value:null}:openInterestChange(oi.at(-2),oi.at(-1)),
      liquidations:liquidations(history),
      depth:depth(latest,candidates.at(-1))
    }:{impliedYes:implied(latest),lastQuotedYes:implied(history.findLast(r=>r.metrics.buyYes))};
    for(const result of Object.values(measurements)){
      if(result.state==='calculated'){
        const inputs=result.sources.map(digest=>byDigest.get(digest));
        const current=inputs.every(row=>Date.parse(options.asOf)-Date.parse(row.observedAt)<=staleMs);
        result.inputState=current?(inputs.every(row=>row.finality==='finalized')?'observed':'unverified'):'stale';
        if(!current&&result.coverage===undefined)result.state='stale';
      }
    }
    markets.push({market:latest.market,source:latest.source,kind:latest.kind,asset:latest.asset,
      state:fresh?origin:'stale',metrics:latest.metrics,observedAt:latest.observedAt,knownAt:latest.knownAt,
      reference:latest.reference,...(latest.fundingAt?{fundingAt:latest.fundingAt}:{}),record:latest.record,slot:latest.slot,finality:latest.finality,
      digest:latest.digest,receiptDigest:latest.receiptDigest,outcome:latest.outcome,measurements});
  }
  return {datasetMode:demo?'synthetic-demo':'observed',methodology:'derivatives-research-v1',asOf:options.asOf,
    knowledgeAsOf:options.knowledgeAsOf,state:markets.length?'available':'unavailable',markets,
    dislocation:dislocationReport(visible,options,{demo,staleMs})};
}

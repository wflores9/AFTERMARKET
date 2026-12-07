import {qualifiedDerivativeMetric as supports,visibleEvidence} from './derivatives.mjs';
import {fingerprint} from './intelligence.mjs';

const SCALE=10n**18n;
const ALIGN_MS=60000;
const HOUR=3600000;
const raw=m=>BigInt(m.value)*10n**BigInt(18-m.scale);
const time=r=>Date.parse(r.observedAt);
const id=r=>r.receiptDigest;
const order=(a,b)=>time(a)-time(b)||id(a).localeCompare(id(b));
const channel=r=>JSON.stringify([r.scope,r.source,r.kind,r.market,r.asset,r.kind==='prediction'?r.reference:null]);
const positive=(r,key)=>supports(r,key)&&raw(r.metrics[key])>0n;

export const methods={
  funding:['Funding Intelligence','Signed funding divided by positive oracle TWAP. Change uses the last two eligible records. Same-sign persistence stops at zero, a reversal or a gap over two hours. Elapsed time is the span of sampled records. No cadence or annualization is inferred.'],
  basis:['Basis Monitor','Mark minus spot divided by spot, in basis points. Use the latest eligible same-asset USD spot at or before the mark within 60 seconds. Peer divergence compares aligned USD perpetual marks against the peer mark. No TWAP substitutions.'],
  liquidations:['Liquidation Intelligence','Share of sampled finalized USD liquidation notional in the largest UTC hour. Duplicate events count once. Missing intervals and unverified events do not establish zero activity.'],
  probability:['Probability Intelligence','Change between consecutive YES buy quotes for the same contract, expressed in cents per dollar of payout. Historical quotes do not imply current availability or calibrated probability. Settlement remains provider-reported and unverified.'],
  depth:['Market Depth','Percentage change of bid-plus-ask USD depth at the same band for the last two observations. Negative change is deterioration. OI change uses consecutive samples from the same market, in base units.'],
  stress:['Stress Lab','Historical stress is the largest sampled absolute basis during the visible window. Sensitivity holds mark fixed and shocks the last aligned spot by −5%, +5% and +10%. These are hypothetical basis values and carry no forecast or execution assumptions.']
};

function decimal(n,d=1n,places=8){
  const negative=(n<0n)!==(d<0n);
  const a=n<0n?-n:n,b=d<0n?-d:d,m=10n**BigInt(places);
  const rounded=(a*m*2n+b)/(2n*b);
  const whole=rounded/m,fraction=(rounded%m).toString().padStart(places,'0').replace(/0+$/,'');
  return (negative&&rounded?'-':'')+whole+(fraction?'.'+fraction:'');
}
const missing=reason=>({state:'unavailable',value:null,reason,sources:[]});
function calculation(n,d,unit,rows,asOf,staleMs,contemporaneous,places){
  if(!d)return missing('A positive reference is required.');
  const anchor=rows.at(-1);
  return {state:(contemporaneous?rows.some(r=>asOf-time(r)>staleMs):asOf-time(anchor)>staleMs)?'stale':'calculated',
    verification:rows.every(r=>r.finality==='finalized')?'observed':'unverified',
    value:decimal(n,d,places),unit,at:anchor.observedAt,sources:[...new Set(rows.map(id))]};
}
function unique(rows){
  const events=new Map();
  for(const row of rows){
    const key=channel(row)+':'+row.record;
    const old=events.get(key);
    if(old&&old.digest!==row.digest)throw Error('Dislocation evidence conflict');
    if(!old||row.knownAt<old.knownAt)events.set(key,row);
  }
  return [...events.values()].sort(order);
}
function samples(history,eligible){
  const buckets=new Map();
  for(const row of history.filter(eligible)){
    if(!buckets.has(row.observedAt))buckets.set(row.observedAt,[]);
    buckets.get(row.observedAt).push(row);
  }
  // Ambiguous timestamps are barriers and retain their receipt evidence.
  return [...buckets.values()].map(rows=>rows.length===1?rows[0]:{ambiguous:rows});
}

export function dislocationReport(rows,{asOf,knowledgeAsOf,market=null},{demo,staleMs}){
  const end=Date.parse(asOf);
  if(typeof demo!=='boolean'||!Number.isSafeInteger(staleMs)||staleMs<0)throw Error('Invalid dislocation policy');
  const eligible=unique(visibleEvidence(rows,{asOf,knowledgeAsOf,oldest:Math.max(0,end-7*24*HOUR)})
    .filter(r=>(r.source==='synthetic')===demo));
  const groups=new Map();
  for(const row of eligible){
    const key=channel(row);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const evidence=new Map();
  const calc=(n,d,unit,inputs,contemporaneous=false,places)=>{
    for(const row of inputs)evidence.set(id(row),row);
    return calculation(n,d,unit,inputs,end,staleMs,contemporaneous,places);
  };
  const ambiguity=series=>series.flatMap(r=>r.ambiguous??[]).map(r=>{evidence.set(id(r),r);return id(r);});
  const latestPair=series=>{
    const pair=series.slice(-2);
    return pair.length===2&&pair.every(r=>!r.ambiguous)?pair:null;
  };
  const spotSeries=new Map();
  const peerSeries=new Map();
  for(const history of groups.values()){
    const asset=history[0].asset;
    if(!spotSeries.has(asset))spotSeries.set(asset,[]);
    spotSeries.get(asset).push(...samples(history,r=>positive(r,'spot')));
    if(history[0].kind==='perpetual')peerSeries.set(channel(history[0]),samples(history,r=>positive(r,'mark')));
  }
  function comparable(series,anchor){
    const candidates=series.filter(r=>{
      const t=time(r.ambiguous?.[0]??r);
      return t<=time(anchor)&&time(anchor)-t<=ALIGN_MS;
    }).sort((a,b)=>order(a.ambiguous?.[0]??a,b.ambiguous?.[0]??b));
    const last=candidates.at(-1);
    if(!last||last.ambiguous||candidates.filter(r=>time(r.ambiguous?.[0]??r)===time(last)).length!==1)return null;
    return last;
  }
  const results=[];
  for(const history of groups.values()){
    const first=history[0];
    if(first.source==='jupiter-spot'||market&&first.market!==market)continue;
    const {market:name,source,kind,asset}=first;
    const report={market:name,source,kind,asset,views:{}};
    const views=report.views;
    const baseline=missing('No compatible observations at these cutoffs.');
    if(kind==='perpetual'){
      const funds=samples(history,r=>supports(r,'funding')&&positive(r,'indexTwap'));
      const latest=funds.at(-1);
      const rate=r=>raw(r.metrics.funding);
      const oracle=r=>raw(r.metrics.indexTwap);
      const fundingSeries=funds.filter(r=>!r.ambiguous).map(r=>calc(rate(r),oracle(r),'fraction per funding record',[r]));
      const pair=latestPair(funds);
      const fundingChange=pair?calc(rate(pair[1])*oracle(pair[0])-rate(pair[0])*oracle(pair[1]),oracle(pair[0])*oracle(pair[1]),'fraction per funding record',pair):baseline;
      const run=[];
      if(latest&&!latest.ambiguous&&rate(latest)!==0n){
        for(const row of [...funds].reverse()){
          if(row.ambiguous||rate(row)===0n||(rate(row)>0n)!==(rate(latest)>0n)||
            run.length&&time(run.at(-1))-time(row)>2*HOUR)break;
          run.push(row);
        }
      }
      run.reverse();
      const direction=latest&&!latest.ambiguous?rate(latest)>0n?'positive':rate(latest)<0n?'negative':'flat':'unavailable';
      views.funding={series:fundingSeries,excluded:ambiguity(funds),metrics:{latest:latest&&!latest.ambiguous?fundingSeries.at(-1):baseline,
        change:fundingChange,persistence:run.length?calc(BigInt(time(latest)-time(run[0])),1000n,'seconds',run):baseline},
        note:direction+' funding direction · '+run.length+' consecutive same-sign samples'};
      if(source==='velocity-onchain'){
        const row=history.at(-1);
        const fundingAmount=calc(rate(row),SCALE,'quote / base',[row],false,9);
        fundingAmount.at=row.fundingAt;
        if(end-Date.parse(row.fundingAt)>Math.min(staleMs,2*HOUR))fundingAmount.state='stale';
        views.funding.metrics.protocolFunding=fundingAmount;
        const byFundingTime=new Map();
        for(const sample of history){
          if(!sample.fundingAt||!supports(sample,'funding'))continue;
          const prior=byFundingTime.get(sample.fundingAt);
          // A repeated account read is one funding update. Conflicting readings block change.
          if(prior?.ambiguous)continue;
          byFundingTime.set(sample.fundingAt,prior&&rate(prior)!==rate(sample)?{ambiguous:[prior,sample]}:sample);
        }
        const priorUpdate=latestPair([...byFundingTime].sort(([left],[right])=>left.localeCompare(right)).map(([,sample])=>sample));
        const change=priorUpdate&&priorUpdate.at(-1).fundingAt===row.fundingAt?
          {...calc(rate(priorUpdate.at(-1))-rate(priorUpdate[0]),SCALE,'quote / base',priorUpdate,false,9),at:row.fundingAt}:
          missing('Two distinct, unambiguous protocol funding updates are required.');
        if(change.value!==null&&fundingAmount.state==='stale')change.state='stale';
        views.funding.metrics.protocolFundingChange=change;
        views.funding.note='Raw protocol funding and change use quote per base. Normalized funding requires an aligned oracle observation.';
      }
      const marks=peerSeries.get(channel(first));
      const aligned=[];
      for(const mark of marks.filter(r=>!r.ambiguous)){
        const spot=comparable(spotSeries.get(asset),mark);
        if(spot)aligned.push({spot,mark,n:raw(mark.metrics.mark)-raw(spot.metrics.spot),d:raw(spot.metrics.spot)});
      }
      const basisSeries=aligned.map(p=>calc(p.n*10000n,p.d,'bps',[p.spot,p.mark],true));
      const last=aligned.at(-1);
      const anchor=marks.at(-1);
      const peers=[];
      if(anchor&&!anchor.ambiguous){
        for(const other of peerSeries.values()){
          const peer=comparable(other,anchor);
          if(peer&&peer.asset===asset&&channel(peer)!==channel(anchor)){
            const m=raw(anchor.metrics.mark),p=raw(peer.metrics.mark);
            peers.push({peer:peer.source+' / '+peer.market,...calc((m-p)*10000n,p,'bps',[peer,anchor],true)});
          }
        }
      }
      views.basis={series:basisSeries,excluded:ambiguity(marks),metrics:{latest:last?.mark===anchor&&last?basisSeries.at(-1):baseline},comparisons:peers,
        ...(anchor?.reference?.startsWith('velocity-dlob:')?{note:'Provider-reported DLOB mark; USD spot uses a reviewed asset mapping.'}:{})};
      const events=history.filter(r=>r.finality==='finalized'&&supports(r,'liquidation'));
      const hours=new Map();
      for(const row of events){
        const hour=Math.floor(time(row)/HOUR);
        if(!hours.has(hour))hours.set(hour,[]);
        hours.get(hour).push(row);
      }
      const sum=list=>list.reduce((n,r)=>n+raw(r.metrics.liquidation),0n);
      const buckets=[...hours.values()];
      const total=sum(events);
      const largest=buckets.reduce((max,list)=>sum(list)>max?sum(list):max,0n);
      views.liquidations={series:buckets.map(list=>calc(sum(list),SCALE,'USD',list)),
        metrics:{sampleNotional:events.length?calc(total,SCALE,'USD',events):baseline,
          largestHourShare:total>0n?calc(largest*100n,total,'%',events):baseline},note:events.length+' finalized events across '+buckets.length+' sampled UTC hours. Unobserved hours are unavailable.'};
      const depths=samples(history,r=>r.depthBandBps!==null&&supports(r,'bidDepth')&&supports(r,'askDepth'));
      const amount=r=>raw(r.metrics.bidDepth)+raw(r.metrics.askDepth);
      const depthPair=latestPair(depths);
      const oiSeries=samples(history,r=>supports(r,'openInterest'));
      const oi=latestPair(oiSeries);
      const band=depths.at(-1)?.depthBandBps;
      views.depth={excluded:[...ambiguity(depths),...ambiguity(oiSeries)],series:depths.filter(r=>r.depthBandBps===band&&!r.ambiguous).map(r=>({...calc(amount(r),SCALE,'USD',[r]),bandBps:r.depthBandBps})),
        metrics:{depthChange:depthPair&&depthPair[0].depthBandBps===depthPair[1].depthBandBps&&amount(depthPair[0])>0n?
          calc((amount(depthPair[1])-amount(depthPair[0]))*100n,amount(depthPair[0]),'%',depthPair):baseline,
          openInterestChange:oi?calc(raw(oi[1].metrics.openInterest)-raw(oi[0].metrics.openInterest),SCALE,'base',oi):baseline}};
      if(source==='velocity-onchain'){
        const row=history.at(-1);
        const interest=raw(row.metrics.openInterest);
        views.depth.metrics.openInterest=calc(interest,SCALE,asset,[row],false,9);
        views.depth.series=oiSeries.filter(sample=>!sample.ambiguous).map(sample=>
          calc(raw(sample.metrics.openInterest),SCALE,asset,[sample],false,9));
        if(oi)views.depth.metrics.openInterestChange=calc(
          raw(oi[1].metrics.openInterest)-raw(oi[0].metrics.openInterest),SCALE,asset,oi,false,9);
        if(supports(row,'lastFill')){
          const price=raw(row.metrics.lastFill);
          views.depth.metrics.lastFill=calc(price,SCALE,'quote / '+asset,[row],false,6);
          views.depth.metrics.lastFillNotional=calc(price*interest,SCALE*SCALE,'quote units', [row],false,15);
        }
        views.depth.note='Last fill is the account field at the observed slot. Fill time and resting depth are unavailable.';
      }
      const abs=n=>n<0n?-n:n;
      const extreme=aligned.reduce((max,p)=>!max||abs(p.n)*max.d>abs(max.n)*p.d?p:max,null);
      views.stress={series:[],metrics:{historicalExtreme:extreme?calc(extreme.n*10000n,extreme.d,'bps',[extreme.spot,extreme.mark]):baseline},
        scenarios:last&&last.mark===anchor?[-5,5,10].map(shock=>{
          const shocked=last.d*BigInt(100+shock);
          return {shock,assumption:'Spot shock (%), mark held fixed',...calc((raw(last.mark.metrics.mark)*100n-shocked)*10000n,shocked,'bps',[last.spot,last.mark],true)};
        }):[]};
    }else{
      const quotes=samples(history,r=>supports(r,'buyYes'));
      const pair=latestPair(quotes);
      const quote=r=>raw(r.metrics.buyYes);
      views.probability={excluded:ambiguity(quotes),series:quotes.filter(r=>!r.ambiguous).map(r=>calc(quote(r),SCALE,'USD per $1 payout',[r])),
        metrics:{quoteChange:pair?calc((quote(pair[1])-quote(pair[0]))*100n,SCALE,'¢ per $1 payout',pair):baseline}};
      const outcome=history.findLast(r=>r.outcome);
      if(outcome){
        evidence.set(id(outcome),outcome);
        views.probability.outcome={...outcome.outcome,source:id(outcome)};
      }
    }
    results.push(report);
  }
  const body={version:'market-dislocation-v1',asOf,knowledgeAsOf,market,datasetMode:demo?'synthetic-demo':'observed',
    alignmentMs:ALIGN_MS,staleMs,methods,markets:results,evidence:[...evidence.values()].sort(order)};
  return {...body,fingerprint:fingerprint(body)};
}

'use strict';
const preferences={
 get(key){try{return localStorage.getItem('aftermarket:'+key);}catch{return null;}},
 set(key,value){try{localStorage.setItem('aftermarket:'+key,value);}catch{}}
};
if(document.body.classList.contains('marketing-page')){
 const button=document.getElementById('marketing-theme');
 const update=theme=>{
  document.documentElement.dataset.theme=theme;
  button.textContent=theme==='light'?'◐':'☼';
  button.setAttribute('aria-label',theme==='light'?'Switch to dark mode':'Switch to light mode');
 };
 update(preferences.get('theme')==='light'?'light':'dark');
 button.addEventListener('click',()=>{
  const theme=document.documentElement.dataset.theme==='light'?'dark':'light';
  update(theme);preferences.set('theme',theme);
 });
}else{
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const percent=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1})+'%':'—';
let result=null,request=0,demo=null,researchToken=null,researchAvailable=false,accessRevision=0;
const researchFetch=path=>fetch(path,{redirect:'error',cache:'no-store',
  headers:researchToken?{Authorization:'Bearer '+researchToken}:{}});
const expirations=new Map();
function expireView(key, until, clear){
  clearTimeout(expirations.get(key));
  expirations.delete(key);
  if(!until)return;
  const deadline=Date.parse(until);
  if(!Number.isFinite(deadline)){clear();return;}
  const check=()=>{
    const left=deadline-Date.now();
    if(left<=0){expirations.delete(key);clear();return;}
    expirations.set(key,setTimeout(check,Math.min(left,2147483647)));
  };
  check();
}
function clearPrivateViews(){
  clearWalletConnection();
  accessRevision++;
  request++;
  expireView('atlas');
  result=null;
  $('dataset-summary').hidden=true;
  $('dataset-summary').replaceChildren();
  $('age-profile').replaceChildren();
  $('evidence').replaceChildren();
  $('status').textContent='Research view cleared.';
  $('scope').textContent='Discovered pools only';
  intelReport=null;
  $('intel-download').hidden=true;
  render();
  for(const id of ['intel-result','studio-result','autopsy-result','derivative-result']){
    expireView(id);
    $(id).replaceChildren();
  }
}
$('research-access').addEventListener('submit',event=>{
  event.preventDefault();
  clearPrivateViews();
  researchToken=$('research-token').value;
  $('research-token').value='';
  $('research-lock').hidden=false;
  $('research-access').hidden=true;
  $('sign-in').hidden=true;
  $('account-status').textContent='Private research unlocked';
  load();
});
$('research-lock').addEventListener('click',()=>{
  researchToken=null;
  $('research-lock').hidden=true;
  clearPrivateViews();
  accountStatus();
  load();
});
window.addEventListener('pagehide',()=>{
  researchToken=null;
  $('research-lock').hidden=true;
  $('research-access').hidden=!researchAvailable;
  clearPrivateViews();
});
const measureNames={medianRetentionPct:'Liquidity retained',observedActivePct:'Observed activity',activityCoveragePct:'Activity coverage',retentionCoveragePct:'Retention coverage'};
function coverage(c,m){return m==='medianRetentionPct'||m==='retentionCoveragePct'?c.retentionCoveragePct:c.activityCoveragePct;}
function inspect(group,c){
  const m=$('measure').value,e=$('evidence');
  e.replaceChildren(el('p','03 / EVIDENCE DESK','eyebrow'),el('h2',measureNames[m]+' / D'+c.day),el('p',group.key.join(' / ')),el('p','Value: '+percent(c[m])+' · Coverage: '+percent(coverage(c,m))),el('p','Discovered pools: '+c.total+' · Mature: '+c.mature+' · Not mature: '+c.notMature),el('p','Observed active: '+c.active+' · Inactive: '+c.inactive+' · Unknown activity: '+c.unknown),el('small','Cutoff: '+result.asOf+' · '+result.methodology+' · Descriptive pool observations, not investment advice.'));
  renderAgeProfile(group,m,c.day);
}
function render(){
  const tbody=$('matrix').tBodies[0];tbody.replaceChildren();$('matches').replaceChildren();
  if(!result){$('matrix-count').textContent='';return;}
  const m=$('measure').value;
  const filter=$('cohort-filter').value.trim().toLowerCase();
  const groups=result.groups.filter(g=>g.key.map(v=>v??'unknown').join(' ').toLowerCase().includes(filter));
  $('matrix-count').textContent=groups.length+' of '+result.groups.length+' cohorts';
  for(const g of groups){
    const tr=el('tr');tr.append(el('td',g.key.map(x=>x??'Unknown venue').join(' / ')));
    for(const c of g.cells){
      const td=el('td'),b=el('button');b.type='button';const state=c.mature===0?'immature':c[m]===null?'missing':'measured';
      td.dataset.state=state;b.append(el('span',state==='immature'?'○':percent(c[m]),'value'),el('span',state==='immature'?'Not mature':percent(coverage(c,m))+' coverage · n='+c.mature,'cell-meta'));
      b.setAttribute('aria-label',g.key.join(' / ')+' Day '+c.day+' '+state+' '+percent(c[m]));b.addEventListener('click',()=>inspect(g,c));td.append(b);tr.append(td);
    }tbody.append(tr);
  }
  if(!groups.length){const tr=el('tr'),td=el('td','No cohorts match the current dataset and filter.');td.colSpan=6;tr.append(td);tbody.append(tr);}
  for(const match of result.matches){
    const a=el('article');a.append(el('strong',match.pool),el('p','Venue: '+(match.dex??'Unknown')+' · quote: '+match.quoteMint));
    a.append(el('p',match.ages.map(c=>'D'+c.horizonDays+' '+(c.mature?percent(c.retention):'not mature')).join(' | ')));$('matches').append(a);
  }
  if(result.searchMint&&!result.matches.length)$('matches').append(el('p','No matching pools in the observed dataset at this cutoff.'));
}
async function load(){
  expireView('atlas');
  const id=++request;result=null;$('dataset-summary').hidden=true;$('dataset-summary').replaceChildren();$('age-profile').replaceChildren();render();$('evidence').replaceChildren(el('h2','Inspect a measurement'),el('p','Select a matrix cell after loading a dataset.'));
  $('status').textContent='Loading research dataset…';$('scope').textContent='Discovered pools only';
  try{
    const query=new URLSearchParams();if($('cutoff').value)query.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());if($('mint').value.trim())query.set('mint',$('mint').value.trim());
    const response=await researchFetch('/api/atlas?'+query);const data=await response.json();if(id!==request)return;
    if(!response.ok){$('status').textContent=data.error??'Dataset unavailable.';return;}
    result=data;renderDatasetSummary(data);demo=data.datasetMode==='synthetic-demo'?data:null;$('demo-notice').hidden=!demo;$('edition-stamp').textContent=demo?'SYNTHETIC DEMO':'RESEARCH PREVIEW';$('scope').textContent=data.scope;$('status').textContent=data.poolCount+' observed pools · '+data.observationCount+' observations · As of '+data.asOf;render();
    expireView('atlas',data.validUntil,()=>{
      result=null;$('dataset-summary').hidden=true;$('dataset-summary').replaceChildren();$('age-profile').replaceChildren();$('evidence').replaceChildren();
      $('status').textContent='Research retention window expired.';render();
    });
  }catch{if(id===request)$('status').textContent='Research service unavailable.';}
}
$('controls').addEventListener('submit',e=>{e.preventDefault();load();});
$('measure').addEventListener('change',()=>{$('evidence').replaceChildren(el('h2','Inspect a measurement'),el('p','Select a matrix cell.'));$('age-profile').replaceChildren();render();});
$('cohort-filter').addEventListener('input',()=>{render();});
load();

async function accountStatus(){
  try{const r=await fetch('/api/account');if(!r.ok)throw Error();const a=await r.json();
    $('account-status').textContent=a.ownerAccess?'Owner authenticated · Private research':
      a.signedIn?'Signed in · '+a.plan+' · Free beta':'Guest researcher · Free beta';
    researchAvailable=a.privateResearch===true;
    $('research-access').hidden=!researchAvailable||!!researchToken;
    if(researchToken)$('account-status').textContent='Private research unlocked';
    $('wallet-research').hidden=a.walletRead!==true;
    if(a.walletRead!==true)clearWalletConnection();
    $('sign-in').hidden=!!researchToken||a.signedIn||a.accountAvailable===false;$('sign-out').hidden=!a.signedIn||a.accountAvailable===false;
  }catch{$('account-status').textContent='Membership service unavailable';}
}
$('sign-in').addEventListener('submit',async e=>{
  e.preventDefault();const invitation=$('invitation').value;$('invitation').value='';
  try{const r=await fetch('/api/account/sign-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invitation})});if(!r.ok){$('account-status').textContent='Invitation unavailable or expired';return;}await accountStatus();load();}
  catch{$('account-status').textContent='Sign-in unavailable';}
});
$('sign-out').addEventListener('click',async()=>{try{researchToken=null;$('research-lock').hidden=true;clearPrivateViews();const r=await fetch('/api/account/sign-out',{method:'POST'});if(!r.ok)throw Error();await accountStatus();load();}catch{$('account-status').textContent='Sign-out unavailable';}});
accountStatus();

function researchState(node,state,title,message){
 const box=el('div',undefined,'research-state');
 box.dataset.state=state;
 box.append(el('strong',title));
 if(message)box.append(el('p',message));
 node.replaceChildren(box);
}
function researchForm(form,output,path,params,show){
  let seq=0;
  $(form).addEventListener('submit',async e=>{
    e.preventDefault();expireView(output);const id=++seq,revision=accessRevision,out=$(output);researchState(out,'loading','Loading research…');
    try{
      const q=new URLSearchParams(params());if(!q.has('asOf')&&$('cutoff').value)q.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());
      const r=await researchFetch(path+'?'+q);const data=await r.json();if(id===seq&&revision===accessRevision){if(r.ok){show(out,data);expireView(output,data.validUntil,()=>{researchState(out,'empty','Research retention window expired.');});}else researchState(out,'error',data.error??'Research unavailable');}
    }catch{if(id===seq&&revision===accessRevision)researchState(out,'error','Research service unavailable');}
  });
}
researchForm('autopsy-form','autopsy-result','/api/autopsy',()=>({pool:$('autopsy-pool').value.trim()}),renderAutopsy);
researchForm('studio-form','studio-result','/api/studio',()=>{const p={days:$('studio-days').value};if($('studio-venue').value.trim())p.venue=$('studio-venue').value.trim();if($('studio-band').value)p.band=$('studio-band').value;if($('studio-quote').value.trim())p.quoteMint=$('studio-quote').value.trim();return p;},renderStudio);

const usd=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}):'—';
function metricGrid(items){const grid=el('div',undefined,'research-metrics');for(const [name,value] of items){const item=el('div',undefined,'research-metric');item.append(el('small',name),el('strong',value));grid.append(item);}return grid;}
function researchTable(head,rows){const wrap=el('div',undefined,'table-wrap'),table=el('table'),thead=el('thead'),tr=el('tr');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Scrollable research table · '+head.join(', '));for(const h of head){const th=el('th',h);th.scope='col';tr.append(th);}thead.append(tr);table.append(thead);const body=el('tbody');for(const row of rows){const r=el('tr');for(const v of row)r.append(el('td',v));body.append(r);}table.append(body);wrap.append(table);return wrap;}
function modeLabel(out,data){
 if(data.datasetMode==='synthetic-demo')out.append(el('p','SYNTHETIC DATA — demonstration only','demo-label'));
 if(data.datasetMode==='observed'&&data.competition==='coingecko-hackathon'){
  const link=el('a','Data provided by CoinGecko');
  link.href='https://www.coingecko.com/en/api';
  const credit=el('p',undefined,'provider-attribution');
  credit.append(link);out.append(credit);
 }
}
function renderAutopsy(out,d){
  out.replaceChildren();modeLabel(out,d);
  if(d.state!=='observed'){out.append(el('p','No pool observations at this cutoff.'));return;}
  out.append(metricGrid([['Peak observed reserves',usd(d.peakLiquidityUsd)],['Latest reserves',usd(d.latestLiquidityUsd)],['Maximum observed drawdown',percent(d.maxObservedDrawdownPct)],['Observations / gaps',d.observations+' / '+d.gaps]]));
  out.append(el('p',d.stale?'Latest observation is stale.':'Latest observation: '+d.latestAt),el('p',d.scope));
  const series=d.series??[],usable=series.filter(p=>typeof p.liquidityUsd==='number'&&Number.isFinite(p.liquidityUsd));
  if(usable.length){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 720 180');svg.setAttribute('role','img');svg.setAttribute('aria-label','Observed liquidity points; gaps are not interpolated');svg.classList.add('research-chart');
    const max=Math.max(1,...usable.map(p=>p.liquidityUsd)),start=Date.parse(series[0].at),span=Math.max(1,Date.parse(series.at(-1).at)-start);
    for(const p of usable){const c=document.createElementNS(ns,'circle');c.setAttribute('cx',String(20+680*(Date.parse(p.at)-start)/span));c.setAttribute('cy',String(160-140*p.liquidityUsd/max));c.setAttribute('r','4');const t=document.createElementNS(ns,'title');t.textContent=p.at+' / '+usd(p.liquidityUsd);c.append(t);svg.append(c);}out.append(svg);
    out.append(el('small','Observed samples only · vertical scale $0 to '+usd(max)+' · no interpolation across gaps.'));
  }
  out.append(el('h3','Observed events'),d.events.length?researchTable(['Event','From','To','Change'],d.events.map(e=>[e.type,e.from,e.to,percent(e.changePct)])):el('p','No threshold events detected in the available samples.'));
  out.append(el('h3','Observation history'),researchTable(['UTC','USD reserves','24h trades'],series.map(p=>[p.at,usd(p.liquidityUsd),p.trades24h??'—'])));
}
function renderStudio(out,d){
  out.replaceChildren();modeLabel(out,d);out.append(metricGrid([['Reference sample',d.universePools],['Selected pools',d.report.discoveredPools],['Age',d.report.horizonDays+' days'],['Cohorts',d.report.cohorts.length]]));
  out.append(el('p','Cutoff: '+d.parameters.asOf+' · '+d.scope));out.append(researchTable(['Cohort','Mature','Activity','Coverage','Median retention','Retention coverage'],d.report.cohorts.map(c=>[c.key.map(x=>x??'Unknown').join(' / '),c.mature,percent(c.observedActivePct),percent(c.activityCoveragePct),percent(c.medianRetentionPct),percent(c.retentionCoveragePct)])));
  for(const [name,value] of [['Dataset SHA-256',d.datasetSha256],['Report SHA-256',d.reportSha256]])out.append(el('p',name),el('code',value,'fingerprint'));
}
$('demo-example').addEventListener('click',()=>{if(!demo)return;$('autopsy-pool').value=demo.demoPool;$('mint').value=demo.demoMint;$('cutoff').value=demo.demoCutoff.slice(0,10);$('autopsy-form').requestSubmit();load();});
$('quote-file').addEventListener('change',async()=>{
  const out=$('quote-result');out.replaceChildren();const file=$('quote-file').files[0];if(!file)return;
  try{
    if(file.size>100000)throw Error();
    const d=JSON.parse(await file.text());if(d.methodology!=='quote-ladder-v0.1'||!Array.isArray(d.quotes)||d.quotes.length>5||d.quotes.some(q=>!q||!['quoted','unavailable','not-requested'].includes(q.state)||typeof q.amount!=='string'||!/^\d{1,20}$/.test(q.amount)||q.state==='quoted'&&(typeof q.outAmount!=='string'||!/^\d{1,20}$/.test(q.outAmount))))throw Error();
    out.append(el('p','LOCAL IMPORT — unverified operator report. Atomic units, not USD. No file uploaded.','demo-label'),el('p',String(d.inputMint)+' → '+String(d.outputMint)),researchTable(['Input units','Output units','State','Observed UTC'],d.quotes.map(q=>[q.amount,q.outAmount??'—',q.state,q.observedAt??'—'])));
  }catch{out.textContent='Invalid or unsupported quote report.';}
});

function renderDatasetSummary(data){
  const s=$('dataset-summary');s.replaceChildren(metricGrid([['Dataset',data.datasetMode==='synthetic-demo'?'Synthetic demo':'Observed'],['Discovered pools',data.poolCount],['Observations',data.observationCount],['Cohort groups',data.groups.length]]));
  if(data.datasetMode==='observed')modeLabel(s,data);
  s.hidden=false;
}
function renderAgeProfile(group,measure,selectedDay){
  const out=$('age-profile');out.replaceChildren();
  out.append(el('p','EVIDENCE / AGE PROFILE','eyebrow'),el('h3',measureNames[measure]),el('p',group.key.map(x=>x??'Unknown').join(' / ')));
  if(result?.datasetMode==='synthetic-demo')out.append(el('small','SYNTHETIC DATA — demonstration only','demo-label'));
  const cells=group.cells;const points=cells.filter(c=>c.mature>0&&typeof c[measure]==='number'&&Number.isFinite(c[measure]));
  if(points.length){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 720 200');svg.setAttribute('role','img');svg.setAttribute('aria-label',measureNames[measure]+' at observed pool ages; missing ages are not interpolated');svg.classList.add('research-chart');
    const max=Math.max(100,...points.map(c=>c[measure])),x=d=>44+(d-1)*640/29,y=v=>164-140*v/max;
    for(const fraction of [0,.25,.5,.75,1]){
      const l=document.createElementNS(ns,'line');l.setAttribute('x1','44');l.setAttribute('x2','684');l.setAttribute('y1',String(y(max*fraction)));l.setAttribute('y2',String(y(max*fraction)));l.classList.add('chart-grid');svg.append(l);
    }
    for(const c of cells){
      const label=document.createElementNS(ns,'text');label.setAttribute('x',String(x(c.day)));label.setAttribute('y','188');label.setAttribute('text-anchor','middle');label.textContent='D'+c.day;svg.append(label);
      if(!points.includes(c))continue;
      const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx',String(x(c.day)));circle.setAttribute('cy',String(y(c[measure])));circle.setAttribute('r',c.day===selectedDay?'7':'5');if(c.day===selectedDay)circle.classList.add('selected-point');const t=document.createElementNS(ns,'title');t.textContent='Day '+c.day+': '+percent(c[measure])+' · '+percent(coverage(c,measure))+' coverage';circle.append(t);svg.append(circle);
    }
    out.append(svg,el('small','Scale 0%–'+percent(max)+' · points only · horizontal axis is pool age.'));
  }
  out.append(researchTable(['Age','Measurement','Coverage','Mature pools'],cells.map(c=>['D'+c.day,c.mature===0?'Not mature':percent(c[measure]),percent(coverage(c,measure)),c.mature])));
}

let intelReport=null;
$('intel-form').addEventListener('submit',()=>{intelReport=null;$('intel-download').hidden=true;});
function renderIntelligence(out,data){
 const r=data.report;intelReport=r.datasetMode==='synthetic-demo'?r:null;out.replaceChildren();modeLabel(out,{...data,competition:r.competition});
 const o=r.observatory;
 const status=r.evidence.status;
 out.append(researchTable(['Product','Evidence','Calculation','Freshness','Verification'],
  Object.entries(status).map(([name,s])=>[name,s.observed?'Observed':'Unavailable',
   s.calculated?'Calculated':'Unavailable',s.stale?'Stale':s.observed?'Current':'Unavailable',s.verification])));
 const rpc=r.evidence.rpc;
 out.append(el('p',rpc?'Finalized RPC account agreement: '+rpc.accountAgreement+
  ' · '+(rpc.reason??'within slot limit')+' · observed '+rpc.observedAt+
  ' · Provider independence and protocol-specific pool-to-mint verification unqualified.':
  'Finalized RPC account corroboration unavailable for this scope.'));
 const history=r.evidence.historical;
 if(history){
  out.append(el('h3','Historical CoinGecko OHLCV'),el('p',history.bars.length+' observed hourly bars · '+history.conflicts.length+' conflicting hours excluded. Liquidity, holder retention and launchpad evidence unavailable from OHLCV.'));
  if(history.bars.length)out.append(researchTable(['Hour (UTC)','Open','High','Low','Close','Volume'],
   history.bars.map(b=>[new Date(b.timestamp*1000).toISOString(),usd(b.open),usd(b.high),usd(b.low),usd(b.close),usd(b.volume)])));
 }
 out.append(metricGrid([['Discovered pools',o.discoveredPools],['Attributed pools',o.attributedPools],['Attribution coverage',percent(o.attributionCoveragePct)],['Comparison age',r.horizonDays+' days']]),el('p',o.scope));
 const groupRows=groups=>groups.map(g=>[JSON.parse(g.name).map(x=>x??'Unattributed / unknown').join(' / '),g.mature,percent(g.observedActivePct),percent(g.activityCoveragePct),percent(g.medianRetentionPct),percent(g.retentionCoveragePct)]);
 out.append(el('h3','Lifecycle Observatory / DEX cohorts'),researchTable(['Venue / cohort','Mature','Active','Coverage','Median retention','Retention coverage'],groupRows(o.byVenue)));
 out.append(el('h3','Launchpad Intelligence / attributed cohorts'),researchTable(['Launchpad / cohort','Mature','Active','Coverage','Median retention','Retention coverage'],groupRows(o.byLaunchpad)));
 if(o.attributionConflicts.length)out.append(el('p',o.attributionConflicts.length+' pools have conflicting launchpad evidence and remain unattributed.'));
 if(o.attributedPools===0)out.append(el('p','No reviewed launchpad attribution available. DEX identity is not launchpad provenance.'));
 if(r.marketFingerprint){
  const f=r.marketFingerprint;out.append(el('h3','Market Fingerprint'),el('p',f.scope),researchTable(['Age','Retention','Activity','Endpoint'],f.checkpoints.map(c=>['D'+c.day,c.mature?percent(c.retentionPct):'Not mature',c.mature?c.activity:'Not mature',c.observationAt??'—'])));
  const v=f.resilience;out.append(el('h3','Liquidity Resilience'),metricGrid([['Observed recoveries',v.recovered],['Episodes',v.episodes.length],['Gaps',v.gaps],['Missing samples',v.missing]]),el('p',v.scope),researchTable(['Peak','Detected decline','State','Recovery'],v.episodes.map(e=>[usd(e.peakUsd),e.firstDeclineAt,e.state,e.recoveryAt??'—'])));
 }
 if(r.comparables){const c=r.comparables;out.append(el('h3','Comparable Markets'),el('p',c.state));if(c.rule)out.append(el('p','Same venue, quote mint and initial liquidity band; creation within ±7 days; unique peer base mints. Minimum five measured peers for percentile.'));if(c.target)out.append(metricGrid([['Eligible peers',c.pools],['Measured retention peers',c.retentionN],['Peer median',percent(c.medianRetentionPct)],['Target percentile',percent(c.percentile)]]));}
 out.append(el('h3','Research Ledger'),el('p','Observation cutoff: '+r.asOf+' · Knowledge cutoff: '+r.knowledgeAsOf),el('p','Ledger record SHA-256'),el('code',data.recordSha256,'fingerprint'),el('p','Dataset SHA-256'),el('code',r.datasetSha256,'fingerprint'),el('p','Report SHA-256'),el('code',r.reportSha256,'fingerprint'));
 $('intel-download').hidden=r.datasetMode!=='synthetic-demo';
}
researchForm('intel-form','intel-result','/api/intelligence',()=>{const p={days:$('intel-days').value};if($('intel-knowledge').value)p.knowledgeAsOf=new Date($('intel-knowledge').value+'Z').toISOString();if($('intel-pool').value.trim())p.pool=$('intel-pool').value.trim();return p;},renderIntelligence);
$('demo-example').addEventListener('click',()=>{if(demo){$('intel-pool').value=demo.demoPool;$('autopsy-pool').value=demo.demoPool;}});
$('intel-download').addEventListener('click',()=>{if(!intelReport||intelReport.datasetMode!=='synthetic-demo')return;const url=URL.createObjectURL(new Blob([JSON.stringify(intelReport,null,2)+'\n'],{type:'application/json'}));const a=el('a');a.href=url;a.download='aftermarket-synthetic-research.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});


researchForm('derivative-form','derivative-result','/api/derivatives',()=>{
 const query={};
 const market=$('derivative-market').value.trim(),known=$('derivative-knowledge').value,asOf=$('derivative-asof').value;
 if(asOf)query.asOf=new Date(asOf+'Z').toISOString();
 const nativeMarket=['SOL-PERP','BTC-PERP','ETH-PERP'].indexOf(market.toUpperCase());
 if(market)query.market=nativeMarket<0?market:String(nativeMarket);
 if(known)query.knowledgeAsOf=new Date(known+'Z').toISOString();
 return query;
},(out,data)=>{
 out.replaceChildren();
 modeLabel(out,data);
 if(data.datasetMode==='observed')out.append(el('p','OBSERVED SOLANA RESEARCH · Private evidence'));
 if(data.datasetMode==='observed')renderMarketOverview(out,data.dislocation);
 renderDislocation(out,data.dislocation);
 for(const market of data.markets){
  out.append(el('h3',(market.source==='velocity-onchain'?market.asset+'-PERP':market.market)+' · '+market.kind),
   el('p',market.source+' · '+market.state+' · '+market.observedAt+' · Known '+market.knownAt));
 }
});

const measureLabels={
 latest:'Latest reading',change:'Change from prior record',persistence:'Same-sign sample span',
 sampleNotional:'Finalized sample notional',largestHourShare:'Largest UTC hour share',
 quoteChange:'YES buy quote change',depthChange:'Depth change',openInterestChange:'Open interest change',
 historicalExtreme:'Largest sampled absolute basis',protocolFunding:'Last protocol funding',
 openInterest:'Open interest',lastFill:'Last fill (account field)',lastFillNotional:'Open interest at last-fill price'
};

const chartDraws=new WeakMap();
function observationChart(points,label){
 const figure=el('figure',undefined,'dislocation-chart');
 const canvas=el('canvas');
 canvas.width=1040;canvas.height=190;
 const values=points.map(p=>Number(p.value)),times=points.map(p=>Date.parse(p.at));
 const low=Math.min(...values),high=Math.max(...values),start=Math.min(...times),end=Math.max(...times);
 const plot=values.map((value,i)=>[
  start===end?520:68+924*(times[i]-start)/(end-start),
  low===high?96:150-116*(value-low)/(high-low)
 ]);
 const readout=el('output',undefined,'chart-reading');
 const control=el('label','Inspect sample','chart-sample-control');
 const cursor=el('input');
 cursor.type='range';cursor.min='0';cursor.max=String(points.length-1);cursor.value=cursor.max;
 control.append(cursor);
 function draw(){
  const ctx=canvas.getContext('2d'),colors=getComputedStyle(document.documentElement);
  const accent=colors.getPropertyValue('--accent'),grid=colors.getPropertyValue('--line');
  const current=Number(cursor.value),point=points[current];
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle=grid;ctx.setLineDash([4,5]);ctx.lineWidth=1;
  for(const y of [34,72,111,150]){ctx.beginPath();ctx.moveTo(42,y);ctx.lineTo(1000,y);ctx.stroke();}
  ctx.setLineDash([]);
  ctx.fillStyle=colors.getPropertyValue('--muted');ctx.font='12px monospace';
  ctx.fillText(points[values.indexOf(high)].value,48,18);
  ctx.fillText(points[0].at.slice(11,16)+' UTC',68,179);
  if(start!==end)ctx.fillText(points.at(-1).at.slice(11,16)+' UTC',923,179);
  if(plot.length>1){
   ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.beginPath();
   plot.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
  }
  const [selectedX]=plot[current];
  ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(selectedX,24);ctx.lineTo(selectedX,164);ctx.stroke();
  plot.forEach(([x,y],i)=>{
   ctx.beginPath();ctx.arc(x,y,i===current?6:4,0,2*Math.PI);
   ctx.fillStyle=points[i].state==='stale'?colors.getPropertyValue('--muted'):accent;ctx.fill();
  });
  readout.textContent=point.value+' '+point.unit+' · '+point.at.replace('T',' ').replace('.000Z',' UTC');
  cursor.setAttribute('aria-valuetext',readout.textContent);
 }
 chartDraws.set(canvas,draw);
 cursor.addEventListener('input',draw);
 canvas.addEventListener('pointermove',event=>{
  const rect=canvas.getBoundingClientRect();
  const x=(event.clientX-rect.left)/rect.width*canvas.width;
  const index=plot.reduce((best,p,i)=>Math.abs(p[0]-x)<Math.abs(plot[best][0]-x)?i:best,0);
  if(Number(cursor.value)!==index){cursor.value=String(index);draw();}
 });
 canvas.setAttribute('role','img');
 canvas.setAttribute('aria-label',label+' sampled observations chart. Values available in the table below.');
 figure.append(canvas,el('figcaption',points.length+' sampled '+(points.length===1?'observation':'observations')+' · '+points[0].unit),readout);
 if(points.length>1)figure.append(control);
 draw();
 return figure;
}

function renderMarketOverview(out,report){
 const market=report.markets.find(m=>m.source==='velocity-onchain');
 if(!market)return;
 const funding=market.views.funding?.metrics.protocolFunding;
 const depth=market.views.depth;
 const title=el('div',undefined,'overview-head');
 title.append(el('h2',market.asset+'-PERP'),el('span','FINALIZED SOLANA OBSERVATIONS','source-pill'));
 const card=el('section',undefined,'market-overview');
 card.append(title,metricGrid([
  ['Protocol funding',funding?.value==null?'Unavailable':funding.value+' '+funding.unit],
  ['Open interest',depth?.metrics.openInterest?.value==null?'Unavailable':depth.metrics.openInterest.value+' '+market.asset],
  ['Last fill',depth?.metrics.lastFill?.value==null?'Unavailable':depth.metrics.lastFill.value+' '+depth.metrics.lastFill.unit],
  ['Observation window',depth?.series.length?depth.series.length+' '+(depth.series.length===1?'snapshot':'snapshots'):'Unavailable']
 ]));
 if(depth?.series.length){
  card.append(el('h3','Open interest history'),observationChart(depth.series,'Open interest'));
 }
 out.append(card);
}

function renderDislocation(out,report){
 const nav=el('nav',undefined,'dislocation-tabs');
 nav.setAttribute('aria-label','Dislocation research views');
 const panel=el('div',undefined,'dislocation-panel');
 const evidence=new Map(report.evidence.map(row=>[row.receiptDigest,row]));
 out.append(el('p','Scroll tables sideways to inspect every column on narrow screens.','table-hint'));
 out.append(el('p','Observation cutoff '+report.asOf+' · Knowledge cutoff '+report.knowledgeAsOf),nav,panel);
 const stamp=el('details',undefined,'dislocation-evidence');
 stamp.append(el('summary','Research fingerprint'),el('code',report.fingerprint,'fingerprint'));
 out.append(stamp);
 function evidenceDetails(ids){
  const details=el('details',undefined,'dislocation-evidence');
  details.append(el('summary','Inspect '+ids.length+' source receipts'));
  for(const id of ids){
   const row=evidence.get(id);
   if(!row)continue;
   const metrics=Object.entries(row.metrics).map(([name,m])=>name+' '+m.value+' × 10^−'+m.scale+' '+m.unit);
   details.append(el('p',row.source+' / '+row.market+' · '+row.finality+' · observed '+row.observedAt+
     ' · known '+row.knownAt+(row.source==='velocity-onchain'?' · finalized context slot '+row.slot:'')+' · '+row.reference+' · '+metrics.join(', ')),el('code',id,'fingerprint'));
  }
  return details;
 }
 const buttons=new Map();
 function show(key){
  for(const [name,button] of buttons)button.setAttribute('aria-pressed',String(name===key));
  const [name,method]=report.methods[key];
  const methodology=el('details',undefined,'dislocation-evidence');
  methodology.append(el('summary','Methodology'),el('p',method));
  panel.replaceChildren(el('h3',name),methodology);
  const markets=report.markets.filter(m=>m.views[key]);
  if(!markets.length)researchState(panel,'empty','Unavailable for these cutoffs and market scope.','Choose another cutoff or market.');
  for(const market of markets){
   const view=market.views[key], card=el('article',undefined,'dislocation-market');
   card.append(el('h4',(market.source==='velocity-onchain'?market.asset+'-PERP':market.market)+' / '+market.source));
   if(view.note)card.append(el('p',view.note));
   if(view.excluded?.length)card.append(el('p',view.excluded.length+' receipts share ambiguous observation timestamps and were excluded.'));
   const rows=Object.entries(view.metrics).map(([key,m])=>[measureLabels[key]??key,m.value??'—',m.unit??'—',
     m.reason??(m.state+' / '+m.verification),m.at??'—']);
   for(const row of [...(view.comparisons??[]),...(view.scenarios??[])]){
    rows.push([row.peer??row.assumption+' '+row.shock,row.value,row.unit,row.state+' / '+row.verification,row.at]);
   }
   if(rows.length)card.append(researchTable(['Measure','Value','Units','Evidence','Observed UTC'],rows));
   if(view.series.length){
    card.append(observationChart(view.series,name));
    const history=el('details',undefined,'dislocation-evidence');
    history.append(el('summary','Compare historical observations'),researchTable(['Observed UTC','Value','Units','Evidence'],
      view.series.map(p=>[p.at,p.value,p.unit,p.state+' / '+p.verification])));
    card.append(history);
   }
   if(view.outcome)card.append(el('p','Provider-reported result '+view.outcome.result+' · '+view.outcome.resolvedAt+
     ' · independently verified settlement unavailable'));
   const ids=[...new Set([...Object.values(view.metrics),...view.series,...(view.comparisons??[]),...(view.scenarios??[])]
     .flatMap(m=>m.sources).concat(view.excluded??[]).concat(view.outcome?[view.outcome.source]:[]))];
   if(ids.length)card.append(evidenceDetails(ids));
   panel.append(card);
  }
 }
 for(const [key,[name]] of Object.entries(report.methods)){
  const button=el('button',name);
  button.type='button';button.addEventListener('click',()=>show(key));
  buttons.set(key,button);nav.append(button);
 }
 show('funding');
}

// Wallet Standard discovery only. Signing features are never invoked.
const standardWallets=new Map();
let walletCurrent=null,walletVersion=0,walletUnsubscribe=null,walletRequest=null;
function clearWalletHoldings(){
  walletVersion++;
  walletRequest?.abort();
  walletRequest=null;
  expireView('wallet');
  $('wallet-holdings').replaceChildren();
}
function clearWalletConnection(){
  clearWalletHoldings();
  try{walletUnsubscribe?.();}catch{}
  walletUnsubscribe=null;
  walletCurrent=null;
  $('wallet-account').replaceChildren();
  $('wallet-account').disabled=true;
  $('wallet-read').disabled=true;
  $('wallet-disconnect').disabled=true;
  $('wallet-status').textContent='';
}
function showWalletAccounts(accounts){
  clearWalletHoldings();
  const select=$('wallet-account');
  select.replaceChildren();
  for(const account of Array.isArray(accounts)?accounts.slice(0,20):[]){
    if(!Array.isArray(account?.chains)||!account.chains.includes('solana:mainnet')||
       !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(account.address??''))continue;
    select.append(new Option(account.address,account.address));
  }
  select.disabled=select.options.length===0;
  $('wallet-read').disabled=select.disabled;
  $('wallet-status').textContent=select.disabled?'No compatible Solana mainnet accounts.':'Account selected. Holdings have not been requested.';
}
function registerWallets(...wallets){
  for(const wallet of wallets){
    if(standardWallets.size>=24||!Array.isArray(wallet?.chains)||!wallet.chains.includes('solana:mainnet')||
       typeof wallet.features?.['standard:connect']?.connect!=='function'||typeof wallet.name!=='string'||
       wallet.name.length<1||wallet.name.length>80||[...standardWallets.values()].includes(wallet))continue;
    const id=String(standardWallets.size);
    standardWallets.set(id,wallet);
    $('wallet-provider').append(new Option(wallet.name,id));
  }
  $('wallet-connect').disabled=standardWallets.size===0;
}
const walletRegistration=Object.freeze({register:registerWallets});
window.addEventListener('wallet-standard:register-wallet',event=>{
  if(typeof event.detail==='function'){try{event.detail(walletRegistration);}catch{}}
});
window.dispatchEvent(new CustomEvent('wallet-standard:app-ready',{detail:walletRegistration}));
$('wallet-provider').addEventListener('change',clearWalletConnection);
$('wallet-account').addEventListener('change',clearWalletHoldings);
$('wallet-connect').addEventListener('click',async()=>{
  clearWalletConnection();
  const wallet=standardWallets.get($('wallet-provider').value);
  if(!wallet)return;
  const pending=walletVersion;
  try{
    const {accounts}=await wallet.features['standard:connect'].connect();
    if(pending!==walletVersion)return;
    walletCurrent=wallet;
    $('wallet-disconnect').disabled=false;
    const events=wallet.features['standard:events'];
    if(typeof events?.on==='function')walletUnsubscribe=events.on('change',change=>{
      if(walletCurrent===wallet&&change&&Object.hasOwn(change,'accounts'))showWalletAccounts(change.accounts);
    });
    showWalletAccounts(accounts);
  }catch{if(pending===walletVersion)$('wallet-status').textContent='Wallet connection was unavailable or declined.';}
});
$('wallet-disconnect').addEventListener('click',async()=>{
  const feature=walletCurrent?.features['standard:disconnect'];
  clearWalletConnection();
  try{if(typeof feature?.disconnect==='function')await feature.disconnect();}catch{}
});
$('wallet-read').addEventListener('click',async()=>{
  clearWalletHoldings();
  const pending=walletVersion,address=$('wallet-account').value;
  if(!walletCurrent||!address||!researchToken){
    $('wallet-status').textContent='Unlock private research before requesting holdings.';
    return;
  }
  const request=new AbortController();
  walletRequest=request;
  try{
    const response=await fetch('/api/wallet-holdings',{method:'POST',redirect:'error',cache:'no-store',
      signal:request.signal,credentials:'same-origin',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+researchToken},body:JSON.stringify({address})});
    const data=await response.json();
    if(pending!==walletVersion)return;
    if(!response.ok||data.state!=='rpc-agreement')throw Error();
    const target=$('wallet-holdings');
    $('wallet-status').textContent='Two RPC destinations agreed. Operational independence is unqualified.';
    target.append(el('p','Receipt time (UTC) '+data.knownAt),el('p','Native SOL: '+data.nativeLamports+' lamports'),
      el('p','Wrapped SOL: '+data.exposure.wrappedAtomic+' atomic units · Related research: '+data.exposure.relatedResearch),
      el('p','Portfolio valuation and derivatives positions are unavailable.'));
    const list=el('ul');
    for(const row of data.holdings)list.append(el('li',row.mint+' · '+row.amount+' atomic units · '+row.decimals+' decimals'));
    target.append(list);
    expireView('wallet',response.headers.get('Research-Valid-Until'),()=>{
      target.replaceChildren();$('wallet-status').textContent='Wallet evidence expired. Read holdings again for a fresh receipt.';
    });
  }catch{if(pending===walletVersion)$('wallet-status').textContent='Wallet evidence unavailable.';}
  finally{if(walletRequest===request)walletRequest=null;}
});


// Workspace navigation and appearance preferences are local to this browser.
const workspaceLinks=[...document.querySelectorAll('.research-nav a')];
const sidebar=$('workspace-sidebar'),toggle=$('sidebar-toggle');
const compact=matchMedia('(max-width: 760px)');
function setTheme(theme){
 document.documentElement.dataset.theme=theme;
 const button=$('theme-toggle'),light=theme==='light';
 button.textContent=light?'◐':'☼';
 button.setAttribute('aria-label',light?'Switch to dark mode':'Switch to light mode');
 document.querySelectorAll('.dislocation-chart canvas').forEach(canvas=>chartDraws.get(canvas)?.());
}
setTheme(preferences.get('theme')==='light'?'light':'dark');
$('theme-toggle').addEventListener('click',()=>{
 const theme=document.documentElement.dataset.theme==='light'?'dark':'light';
 setTheme(theme);preferences.set('theme',theme);
});
function setSidebar(collapsed){
 document.body.dataset.sidebar=collapsed?'collapsed':'open';
 sidebar.inert=compact.matches&&collapsed;
 toggle.setAttribute('aria-expanded',String(!collapsed));
}
function restoreSidebar(){setSidebar(compact.matches||preferences.get('sidebar')==='collapsed');}
restoreSidebar();
compact.addEventListener('change',restoreSidebar);
toggle.addEventListener('click',()=>{
 const collapsed=document.body.dataset.sidebar!=='collapsed';
 setSidebar(collapsed);
 if(!compact.matches)preferences.set('sidebar',collapsed?'collapsed':'open');
});
function activeWorkspace(){
 const active=workspaceLinks.find(link=>link.hash===location.hash)??workspaceLinks[0];
 for(const link of workspaceLinks){
  if(link===active)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
 }
 $('workspace-location').textContent=active.title;
}
window.addEventListener('hashchange',activeWorkspace);
workspaceLinks.forEach(link=>link.addEventListener('click',()=>{if(compact.matches)setSidebar(true);}));
activeWorkspace();

const palette=$('command-palette'),commandInput=$('command-search'),commandResults=$('command-results');
const commands=[
 ...['SOL-PERP','BTC-PERP','ETH-PERP'].map(label=>({label,group:'Market',action(){
  location.hash='derivatives';
  $('derivative-market').value=label;
  $('derivative-form').requestSubmit();
 }})),
 ...workspaceLinks.map(link=>({label:link.title,group:'Workspace',action(){location.hash=link.hash;}}))
];
let commandIndex=0,visibleCommands=[];
function highlightCommand(){
 [...commandResults.querySelectorAll('button')].forEach((button,index)=>button.toggleAttribute('data-active',index===commandIndex));
}
function runCommand(command){if(command){palette.close();command.action();}}
function filterCommands(){
 const query=commandInput.value.trim().toLowerCase();
 visibleCommands=commands.filter(command=>(command.label+' '+command.group).toLowerCase().includes(query));
 commandIndex=0;commandResults.replaceChildren();
 for(const command of visibleCommands){
  const button=el('button',command.label);
  button.type='button';button.append(el('small',command.group));
  button.addEventListener('click',()=>runCommand(command));commandResults.append(button);
 }
 if(!visibleCommands.length)commandResults.append(el('p','No matching markets or workspace pages.','research-state'));
 highlightCommand();
}
function openCommands(){
 if(palette.open)return;
 palette.showModal();commandInput.value='';filterCommands();commandInput.focus();
}
document.querySelectorAll('[data-open-command]').forEach(button=>button.addEventListener('click',openCommands));
commandInput.addEventListener('input',filterCommands);
commandInput.addEventListener('keydown',event=>{
 if(event.key==='Enter'&&visibleCommands.length){event.preventDefault();runCommand(visibleCommands[commandIndex]);}
 if((event.key==='ArrowDown'||event.key==='ArrowUp')&&visibleCommands.length){
  event.preventDefault();commandIndex=(commandIndex+(event.key==='ArrowDown'?1:-1)+visibleCommands.length)%visibleCommands.length;
  highlightCommand();commandResults.querySelector('[data-active]')?.scrollIntoView({block:'nearest'});
 }
});
document.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
  event.preventDefault();
  if(palette.open)palette.close();else openCommands();
 }
});

}

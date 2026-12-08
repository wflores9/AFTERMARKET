'use strict';
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const percent=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1})+'%':'—';
let result=null,request=0,demo=null,researchToken=null,accessRevision=0;
// ownerReplay: an Access-verified owner session, or the public finalized replay. Neither uses a token.
let replayWorkspace=false,ownerReplay=false,publicReplay=false;
const researchFetch=path=>fetch(path,{redirect:'error',cache:'no-store',
  headers:!ownerReplay&&researchToken?{Authorization:'Bearer '+researchToken}:{}});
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
  if(ownerReplay)return;
  clearPrivateViews();
  researchToken=$('research-token').value;
  $('research-token').value='';
  if(replayWorkspace)$('account-status').textContent='Checking research access…';
  $('research-lock').hidden=false;
  if(replayWorkspace) $('derivative-form').requestSubmit();
  else load();
});
$('research-lock').addEventListener('click',()=>{
  researchToken=null;
  $('research-lock').hidden=true;
  clearPrivateViews();
  if(replayWorkspace){
   $('research-access').hidden=false;
   $('account-status').textContent='Owner access · Read-only replay';
   $('derivative-result').textContent='Unlock research to view finalized market observations.';
   $('research-token').focus();
  }else load();
});
window.addEventListener('pagehide',()=>{
  researchToken=null;
  $('research-lock').hidden=true;
  clearPrivateViews();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted&&ownerReplay)location.reload();
});
const measureNames={medianRetentionPct:'Liquidity retained',observedActivePct:'Observed activity',activityCoveragePct:'Activity coverage',retentionCoveragePct:'Retention coverage'};
function coverage(c,m){return m==='medianRetentionPct'||m==='retentionCoveragePct'?c.retentionCoveragePct:c.activityCoveragePct;}
function inspect(group,c,button){
  const m=$('measure').value,e=$('evidence');
  for(const b of $('matrix').querySelectorAll('button[aria-pressed=true]'))b.setAttribute('aria-pressed','false');
  button?.setAttribute('aria-pressed','true');
  const state=cellState(c,m),facts=el('dl');
  for(const [name,value] of [['Coverage',percent(coverage(c,m))],['Discovered pools',c.total],['Mature',c.mature],['Not mature',c.notMature],['Observed active',c.active],['Inactive',c.inactive],['Unknown activity',c.unknown]])facts.append(el('dt',name),el('dd',value));
  e.replaceChildren(el('p','Evidence Desk','eyebrow'),el('h2',measureNames[m]+' / D'+c.day),el('p',group.key.join(' / ')),
    el('p',state==='immature'?'Not mature':state==='missing'?'Missing evidence':percent(c[m]),'evidence-value'),
    el('p','Value: '+percent(c[m])+' · Coverage: '+percent(coverage(c,m))),facts,
    el('small','Cutoff: '+result.asOf+' · '+result.methodology+' · Descriptive pool observations, not investment advice.'));
  renderAgeProfile(group,m,c.day);
}
function cellState(c,m){return c.mature===0?'immature':c[m]===null||c[m]===undefined?'missing':'measured';}
// Sequential shading band; the printed value remains the primary encoding.
function band(value){return typeof value==='number'&&Number.isFinite(value)?String(Math.max(0,Math.min(4,Math.floor(value/25)))):null;}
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
      const td=el('td'),b=el('button');b.type='button';b.setAttribute('aria-pressed','false');const state=cellState(c,m);
      td.dataset.state=state;if(state==='measured'&&band(c[m]))td.dataset.band=band(c[m]);b.append(el('span',state==='immature'?'○':percent(c[m]),'value'),el('span',state==='immature'?'Not mature':percent(coverage(c,m))+' coverage · n='+c.mature,'cell-meta'));
      b.setAttribute('aria-label',g.key.join(' / ')+' Day '+c.day+' '+state+' '+percent(c[m]));b.addEventListener('click',()=>inspect(g,c,b));td.append(b);tr.append(td);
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
  if(replayWorkspace)return;
  expireView('atlas');
  const id=++request;result=null;$('dataset-summary').hidden=true;$('dataset-summary').replaceChildren();$('age-profile').replaceChildren();render();$('evidence').replaceChildren(el('p','Evidence Desk','eyebrow'),el('h2','Inspect a measurement'),el('p','Select a matrix cell after loading a dataset.'));
  $('status').textContent='Loading research dataset…';$('scope').textContent='Discovered pools only';
  try{
    const query=new URLSearchParams();if($('cutoff').value)query.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());if($('mint').value.trim())query.set('mint',$('mint').value.trim());
    const response=await researchFetch('/api/atlas?'+query);const data=await response.json();if(id!==request)return;
    if(!response.ok){$('status').textContent=data.error??'Dataset unavailable.';return;}
    result=data;renderDatasetSummary(data);demo=data.datasetMode==='synthetic-demo'?data:null;$('demo-notice').hidden=!demo;$('edition-stamp').textContent=demo?'SYNTHETIC DEMO':'RESEARCH PREVIEW';$('edition-stamp').dataset.mode=demo?'synthetic':'research';$('scope').textContent=data.scope;$('status').textContent=data.poolCount+' observed pools · '+data.observationCount+' observations · As of '+data.asOf;render();
    expireView('atlas',data.validUntil,()=>{
      result=null;$('dataset-summary').hidden=true;$('dataset-summary').replaceChildren();$('age-profile').replaceChildren();$('evidence').replaceChildren();
      $('status').textContent='Research retention window expired.';render();
    });
  }catch{if(id===request)$('status').textContent='Research service unavailable.';}
}
$('controls').addEventListener('submit',e=>{e.preventDefault();load();});
$('measure').addEventListener('change',()=>{$('evidence').replaceChildren(el('p','Evidence Desk','eyebrow'),el('h2','Inspect a measurement'),el('p','Select a matrix cell.'));$('age-profile').replaceChildren();render();});
$('cohort-filter').addEventListener('input',()=>{render();});

async function accountStatus(){
  try{const r=await fetch('/api/account');if(!r.ok)throw Error();const a=await r.json();
    if(a.workspace==='derivatives-replay'){
      replayWorkspace=true;
      // Only the protected replay backend may advertise this owner session.
      const ownerSession=a.signedIn===true&&a.ownerAccess===true;
      publicReplay=a.signedIn===false&&a.ownerAccess===false&&a.researchAccess==='public';
      ownerReplay=ownerSession&&a.researchAccess==='owner'||publicReplay;
      const needsToken=ownerSession&&a.researchAccess===undefined&&a.privateResearch===true;
      $('replay-methods').hidden=false;
      $('lifecycle-methods').hidden=true;
      const heading=$('derivatives-heading');
      const pageTitle=el('h1',heading.textContent);
      pageTitle.id=heading.id;
      heading.replaceWith(pageTitle);
      if(!$('derivative-market').value)$('derivative-market').value='SOL-PERP';
      markMarket();
      document.body.dataset.workspaceProfile=a.workspace;
      for(const id of ['atlas','dossier','autopsy','studio','liquidity','intelligence']){
        $(id).hidden=true;
        document.querySelector('.research-nav a[href="#'+id+'"]').hidden=true;
      }
      document.querySelector('.research-nav .nav-group').hidden=true;
      $('edition-stamp').textContent='FINALIZED REPLAY';
      $('account-status').textContent=publicReplay?'Public access · Finalized on-chain replay'
        :ownerSession?'Owner access · Read-only replay':'Owner sign-in required';
      $('research-access').hidden=!needsToken;
      if(ownerReplay)$('derivative-form').requestSubmit();
      else $('derivative-result').textContent=needsToken
        ?'Unlock research to view finalized market observations.'
        :'Research access unavailable. Reload to verify your owner session.';
      document.querySelector('.skip').setAttribute('href','#derivatives');
      markSection(document.querySelector('.research-nav a[href="#derivatives"]'));
      if(location.hash&&['#derivatives','#method'].includes(location.hash))goTo(location.hash);
      return;
    }
    $('account-status').textContent=a.signedIn?'Signed in · '+a.plan+' · Free beta':'Guest researcher · Free beta';
    $('research-access').hidden=!a.privateResearch;
    $('wallet-research').hidden=a.walletRead!==true;
    if(a.walletRead!==true)clearWalletConnection();
    $('sign-in').hidden=a.signedIn||a.accountAvailable===false;$('sign-out').hidden=!a.signedIn;
  }catch{$('account-status').textContent='Membership service unavailable';}
}
$('sign-in').addEventListener('submit',async e=>{
  e.preventDefault();const invitation=$('invitation').value;$('invitation').value='';
  try{const r=await fetch('/api/account/sign-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invitation})});if(!r.ok){$('account-status').textContent='Invitation unavailable or expired';return;}await accountStatus();load();}
  catch{$('account-status').textContent='Sign-in unavailable';}
});
$('sign-out').addEventListener('click',async()=>{try{researchToken=null;$('research-lock').hidden=true;clearPrivateViews();const r=await fetch('/api/account/sign-out',{method:'POST'});if(!r.ok)throw Error();await accountStatus();load();}catch{$('account-status').textContent='Sign-out unavailable';}});
accountStatus().then(load);

function researchForm(form,output,path,params,show){
  let seq=0;
  $(form).addEventListener('submit',async e=>{
    e.preventDefault();expireView(output);const id=++seq,revision=accessRevision,out=$(output);out.textContent='Loading research…';
    try{
      const q=new URLSearchParams(params());if(!q.has('asOf')&&$('cutoff').value)q.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());
      const r=await researchFetch(path+'?'+q);const data=await r.json();if(id===seq&&revision===accessRevision){if(r.ok){show(out,data);expireView(output,data.validUntil,()=>{out.textContent='Research retention window expired.';});}else out.textContent=data.error??'Research unavailable';}
    }catch{if(id===seq&&revision===accessRevision)out.textContent='Research service unavailable';}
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
    out.append(chart({label:'Observed USD reserves',aria:'Observed liquidity points; gaps are not interpolated',
      points:usable.map(p=>({x:Date.parse(p.at),y:p.liquidityUsd,text:usd(p.liquidityUsd),detail:p.trades24h==null?undefined:p.trades24h+' trades / 24h'})),
      missing:series.filter(p=>!usable.includes(p)).map(p=>Date.parse(p.at)).filter(Number.isFinite),
      yFormat:compactUsd,yFloor:0,
      caption:'Observed samples only · '+usable.length+' points'+(series.length>usable.length?' · '+(series.length-usable.length)+' missing samples marked on the time axis':'')+' · no interpolation across gaps.'}));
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
    const max=Math.max(100,...points.map(c=>c[measure]));
    out.append(chart({label:measureNames[measure]+' by pool age',aria:measureNames[measure]+' at observed pool ages; missing ages are not interpolated',
      x:'age',xDomain:[1,30],ageTicks:cells.map(c=>c.day),
      points:points.map(c=>({x:c.day,y:c[measure],text:percent(c[measure]),detail:percent(coverage(c,measure))+' coverage · n='+c.mature,selected:c.day===selectedDay})),
      missing:cells.filter(c=>!points.includes(c)).map(c=>c.day),
      yFormat:percent,yFloor:0,yCeil:max,
      reference:measure==='medianRetentionPct'?{value:100,label:'100% = initial reserves'}:null,
      caption:'Scale 0%–'+percent(max)+' · points only · horizontal axis is pool age · missing or immature ages marked on the axis.'}));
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
  // Only observed CoinGecko evidence is attributed to CoinGecko; anything else is labelled synthetic.
  const observedBars=r.datasetMode==='observed',barKind=observedBars?'observed':'synthetic';
  out.append(el('h3',observedBars?'Historical CoinGecko OHLCV':'Historical OHLCV (synthetic fixture)'),el('p',history.bars.length+' '+barKind+' hourly bars · '+history.conflicts.length+' conflicting hours excluded. Liquidity, holder retention and launchpad evidence unavailable from OHLCV.'));
  if(history.bars.length)out.append(chart({label:'Hourly OHLCV',aria:(observedBars?'Historical CoinGecko':'Synthetic')+' hourly candles; hollow bodies closed at or above open, filled bodies closed below open',
   candles:history.bars.map(b=>({x:b.timestamp*1000,o:b.open,h:b.high,l:b.low,c:b.close,v:b.volume})),yFormat:compactUsd,
   caption:history.bars.length+' '+barKind+' hourly bars · hollow = close ≥ open · filled = close < open · conflicting hours excluded, not interpolated.'}));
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
  const f=r.marketFingerprint,measured=f.checkpoints.filter(c=>c.mature&&Number.isFinite(c.retentionPct));
  out.append(el('h3','Market Fingerprint'),el('p',f.scope));
  if(measured.length)out.append(chart({label:'Retention by pool age',aria:'Target pool retention at fixed ages; unmeasured ages are not interpolated',
   x:'age',xDomain:[1,30],ageTicks:f.checkpoints.map(c=>c.day),yFloor:0,yCeil:100,yFormat:percent,
   reference:{value:100,label:'100% = initial reserves'},
   points:measured.map(c=>({x:c.day,y:c.retentionPct,text:percent(c.retentionPct),detail:String(c.activity)})),
   missing:f.checkpoints.filter(c=>!measured.includes(c)).map(c=>c.day),
   caption:'Fixed-age checkpoints only · '+measured.length+' of '+f.checkpoints.length+' ages measured.'}));
  out.append(researchTable(['Age','Retention','Activity','Endpoint'],f.checkpoints.map(c=>['D'+c.day,c.mature?percent(c.retentionPct):'Not mature',c.mature?c.activity:'Not mature',c.observationAt??'—'])));
  const v=f.resilience;out.append(el('h3','Liquidity Resilience'),metricGrid([['Observed recoveries',v.recovered],['Episodes',v.episodes.length],['Gaps',v.gaps],['Missing samples',v.missing]]),el('p',v.scope),researchTable(['Peak','Detected decline','State','Recovery'],v.episodes.map(e=>[usd(e.peakUsd),e.firstDeclineAt,e.state,e.recoveryAt??'—'])));
 }
 if(r.comparables){const c=r.comparables;out.append(el('h3','Comparable Markets'),el('p',c.state));if(c.rule)out.append(el('p','Same venue, quote mint and initial liquidity band; creation within ±7 days; unique peer base mints. Minimum five measured peers for percentile.'));if(c.target)out.append(metricGrid([['Eligible peers',c.pools],['Measured retention peers',c.retentionN],['Peer median',percent(c.medianRetentionPct)],['Target percentile',percent(c.percentile)]]));}
 out.append(el('h3','Research Ledger'),el('p','Observation cutoff: '+r.asOf+' · Knowledge cutoff: '+r.knowledgeAsOf),el('p','Ledger record SHA-256'),el('code',data.recordSha256,'fingerprint'),el('p','Dataset SHA-256'),el('code',r.datasetSha256,'fingerprint'),el('p','Report SHA-256'),el('code',r.reportSha256,'fingerprint'));
 $('intel-download').hidden=r.datasetMode!=='synthetic-demo';
}
researchForm('intel-form','intel-result','/api/intelligence',()=>{const p={days:$('intel-days').value};if($('intel-knowledge').value)p.knowledgeAsOf=new Date($('intel-knowledge').value+'Z').toISOString();if($('intel-pool').value.trim())p.pool=$('intel-pool').value.trim();return p;},renderIntelligence);
$('demo-example').addEventListener('click',()=>{if(demo){$('intel-pool').value=demo.demoPool;$('autopsy-pool').value=demo.demoPool;}});
$('intel-download').addEventListener('click',()=>{if(!intelReport||intelReport.datasetMode!=='synthetic-demo')return;const url=URL.createObjectURL(new Blob([JSON.stringify(intelReport,null,2)+'\n'],{type:'application/json'}));const a=el('a');a.href=url;a.download='aftermarket-synthetic-research.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});


const marketPicker=$('market-selector');
const marketOptions=new Map();
const mobileMarketPicker=$('market-mobile-select');
function markMarket(){
 const selected=$('derivative-market').value.trim().toUpperCase();
 for(const [market,button] of marketOptions)button.setAttribute('aria-pressed',String(market===selected));
 mobileMarketPicker.value=marketOptions.has(selected)?selected:'custom';
}
function chooseMarket(value){
 $('derivative-market').value=value;
 markMarket();
 if(!replayWorkspace||ownerReplay||researchToken)$('derivative-form').requestSubmit();
 else if(!$('research-access').hidden)$('research-token').focus();
}
mobileMarketPicker.addEventListener('change',()=>chooseMarket(mobileMarketPicker.value));
for(const [value,label] of [['','Compare markets'],['SOL-PERP','SOL'],['BTC-PERP','BTC'],['ETH-PERP','ETH']]){
 const button=el('button',label);
 button.type='button';
 button.addEventListener('click',()=>chooseMarket(value));
 marketOptions.set(value,button);
 marketPicker.append(button);
}
markMarket();
researchForm('derivative-form','derivative-result','/api/derivatives',()=>{
 markMarket();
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
 if(replayWorkspace&&!ownerReplay){
  $('research-access').hidden=true;
  $('account-status').textContent='Owner access · Research unlocked';
 }
 if(data.datasetMode==='observed')renderMarketOverview(out,data.dislocation,data.coverage);
 renderSpot(out,data);
 if(replayWorkspace){
  const views=el('details',undefined,'market-analysis');
  views.append(el('summary','Analytical views'));
  renderDislocation(views,data.dislocation);
  out.append(views);
  return;
 }
 renderDislocation(out,data.dislocation);
 for(const market of data.markets.filter(m=>m.source!=='jupiter-spot')){
  out.append(el('h3',(market.source.startsWith('velocity-')?market.asset+'-PERP':market.market)+' · '+market.kind),
   el('p',market.source+' · '+market.state+' · '+market.observedAt+' · Known '+market.knownAt));
 }
});

// Provider-reported spot is shown with its exact string and never treated as finalized.
function renderSpot(out,data){
 for(const spot of (data.markets??[]).filter(m=>m.source==='jupiter-spot'&&m.metrics?.spot)){
  const box=el('section',undefined,'spot-receipt');
  box.setAttribute('aria-label',spot.asset+' spot receipt');
  box.append(el('h3',spot.asset+' spot · provider-reported'),
   el('p',observationText(spot.metrics.spot)+' '+spot.metrics.spot.unit+' · '+spot.state+' · block '+spot.slot),
   el('p','Observed '+spot.observedAt+' · Known '+spot.knownAt+' · '+spot.source+' · '+spot.finality),
   el('code',spot.receiptDigest,'fingerprint'));
  out.append(box);
 }
}

function observationText(metric){
 const digits=metric.value.replace(/^-/, '').padStart(metric.scale+1,'0');
 const sign=metric.value.startsWith('-')?'-':'';
 if(!metric.scale)return sign+digits;
 const integer=digits.slice(0,-metric.scale);
 const decimal=digits.slice(-metric.scale).replace(/0+$/,'');
 return sign+integer+(decimal?'.'+decimal:'');
}

function marketHistory(receipts,metric){
 const readings=new Map(),ambiguous=new Set();
 for(const receipt of receipts){
  const reading=receipt.metrics[metric];
  const at=metric==='funding'?receipt.fundingAt:receipt.observedAt;
  if(!reading||!at)continue;
  const value=observationText(reading);
  const prior=readings.get(at);
  if(prior&&(prior.value!==value||prior.unit!==reading.unit))ambiguous.add(at);
  readings.set(at,{value,unit:reading.unit,at,state:'historical',verification:'finalized account'});
 }
 return [...readings.values()].filter(p=>!ambiguous.has(p.at)).sort((a,b)=>a.at.localeCompare(b.at));
}

const sampleDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
});

function sampleTime(iso, { milliseconds = false } = {}) {
  const time = el('time', undefined, 'sample-time');
  const instant = new Date(iso);
  time.dateTime = iso;
  time.title = iso;
  time.append(el('span', sampleDate.format(instant)), ' ',
    el('span', instant.toISOString().slice(11, milliseconds ? 23 : 19) + ' UTC'));
  return time;
}

function sparseSampleHistory(points, label) {
  const section = el('section', undefined, 'market-samples');
  const heading = el('div', undefined, 'sample-heading');
  heading.append(el('h5', label + ' history'),
    el('small', points.length === 1 ? '1 observation' : points.length + ' observations'));
  const rows = el('ol', undefined, 'sample-rows');
  // Use floating point only for bar geometry. Labels keep the source precision.
  const values = points.map(point => Number(point.value));
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const span = max - min || 1;
  const position = value => 2 + 96 * (value - min) / span;
  const baseline = position(0);
  for (const [i, point] of points.entries()) {
    const row = el('li');
    const when = sampleTime(point.at);
    if (point.state === 'stale') when.append(el('small', 'Stale at cutoff'));
    const bar = svgNode('svg', {viewBox:'0 0 100 12', preserveAspectRatio:'none',
      class:'sample-bar', 'aria-hidden':'true', focusable:'false'});
    const end = position(values[i]);
    svgNode('line', {x1:2, x2:98, y1:6, y2:6, class:'sample-track'}, bar);
    svgNode('rect', {x:Math.min(end, baseline), y:3, width:Math.abs(end - baseline),
      height:6, class:'sample-fill', 'data-polarity':values[i] < 0 ? 'negative' : 'positive'}, bar);
    svgNode('line', {x1:baseline, x2:baseline, y1:0, y2:12, class:'sample-axis'}, bar);
    const value = el('strong', point.value + ' ' + point.unit, 'sample-value');
    row.append(when, bar, value);
    rows.append(row);
  }
  const fullChart = el('details', undefined, 'sample-chart-details');
  fullChart.append(el('summary', 'Inspect time chart'), observationChart(points, label));
  section.append(heading, rows, fullChart);
  return section;
}

function marketEvidence(market,receipts,history){
 const drawer=el('dialog',undefined,'market-drawer');
 const title=el('h2',market+' evidence');
 title.id='market-evidence-'+market;
 drawer.setAttribute('aria-labelledby',title.id);
 const close=el('button','Close','ghost');
 close.type='button';
 close.addEventListener('click',()=>drawer.close());
 drawer.append(close,title);
 const receiptCard=receipt=>{
  const item=el('article');
  const times=el('dl',undefined,'receipt-times');
  for(const [name,iso] of [['Observed',receipt.observedAt],['Known',receipt.knownAt]]){
   const value=el('dd');
   value.append(sampleTime(iso, {milliseconds:true}));
   times.append(el('dt',name),value);
  }
  const hash=el('details',undefined,'receipt-hash');
  hash.append(el('summary','Receipt fingerprint'),el('code',receipt.receiptDigest,'fingerprint'));
  item.append(el('h3','Finalized slot '+receipt.slot),times,el('p',receipt.source+' · '+receipt.finality,'receipt-source'),hash);
  return item;
 };
 for(const receipt of receipts)drawer.append(receiptCard(receipt));
 if(replayWorkspace&&history){
  const archive=el('div',undefined,'market-archive');
  const list=el('div');
  const status=el('p');
  status.setAttribute('role','status');
  const browse=el('button','Browse historical receipts','ghost');
  browse.type='button';
  let next=null,deadline=Infinity,expiry,drawerVisit=0;
  drawer.addEventListener('close',()=>{
   drawerVisit++;
   clearTimeout(expiry);
   next=null;deadline=Infinity;list.replaceChildren();status.textContent='';
   browse.textContent='Browse historical receipts';browse.disabled=false;
  });
  browse.addEventListener('click',async()=>{
   const revision=accessRevision,visit=drawerVisit;
   const query=new URLSearchParams(history);
   if(next){query.set('beforeAt',next.observedAt);query.set('beforeRecord',next.record);}
   browse.disabled=true;
   status.textContent='Loading historical receipts…';
   try{
    const response=await researchFetch('/api/derivatives/history?'+query);
    if(!response.ok)throw Error();
    const page=await response.json();
    if(revision!==accessRevision||visit!==drawerVisit||!drawer.isConnected||!drawer.open)return;
    deadline=Math.min(deadline,Date.parse(page.validUntil));
    if(!Number.isFinite(deadline)||deadline<=Date.now())throw Error();
    clearTimeout(expiry);
    expiry=setTimeout(()=>{list.replaceChildren();next=null;deadline=Infinity;status.textContent='Historical receipt display expired.';browse.disabled=false;},deadline-Date.now());
    list.append(...page.rows.map(receiptCard));
    next=page.next;
    status.textContent=next?'More receipts are available.':'End of eligible history.';
    browse.textContent='Load older receipts';
    browse.disabled=!next;
   }catch{
    if(revision!==accessRevision||visit!==drawerVisit||!drawer.isConnected||!drawer.open)return;
    status.textContent='Historical receipts unavailable.';
    browse.disabled=false;
   }
  });
  archive.append(browse,status,list);
  drawer.append(archive);
 }
 const trigger=el('button','Inspect evidence','ghost');
 trigger.type='button';
 trigger.addEventListener('click',()=>drawer.showModal());
 return [trigger,drawer];
}

function renderMarketOverview(out,report,coverage){
 const markets=report.markets.filter(m=>m.source==='velocity-onchain');
 if(!markets.length)return;
 // The paginated data service reports its per-market limit with the aggregate.
 const hasArchive=Number.isSafeInteger(coverage?.sampleLimitPerMarket)&&coverage.sampleLimitPerMarket>0;
 const overview=el('section',undefined,'observed-overview visual-market');
 const head=el('div',undefined,'market-overview-head');
 if(markets.length>1){
  head.append(el('h3','Market comparison'));
  overview.append(head);
 }
 if(coverage?.truncatedMarkets?.length)overview.append(el('p',
  'Research uses the latest '+coverage.sampleLimitPerMarket+' eligible observations per market. Older observations remain in market history.',
  'market-view-coverage'));
 const grid=el('div',undefined,'market-overview-grid');
 grid.dataset.comparison=String(markets.length>1);
 for(const market of markets){
  const depth=market.views.depth;
  const funding=market.views.funding?.metrics.protocolFunding;
  const name=market.asset+'-PERP';
  const receipts=report.evidence.filter(r=>r.source===market.source&&r.market===market.market);
  const card=el('article',undefined,'market-card');
  const title=el('div',undefined,'market-card-head');
  const marketTitle=el(markets.length===1?'h3':'h4',name);
  title.append(marketTitle,el('span',String(receipts.length)+' finalized '+(receipts.length===1?'receipt':'receipts'),'market-status'));
  const hero=el('div',undefined,'market-hero');
  const primary=el('div',undefined,'insight-main');
  const interest=depth?.metrics.openInterest;
  const reading=el('p',undefined,'insight-reading');
  reading.append(el('strong',interest?.value??'Unavailable','insight-value'));
  if(interest?.value!=null)reading.append(el('small',interest.unit,'insight-unit'));
  const interestLabel=el('p','Open interest','insight-label');
  if(interest?.state==='stale')interestLabel.append(el('span',' · stale at cutoff','reading-age'));
  primary.append(interestLabel,reading);
  hero.append(primary);
  const metrics=el('dl',undefined,'market-metrics');
  for(const [label,reading] of [['Protocol funding',funding],['Last fill',depth?.metrics.lastFill]]){
   const pair=el('div');
   const value=el('dd');
   value.append(el('strong',reading?.value??'Unavailable'));
   if(reading?.value!=null)value.append(el('small',reading.unit));
   const title=el('dt',label);
   if(reading?.state==='stale')title.append(el('span',' · stale','reading-age'));
   pair.append(title,value);
   metrics.append(pair);
  }
  const change=depth?.metrics.openInterestChange;
  if(change?.value!=null){
   const observations=receipts.filter(r=>change.sources.includes(r.receiptDigest)).sort((a,b)=>a.observedAt.localeCompare(b.observedAt));
   const summary=el('p',undefined,'market-change');
   const zero=/^[+-]?0(?:\.0+)?$/.test(change.value);
   const negative=String(change.value).startsWith('-');
   summary.dataset.polarity=zero?'flat':negative?'negative':'positive';
   const signed=zero?'0':negative?'−'+String(change.value).slice(1):'+'+String(change.value).replace(/^\+/,'');
   summary.append(el('small','Change between samples'),el('strong',signed+' '+change.unit));
   if(observations.length===2){
    const period=el('span',undefined,'insight-context');
    period.append(sampleTime(observations[0].observedAt),' → ',sampleTime(observations[1].observedAt));
    summary.append(period);
   }
   primary.append(summary);
  }else{
   primary.append(el('p','Change unavailable at these cutoffs.','insight-context'));
  }
  hero.append(metrics);
  card.append(title,hero);
  const coverage=el('ul',undefined,'market-coverage');
  for(const [label,reading] of [['Funding',funding],['Open interest',depth?.metrics.openInterest],['Resting liquidity',depth?.metrics.latest]]){
   const state=reading?.value==null?'Unavailable':reading.state==='stale'?'Stale at cutoff':'Observed at cutoff';
   const item=el('li');
   item.dataset.available=String(reading?.value!=null);
   item.append(el('span',label),el('strong',state));
   coverage.append(item);
  }
  const charts=el('div',undefined,'market-chart-tabs');
  charts.setAttribute('role','group');
  charts.setAttribute('aria-label',name+' historical measure');
  const plot=el('div',undefined,'market-plot');
  const buttons=[];
  for(const [metric,label] of [['openInterest','Open interest'],['funding','Funding'],['lastFill','Last fill'],['liquidity','Liquidity']]){
   const button=el('button',label);
   button.type='button';
   button.setAttribute('aria-pressed','false');
   button.addEventListener('click',()=>{
    for(const other of buttons)other.setAttribute('aria-pressed',String(other===button));
    const points=metric==='openInterest'?(depth?.series??[]):marketHistory(receipts,metric);
    if(points.length===0){
     plot.replaceChildren(el('p','No eligible '+label.toLowerCase()+' snapshots in this replay.','market-empty'));
    }else{
     const sparse=points.length<=3 && points.every(p=>p.unit===points[0].unit && Number.isFinite(Number(p.value)));
     plot.replaceChildren(sparse?sparseSampleHistory(points,label):observationChart(points,label));
    }
   });
   buttons.push(button);
   charts.append(button);
  }
  card.append(charts,plot,coverage);
  if(receipts.length){
   const history=hasArchive?{market:market.market,asOf:report.asOf,knowledgeAsOf:report.knowledgeAsOf}:null;
   card.append(...marketEvidence(name,receipts,history));
  }
  buttons[0].click();
  grid.append(card);
 }
 overview.append(grid);
 out.append(overview);
}

const measureLabels={
 latest:'Latest reading',change:'Change from prior record',persistence:'Same-sign sample span',
 sampleNotional:'Finalized sample notional',largestHourShare:'Largest UTC hour share',
 quoteChange:'YES buy quote change',depthChange:'Depth change',openInterestChange:'Open interest change',
 historicalExtreme:'Largest sampled absolute basis',protocolFunding:'Last protocol funding',protocolFundingChange:'Change in protocol funding',
 openInterest:'Open interest',lastFill:'Last fill (account field)',lastFillNotional:'Open interest at last-fill price'
};

function observationChart(points,label){
 const values=points.map(p=>Number(p.value)).filter(Number.isFinite);
 const figure=chart({label,aria:label+' sampled observations chart. Exact values are available in the chart readout.',
  points:points.filter(p=>Number.isFinite(Number(p.value))).map(p=>({x:Date.parse(p.at),y:Number(p.value),text:String(p.value)+' '+p.unit,stale:p.state==='stale',detail:p.state+' / '+p.verification})),
  yFormat:v=>formatTick(v),
  caption:points.length+(points.length===1?' sampled point · ':' sampled points · ')+points[0].unit+
   ' · range '+Math.min(...values)+' to '+Math.max(...values)+' · '+points[0].at+' to '+points.at(-1).at+' · hollow markers are stale samples'});
 figure.classList.add('dislocation-chart');
 return figure;
}

function renderDislocation(out,report){
 const nav=el('nav',undefined,'dislocation-tabs');
 nav.setAttribute('aria-label','Dislocation research views');
 const panel=el('div',undefined,'dislocation-panel');
 const evidence=new Map(report.evidence.map(row=>[row.receiptDigest,row]));
 if(!replayWorkspace)out.append(el('p','Scroll tables sideways to inspect every column on narrow screens.','table-hint'));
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
     ' · known '+row.knownAt+(row.source==='velocity-onchain'?' · finalized context slot '+row.slot:row.source==='velocity-liquidation'?' · finalized transaction slot '+row.slot:'')+' · '+row.reference+' · '+metrics.join(', ')),el('code',id,'fingerprint'));
  }
  return details;
 }
 const buttons=new Map();
 function show(key){
  for(const [name,button] of buttons)button.setAttribute('aria-pressed',String(name===key));
  const [name,method]=report.methods[key];
  const methodology=el('details',undefined,'dislocation-evidence');
  methodology.append(el('summary','Method and assumptions'),el('p',method));
  panel.replaceChildren(el('h3',name),methodology);
  const markets=report.markets.filter(m=>m.views[key]);
  if(!markets.length)panel.append(el('p','Unavailable for these cutoffs and market scope.'));
  for(const market of markets){
   const view=market.views[key], card=el('article',undefined,'dislocation-market');
   card.append(el('h4',(market.source.startsWith('velocity-')?market.asset+'-PERP':market.market)+' / '+market.source));
   if(view.note)card.append(el('p',view.note));
   if(view.excluded?.length)card.append(el('p',view.excluded.length+' receipts share ambiguous observation timestamps and were excluded.'));
   const rows=Object.entries(view.metrics).map(([key,m])=>[measureLabels[key]??key,m.value??'—',m.unit??'—',
     m.reason??(m.state+' / '+m.verification),m.at??'—']);
   for(const row of [...(view.comparisons??[]),...(view.scenarios??[])]){
    rows.push([row.peer??row.assumption+' '+row.shock,row.value,row.unit,row.state+' / '+row.verification,row.at]);
   }
   if(replayWorkspace){
    const unavailable=rows.filter(row=>row[1]==='—').length;
    if(unavailable)card.append(el('p',unavailable===rows.length?'No eligible inputs for this view.':
      unavailable+' of '+rows.length+' measures unavailable.','market-view-coverage'));
   }
   const visibleRows=replayWorkspace?rows.filter(row=>row[1]!=='—'):rows;
   if(visibleRows.length){
    const columns=['Measure','Value','Units','Evidence','Observed UTC'];
    const table=researchTable(columns,visibleRows);
    table.classList.add('market-measures');
    for(const tr of table.querySelectorAll('tbody tr'))for(const [i,td] of [...tr.cells].entries())td.dataset.label=columns[i];
    card.append(table);
   }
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

// ── RC 06-M shared chart engine ───────────────────────────────────────────
// Observation charts: right-hand value scale, UTC time or pool-age axis,
// crosshair, live readout and keyboard stepping. Markers only: observations
// are never joined or interpolated across gaps. Shapes as well as colour
// carry state (hollow = stale or close ≥ open). docs/design-system.md §6.
const SVG_NS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs,parent){const n=document.createElementNS(SVG_NS,tag);for(const [k,v] of Object.entries(attrs??{}))n.setAttribute(k,String(v));parent?.append(n);return n;}
function niceScale(min,max,count){
  if(!Number.isFinite(min)||!Number.isFinite(max)){min=0;max=1;}
  if(min===max){const pad=Math.abs(min)*.1||1;min-=pad;max+=pad;}
  const raw=(max-min)/count,mag=10**Math.floor(Math.log10(raw)),norm=raw/mag;
  const step=(norm<=1?1:norm<=2?2:norm<=2.5?2.5:norm<=5?5:10)*mag;
  const lo=Math.floor(min/step+1e-9)*step,hi=Math.ceil(max/step-1e-9)*step,ticks=[];
  for(let v=lo;v<=hi+step*1e-6;v+=step)ticks.push(Number(v.toPrecision(12)));
  return {lo,hi:hi>lo?hi:lo+step,ticks,step};
}
function formatTick(v){
  if(!Number.isFinite(v))return '—';
  const a=Math.abs(v);
  if(a>=1e4)return new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(v);
  return String(Number(v.toPrecision(a>=1?6:4)));
}
function compactUsd(v){return Number.isFinite(v)?(v<0?'-$':'$')+formatTick(Math.abs(v)):'—';}
const DAY=86400000;
function utcLabel(t,span){const s=new Date(t).toISOString();return span<=600000?s.slice(11,19):span<=2*DAY?s.slice(11,16):s.slice(5,10);}
function utcFull(t){return new Date(t).toISOString().replace('T',' ').slice(0,19)+' UTC';}
function timeTicks(lo,hi,max){
  const span=hi-lo,steps=[1e3,5e3,1e4,15e3,3e4,6e4,3e5,9e5,18e5,36e5,108e5,216e5,432e5,DAY,2*DAY,7*DAY,14*DAY,30*DAY,90*DAY];
  const step=steps.find(s=>span/s<=max)??Math.ceil(span/max/DAY)*DAY,out=[];
  for(let t=Math.ceil(lo/step)*step;t<=hi;t+=step)out.push(t);
  return out;
}
function chart({label,aria,caption,points=[],candles=null,missing=[],x='time',xDomain,ageTicks,yFormat=formatTick,yFloor,yCeil,reference=null,height=228}){
  const figure=el('figure',undefined,'chart'),legend=el('div',undefined,'chart-legend'),readout=el('span',undefined,'chart-readout');
  legend.append(el('span',label,'chart-title'),readout);
  const surface=el('div',undefined,'chart-surface');
  surface.tabIndex=0;surface.setAttribute('role','group');
  surface.setAttribute('aria-label',label+' chart. Use left and right arrow keys to step through observations; the readout above announces each value.');
  readout.setAttribute('aria-live','polite');
  figure.append(legend,surface);
  if(caption)figure.append(el('figcaption',caption));
  const series=(candles??points).slice().sort((a,b)=>a.x-b.x);
  const isAge=x==='age',selectedIndex=series.findIndex(p=>p.selected);
  let width=760,active=null,geo=null,lastWidth=0;
  const xText=(v,span)=>isAge?'D'+v:utcLabel(v,span),xFull=v=>isAge?'Day '+v:utcFull(v);
  function describe(i){
    const p=series[i];if(!p)return [];
    if(candles)return [['',xFull(p.x)],['O',yFormat(p.o)],['H',yFormat(p.h)],['L',yFormat(p.l)],['C',yFormat(p.c),p.c<p.o],['V',formatTick(p.v)]];
    return [['',xFull(p.x)],['',p.text??yFormat(p.y)],...(p.detail?[['',p.detail]]:[]),...(p.stale?[['','stale']]:[])];
  }
  function setReadout(i,prefix){
    readout.replaceChildren();
    if(i==null||!series[i]){readout.append(el('span','No observed samples'));return;}
    if(prefix)readout.append(el('span',prefix+':'));
    for(const [k,v,down] of describe(i)){const s=el('span');if(down)s.className='is-down';if(k)s.append(k+' ');s.append(el('b',v));readout.append(' ',s);}
  }
  function draw(){
    const W=Math.max(220,Math.round(width)),H=height;
    let lo,hi;
    if(candles){lo=Math.min(...series.map(p=>p.l));hi=Math.max(...series.map(p=>p.h));}
    else{lo=Math.min(...series.map(p=>p.y));hi=Math.max(...series.map(p=>p.y));}
    if(series.length){const pad=(hi-lo)*.08||Math.abs(hi)*.05;lo-=pad;hi+=pad;}
    if(reference){lo=Math.min(lo,reference.value);hi=Math.max(hi,reference.value);}
    if(yFloor!==undefined&&lo<yFloor&&Math.min(...series.map(p=>candles?p.l:p.y))>=yFloor)lo=yFloor;
    if(yFloor!==undefined)lo=Math.min(lo,yFloor);
    if(yCeil!==undefined)hi=Math.max(hi,yCeil);
    if(!series.length){lo=0;hi=1;}
    const ys=niceScale(lo,hi,H<200?3:4),labels=ys.ticks.map(yFormat);
    const lastLabel=series.length?yFormat(candles?series.at(-1).c:series.at(-1).y):'',padR=Math.max(52,16+8.6*Math.max(lastLabel.length,...labels.map(t=>t.length))),padL=10,padT=15,padB=30;
    const plotB=H-padB,volH=candles?Math.round((plotB-padT)*.2):0,priceB=plotB-volH-(candles?6:0);
    let xlo,xhi;
    if(isAge&&xDomain)[xlo,xhi]=xDomain;
    else{xlo=series.length?series[0].x:0;xhi=series.length?series.at(-1).x:1;}
    if(xlo===xhi){const pad=isAge?1:30*60000;xlo-=pad;xhi+=pad;}
    const inset=14,X=v=>padL+inset+(W-padL-padR-2*inset)*(v-xlo)/(xhi-xlo),Y=v=>priceB-(priceB-padT)*(v-ys.lo)/(ys.hi-ys.lo);
    const root=svgNode('svg',{viewBox:'0 0 '+W+' '+H,width:W,height:H,role:'img','aria-label':aria,class:'research-chart'});
    for(const [i,t] of ys.ticks.entries()){
      const y=Math.round(Y(t))+.5;svgNode('line',{x1:padL,x2:W-padR,y1:y,y2:y,class:'c-grid'},root);
      svgNode('text',{x:W-padR+8,y:y+3.5,class:'c-tick'},root).textContent=labels[i];
    }
    const span=xhi-xlo,xt=isAge?(ageTicks??[]):timeTicks(xlo,xhi,Math.max(2,Math.floor((W-padR)/110)));
    for(const t of xt){
      const xx=Math.round(X(t))+.5;svgNode('line',{x1:xx,x2:xx,y1:padT,y2:plotB,class:'c-grid'},root);
      const tx=xText(t,span),half=4.3*tx.length;
      svgNode('text',{x:Math.min(Math.max(xx,padL+half),W-padR-half),y:H-9,'text-anchor':'middle',class:'c-tick'},root).textContent=tx;
    }
    svgNode('line',{x1:padL,x2:W-padR,y1:plotB+.5,y2:plotB+.5,class:'c-axis'},root);
    svgNode('line',{x1:W-padR+.5,x2:W-padR+.5,y1:padT,y2:plotB,class:'c-axis'},root);
    if(reference){const y=Y(reference.value);svgNode('line',{x1:padL,x2:W-padR,y1:y,y2:y,class:'c-ref'},root);svgNode('text',{x:padL+6,y:y-5,class:'c-ref-label'},root).textContent=reference.label;}
    for(const m of missing){
      if(!Number.isFinite(m))continue;const xx=X(m);
      const g=svgNode('g',{},root);svgNode('path',{d:'M'+(xx-4)+' '+(plotB-4)+'l8 -8M'+(xx-4)+' '+(plotB-12)+'l8 8',class:'c-ref'},g);
      svgNode('title',{},g).textContent=xFull(m)+': missing or not mature — not interpolated';
    }
    const marks=[];
    if(candles){
      const gaps=series.slice(1).map((p,i)=>X(p.x)-X(series[i].x)),bw=Math.max(2,Math.min(14,(gaps.length?Math.min(...gaps):40)*.6));
      const vmax=Math.max(1,...series.map(p=>p.v||0));
      for(const p of series){
        const xx=X(p.x),up=p.c>=p.o,g=svgNode('g',{},root);
        if(volH&&p.v>0)svgNode('rect',{x:xx-bw/2,y:plotB-volH*p.v/vmax,width:bw,height:volH*p.v/vmax,class:'c-vol'},g);
        svgNode('line',{x1:xx,x2:xx,y1:Y(p.h),y2:Y(p.l),class:up?'c-wick-up':'c-wick-down'},g);
        const top=Y(Math.max(p.o,p.c));svgNode('rect',{x:xx-bw/2,y:top,width:bw,height:Math.max(1,Y(Math.min(p.o,p.c))-top),class:up?'c-up':'c-down'},g);
        marks.push({x:xx,y:Y(p.c),node:g});
      }
    }else for(const [i,p] of series.entries()){
      const c=svgNode('circle',{cx:X(p.x),cy:Y(p.y),r:i===selectedIndex?6:4,class:'c-point'+(p.stale?' is-stale':'')+(i===selectedIndex?' is-selected':'')},root);
      svgNode('title',{},c).textContent=xFull(p.x)+': '+(p.text??yFormat(p.y));
      marks.push({x:X(p.x),y:Y(p.y),node:c});
    }
    const tag=(cls,y,text)=>{const g=svgNode('g',{class:'c-tag '+cls},root),w=padR-4;svgNode('rect',{x:W-padR+2,y:y-9,width:w,height:18,rx:2},g);svgNode('text',{x:W-padR+8,y:y+3.5},g).textContent=text;return g;};
    if(series.length){const last=series.at(-1);tag('is-last',Y(candles?last.c:last.y),yFormat(candles?last.c:last.y));}
    if(!series.length)svgNode('text',{x:(W-padR)/2,y:H/2,'text-anchor':'middle',class:'c-empty'},root).textContent='No observed samples';
    const cross=svgNode('g',{visibility:'hidden'},root),vx=svgNode('line',{y1:padT,y2:plotB,class:'c-cross'},cross),hy=svgNode('line',{x1:padL,x2:W-padR,class:'c-cross'},cross);
    const yTag=svgNode('g',{class:'c-tag'},cross),yRect=svgNode('rect',{x:W-padR+2,width:padR-4,height:18,rx:2},yTag),yText=svgNode('text',{x:W-padR+8},yTag);
    const xTag=svgNode('g',{class:'c-tag'},cross),xRect=svgNode('rect',{height:18,rx:2,y:plotB+3},xTag),xTextNode=svgNode('text',{y:plotB+15.5,'text-anchor':'middle'},xTag);
    surface.querySelector('svg')?.remove();
    surface.append(root);
    geo={W,marks,cross,vx,hy,yRect,yText,xRect,xTextNode,span,padL,padR,yValue:i=>candles?series[i].c:series[i].y};
    show(active);
  }
  function show(i){
    if(!geo)return;
    for(const m of geo.marks)m.node.classList?.remove('is-active');
    if(i==null||!geo.marks[i]){geo.cross.setAttribute('visibility','hidden');
      const d=selectedIndex>=0?selectedIndex:series.length-1;setReadout(d>=0?d:null,selectedIndex>=0?'Selected':'Latest');return;}
    const m=geo.marks[i];m.node.classList?.add('is-active');
    geo.cross.setAttribute('visibility','visible');
    for(const [k,v] of [['x1',m.x],['x2',m.x]])geo.vx.setAttribute(k,String(m.x));
    geo.hy.setAttribute('y1',String(m.y));geo.hy.setAttribute('y2',String(m.y));
    geo.yRect.setAttribute('y',String(m.y-9));geo.yText.setAttribute('y',String(m.y+3.5));geo.yText.textContent=yFormat(geo.yValue(i));
    const label=xText(series[i].x,geo.span),w=14+8.6*label.length,cx=Math.min(Math.max(m.x,geo.padL+w/2),geo.W-geo.padR-w/2);
    geo.xRect.setAttribute('x',String(cx-w/2));geo.xRect.setAttribute('width',String(w));geo.xTextNode.setAttribute('x',String(cx));geo.xTextNode.textContent=label;
    setReadout(i);
  }
  function nearest(clientX){
    if(!geo?.marks.length)return null;
    const r=surface.getBoundingClientRect(),px=(clientX-r.left)*geo.W/Math.max(1,r.width);
    let best=0;for(const [i,m] of geo.marks.entries())if(Math.abs(m.x-px)<Math.abs(geo.marks[best].x-px))best=i;
    return best;
  }
  surface.addEventListener('pointermove',e=>{active=nearest(e.clientX);show(active);});
  surface.addEventListener('pointerleave',()=>{active=null;show(null);});
  surface.addEventListener('keydown',e=>{
    if(!series.length)return;
    const n=series.length,keys={ArrowRight:i=>Math.min(n-1,(i??-1)+1),ArrowLeft:i=>Math.max(0,(i??n)-1),Home:()=>0,End:()=>n-1};
    if(e.key==='Escape'){active=null;show(null);return;}
    if(!keys[e.key])return;
    e.preventDefault();active=keys[e.key](active);show(active);
  });
  surface.addEventListener('blur',()=>{active=null;show(null);});
  draw();
  // Redraw outside the observer callback so a resize never re-enters the
  // observation loop (Firefox reports that as an error).
  let resizeFrame=0;
  if(typeof ResizeObserver==='function')new ResizeObserver(entries=>{
    const w=Math.round(entries[0].contentRect.width);
    if(w>0&&Math.abs(w-lastWidth)>2&&!resizeFrame)resizeFrame=requestAnimationFrame(()=>{
      resizeFrame=0;const now=Math.round(surface.getBoundingClientRect().width);
      if(now>0&&Math.abs(now-lastWidth)>2){lastWidth=width=now;draw();}
    });
  }).observe(surface);
  return figure;
}

// ── RC 06-M workspace interactions ────────────────────────────────────────
// Command palette (⌘K / Ctrl+K / "/"), section scroll-spy and breadcrumb.
// Navigation and research actions only; never changes access or credentials.
const palette=$('palette'),paletteInput=$('palette-input'),paletteList=$('palette-list');
const sectionLinks=[...document.querySelectorAll('.research-nav a[href^="#"]')];
const linkLabel=a=>[...a.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
let spyHold=0;
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMac=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent);
for(const k of document.querySelectorAll('[data-shortcut]'))k.textContent=isMac?'⌘K':'Ctrl K';
function goTo(hash){
  const target=document.querySelector(hash);
  if(!target||target.hidden)return;
  target.scrollIntoView({behavior:reducedMotion()?'auto':'smooth',block:'start'});
  if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true});
  history.replaceState(null,'',hash);
  const link=sectionLinks.find(l=>l.getAttribute('href')===hash);
  if(link){spyHold=Date.now()+1200;markSection(link);}
}
function submitForm(hash,form){return ()=>{goTo(hash);$(form).requestSubmit();};}
function paletteCommands(){
  const list=sectionLinks.filter(a=>!a.hidden).map(a=>({label:linkLabel(a),index:a.querySelector('.nav-index')?.textContent??'',kind:'Section',run:()=>goTo(a.getAttribute('href'))}));
  if(!replayWorkspace)list.push({label:'Run Atlas research',kind:'Action',run:submitForm('#atlas','controls')},
    {label:'Find a cohort in the lifecycle matrix',kind:'Action',run:()=>{goTo('#atlas');$('cohort-filter').focus();}},
    {label:'Run intelligence',kind:'Action',run:submitForm('#intelligence','intel-form')});
  list.push({label:'Read derivatives',kind:'Action',run:submitForm('#derivatives','derivative-form')});
  for(const label of ['SOL-PERP','BTC-PERP','ETH-PERP']){
    list.push({label,kind:'Market',run:()=>{
      goTo('#derivatives');
      $('derivative-market').value=label;
      $('derivative-form').requestSubmit();
    }});
  }
  if(demo)list.push({label:'Explore example pool',kind:'Demo',run:()=>{goTo('#atlas');$('demo-example').click();}});
  list.push({label:'Product overview',kind:'Page',run:()=>{location.href='/about';}});
  return list;
}
function fuzzy(text,query){
  text=text.toLowerCase();let at=0,score=0;
  for(const ch of query){const i=text.indexOf(ch,at);if(i<0)return -1;score+=i===at?2:1;at=i+1;}
  return score+(text.startsWith(query)?5:0);
}
let paletteItems=[],paletteIndex=0,paletteReturn=null;
function renderPalette(){
  const q=paletteInput.value.trim().toLowerCase();
  paletteItems=paletteCommands().map(c=>({...c,score:q?fuzzy(c.label+' '+c.kind,q):0})).filter(c=>c.score>=0);
  if(q)paletteItems.sort((a,b)=>b.score-a.score);
  paletteIndex=Math.min(paletteIndex,Math.max(0,paletteItems.length-1));
  paletteList.replaceChildren();
  if(!paletteItems.length){paletteList.append(el('li','No matching sections or actions.','palette-empty'));paletteInput.removeAttribute('aria-activedescendant');return;}
  for(const [i,c] of paletteItems.entries()){
    const li=el('li');li.id='palette-option-'+i;li.setAttribute('role','option');li.setAttribute('aria-selected',String(i===paletteIndex));
    li.append(el('span',c.index||'·','opt-index'),el('span',c.label),el('span',c.kind,'opt-kind'));
    li.addEventListener('pointermove',()=>{if(paletteIndex!==i){paletteIndex=i;markPalette();}});
    li.addEventListener('click',()=>runPalette(i));
    paletteList.append(li);
  }
  markPalette();
}
function markPalette(){
  for(const [i,li] of [...paletteList.querySelectorAll('[role=option]')].entries()){
    li.setAttribute('aria-selected',String(i===paletteIndex));
    if(i===paletteIndex){paletteInput.setAttribute('aria-activedescendant',li.id);li.scrollIntoView({block:'nearest'});}
  }
}
function openPalette(){
  if(palette.open)return;
  paletteReturn=document.activeElement;paletteInput.value='';paletteIndex=0;renderPalette();
  palette.showModal();paletteInput.focus();
}
function runPalette(i){const c=paletteItems[i];if(!c)return;paletteReturn=null;palette.close();c.run();}
palette.addEventListener('close',()=>{paletteReturn?.focus?.();paletteReturn=null;});
palette.addEventListener('click',e=>{if(e.target===palette)palette.close();});
paletteInput.addEventListener('input',()=>{paletteIndex=0;renderPalette();});
paletteInput.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=paletteItems.length;if(!n)return;paletteIndex=(paletteIndex+(e.key==='ArrowDown'?1:n-1))%n;markPalette();}
  else if(e.key==='Enter'){e.preventDefault();runPalette(paletteIndex);}
});
for(const b of document.querySelectorAll('[data-palette-open]'))b.addEventListener('click',openPalette);
document.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()==='k'&&(e.metaKey||e.ctrlKey)&&!e.altKey){e.preventDefault();palette.open?palette.close():openPalette();return;}
  const t=e.target,typing=t instanceof HTMLElement&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  if(e.key==='/'&&!typing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!palette.open){e.preventDefault();openPalette();}
});
// Scroll-spy: highlight the section in view and mirror it in the breadcrumb.
const spyTargets=sectionLinks.map(a=>[document.querySelector(a.getAttribute('href')),a]).filter(([s])=>s);
function markSection(link){
  for(const [,a] of spyTargets)a===link?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current');
  $('crumb').textContent=linkLabel(link);
  const nav=link.parentElement;
  if(nav.scrollWidth>nav.clientWidth+1&&(link.offsetLeft<nav.scrollLeft||link.offsetLeft+link.offsetWidth>nav.scrollLeft+nav.clientWidth))
    nav.scrollTo({left:Math.max(0,link.offsetLeft-16),behavior:reducedMotion()?'auto':'smooth'});
}
let spyFrame=0;
function spySection(){
  spyFrame=0;
  if(Date.now()<spyHold)return;
  const line=(document.querySelector('.topbar')?.offsetHeight||0)+(innerWidth<=1024?60:24)+48;
  let current=spyTargets.find(([sec])=>!sec.hidden)?.[1];
  for(const [sec,a] of spyTargets)if(!sec.hidden&&sec.getBoundingClientRect().top<=line)current=a;
  if(innerHeight+scrollY>=document.documentElement.scrollHeight-2)current=spyTargets.at(-1)?.[1]??current;
  if(current&&current.getAttribute('aria-current')!=='true')markSection(current);
}
addEventListener('scroll',()=>{if(!spyFrame)spyFrame=requestAnimationFrame(spySection);},{passive:true});
addEventListener('resize',()=>{if(!spyFrame)spyFrame=requestAnimationFrame(spySection);});
for(const a of sectionLinks)a.addEventListener('click',()=>{spyHold=Date.now()+1200;markSection(a);});
if(spyTargets[0])markSection(spyTargets[0][1]);


function workspacePreference(name,value){
 try{
  const key='aftermarket:'+name;
  if(value===undefined)return localStorage.getItem(key);
  localStorage.setItem(key,value);
 }catch{}
}
function applyWorkspacePreferences(){
 const dark=workspacePreference('theme')!=='light';
 const collapsed=workspacePreference('sidebar')==='collapsed';
 document.documentElement.dataset.theme=dark?'dark':'light';
 document.body.dataset.workspaceSidebar=collapsed?'collapsed':'expanded';
 $('theme-toggle').textContent=dark?'Light':'Dark';
 $('theme-toggle').setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
 $('workspace-collapse').setAttribute('aria-expanded',String(!collapsed));
 $('workspace-collapse').setAttribute('aria-label',collapsed?'Expand sidebar':'Collapse sidebar');
}
$('theme-toggle').addEventListener('click',()=>{
 workspacePreference('theme',document.documentElement.dataset.theme==='dark'?'light':'dark');
 applyWorkspacePreferences();
});
$('workspace-collapse').addEventListener('click',()=>{
 workspacePreference('sidebar',document.body.dataset.workspaceSidebar==='collapsed'?'expanded':'collapsed');
 applyWorkspacePreferences();
});
applyWorkspacePreferences();

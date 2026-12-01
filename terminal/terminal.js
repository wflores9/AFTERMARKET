'use strict';
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const percent=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1})+'%':'—';
let result=null,request=0,demo=null;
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
  const id=++request;result=null;$('dataset-summary').hidden=true;$('age-profile').replaceChildren();render();$('evidence').replaceChildren(el('h2','Inspect a measurement'),el('p','Select a matrix cell after loading a dataset.'));
  $('status').textContent='Loading research dataset…';$('scope').textContent='Discovered pools only';
  try{
    const query=new URLSearchParams();if($('cutoff').value)query.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());if($('mint').value.trim())query.set('mint',$('mint').value.trim());
    const response=await fetch('/api/atlas?'+query);const data=await response.json();if(id!==request)return;
    if(!response.ok){$('status').textContent=data.error??'Dataset unavailable.';return;}
    result=data;renderDatasetSummary(data);demo=data.datasetMode==='synthetic-demo'?data:null;$('demo-notice').hidden=!demo;$('edition-stamp').textContent=demo?'SYNTHETIC DEMO':'RESEARCH PREVIEW';$('scope').textContent=data.scope;$('status').textContent=data.poolCount+' observed pools · '+data.observationCount+' observations · As of '+data.asOf;render();
  }catch{if(id===request)$('status').textContent='Research service unavailable.';}
}
$('controls').addEventListener('submit',e=>{e.preventDefault();load();});
$('measure').addEventListener('change',()=>{$('evidence').replaceChildren(el('h2','Inspect a measurement'),el('p','Select a matrix cell.'));$('age-profile').replaceChildren();render();});
$('cohort-filter').addEventListener('input',()=>{render();});
load();

async function accountStatus(){
  try{const r=await fetch('/api/account');if(!r.ok)throw Error();const a=await r.json();
    $('account-status').textContent=a.signedIn?'Signed in · '+a.plan+' · Free beta':'Guest researcher · Free beta';
    $('sign-in').hidden=a.signedIn||a.accountAvailable===false;$('sign-out').hidden=!a.signedIn;
  }catch{$('account-status').textContent='Membership service unavailable';}
}
$('sign-in').addEventListener('submit',async e=>{
  e.preventDefault();const invitation=$('invitation').value;$('invitation').value='';
  try{const r=await fetch('/api/account/sign-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invitation})});if(!r.ok){$('account-status').textContent='Invitation unavailable or expired';return;}await accountStatus();}
  catch{$('account-status').textContent='Sign-in unavailable';}
});
$('sign-out').addEventListener('click',async()=>{try{const r=await fetch('/api/account/sign-out',{method:'POST'});if(!r.ok)throw Error();await accountStatus();}catch{$('account-status').textContent='Sign-out unavailable';}});
accountStatus();

function researchForm(form,output,path,params,show){
  let seq=0;
  $(form).addEventListener('submit',async e=>{
    e.preventDefault();const id=++seq,out=$(output);out.textContent='Loading research…';
    try{
      const q=new URLSearchParams(params());if($('cutoff').value)q.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());
      const r=await fetch(path+'?'+q);const data=await r.json();if(id===seq){if(r.ok)show(out,data);else out.textContent=data.error??'Research unavailable';}
    }catch{if(id===seq)out.textContent='Research service unavailable';}
  });
}
researchForm('autopsy-form','autopsy-result','/api/autopsy',()=>({pool:$('autopsy-pool').value.trim()}),renderAutopsy);
researchForm('studio-form','studio-result','/api/studio',()=>{const p={days:$('studio-days').value};if($('studio-venue').value.trim())p.venue=$('studio-venue').value.trim();if($('studio-band').value)p.band=$('studio-band').value;if($('studio-quote').value.trim())p.quoteMint=$('studio-quote').value.trim();return p;},renderStudio);

const usd=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}):'—';
function metricGrid(items){const grid=el('div',undefined,'research-metrics');for(const [name,value] of items){const item=el('div',undefined,'research-metric');item.append(el('small',name),el('strong',value));grid.append(item);}return grid;}
function researchTable(head,rows){const wrap=el('div',undefined,'table-wrap'),table=el('table'),thead=el('thead'),tr=el('tr');for(const h of head)tr.append(el('th',h));thead.append(tr);table.append(thead);const body=el('tbody');for(const row of rows){const r=el('tr');for(const v of row)r.append(el('td',v));body.append(r);}table.append(body);wrap.append(table);return wrap;}
function modeLabel(out,data){if(data.datasetMode==='synthetic-demo')out.append(el('p','SYNTHETIC DATA — demonstration only','demo-label'));}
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
  const s=$('dataset-summary');s.replaceChildren(metricGrid([['Dataset',data.datasetMode==='synthetic-demo'?'Synthetic demo':'Observed'],['Discovered pools',data.poolCount],['Observations',data.observationCount],['Cohort groups',data.groups.length]]));s.hidden=false;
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

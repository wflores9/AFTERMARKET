'use strict';
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const percent=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1})+'%':'—';
let result=null,request=0;
const measureNames={medianRetentionPct:'Liquidity retained',observedActivePct:'Observed activity',activityCoveragePct:'Activity coverage',retentionCoveragePct:'Retention coverage'};
function coverage(c,m){return m==='medianRetentionPct'||m==='retentionCoveragePct'?c.retentionCoveragePct:c.activityCoveragePct;}
function inspect(group,c){
  const m=$('measure').value,e=$('evidence');
  e.replaceChildren(el('p','03 / EVIDENCE DESK','eyebrow'),el('h2',measureNames[m]+' / D'+c.day),el('p',group.key.join(' / ')),el('p','Value: '+percent(c[m])+' · Coverage: '+percent(coverage(c,m))),el('p','Discovered pools: '+c.total+' · Mature: '+c.mature+' · Not mature: '+c.notMature),el('p','Observed active: '+c.active+' · Inactive: '+c.inactive+' · Unknown activity: '+c.unknown),el('small','Cutoff: '+result.asOf+' · '+result.methodology+' · Descriptive pool observations, not investment advice.'));
}
function render(){
  const tbody=$('matrix').tBodies[0];tbody.replaceChildren();$('matches').replaceChildren();
  if(!result)return;
  const m=$('measure').value;
  for(const g of result.groups){
    const tr=el('tr');tr.append(el('td',g.key.map(x=>x??'Unknown venue').join(' / ')));
    for(const c of g.cells){
      const td=el('td'),b=el('button');b.type='button';const state=c.mature===0?'immature':c[m]===null?'missing':'measured';
      td.dataset.state=state;b.append(el('span',state==='immature'?'○':percent(c[m]),'value'),el('span',state==='immature'?'Not mature':percent(coverage(c,m))+' coverage · n='+c.mature,'cell-meta'));
      b.addEventListener('click',()=>inspect(g,c));td.append(b);tr.append(td);
    }tbody.append(tr);
  }
  if(!result.groups.length){const tr=el('tr'),td=el('td','No observed pools at this cutoff.');td.colSpan=6;tr.append(td);tbody.append(tr);}
  for(const match of result.matches){
    const a=el('article');a.append(el('strong',match.pool),el('p','Venue: '+(match.dex??'Unknown')+' · quote: '+match.quoteMint));
    a.append(el('p',match.ages.map(c=>'D'+c.horizonDays+' '+(c.mature?percent(c.retention):'not mature')).join(' | ')));$('matches').append(a);
  }
  if(result.searchMint&&!result.matches.length)$('matches').append(el('p','No matching pools in the observed dataset at this cutoff.'));
}
async function load(){
  const id=++request;result=null;render();$('evidence').replaceChildren(el('h2','Inspect a measurement'),el('p','Select a matrix cell after loading a dataset.'));
  $('status').textContent='Loading research dataset…';$('scope').textContent='Discovered pools only';
  try{
    const query=new URLSearchParams();if($('cutoff').value)query.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());if($('mint').value.trim())query.set('mint',$('mint').value.trim());
    const response=await fetch('/api/atlas?'+query);const data=await response.json();if(id!==request)return;
    if(!response.ok){$('status').textContent=data.error??'Dataset unavailable.';return;}
    result=data;$('scope').textContent=data.scope;$('status').textContent=data.poolCount+' observed pools · '+data.observationCount+' observations · As of '+data.asOf;render();
  }catch{if(id===request)$('status').textContent='Research service unavailable.';}
}
$('controls').addEventListener('submit',e=>{e.preventDefault();load();});
$('measure').addEventListener('change',()=>{$('evidence').replaceChildren(el('h2','Inspect a measurement'),el('p','Select a matrix cell.'));render();});
load();

async function accountStatus(){
  try{const r=await fetch('/api/account');if(!r.ok)throw Error();const a=await r.json();
    $('account-status').textContent=a.signedIn?'Signed in · '+a.plan+' · Free beta':'Guest researcher · Free beta';
    $('sign-in').hidden=a.signedIn;$('sign-out').hidden=!a.signedIn;
  }catch{$('account-status').textContent='Membership service unavailable';}
}
$('sign-in').addEventListener('submit',async e=>{
  e.preventDefault();const invitation=$('invitation').value;$('invitation').value='';
  try{const r=await fetch('/api/account/sign-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invitation})});if(!r.ok){$('account-status').textContent='Invitation unavailable or expired';return;}await accountStatus();}
  catch{$('account-status').textContent='Sign-in unavailable';}
});
$('sign-out').addEventListener('click',async()=>{try{const r=await fetch('/api/account/sign-out',{method:'POST'});if(!r.ok)throw Error();await accountStatus();}catch{$('account-status').textContent='Sign-out unavailable';}});
accountStatus();

function researchForm(form,output,path,params){
  let seq=0;
  $(form).addEventListener('submit',async e=>{
    e.preventDefault();const id=++seq,out=$(output);out.textContent='Loading research…';
    try{
      const q=new URLSearchParams(params());if($('cutoff').value)q.set('asOf',new Date($('cutoff').value+'T23:59:59.999Z').toISOString());
      const r=await fetch(path+'?'+q);const data=await r.json();if(id===seq)out.textContent=r.ok?JSON.stringify(data,null,2):data.error??'Research unavailable';
    }catch{if(id===seq)out.textContent='Research service unavailable';}
  });
}
researchForm('autopsy-form','autopsy-result','/api/autopsy',()=>({pool:$('autopsy-pool').value.trim()}));
researchForm('studio-form','studio-result','/api/studio',()=>{const p={days:$('studio-days').value};if($('studio-venue').value.trim())p.venue=$('studio-venue').value.trim();if($('studio-band').value)p.band=$('studio-band').value;return p;});

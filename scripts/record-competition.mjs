// Solana Perps and Prediction Markets competition recording (about 3 minutes).
//
//   node scripts/record-competition.mjs rehearsal
//     Records the public synthetic demonstration for pacing and visual review.
//     Output is named "rehearsal-synthetic" and must never be submitted.
//
//   AM_RECORDING_ORIGIN=http://127.0.0.1:4173 AM_RECORDING_RESEARCH_TOKEN=… \
//   node scripts/record-competition.mjs observed
//     Records the private Solana research terminal. Fails closed before any
//     frame is captured unless the API returns observed, solana-competition
//     derivatives evidence containing finalized velocity-onchain receipts.
//     The token is typed into the masked field and never printed or stored.
//
// Scope: Solana competition products only (competition isolation, AGENTS §9).
// The script reads; it never collects, signs, writes or changes access.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdir,rename,readdir,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const mode=process.argv[2];
if(!['rehearsal','observed'].includes(mode)){console.error('Usage: record-competition.mjs rehearsal|observed');process.exit(2);}
if(process.env.AM_QUALIFY_BROWSERS_PATH)process.env.PLAYWRIGHT_BROWSERS_PATH=process.env.AM_QUALIFY_BROWSERS_PATH;
const {chromium}=await import('playwright-core');
const out=join('data','recording');
await mkdir(out,{recursive:true,mode:0o700});

let origin,server,token=null;
if(mode==='rehearsal'){
  const {terminalHandler}=await import('../src/terminal.mjs');
  server=createServer((req,res)=>handle(req,res));
  let handle;server.listen(0,'127.0.0.1');await once(server,'listening');
  const host='127.0.0.1:'+server.address().port;origin='http://'+host;
  handle=terminalHandler({demo:true,originHost:host});
}else{
  origin=process.env.AM_RECORDING_ORIGIN??'';
  token=process.env.AM_RECORDING_RESEARCH_TOKEN??'';
  const url=new URL(origin);
  const approved=process.env.AM_TERMINAL_HTTPS_ORIGIN;
  if(!(url.protocol==='http:'&&url.hostname==='127.0.0.1'||approved&&url.origin===approved)||url.origin!==origin)
    throw Error('Recording origin must be the loopback terminal or the approved HTTPS origin');
  if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Private research token required');
  // Preflight: genuine finalized Solana observations or no recording.
  const response=await fetch(origin+'/api/derivatives',{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store'});
  const data=await response.json();
  const receipts=data.dislocation?.evidence??[];
  const finalized=receipts.filter(r=>r.scope==='solana-competition'&&r.source==='velocity-onchain'&&r.finality==='finalized');
  if(!response.ok||data.datasetMode!=='observed'||data.dislocation?.datasetMode!=='observed'||finalized.length!==receipts.length||!finalized.length)
    throw Error('Observed finalized Solana evidence unavailable; recording refused');
  console.log('Preflight: '+finalized.length+' finalized velocity-onchain receipts, slots '+
    [...new Set(finalized.map(r=>r.slot))].sort((a,b)=>a-b).join(', ')+' · fingerprint '+data.dislocation.fingerprint);
}

const browser=await chromium.launch({executablePath:process.env.AM_QUALIFY_CHROMIUM||'/usr/bin/google-chrome',headless:true,
  args:['--disable-background-networking','--hide-scrollbars']});
const size={width:1920,height:1080};
const context=await browser.newContext({viewport:size,deviceScaleFactor:1,recordVideo:{dir:out,size},serviceWorkers:'block'});
await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(origin).origin?route.continue():route.abort());
const page=await context.newPage();
const hold=ms=>page.waitForTimeout(ms);
const scene=[];const started=Date.now();
const mark=name=>{scene.push([((Date.now()-started)/1000).toFixed(1),name]);console.log(scene.at(-1).join('s  '));};
const scrollTo=async selector=>{await page.locator(selector).evaluate(n=>n.scrollIntoView({behavior:'smooth',block:'start'}));await hold(1400);};
const sweep=async(surface,steps,ms)=>{await surface.focus();await page.keyboard.press('Home');for(let i=0;i<steps;i++){await hold(ms);await page.keyboard.press('ArrowRight');}};

try{
  mark('01 Product — Beyond the launch');
  await page.goto(origin+'/about');await hold(9000);
  await scrollTo('#standard');await hold(9000);

  mark('02 Research workspace');
  await page.goto(origin+'/');await page.waitForFunction(()=>!/Loading/.test(document.querySelector('#status').textContent));
  await hold(5000);
  if(token){
    await page.getByLabel('Private research token').fill(token);
    await page.getByRole('button',{name:'Unlock research'}).click();await hold(2500);
  }
  mark('03 Command palette → Derivatives');
  await page.keyboard.press('Control+k');await hold(1200);
  await page.keyboard.type('derivatives',{delay:110});await hold(1200);
  await page.keyboard.press('Enter');await hold(2500);
  await page.getByRole('button',{name:'Read derivatives'}).click();
  const result=page.locator('#derivative-result');
  await result.locator('.dislocation-tabs').waitFor();await hold(3000);

  const views=[['Funding Intelligence',26000],['Basis Monitor',16000],['Liquidation Intelligence',16000],
    ['Probability Intelligence',16000],['Market Depth',15000],['Stress Lab',15000]];
  for(const [name,ms] of views){
    mark('04 '+name);
    await result.getByRole('button',{name,exact:true}).click();
    await result.getByRole('heading',{name,exact:true}).waitFor();
    await result.locator('.dislocation-tabs').evaluate(n=>n.scrollIntoView({behavior:'smooth',block:'start'}));
    await hold(2500);
    const chart=result.locator('.dislocation-panel .chart-surface').first();
    if(await chart.count()){
      await chart.evaluate(n=>n.scrollIntoView({behavior:'smooth',block:'center'}));await hold(1200);
      await sweep(chart,6,Math.max(500,(ms-6000)/6));
    }else await hold(ms-4000);
    if(name==='Funding Intelligence'){
      const receipts=result.locator('.dislocation-panel details summary',{hasText:/source receipts/}).first();
      if(await receipts.count()){await receipts.evaluate(n=>n.scrollIntoView({behavior:'smooth',block:'center'}));await hold(1000);await receipts.click();await hold(6000);}
    }
    await hold(1500);
  }
  mark('05 Research fingerprint and cutoffs');
  const fingerprint=result.locator('summary',{hasText:'Research fingerprint'});
  await fingerprint.evaluate(n=>n.scrollIntoView({behavior:'smooth',block:'center'}));await fingerprint.click();await hold(7000);

  mark('06 Research standard');
  await page.keyboard.press('Control+k');await hold(800);
  await page.keyboard.type('method',{delay:110});await page.keyboard.press('Enter');await hold(11000);
  mark('07 Close');
  await page.goto(origin+'/about');await scrollTo('.cta-band');await hold(7000);
}finally{
  const video=page.video();
  await context.close();await browser.close();server?.close();
  const raw=await video.path();
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const file=join(out,'aftermarket-solana-'+(mode==='rehearsal'?'rehearsal-synthetic':'observed')+'-'+stamp+'.webm');
  await rename(raw,file);
  for(const stray of await readdir(out))if(/^[0-9a-f]{32}\.webm$/.test(stray))await rm(join(out,stray));
  const bytes=await readFile(file);
  console.log('Recording '+file+' · '+((Date.now()-started)/1000).toFixed(1)+'s · SHA-256 '+createHash('sha256').update(bytes).digest('hex'));
}

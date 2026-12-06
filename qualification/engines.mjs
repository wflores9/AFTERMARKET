// RC 06-N cross-engine qualification: Chromium, Firefox and WebKit at desktop,
// tablet and mobile widths. Core research flows, deterministic OHLCV fixture
// rendering and automated accessibility checks. Engines other than the host
// Chromium come from AM_QUALIFY_BROWSERS_PATH (a private Playwright browsers
// directory); missing engines fail mandatory qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {terminalHandler} from '../src/terminal.mjs';

// Playwright resolves its browsers directory when loaded, so set it first.
if(process.env.AM_QUALIFY_BROWSERS_PATH)process.env.PLAYWRIGHT_BROWSERS_PATH=process.env.AM_QUALIFY_BROWSERS_PATH;
const {chromium,firefox,webkit}=await import('playwright-core');

// Deterministic synthetic OHLCV fixture: 24 hourly bars with alternating
// direction and one excluded conflicting hour (index 13). Never observed data.
export const OHLCV_START=Date.UTC(2026,10,29,0)/1000;
export function ohlcvFixture(){
  const bars=[];
  for(let i=0;i<24;i++){
    if(i===13)continue;
    const open=100+i*0.5,close=i%3===0?open-1.25:open+0.75;
    bars.push({timestamp:OHLCV_START+i*3600,open,high:Math.max(open,close)+0.5,low:Math.min(open,close)-0.5,close,volume:1000+i*25});
  }
  return {bars,conflicts:[{timestamp:OHLCV_START+13*3600}]};
}

// In-page audit: names, labels, landmarks, ids, headings and text contrast.
function audit(){
  const issues=[];
  const visible=n=>{const closed=n.closest('details:not([open])');if(closed&&!closed.querySelector('summary')?.contains(n))return false;const r=n.getBoundingClientRect(),s=getComputedStyle(n);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
  const name=n=>(n.getAttribute('aria-label')||n.labels?.[0]?.textContent||n.getAttribute('aria-labelledby')&&document.getElementById(n.getAttribute('aria-labelledby'))?.textContent||n.getAttribute('title')||n.textContent||n.getAttribute('alt')||'').trim();
  if(!document.documentElement.lang)issues.push('missing html lang');
  for(const n of document.querySelectorAll('input,select,textarea'))if(visible(n)&&!name(n))issues.push('unlabelled control #'+n.id);
  for(const n of document.querySelectorAll('button,a[href]'))if(visible(n)&&!name(n))issues.push('unnamed '+n.tagName+' '+n.outerHTML.slice(0,60));
  for(const n of document.querySelectorAll('img'))if(!n.hasAttribute('alt'))issues.push('img without alt');
  for(const n of document.querySelectorAll('svg[role=img]'))if(!n.getAttribute('aria-label'))issues.push('chart without accessible name');
  const ids=[...document.querySelectorAll('[id]')].map(n=>n.id);
  for(const id of new Set(ids))if(ids.filter(x=>x===id).length>1)issues.push('duplicate id '+id);
  if(document.querySelectorAll('h1').length!==1)issues.push('expected one h1');
  if(!document.querySelector('main'))issues.push('missing main landmark');
  let last=1;
  for(const h of document.querySelectorAll('main h1,main h2,main h3,main h4')){
    const level=Number(h.tagName[1]);if(visible(h)&&level>last+1)issues.push('heading skips to '+h.tagName+': '+h.textContent.slice(0,40));if(visible(h))last=level;
  }
  const rgb=c=>{const m=c.match(/[\d.]+/g)?.map(Number)??[0,0,0,0];return {r:m[0],g:m[1],b:m[2],a:m.length>3?m[3]:1};};
  const lum=({r,g,b})=>[r,g,b].map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const backdrop=n=>{for(let e=n;e;e=e.parentElement){const s=getComputedStyle(e);if(s.backgroundImage!=='none')return null;const c=rgb(s.backgroundColor);if(c.a>=.99)return c;}return {r:255,g:255,b:255,a:1};};
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let checked=0;
  for(let t;(t=walker.nextNode());){
    const n=t.parentElement;if(!t.textContent.trim()||!n||n.closest('svg,[hidden],dialog:not([open]),option')||!visible(n))continue;
    if(n.closest('button:disabled,select:disabled,input:disabled'))continue;
    const s=getComputedStyle(n),bg=backdrop(n);if(!bg||Number(s.opacity)<1)continue;
    const fg=rgb(s.color),size=parseFloat(s.fontSize),bold=Number(s.fontWeight)>=700;
    const l1=lum(fg),l2=lum(bg),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05),need=size>=24||bold&&size>=18.66?3:4.5;
    checked++;
    if(ratio<need)issues.push('contrast '+ratio.toFixed(2)+' < '+need+' "'+t.textContent.trim().slice(0,40)+'"');
  }
  return {issues:[...new Set(issues)],checked};
}

const engines=[['chromium',chromium,{executablePath:process.env.AM_QUALIFY_CHROMIUM||'/usr/bin/google-chrome',chromiumSandbox:true,args:['--disable-background-networking']}],
  ['firefox',firefox,{}],['webkit',webkit,{executablePath:webkit.executablePath()}]];
const viewports=[['desktop',1440,900],['tablet',820,1180],['mobile',390,844]];

for(const [engine,type,launch] of engines){
  test('cross-engine qualification: '+engine,async t=>{
    let browser;
    try{browser=await type.launch({headless:true,...launch});}
    catch(error){throw Error(engine+' unavailable: '+String(error.message).split('\n')[0]);}
    let handle;const server=createServer((req,res)=>handle(req,res));
    try{
      server.listen(0,'127.0.0.1');await once(server,'listening');
      const host='127.0.0.1:'+server.address().port,origin='http://'+host;
      handle=terminalHandler({demo:true,originHost:host});
      const screenshots=process.env.AM_QUALIFICATION_SCREENSHOTS;
      if(screenshots)await mkdir(screenshots,{recursive:true,mode:0o700});
      t.diagnostic(engine+' '+browser.version());
      for(const [device,width,height] of viewports){
        await t.test(device,async t=>{
          const mobile=device!=='desktop';
          const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:mobile,
            ...(engine==='firefox'?{}:{isMobile:mobile}),serviceWorkers:'block',reducedMotion:'reduce'});
          const errors=[],external=[];
          page.on('pageerror',e=>errors.push(e.message));
          await page.route('**/*',async route=>{
            const url=new URL(route.request().url());
            if(url.origin!==origin){external.push(url.href);return route.abort();}
            if(url.pathname!=='/api/intelligence')return route.continue();
            // Inject the deterministic OHLCV fixture into the synthetic report only.
            const response=await route.fetch(),body=await response.json();
            if(response.ok()&&body.report?.datasetMode==='synthetic-demo')body.report.evidence.historical=ohlcvFixture();
            return route.fulfill({response,json:body});
          });
          const capture=async(name,locator)=>{
            if(!screenshots)return;
            const file=join(screenshots,engine+'-'+device+'-'+name+'.png');
            const bytes=await (locator??page).screenshot({path:file,animations:'disabled'});
            t.diagnostic(file+' SHA-256 '+createHash('sha256').update(bytes).digest('hex'));
          };
          try{
            await page.goto(origin);
            await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('9 observed pools'));
            assert.ok(await page.getByText('SYNTHETIC DEMONSTRATION',{exact:true}).isVisible());
            await page.locator('#matrix tbody button').first().click();
            assert.ok(await page.locator('#evidence dl dt').count()>=7);
            const surface=page.locator('#age-profile .chart-surface');
            await surface.focus();await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');
            assert.match(await page.locator('#age-profile .chart-readout').textContent(),/Day 3/);
            await page.locator('body').click({position:{x:2,y:height-2}});
            await page.keyboard.press('Control+k');
            await page.getByRole('dialog',{name:'Command palette'}).waitFor();
            await page.keyboard.type('liquidity lab');await page.keyboard.press('Enter');
            await page.waitForFunction(()=>location.hash==='#liquidity');
            await page.locator('#demo-example').click();
            await page.getByRole('button',{name:'Run intelligence'}).click();
            await page.getByRole('heading',{name:'Research Ledger'}).waitFor();
            // OHLCV fixture: labelled synthetic, 23 candles, gap not interpolated.
            const intel=page.locator('#intel-result');
            assert.ok(await intel.getByRole('heading',{name:'Historical OHLCV (synthetic fixture)'}).isVisible());
            assert.equal(await intel.getByText('Historical CoinGecko',{exact:false}).count(),0);
            const candles=intel.getByRole('img',{name:/^Synthetic hourly candles/});
            assert.ok(await candles.isVisible());
            const fixture=ohlcvFixture(),up=fixture.bars.filter(b=>b.close>=b.open).length;
            assert.equal(await candles.locator('rect.c-up').count(),up);
            assert.equal(await candles.locator('rect.c-down').count(),fixture.bars.length-up);
            assert.equal(await candles.locator('rect.c-vol').count(),fixture.bars.length);
            assert.equal(await candles.locator('polyline,path:not(.c-ref)').count(),0);
            const ohlc=intel.locator('.chart',{has:page.getByRole('img',{name:/^Synthetic hourly candles/})});
            await page.mouse.move(1,1);
            await ohlc.locator('.chart-surface').press('End');
            const lastBar=fixture.bars.at(-1);
            const readout=await ohlc.locator('.chart-readout').textContent();
            assert.match(readout,/2026-11-29 23:00:00 UTC/);
            assert.ok(readout.includes('C $'+lastBar.close)&&readout.includes('O $'+lastBar.open),readout);
            await ohlc.locator('.chart-surface').press('Home');
            assert.match(await ohlc.locator('.chart-readout').textContent(),/2026-11-29 00:00:00 UTC.*O \$100 .*C \$98\.75/);
            assert.ok(await intel.getByText('SYNTHETIC DATA — demonstration only',{exact:true}).isVisible());
            await capture('ohlcv',ohlc);
            await page.getByRole('button',{name:'Read derivatives'}).click();
            const derivatives=page.locator('#derivative-result');
            for(const name of ['Funding Intelligence','Basis Monitor','Liquidation Intelligence','Probability Intelligence','Market Depth','Stress Lab']){
              await derivatives.getByRole('button',{name,exact:true}).click();
              await derivatives.getByRole('heading',{name,exact:true}).waitFor();
            }
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
            const terminal=await page.evaluate(audit);
            t.diagnostic(engine+' '+device+' terminal text nodes contrast-checked '+terminal.checked);
            assert.deepEqual(terminal.issues,[]);
            if(device==='desktop'){
              await page.getByRole('button',{name:'Switch to light mode'}).click();
              assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
              await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
              const dark=await page.evaluate(audit);
              t.diagnostic(engine+' light workspace text nodes contrast-checked '+dark.checked);
              assert.deepEqual(dark.issues,[]);
              await page.getByRole('button',{name:'Switch to dark mode'}).click();
            }
            // Keyboard: skip link is first in the tab order and visibly focused.
            await page.goto(origin);
            await page.keyboard.press('Tab');
            // The Linux WebKit platform excludes links from sequential Tab focus.
            if(engine==='webkit')await page.locator('.skip').focus();
            assert.equal(await page.evaluate(()=>document.activeElement.className),'skip');
            await page.waitForFunction(()=>document.activeElement.getBoundingClientRect().top>=0);
            assert.notEqual(await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle),'none');
            await capture('workspace');
            await page.goto(origin+'/about');
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
            const about=await page.evaluate(audit);
            assert.deepEqual(about.issues,[]);
            await capture('about');
            assert.deepEqual(errors,[]);
            assert.deepEqual(external,[]);
          }finally{await page.close();}
        });
      }
    }finally{
      await browser.close();
      if(server.listening)await new Promise(r=>server.close(r));
    }
  });
}

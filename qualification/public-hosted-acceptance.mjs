import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const pw=require('playwright-core');
const URL=process.env.AM_PUBLIC_URL??'https://research.blockchain-d7e.workers.dev/';
const SHOTS=process.env.AM_EVIDENCE_DIR??'.';
const FF_PROFILE=process.env.AM_FIREFOX_PROFILE; // optional NSS profile carrying a TLS-inspecting proxy CA
const widths=[[1366,900,'desktop'],[820,1180,'tablet'],[390,844,'mobile']];
// Live, unauthenticated acceptance of the public research workspace.
// Console output that appears only during page.screenshot (Playwright style injection under a strict CSP) is reported separately and does not fail the check.
const out=[];let fail=0;
for(const name of ['chromium','firefox','webkit']){
  const browser=name==='firefox'&&FF_PROFILE?null:await pw[name].launch();
  for(const [w,h,label] of widths){
    const ctx=name==='firefox'&&FF_PROFILE?await pw.firefox.launchPersistentContext(FF_PROFILE,{viewport:{width:w,height:h},deviceScaleFactor:1}):await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1});
    try{
    const page=await ctx.newPage();const errors=[];const csp=[];const bad=[];
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160)+' @'+JSON.stringify(m.location()));if(/Content.Security/i.test(m.text()))csp.push(m.text().slice(0,100)+' @'+JSON.stringify(m.location()));});
    await page.addInitScript(()=>{window.__v=[];document.addEventListener('securitypolicyviolation',e=>window.__v.push(e.violatedDirective+' '+e.blockedURI+' '+e.sourceFile+':'+e.lineNumber),true);});
    page.on('pageerror',e=>errors.push('pageerror:'+e.message.slice(0,160)));
    page.on('response',r=>{if(r.status()>=400&&!r.url().includes('/api/atlas'))bad.push(r.status()+' '+r.url());});
    const resp=await page.goto(URL,{waitUntil:'networkidle'});
    const finalUrl=page.url();
    await page.waitForFunction(()=>document.body.innerText.includes('Public access'),null,{timeout:20000}).catch(()=>{});
    const text=await page.evaluate(()=>document.body.innerText);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    const status=/Public access · Finalized on-chain replay/.test(text);
    const sel=page.getByLabel('Instrument');
    const useSelect=await sel.isVisible().catch(()=>false);
    let markets;
    if(useSelect){
      const options=await sel.evaluate(e=>[...e.options].map(o=>o.textContent.trim()));
      markets=['SOL','BTC','ETH'].filter(a=>options.some(o=>o.includes(a)));
      await sel.selectOption({label:'BTC-PERP'});
    }else{
      markets=[];for(const a of ['SOL','BTC','ETH'])if(await page.getByRole('button',{name:a,exact:true}).isVisible().catch(()=>false))markets.push(a);
      await page.getByRole('button',{name:'BTC',exact:true}).click();
    }
    await page.getByRole('button',{name:'Read derivatives'}).click();
    await page.waitForFunction(()=>[...document.querySelectorAll('h2,h3,strong,span,div')].some(e=>e.childElementCount===0&&e.textContent.trim()==='BTC-PERP'),null,{timeout:15000});
    const btcText=await page.evaluate(()=>document.body.innerText);
    const switched=/BTC-PERP/.test(btcText)&&/Open interest/.test(btcText)&&/BTC/.test(btcText);
    const leaked=/jupiter-spot|velocity-liquidation|Owner access required/i.test(text);
    const unavailable=(text.match(/Unavailable/gi)||[]).length;
    const domViolations=await page.evaluate(()=>window.__v);
    const preShotErrors=[...errors],preShotCsp=[...csp];
    await page.screenshot({path:`${SHOTS}/${name}-${label}.png`,fullPage:false});
    const ok=resp.status()===200&&finalUrl===URL&&status&&markets.length===3&&switched&&!leaked&&overflow<=1&&!preShotErrors.length&&!preShotCsp.length&&!domViolations.length&&!bad.length;
    if(!ok)fail++;
    out.push({engine:name,width:w,http:resp.status(),finalUrl:finalUrl===URL,status,markets:markets.join('/'),switched,leaked,overflow,unavailable,control:useSelect?'select':'segmented',errors:preShotErrors,csp:preShotCsp,screenshotOnlyConsole:errors.length-preShotErrors.length,domViolations,bad,ok});
    }catch(e){fail++;out.push({engine:name,width:w,error:e.message.split('\n')[0]});}
    await ctx.close();
  }
  if(browser)await browser.close();
}
console.log(JSON.stringify(out,null,1));console.log('FAILURES',fail);process.exit(fail?1:0);

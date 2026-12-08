// RC 09 authenticated hosted acceptance for https://research.blockchain-d7e.workers.dev.
// Reuses existing access only: the owner's current Cloudflare Access session cookie and the
// existing private research token. Neither value is printed, stored or sent to another origin.
//
//   AM_ACCESS_COOKIE=<CF_Authorization value> AM_RESEARCH_TOKEN_VALUE=<token> \
//   PLAYWRIGHT_BROWSERS_PATH=/opt/am-pw node qualification/rc09-hosted-acceptance.mjs
// Run as an unprivileged account so the Chromium sandbox stays enabled.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import * as engines from 'playwright-core';

const origin='https://research.blockchain-d7e.workers.dev';
const cookie=process.env.AM_ACCESS_COOKIE??'',token=process.env.AM_RESEARCH_TOKEN_VALUE??'';
if(!/^[A-Za-z0-9._-]{100,8192}$/.test(cookie))throw Error('Owner Access session cookie required');
if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Private research token required');
const names=(process.env.AM_RC09_ENGINES??'chromium,firefox,webkit').split(',');
const evidence={origin,startedAt:new Date().toISOString(),passes:[]};
for(const engine of names){
  const browser=await engines[engine].launch({headless:true,...engine==='chromium'?{chromiumSandbox:true}:{}});
  try{
    for(const [width,height,mobile] of [[1440,900,false],[390,844,true]]){
      const context=await browser.newContext({viewport:{width,height},...engine==='firefox'?{}:{isMobile:mobile},hasTouch:mobile,serviceWorkers:'block'});
      const foreign=[];
      try{
        await context.addCookies([{name:'CF_Authorization',value:cookie,domain:new URL(origin).hostname,path:'/',secure:true,httpOnly:true,sameSite:'Lax'}]);
        await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(foreign.push(new URL(route.request().url()).origin),route.abort()));
        const page=await context.newPage();
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        assert.equal((await page.goto(origin)).status(),200,'Access session rejected');
        await page.locator('#research-token').fill(token);
        const reply=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/derivatives');
        await page.getByRole('button',{name:'Unlock research'}).click();
        const response=await reply;
        assert.equal(response.status(),200);
        const data=await response.json();
        assert.equal(data.datasetMode,'observed');
        const native=data.markets.filter(m=>m.source==='velocity-onchain');
        assert.ok(native.length>=1&&native.every(m=>m.finality==='finalized'),'finalized native receipts');
        const newest=Math.max(...native.map(m=>Date.parse(m.observedAt)));
        assert.ok(Date.now()-newest<2*3600000,'native receipts are fresh');
        const spot=data.markets.filter(m=>m.source==='jupiter-spot');
        const liquidations=data.dislocation.evidence.filter(e=>e.source==='velocity-liquidation');
        assert.ok(liquidations.every(e=>e.finality==='finalized'));
        await page.getByText('Owner access · Research unlocked',{exact:true}).waitFor();
        if(spot.length)await page.getByRole('region',{name:'SOL spot receipt'}).waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
        assert.deepEqual(errors,[]);assert.deepEqual(foreign,[]);
        const pass={engine,viewport:width+'x'+height,fingerprint:data.dislocation.fingerprint,
          native:native.map(m=>({asset:m.asset,slot:m.slot,observedAt:m.observedAt,receiptDigest:m.receiptDigest})),
          spot:spot.map(m=>({slot:m.slot,state:m.state,receiptDigest:m.receiptDigest})),
          liquidations:liquidations.map(e=>({market:e.market,record:e.record,receiptDigest:e.receiptDigest}))};
        evidence.passes.push(pass);
        console.log(engine+' '+(mobile?'mobile':'desktop')+' hosted acceptance passed · native '+native.length+' · spot '+spot.length+' · liquidations '+liquidations.length);
      }finally{await context.close();}
    }
  }finally{await browser.close();}
}
evidence.finishedAt=new Date().toISOString();
const text=JSON.stringify(evidence,null,2)+'\n';
await mkdir('data/qualification',{recursive:true,mode:0o700});
const file='data/qualification/rc09-hosted-'+evidence.startedAt.replace(/[:.]/g,'-')+'.json';
await writeFile(file,text,{mode:0o600});
console.log('Evidence '+file+' · SHA-256 '+createHash('sha256').update(text).digest('hex'));

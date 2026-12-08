import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import * as engines from 'playwright-core';
import {observedWorker} from '../edge/observed/worker.mjs';
import {ownerAccess} from '../edge/observed/access-jwt.mjs';
import {dataWorker} from '../edge/observed/data.mjs';

const host='https://research.blockchain-d7e.workers.dev';
const now=Date.now();
const clock=()=>now;
const epoch=Math.floor(now/1000);
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const team='qualification.cloudflareaccess.com',audience='a'.repeat(64),owner='owner@example.test';
const operator=randomBytes(32).toString('base64url');
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const claims=b64({iss:'https://'+team,aud:[audience],type:'app',sub:'ci-owner',email:owner,iat:epoch-1,exp:epoch+900});
const signingInput=b64({alg:'RS256',kid:'ci-key'})+'.'+claims;
const assertion=signingInput+'.'+sign('RSA-SHA256',Buffer.from(signingInput),privateKey).toString('base64url');
const checkOwner=ownerAccess({clock,fetchImpl:async url=>{
  assert.equal(url,'https://'+team+'/cdn-cgi/access/certs');
  return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'ci-key'}]});
}});
const data=dataWorker({clock});
const handle=observedWorker({checkOwner});
const dataEnv={AM_RESEARCH_ENABLED:'yes',AM_COMPETITION:'solana-competition',
  AM_RETENTION_POLICY:JSON.stringify({scope:'solana-competition',approval:'local CI empty dataset',
    approvedAt:new Date(now-60_000).toISOString(),expiresAt:new Date(now+60_000).toISOString(),
    maxAgeDays:7,staleHours:1,permissions:{research:true}}),
  EVIDENCE:{prepare:()=>({bind:()=>({})}),batch:async statements=>statements.map(()=>({success:true,results:[]}))}};
const environment={AM_RESEARCH_ENABLED:'yes',ACCESS_TEAM_HOST:team,ACCESS_AUD:audience,ACCESS_OWNER_EMAIL:owner,
  AM_RESEARCH_TOKEN:operator,RESEARCH_LIMIT:{limit:async()=>({success:true})},
  RESEARCH_DATA:{fetch:url=>data.fetch(new Request(url),dataEnv)},
  ASSETS:{fetch:async request=>{
    try{return new Response(await readFile(new URL('../terminal'+new URL(request.url).pathname,import.meta.url)));}
    catch{return new Response(null,{status:404});}
  }}};
assert.equal((await handle(new Request(host+'/'),environment)).status,403);
assert.equal((await handle(new Request(host+'/api/derivatives',{headers:{'Cf-Access-Jwt-Assertion':assertion}}),environment)).status,403);

// Mandatory engines (AGENTS §13). The Chromium sandbox stays enabled: run as an unprivileged account.
const names=(process.env.AM_RC09_ENGINES??'chromium,firefox,webkit').split(',');
assert.ok(names.every(name=>['chromium','firefox','webkit'].includes(name))&&names.length);
for(const engine of names){
const browser=await engines[engine].launch({headless:true,...(engine==='chromium'?{chromiumSandbox:true}:{})});
try{
  for(const [width,height,mobile] of [[1440,900,false],[390,844,true]]){
    const context=await browser.newContext({viewport:{width,height},...(engine==='firefox'?{}:{isMobile:mobile}),hasTouch:mobile,serviceWorkers:'block'});
    try{
      await context.route('**/*',async route=>{
        const request=route.request();
        if(new URL(request.url()).origin!==host)return route.abort();
        const response=await handle(new Request(request.url(),{method:request.method(),headers:{
          ...request.headers(),'Cf-Access-Jwt-Assertion':assertion}}),environment);
        await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      const page=await context.newPage();
      assert.equal((await page.goto(host)).status(),200);
      await page.locator('#research-token').fill(operator);
      const unlock=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/derivatives');
      await page.getByRole('button',{name:'Unlock research'}).click();
      const response=await unlock;
      assert.equal(response.status(),200);
      const result=await response.json();
      assert.equal(result.datasetMode,'observed');
      assert.deepEqual(result.markets,[]);
      await page.getByText('Owner access · Research unlocked',{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }finally{await context.close();}
    console.log(engine+' '+(mobile?'mobile':'desktop')+' authenticated application and empty observed-data state passed.');
  }
}finally{await browser.close();}
}

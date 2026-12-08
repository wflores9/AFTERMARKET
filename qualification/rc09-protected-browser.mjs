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
const dataNow=Date.parse('2026-12-08T04:30:00.000Z');
const data=dataWorker({clock:()=>dataNow});
const handle=observedWorker({checkOwner});
const dataEnv={AM_RESEARCH_ENABLED:'yes',AM_COMPETITION:'solana-competition',
  AM_RETENTION_POLICY:JSON.stringify({scope:'solana-competition',approval:'local CI empty dataset',
    approvedAt:new Date(dataNow-60_000).toISOString(),expiresAt:new Date(dataNow+60_000).toISOString(),
    maxAgeDays:7,staleHours:1,permissions:{research:true}}),
  EVIDENCE:{prepare:sql=>({bind:(...args)=>({sql,args,all:async()=>({success:true,results:sql.includes('spot_receipt')?dataset.spot:
    sql.includes('liquidation_receipt')?(dataset.liquidations??[]).filter(r=>args.slice(3).includes(JSON.parse(r.payload).market)):[]})})}),
    batch:async statements=>statements.map(s=>({success:true,results:dataset.native[Number(s.args[0])]??[]}))}};
// Phase 1: empty observed store. Phase 2: the three genuine finalized receipts read from hosted D1
// at slot 478849075 (digests verified in docs/rc09-acceptance.md) plus one clearly labelled
// spot fixture that exercises the provider-reported spot card. Nothing here is served publicly.
const hosted=JSON.parse(await readFile(new URL('./rc09-hosted-receipts.json',import.meta.url),'utf8'));
const {evidence}=await import('../src/derivatives.mjs');
const spotFixture=evidence({scope:'solana-competition',source:'jupiter-spot',kind:'perpetual',market:'0',asset:'SOL',
  record:'spot:478849077',reference:'So11111111111111111111111111111111111111112:478849077',
  observedAt:'2026-12-08T04:00:38.000Z',knownAt:'2026-12-08T04:00:39.000Z',finality:'unverified',slot:478849077,
  outcome:null,depthBandBps:null,metrics:{spot:{value:'131123456789',scale:9,unit:'USD/base'}}});
// Verified liquidation receipts derived from the genuine recorded provider page and finalized transactions.
const {discoverVelocityLiquidations,verifyVelocityLiquidation}=await import('../src/velocity-liquidations.mjs');
const recordedDir=new URL('./rc09-liquidation-recorded/',import.meta.url);
const liqPage=JSON.parse(await readFile(new URL('stats-liquidations.json',recordedDir),'utf8'));
const replay=async(url,init)=>url.includes('velocity.exchange')?Response.json(liqPage):
  new Response(await readFile(new URL('tx-'+JSON.parse(init.body).params[0]+'.json',recordedDir)));
const liqEnv={AM_COMPETITION:'solana-competition',AM_VELOCITY_LIQUIDATION_AUTHORIZED:'yes',AM_RESEARCH_NETWORK_AUTHORIZED:'yes',
  AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',AM_VELOCITY_LIQUIDATION_DATA_APPROVAL:'RC 09 browser qualification'};
const liquidations=[];
for(const verifyAt of ['2026-12-05T12:00:00.000Z','2026-12-06T17:00:00.000Z']){
  const clock=()=>Date.parse(verifyAt);
  for(const candidate of await discoverVelocityLiquidations({env:liqEnv,fetchImpl:replay,clock}))
    liquidations.push(...(await verifyVelocityLiquidation(candidate,{env:liqEnv,fetchImpl:replay,clock})).rows);
}
assert.equal(liquidations.length,3);
const row=r=>({payload:JSON.stringify(r)});
const phases=[['empty',{native:[],spot:[]}],
  ['hosted',{native:['0','1','2'].map(m=>hosted.filter(r=>r.market===m).map(row)),spot:[row(spotFixture)],liquidations:liquidations.map(row)}]];
let dataset=phases[0][1];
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
for(const [phase,set] of phases){
dataset=set;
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
      // The workspace compares validUntil with the browser clock: pin it to the fixed data clock.
      await page.clock.setFixedTime(dataNow+30_000);
      assert.equal((await page.goto(host)).status(),200);
      await page.locator('#research-token').fill(operator);
      const unlock=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/derivatives');
      await page.getByRole('button',{name:'Unlock research'}).click();
      const response=await unlock;
      assert.equal(response.status(),200);
      const result=await response.json();
      assert.equal(result.datasetMode,'observed');
      if(phase==='empty')assert.deepEqual(result.markets,[]);
      else{
        // The workspace opens on its default market selection; every returned native receipt must be genuine.
        const native=result.markets.filter(m=>m.source==='velocity-onchain');
        assert.ok(native.length>=1);
        for(const m of native)assert.ok(hosted.some(r=>r.receiptDigest===m.receiptDigest),m.asset);
        assert.ok(result.markets.some(m=>m.source==='jupiter-spot'&&m.state==='unverified'));
        const liq=result.markets.filter(m=>m.source==='velocity-liquidation');
        assert.ok(liq.length>=1&&liq.every(m=>m.finality==='finalized'&&m.measurements.liquidations.state!=='unavailable'));
        const card=page.getByRole('region',{name:'SOL spot receipt'});
        await card.getByText('131.123456789 USD/base · unverified · block 478849077').waitFor();
        await page.getByText(hosted[0].receiptDigest).first().waitFor({state:'attached'});
      }
      await page.getByText('Owner access · Research unlocked',{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }finally{await context.close();}
    console.log(engine+' '+(mobile?'mobile':'desktop')+' '+phase+' observed-data state passed.');
  }
}finally{await browser.close();}
}
}

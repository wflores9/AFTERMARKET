import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,readdir,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {Miniflare} from 'miniflare';
import {chromium} from 'playwright-core';
import {buildObserved} from './build-observed-worker.mjs';
import {writeD1Receipts,readD1Receipts,reserveD1Collection,coolDownD1Collection,writeD1SpotReceipts,writeD1LiquidationReceipts} from '../src/derivatives-d1.mjs';
import {evidence,atomic,NATIVE_SOL_MINT} from '../src/derivatives.mjs';
import {derivativeReport} from '../src/derivatives-research.mjs';
import {dataWorker} from '../edge/observed/data.mjs';
import {retention} from '../src/retention.mjs';

if(process.argv.length!==4)throw Error('Supply a private observed report and a fresh private output directory');
process.umask(0o077);
const output=resolve(process.argv[3]),incoming=JSON.parse(await readFile(process.argv[2],'utf8'));
const receipts=incoming.dislocation.evidence;
assert.equal(receipts.length,4);
assert.deepEqual(receipts.map(r=>r.asset).sort(),['BTC','ETH','SOL','SOL']);
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
await mkdir(output,{mode:0o700});
const staged=join(output,'candidate');
const manifest=await buildObserved(staged);
assert.deepEqual(await buildObserved(join(output,'rebuild')),manifest);
const policyConfig={scope:'solana-competition',approval:'RC 06-K local private replay',
  approvedAt:'2026-12-05T00:00:00.000Z',expiresAt:'2026-12-08T21:00:00.000Z',
  maxAgeDays:7,staleHours:1,permissions:{research:true,'derivatives-collect':true}};
const dataEnv={AM_RESEARCH_ENABLED:'yes',AM_COMPETITION:policyConfig.scope,
  AM_RETENTION_POLICY:JSON.stringify(policyConfig)};
const policy=retention(dataEnv,'research');
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'local-fixture',alg:'RS256',use:'sig'};
const audience='a'.repeat(64),team='qualification.cloudflareaccess.com',owner='owner@example.test';
const host='https://research.blockchain-d7e.workers.dev';
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function jwt(overrides={},header={}){
  const epoch=Math.floor(Date.now()/1000);
  const msg=b64({alg:'RS256',kid:jwk.kid,...header})+'.'+b64({iss:'https://'+team,aud:[audience],
    exp:epoch+1200,iat:epoch-1,type:'app',sub:'local-fixture',email:owner,...overrides});
  return msg+'.'+sign('RSA-SHA256',Buffer.from(msg),privateKey).toString('base64url');
}
let keyRequests=0;
const keys=request=>{
  if(request.url!=='https://'+team+'/cdn-cgi/access/certs')return new Response(null,{status:418});
  keyRequests++;
  return Response.json({keys:[jwk]});
};
const persistence=join(output,'local-d1');
const manifestFor=async name=>({modulesRoot:staged,mainModule:name+'.mjs',
  modules:{[name+'.mjs']:{type:'esm',contents:await readFile(join(staged,name+'.mjs'),'utf8')}}});
const frontManifest=await manifestFor('worker'),dataManifest=await manifestFor('data');
const textBindings=values=>Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{type:'text',value}]));
function start(dbId='observed-private',storage=persistence){
  return new Miniflare({host:'127.0.0.1',port:0,resourcePersistencePath:storage,
    enableDevRegistry:false,telemetry:{enabled:false},workers:[
    {config:{name:'research',manifest:frontManifest,compatibilityDate:'2026-11-26',
      compatibilityFlags:['nodejs_compat'],env:{
        ...textBindings({AM_RESEARCH_ENABLED:'yes',ACCESS_TEAM_HOST:team,ACCESS_OWNER_EMAIL:owner,
          ACCESS_AUD:audience}),
        ASSETS:{type:'assets'},RESEARCH_DATA:{type:'worker',worker:'research-data'},
        RESEARCH_LIMIT:{type:'rate-limit',namespace:'5301',simple:{limit:60,period:60}}
      },assets:{directory:join(staged,'assets'),hasUserWorker:true,runWorkerFirst:true}},
      dev:{outboundService:{type:'fetcher',handler:keys}}},
    {config:{name:'research-data',manifest:dataManifest,compatibilityDate:'2026-11-26',
      compatibilityFlags:['nodejs_compat'],env:{...textBindings(dataEnv),
        EVIDENCE:{type:'d1',id:dbId},RESTORE:{type:'d1',id:'observed-restore'}}},
      dev:{outboundService:{type:'fetcher',handler:()=>new Response(null,{status:418})}}}
  ]});
}
const exact=receipts.map(row=>row.receiptDigest).sort();
// Production D1 carries the RC 09 spot and liquidation tables beside native receipts.
const schema=(await Promise.all([join(staged,'schema.sql'),'sql/rc09-spot-d1.sql','sql/rc09-liquidation-d1.sql']
  .map(path=>readFile(path,'utf8')))).join(';').split(';').map(x=>x.trim()).filter(Boolean);
const setup=db=>db.batch(schema.map(sql=>db.prepare(sql)));
const asOf=new Date().toISOString();
const options={asOf,knowledgeAsOf:asOf,market:null};
const backup=join(output,'receipts.logical-backup.json');
const expected=derivativeReport(receipts,options,{staleMs:policy.staleMs});
let mf=start(),browser;
try{
  let db=await mf.getD1Database('EVIDENCE','research-data');
  await setup(db);
  assert.deepEqual(await writeD1Receipts(db,receipts),{inserted:4,replayed:0});
  assert.deepEqual(await writeD1Receipts(db,receipts),{inserted:0,replayed:4});
  const conflicting=evidence({...receipts[0],metrics:{...receipts[0].metrics,funding:atomic('999',9,'quote/base')}});
  const newSlot=receipts[0].slot+50;
  const extra=evidence({...receipts[0],slot:newSlot,record:'helius:'+newSlot});
  await assert.rejects(writeD1Receipts(db,[extra,conflicting]));
  const original=await readD1Receipts(db,options,policy);
  assert.deepEqual(original.map(r=>r.receiptDigest).sort(),exact);
  assert.deepEqual(original.map(r=>r.knownAt).sort(),receipts.map(r=>r.knownAt).sort());
  const solOnly=await readD1Receipts(db,{...options,market:'0'},policy);
  assert.deepEqual(solOnly,original.filter(row=>row.asset==='SOL'));
  assert.deepEqual(derivativeReport(original,options,{staleMs:policy.staleMs}),expected);
  assert.ok(derivativeReport(original,options,{staleMs:0}).markets.every(row=>row.state==='stale'));
  assert.ok(expected.dislocation.markets.every(m=>m.views.depth.metrics.lastFillNotional.value!==null&&
    m.views.basis.metrics.latest.state==='unavailable'));
  const first=original.reduce((a,r)=>r.knownAt<a?r.knownAt:a,original[0].knownAt);
  const before=new Date(Date.parse(first)-1).toISOString();
  assert.deepEqual(await readD1Receipts(db,{...options,knowledgeAsOf:before},policy),[]);
  assert.deepEqual(await readD1Receipts(db,{asOf:before,knowledgeAsOf:before},policy),[]);
  assert.deepEqual(await readD1Receipts(db,options,{...policy,oldest:Date.parse(asOf)}),[]);
  await writeFile(backup,JSON.stringify(original,null,2)+'\n',{mode:0o600});
  await mf.dispose();
  mf=start();
  db=await mf.getD1Database('EVIDENCE','research-data');
  assert.deepEqual(await readD1Receipts(db,options,policy),original);
  const restore=await mf.getD1Database('RESTORE','research-data');
  await setup(restore);
  const saved=JSON.parse(await readFile(backup,'utf8'));
  assert.deepEqual(await writeD1Receipts(restore,saved),{inserted:4,replayed:0});
  assert.deepEqual(await readD1Receipts(restore,options,policy),original);
  const altered=original[0];
  await restore.prepare("UPDATE native_receipt SET payload=json_set(payload,'$.metrics.funding.value','1001') WHERE market=?1 AND record=?2")
    .bind(altered.market,altered.record).run();
  await assert.rejects(readD1Receipts(restore,options,policy),/digest mismatch/);
  await restore.prepare('UPDATE native_receipt SET payload=?1 WHERE market=?2 AND record=?3')
    .bind(JSON.stringify(altered),altered.market,altered.record).run();

  const now=Date.now();
  const contenders=await Promise.allSettled(Array.from({length:8},()=>reserveD1Collection(restore,now)));
  assert.equal(contenders.filter(r=>r.status==='fulfilled').length,1);
  await coolDownD1Collection(restore,now,3600000);
  await assert.rejects(reserveD1Collection(restore,now+1800000,{
    clock:()=>now+1800000,wait:()=>assert.fail('cooldown must not wait')
  }),/budget/);
  await reserveD1Collection(restore,now+5400100);
  const fixture=Buffer.alloc(1560);
  fixture.write('0adf0c2c6bf537f7',0,'hex');
  fixture.write('d3414074a6c58d2f7debc5720cccf24c7cff5a4156a24cdaebd91a33b5608199',8,'hex');
  fixture.writeBigUInt64LE(9007199254740993n,40);
  fixture.write('SOL-PERP',424);
  fixture.writeBigInt64LE(-1n,496);
  fixture.writeBigInt64LE(BigInt(Math.floor(now/1000)-60),520);
  fixture[642]=1;
  fixture.writeBigUInt64LE(56375800n,656);
  fixture.writeBigUInt64LE(4999n,1208);
  let contacts=0;
  const cronEnv={...dataEnv,EVIDENCE:restore,AM_DERIVATIVES_STORAGE_AUTHORIZED:'yes',
    AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',AM_VELOCITY_ONCHAIN_AUTHORIZED:'yes',
    AM_VELOCITY_MARKET:'0',AM_HELIUS_RPC_KEY:'test-only'};
  let time=now+7200000;
  const clock=()=>time;
  const waits=[];
  fixture.writeBigInt64LE(BigInt(Math.floor(clock()/1000)-60),520);
  const cron=dataWorker({clock,wait:async delay=>{waits.push(delay);time+=delay;},fetchImpl:async(url,{body,redirect})=>{
    contacts++;
    assert.equal(new URL(url).hostname,'mainnet.helius-rpc.com');
    assert.equal(redirect,'error');
    const {method}=JSON.parse(body);
    const result={getGenesisHash:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
      getAccountInfo:{context:{slot:5000},value:{owner:'vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P',
        executable:false,space:1560,data:[fixture.toString('base64'),'base64']}},
      getBlockTime:Math.floor(clock()/1000)}[method];
    return Response.json({id:1,jsonrpc:'2.0',result});
  }});
  await cron.scheduled(null,{...cronEnv,AM_VELOCITY_ONCHAIN_AUTHORIZED:'no'});
  assert.equal(contacts,0);
  await cron.scheduled(null,cronEnv);
  assert.equal(contacts,3);
  await assert.rejects(cron.scheduled(null,cronEnv),/collection unavailable/i);
  assert.equal(contacts,3);
  assert.deepEqual(waits,[100]);

  // Labelled local fixtures for provider-licensed sources. They must never reach a public response.
  const sol=receipts.find(row=>row.asset==='SOL');
  const spotFixture=evidence({scope:'solana-competition',source:'jupiter-spot',kind:'perpetual',market:'0',asset:'SOL',
    record:'spot:'+sol.slot,reference:NATIVE_SOL_MINT+':'+sol.slot,observedAt:sol.observedAt,knownAt:sol.knownAt,
    finality:'unverified',slot:sol.slot,outcome:null,depthBandBps:null,metrics:{spot:atomic('59822747843',9,'USD/base')}});
  const signature='5'.repeat(88);
  const liquidationFixture=evidence({scope:'solana-competition',source:'velocity-liquidation',kind:'perpetual',market:'0',asset:'SOL',
    record:signature+':'+'c'.repeat(64),reference:signature+':'+'c'.repeat(64)+':42',observedAt:sol.observedAt,knownAt:sol.knownAt,
    finality:'finalized',slot:sol.slot,outcome:null,depthBandBps:null,metrics:{liquidation:atomic('1250000000',6,'USD')}});
  await writeD1SpotReceipts(db,[spotFixture]);
  await writeD1LiquidationReceipts(db,[liquidationFixture]);

  const owner={'Cf-Access-Jwt-Assertion':jwt()};
  const headers={};
  const request=(path,init={})=>mf.dispatchFetch(host+path,{headers,...init});
  const assertStatus=async(path,status,init)=>assert.equal((await request(path,init)).status,status,path);
  const history='/api/derivatives/history?market=0&asOf='+asOf+'&knowledgeAsOf='+asOf;
  const adminHistory=history.replace('/api/','/api/admin/');
  // Public routes need no credential. Admin routes reject absent, wrong-identity and forged assertions.
  for(const path of ['/','/terminal.js','/api/account','/api/derivatives',history])await assertStatus(path,200);
  for(const invalid of [undefined,jwt({email:'nonowner@example.test'}),jwt({aud:['b'.repeat(64)]}),jwt({exp:1}),
    jwt({iss:'https://other.cloudflareaccess.com'}),jwt({}, {alg:'none'}),jwt().replace(/\.[^.]+$/,'.bad')]){
    const forged=invalid?{'Cf-Access-Jwt-Assertion':invalid}:{};
    for(const path of ['/api/admin/account','/api/admin/derivatives',adminHistory,'/api/admin/coverage'])
      await assertStatus(path,403,{headers:forged});
    const visible=await (await request('/api/account',{headers:forged})).json();
    assert.equal(visible.researchAccess,'public');
  }
  const account=await (await request('/api/account')).json();
  assert.deepEqual([account.researchAccess,account.signedIn,account.ownerAccess,account.walletRead],['public',false,false,false]);
  const ownerAccount=await (await request('/api/admin/account',{headers:owner})).json();
  assert.equal(ownerAccount.researchAccess,'owner');
  const publicFull=await (await request('/api/derivatives?asOf='+encodeURIComponent(asOf))).json();
  const ownerFull=await (await request('/api/admin/derivatives?asOf='+encodeURIComponent(asOf),{headers:owner})).json();
  const publicText=JSON.stringify(publicFull),ownerText=JSON.stringify(ownerFull);
  assert.ok(!/jupiter-spot|velocity-liquidation|spot:|59822747843|1250000000/.test(publicText),'public excludes licensed inputs');
  assert.equal(publicFull.coverage.distribution,'public');
  assert.ok(/jupiter-spot/.test(ownerText)&&/velocity-liquidation/.test(ownerText),'owner scope retains licensed inputs');
  const publicCoverage=await (await request('/api/coverage')).json();
  assert.equal(publicCoverage.access,'public');
  assert.equal(publicCoverage.finalizedReceiptCount,4);
  await assertStatus(history,405,{method:'POST'});
  await assertStatus('/api/admin/derivatives',405,{method:'POST',headers:owner});
  await assertStatus(history+'&beforeRecord=helius:1',400);
  const historyPage=await request(history);
  assert.equal(historyPage.status,200);
  assert.equal((await historyPage.json()).rows.length,2);
  await assertStatus('/api/derivatives',405,{method:'POST'});
  await assertStatus('/api/derivatives?market=0&market=1',400);
  assert.equal((await mf.dispatchFetch('https://wrong.example.test/',{headers:owner})).status,403);
  const internal=await mf.getWorker('research-data');
  assert.equal((await internal.fetch('https://research-data.blockchain-d7e.workers.dev/api/derivatives')).status,404);
  for(const path of ['/.git/HEAD','/AGENTS.md','/data.mjs','/worker.mjs','/terminal.js.map','/schema.sql',
    '/manifest.json','/market.sqlite','/assets/terminal.js','/receipts.logical-backup.json']){
    await assertStatus(path,404);
  }
  await assertStatus('/api/admin/terminal.js',403);
  await assertStatus('/api/admin/terminal.js',404,{headers:owner});
  const forbidden=/sourceMappingURL|AM_HELIUS_RPC_KEY|function (?:dislocationReport|collectVelocityMarket)|BEGIN PRIVATE KEY/;
  for(const path of ['/','/about','/terminal.css','/terminal.js','/favicon.svg','/brand-mark.svg','/brand-mark-reversed.svg','/workspace-preview.webp']){
    const r=await request(path);
    assert.equal(r.status,200,path);
    assert.match(r.headers.get('Cache-Control'),/no-store/);
    assert.ok(!forbidden.test(await r.text()),path);
  }
  const query='/api/derivatives?asOf='+encodeURIComponent(asOf);
  const res=await request(query);
  assert.equal(res.status,200);
  const report=await res.json();
  assert.equal(report.dislocation.fingerprint,expected.dislocation.fingerprint);
  assert.equal(report.markets.length,3);
  assert.ok(report.markets.every(m=>m.measurements.basis.state==='unavailable'));
  assert.ok(!forbidden.test(JSON.stringify(report)));
  const cut=await request(query+'&knowledgeAsOf='+encodeURIComponent(before));
  assert.deepEqual((await cut.json()).markets,[]);
  const earliestObservation=Math.min(...receipts.map(row=>Date.parse(row.observedAt)));
  const beforeObservation=new Date(earliestObservation-1).toISOString();
  const observationCut=await request('/api/derivatives?asOf='+encodeURIComponent(beforeObservation));
  assert.deepEqual((await observationCut.json()).markets,[]);

  async function measure(path,requests){
    const runtime=execFileSync('ps',['-eo','pid=,ppid=,comm='],{encoding:'utf8'})
      .trim().split('\n').map(line=>line.trim().split(/\s+/))
      .find(([,parent,command])=>Number(parent)===process.pid&&command==='workerd');
    assert.ok(runtime,'Local workerd process must be measurable');
    const workerdPid=Number(runtime[0]);
    const proc=async()=>{
      const f=(await readFile('/proc/'+workerdPid+'/stat','utf8')).split(') ').at(-1).split(' ');
      const mem=await readFile('/proc/'+workerdPid+'/status','utf8');
      assert.match(mem,/^Name:\s+workerd/m);
      return {ticks:Number(f[11])+Number(f[12]),rssKiB:Number(mem.match(/^VmRSS:\s+(\d+)/m)[1]),
        hwmKiB:Number(mem.match(/^VmHWM:\s+(\d+)/m)[1])};
    };
    const cpuBefore=await proc(),latency=performance.now();
    for(let i=0;i<requests;i++){
      const r=await request(path);
      assert.equal(r.status,200);
      await r.arrayBuffer();
    }
    const wallMs=performance.now()-latency,cpuAfter=await proc();
    const ticksPerSecond=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}));
    return {requests,meanLocalWallMs:wallMs/requests,
      meanWorkerdProcessCpuMs:(cpuAfter.ticks-cpuBefore.ticks)*1000/ticksPerSecond/requests,
      workerdRssKiB:cpuAfter.rssKiB,workerdPeakRssKiB:cpuAfter.hwmKiB};
  }
  const measurement=await measure(query,25);
  assert.ok(keyRequests>=1);

  browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.AM_QUALIFY_CHROMIUM||'/usr/bin/chromium'});
  const views=[];
  for(const width of [1366,820,390]){
    const page=await browser.newPage({viewport:{width,height:850}});
    await page.route('**/*',async route=>{
      const req=route.request();
      if(new URL(req.url()).origin!==host)return route.abort();
      // Public visitor: no Access assertion is injected.
      const r=await mf.dispatchFetch(req.url(),{method:req.method(),headers:req.headers()});
      await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
    });
    await page.goto(host);
    await page.locator('.insight-value').first().waitFor();
    assert.equal(await page.locator('#account-status').innerText(),'Public access · Finalized on-chain replay');
    assert.equal(await page.getByLabel('Private research token').isVisible(),false);
    assert.equal(await page.getByRole('button',{name:'Unlock research'}).isVisible(),false);
    const out=page.locator('#derivative-result');
    await page.locator('#market-filters > summary').click();
    for(const asset of ['SOL','BTC','ETH']){
      await page.locator('#derivative-market').fill(asset+'-PERP');
      await page.getByRole('button',{name:'Read derivatives'}).click();
      const card=out.locator('.market-card');
      await card.getByRole('heading',{name:asset+'-PERP',exact:true}).waitFor();
      const expectedMarket=expected.dislocation.markets.find(m=>m.asset===asset);
      const interest=expectedMarket.views.depth.metrics.openInterest;
      assert.equal(await card.locator('.insight-value').innerText(),interest.value);
      assert.equal(await card.locator('.insight-unit').innerText(),interest.unit);
      assert.equal(await card.locator('.sample-rows li').count(),expectedMarket.views.depth.series.length);
      await card.getByText('Inspect time chart',{exact:true}).click();
      await card.locator('.dislocation-chart').waitFor({state:'visible'});
      await out.locator('.market-analysis > summary').click();
      await out.getByText(asset+'-PERP / velocity-onchain',{exact:true}).waitFor();
      await out.getByText('Last protocol funding',{exact:true}).waitFor();
      await out.getByRole('button',{name:'Market Depth'}).click();
      await out.getByText('Open interest at last-fill price',{exact:true}).waitFor();
      views.push({width,asset});
    }
    await page.close();
  }
  await browser.close();
  browser=undefined;
  await mf.dispose();
  mf=undefined;
  // Load-only fixtures use a separate local database and never enter the replay bundle.
  mf=start('observed-load',join(output,'local-load-fixture'));
  const loadDb=await mf.getD1Database('EVIDENCE','research-data');
  await setup(loadDb);
  const template=original.find(row=>row.asset==='SOL');
  const fixtureEnd=Date.now()-3000;
  const loadRows=Array.from({length:337},(_,index)=>{
    const slot=510000000+index;
    const time=fixtureEnd-(336-index)*1790000;
    const observedAt=new Date(time).toISOString();
    return evidence({...template,slot,record:'helius:'+slot,observedAt,knownAt:observedAt,
      fundingAt:new Date(time-1000).toISOString(),
      reference:template.reference.split(':')[0]+':'+createHash('sha256').update('fixture:'+index).digest('hex')+':'+(slot-1)});
  });
  for(let index=0;index<loadRows.length;index+=50)await writeD1Receipts(loadDb,loadRows.slice(index,index+50));
  const loadCutoff=new Date(fixtureEnd).toISOString();
  const loaded=await readD1Receipts(loadDb,{asOf:loadCutoff,knowledgeAsOf:loadCutoff},policy);
  assert.equal(loaded.length,337);
  const loadQuery='/api/derivatives?asOf='+encodeURIComponent(loadCutoff);
  const warm=await request(loadQuery);
  assert.equal(warm.status,200);
  await warm.arrayBuffer();
  const loadMeasurement=await measure(loadQuery,15);
  await mf.dispose();
  mf=undefined;
  async function logicalSize(path){
    const results=[];
    for(const entry of await readdir(path,{withFileTypes:true})){
      const p=join(path,entry.name);
      if(entry.isDirectory())results.push(...await logicalSize(p));
      else if(/\.sqlite(?:-wal)?$/.test(entry.name))results.push((await stat(p)).size);
    }
    return results;
  }
  const dbFiles=await logicalSize(persistence);
  const proof={commit,receiptDigests:exact,receiptSlots:receipts.map(r=>r.slot),manifest,views,
    d1:{imported:4,deduplicated:4,conflictRollback:true,restart:true,logicalRestore:true,tamperRejected:true,
      globalReservationContenders:8,globalReservationWinners:1,fixtureRpcCalls:contacts,
      receiptPayloadBytes:receipts.reduce((n,r)=>n+Buffer.byteLength(JSON.stringify(r)),0),
      localSqliteFileBytes:dbFiles},
    access:{publicReadsWithoutCredential:true,publicExcludesLicensedInputs:true,adminSignedFixtureJwt:true,
      adminAbsentWrongIdentityAudienceIssuerSignatureRejected:true,alternateHostRejected:true,
      privatePathsRejected:true,walletUnavailable:true},
    measurement,loadFixture:{rows:337,...loadMeasurement},fingerprint:report.dislocation.fingerprint};
  const encoded=JSON.stringify(proof,null,2)+'\n';
  await writeFile(join(output,'qualification.json'),encoded,{mode:0o600});
  console.log(JSON.stringify({commit,slots:proof.receiptSlots,views:views.length,measurement,loadFixture:proof.loadFixture,
    localSqliteFileBytes:dbFiles,evidenceSha256:createHash('sha256').update(encoded).digest('hex')}));
}finally{
  await browser?.close();
  await mf?.dispose();
}

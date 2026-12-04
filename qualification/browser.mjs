import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {terminalHandler} from '../src/terminal.mjs';
import {createHash} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {verifyRecord,makeRecord} from '../src/research-ledger.mjs';

test('local Chromium synthetic terminal',async t=>{
  let handle;
  const server=createServer((req,res)=>handle(req,res));
  let browser;
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const host='127.0.0.1:'+server.address().port;
    handle=terminalHandler({demo:true,originHost:host});
    const origin='http://'+host;
    browser=await chromium.launch({executablePath:process.env.AM_QUALIFY_CHROMIUM||'/usr/bin/google-chrome',
      chromiumSandbox:true,headless:true,args:['--disable-background-networking']});
    for(const [device,width,height] of [['desktop',1440,900],['tablet',820,1180],['mobile',390,844]]){
      await t.test(device+' '+width+'×'+height,async t=>{
        const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,
          isMobile:device!=='desktop',hasTouch:device!=='desktop',serviceWorkers:'block'});
        const errors=[], external=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.route('**/*',route=>{
          if(new URL(route.request().url()).origin===origin)return route.continue();
          external.push(route.request().url());
          return route.abort();
        });
        try {
          const response=await page.goto(origin);
          assert.equal(response.status(),200);
          await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('9 observed pools'));
          assert.ok(await page.getByText('SYNTHETIC DEMONSTRATION',{exact:true}).isVisible());
          const screenshots=process.env.AM_QUALIFICATION_SCREENSHOTS;
          if(screenshots)await mkdir(screenshots,{recursive:true,mode:0o700});
          async function capture(selector,name){
            if(!screenshots)return;
            const file=join(screenshots,device+'-'+name+'.png');
            const bytes=await page.locator(selector).screenshot({path:file,animations:'disabled'});
            t.diagnostic(file+' SHA-256 '+createHash('sha256').update(bytes).digest('hex'));
          }
          assert.ok(await page.locator('#matrix tbody button').first().isVisible());
          await page.locator('#matrix tbody button').first().click();
          assert.ok(await page.locator('#age-profile').isVisible());
          if(device==='desktop')await capture('#atlas','long-tail-atlas');
          await page.locator('#demo-example').click();
          const [api]=await Promise.all([
            page.waitForResponse(r=>new URL(r.url()).pathname==='/api/intelligence'),
            page.getByRole('button',{name:'Run intelligence'}).click()
          ]);
          const {report,recordSha256}=await api.json();
          assert.equal(report.datasetMode,'synthetic-demo');
          assert.equal(report.marketFingerprint.checkpoints[2].retentionPct,50);
          assert.equal(report.observatory.discoveredPools,9);
          assert.ok(report.marketFingerprint.resilience.episodes.length>0);
          assert.ok(report.comparables.retentionN>=5);
          assert.equal(report.comparables.percentile,50);
          assert.equal(report.observatory.attributedPools,9);
          assert.equal(makeRecord(report).recordSha256,recordSha256);
          assert.ok(verifyRecord(makeRecord(report)));
          await page.getByRole('heading',{name:'Research Ledger'}).waitFor();
          for(const product of ['Market Fingerprint','Lifecycle Observatory','Liquidity Resilience','Comparable Markets','Launchpad Intelligence','Research Ledger']){
            assert.ok(await page.locator('#intel-result').getByRole('heading',{name:product,exact:false}).isVisible());
            assert.equal(report.evidence.status[product].calculated,true);
          }
          if(device==='desktop')await capture('#intelligence','long-tail-cohorts');
          assert.ok(await page.locator('#intel-download').isVisible());
          const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#intel-download').click()]);
          const downloaded=await readFile(await download.path());
          assert.deepEqual(JSON.parse(downloaded),report);
          t.diagnostic('synthetic report '+report.reportSha256+' download SHA-256 '+createHash('sha256').update(downloaded).digest('hex'));
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
          await page.locator('#intel-knowledge').fill('2027-01-01T00:00');
          await page.getByRole('button',{name:'Run intelligence'}).click();
          await page.getByText('invalid research query',{exact:true}).waitFor();
          assert.equal(await page.locator('#intel-download').isVisible(),false);
          const [derivativeResponse]=await Promise.all([
            page.waitForResponse(r=>new URL(r.url()).pathname==='/api/derivatives'),
            page.getByRole('button',{name:'Read derivatives'}).click()
          ]);
          const {dislocation}=await derivativeResponse.json();
          assert.match(dislocation.fingerprint,/^[0-9a-f]{64}$/);
          t.diagnostic('Dislocation research SHA-256 '+dislocation.fingerprint);
          const derivatives=page.locator('#derivative-result');
          await derivatives.getByRole('heading',{name:'fixture-perp · perpetual'}).waitFor();
          assert.ok(await derivatives.getByRole('heading',{name:'fixture-prediction · prediction'}).isVisible());
          assert.ok(await derivatives.getByText('SYNTHETIC DATA',{exact:false}).isVisible());
          for(const name of ['Funding Intelligence','Basis Monitor','Liquidation Intelligence','Probability Intelligence','Market Depth','Stress Lab']){
            await derivatives.getByRole('button',{name,exact:true}).click();
            await derivatives.getByRole('heading',{name,exact:true}).waitFor();
            if(name==='Funding Intelligence'){
              await derivatives.getByText('Compare historical observations',{exact:true}).first().click();
              await derivatives.getByText(/Inspect [0-9]+ source receipts/).first().click();
              const table=derivatives.getByRole('region',{name:/Scrollable research table/}).first();
              await table.focus();
              assert.equal(await table.evaluate(node=>node===document.activeElement),true);
              assert.ok(await derivatives.getByRole('img',{name:/sampled observations chart/}).first().isVisible());
            }
            if(name==='Probability Intelligence'){
              assert.ok(await derivatives.getByText(/independently verified settlement unavailable/).isVisible());
            }
            if(screenshots&&(device==='desktop'||name==='Funding Intelligence'||name==='Stress Lab')){
              await capture('#derivatives',name.toLowerCase().replaceAll(' ','-'));
            }
          }
          await page.locator('#derivative-asof').fill('2026-11-30T23:56');
          await page.getByRole('button',{name:'Read derivatives'}).click();
          await derivatives.getByText('Unavailable for these cutoffs and market scope.',{exact:true}).waitFor();
          let finishRequest,markRequested;
          const requested=new Promise(resolve=>{markRequested=resolve;});
          await page.route('**/api/derivatives?*',route=>new Promise(resolve=>{
            finishRequest=async()=>{
              await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Research service unavailable'})});
              resolve();
            };
            markRequested();
          }));
          await page.getByRole('button',{name:'Read derivatives'}).click();
          await derivatives.getByText('Loading research…',{exact:true}).waitFor();
          await requested;
          await finishRequest();
          await derivatives.getByText('Research service unavailable',{exact:true}).waitFor();
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
          const visibleTable=page.locator('#intel-result [role=region]').first();
          await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
          assert.equal(await page.locator('#matrix tbody tr').count(),0);
          assert.equal(await page.locator('#derivative-result').textContent(),'');
          assert.equal(await visibleTable.count(),0);
          assert.deepEqual(errors,[]);
          assert.deepEqual(external,[]);
        } finally {await page.close();}
      });
    }
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('wallet-standard connects read-only and clears holdings at responsive widths',async t=>{
  const token='a'.repeat(43),address='1'.repeat(32),genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
  const env={AM_COMPETITION:'solana-competition',AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',AM_OBSERVED_DATA_AUTHORIZED:'yes',
    AM_WALLET_READ_AUTHORIZED:'yes',AM_RESEARCH_NETWORK_AUTHORIZED:'yes',AM_DEDICATED_RPC_AUTHORIZED:'yes',
    AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',AM_ORBITFLARE_REGION:'ny',AM_HELIUS_RPC_KEY:'b'.repeat(24),
    AM_ORBITFLARE_LICENSE_KEY:'c'.repeat(24),AM_RESEARCH_TOKEN:token,
    AM_RETENTION_POLICY:JSON.stringify({scope:'solana-competition',approvedAt:new Date(Date.now()-1000).toISOString(),
      expiresAt:new Date(Date.now()+3600000).toISOString(),approval:'browser-fixture',maxAgeDays:1,staleHours:1,
      permissions:{research:true}})};
  let handle,received=0,browser;
  const server=createServer((req,res)=>handle(req,res));
  try{
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const host='127.0.0.1:'+server.address().port,origin='http://'+host;
    const walletFetch=async(_url,opts)=>{
      received++;
      const {method}=JSON.parse(opts.body),slot=80;
      const responses={getGenesisHash:genesis,getSlot:slot,
        getBalance:{context:{slot},value:500000000},getTokenAccountsByOwner:{context:{slot},value:[]}};
      assert.ok(Object.hasOwn(responses,method));
      return Response.json({jsonrpc:'2.0',id:1,result:responses[method]});
    };
    browser=await chromium.launch({executablePath:process.env.AM_QUALIFY_CHROMIUM||'/usr/bin/google-chrome',
      chromiumSandbox:true,headless:true,args:['--disable-background-networking']});
    for(const [name,width,height] of [['Phantom fixture',1440,900],['Solflare fixture',820,1180],['Backpack fixture',390,844]]){
      handle=terminalHandler({originHost:host,env,walletFetch});
      await t.test(name,async()=>{
        const page=await browser.newPage({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000,serviceWorkers:'block'});
        try{
          await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
          await page.addInitScript(({name,address})=>{
            let onChange;
            const wallet={name,chains:['solana:mainnet'],features:{
              'standard:connect':{async connect(){return {accounts:[{chains:['solana:mainnet'],address}]};}},
              'standard:events':{on(_event,fn){onChange=fn;return ()=>{onChange=undefined;};}},
              'standard:disconnect':{async disconnect(){}},
              'solana:signTransaction':{async signTransaction(){throw Error('Signing is forbidden');}}
            }};
            addEventListener('wallet-standard:app-ready',event=>event.detail.register(wallet));
            window.removeFixtureAccounts=()=>onChange?.({accounts:[]});
          },{name,address});
          const before=received;
          await page.goto(origin);
          await page.getByLabel('Private research token').fill(token);
          await page.getByRole('button',{name:'Unlock research'}).click();
          await page.getByLabel('Compatible Solana wallet').selectOption({label:name});
          await page.getByRole('button',{name:'Connect wallet',exact:true}).click();
          await page.getByText('Account selected. Holdings have not been requested.').waitFor();
          assert.equal(received,before);
          const denied=await page.request.post(origin+'/api/wallet-holdings',{data:{address},headers:{origin}});
          assert.equal(denied.status(),403);
          await page.getByRole('button',{name:'Read holdings'}).click();
          await page.getByText('Native SOL: 500000000 lamports',{exact:true}).waitFor();
          assert.equal(received,before+10);
          await page.evaluate(()=>window.removeFixtureAccounts());
          await page.getByText('No compatible Solana mainnet accounts.').waitFor();
          assert.equal(await page.getByText('Native SOL: 500000000 lamports',{exact:true}).isVisible(),false);
          await page.getByRole('button',{name:'Disconnect wallet'}).click();
        }finally{await page.close();}
      });

    }
  }finally{
    await browser?.close();
    if(server.listening)await new Promise(resolve=>server.close(resolve));
  }
});

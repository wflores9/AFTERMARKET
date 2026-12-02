import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {terminalHandler} from '../src/terminal.mjs';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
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
          await page.getByRole('button',{name:'Read derivatives'}).click();
          const derivatives=page.locator('#derivative-result');
          await derivatives.getByRole('heading',{name:'fixture-perp · perpetual'}).waitFor();
          assert.ok(await derivatives.getByRole('heading',{name:'fixture-prediction · prediction'}).isVisible());
          assert.ok(await derivatives.getByText('SYNTHETIC DATA',{exact:false}).isVisible());
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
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

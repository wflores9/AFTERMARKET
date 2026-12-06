import test from 'node:test';
import assert from 'node:assert/strict';
import {terminalHandler} from '../src/terminal.mjs';
import {edgeHandler} from '../edge/worker.mjs';
import {readFileSync} from 'node:fs';
async function local(path,method='GET'){
 let result;await terminalHandler()({method,url:path,headers:{}},{writeHead(status,headers){result={status,headers};},end(body){result.body=String(body);}});return result;
}
test('product page previews the research workspace without exposing private values',async()=>{
 const r=await local('/about');assert.equal(r.status,200);assert.match(r.body,/Terminal preview\. Market values are shown in the protected workspace/);assert.match(r.body,/href="\/#derivatives"/);assert.doesNotMatch(r.body,/\$\d+\/mo/);
});
test('brand assets served as SVG with restrictive policy',async()=>{
 for(const path of ['/brand-mark.svg','/brand-mark-reversed.svg','/favicon.svg']){const r=await local(path);assert.equal(r.status,200);assert.equal(r.headers['Content-Type'],'image/svg+xml');assert.match(r.body,/<svg/);assert.match(r.headers['Content-Security-Policy'],/img-src 'self'/);}
});
test('local asset allowlist remains closed to private source and mutations',async()=>{
 assert.equal((await local('/src/access.mjs')).status,404);assert.equal((await local('/about','POST')).status,405);
});
test('terminal navigation references unique existing anchors',async()=>{
 const html=(await local('/')).body;for(const id of ['atlas','dossier','autopsy','studio','liquidity','method']){assert.ok(html.includes('href="#'+id+'"'));assert.equal(html.split('id="'+id+'"').length-1,1);}
 assert.match(html,/id="age-profile"/);assert.match(html,/id="cohort-filter"/);assert.match(html,/id="dataset-summary"/);
});
test('edge preview cannot serve marketing page before activation',async()=>{
 const f=edgeHandler();assert.equal((await f(new Request('https://example.test/about'),{})).status,503);
});
test('edge routes product page to explicit static asset and preserves CSP',async()=>{
 let requested;const f=edgeHandler();const r=await f(new Request('https://example.test/about'),{AM_PREVIEW_AUTHORIZED:'yes',ASSETS:{fetch:async req=>{requested=new URL(req.url).pathname;return new Response('page',{headers:{'Content-Type':'text/html'}});}}});assert.equal(r.status,200);assert.equal(requested,'/about.html');assert.match(r.headers.get('Content-Security-Policy'),/img-src 'self'/);
});
test('edge refuses private asset paths even with preview enabled',async()=>{
 const f=edgeHandler();assert.equal((await f(new Request('https://example.test/data/access.sqlite'),{AM_PREVIEW_AUTHORIZED:'yes',ASSETS:{fetch(){throw Error('must not fetch');}}})).status,404);
});
test('brand and marketing preview contain no remote asset dependency',()=>{
 for(const name of ['index.html','about.html']){const html=readFileSync(new URL('../terminal/'+name,import.meta.url),'utf8');assert.doesNotMatch(html,/(?:src|href)="https?:\/\//);}
});

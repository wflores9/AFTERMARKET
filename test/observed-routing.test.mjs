import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { observedWorker } from '../edge/observed/worker.mjs';

test('owner assets retain their bytes and render despite generic upload metadata', async () => {
  const paths = [];
  const handler = observedWorker({checkOwner: async token => token === 'owner'});
  const env = {
    AM_RESEARCH_ENABLED: 'yes',
    ASSETS: {fetch: async request => {
      const {pathname, search} = new URL(request.url);
      paths.push(pathname + search);
      return new Response(await readFile(new URL('../terminal' + pathname, import.meta.url)), {
        headers: {'Content-Type':'application/octet-stream','Content-Disposition':'attachment'}
      });
    }}
  };
  const request = (path, authorized = true) => handler(new Request(
    'https://research.blockchain-d7e.workers.dev' + path,
    {headers: authorized ? {'Cf-Access-Jwt-Assertion':'owner'} : {}}
  ), env);
  const routes = [
    ['/?utm_source=access','index.html','text/html; charset=utf-8'],
    ['/about','about.html','text/html; charset=utf-8'],
    ['/workspace-preview.webp','workspace-preview.webp','image/webp'],
    ['/terminal.css','terminal.css','text/css; charset=utf-8'],
    ['/terminal.js','terminal.js','text/javascript; charset=utf-8'],
    ...['brand-mark.svg','brand-mark-reversed.svg','favicon.svg'].map(name =>
      ['/' + name,name,'image/svg+xml'])
  ];
  for (const [route, file, type] of routes) {
    const response = await request(route);
    assert.equal(response.status, 200, route);
    assert.equal(response.headers.get('content-type'), type, route);
    assert.equal(response.headers.get('content-disposition'), null, route);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000');
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(new URL('../terminal/' + file, import.meta.url)));
  }
  assert.equal((await request('/', false)).status, 403);
  assert.equal((await request('/index.html')).status, 404);
  assert.equal((await request('/worker.mjs')).status, 404);
  assert.equal((await request('/api/derivatives', false)).status, 403);
  assert.deepEqual(paths, routes.map(([,file]) => '/' + file));
});

test('verified staging owner can read retained evidence without a second credential', async () => {
  const handler = observedWorker({checkOwner: async assertion => assertion === 'fixture-owner'});
  const origin = 'https://research.blockchain-d7e.workers.dev';
  const forwarded = [];
  const env = {
    AM_RESEARCH_ENABLED: 'yes',
    RESEARCH_LIMIT: {limit: async () => ({success: true})},
    RESEARCH_DATA: {fetch: async url => {
      forwarded.push(url);
      return Response.json({rows: []});
    }}
  };
  const owner = {'Cf-Access-Jwt-Assertion': 'fixture-owner'};
  const account = await handler(new Request(origin + '/api/account', {headers: owner}), env);
  assert.equal(account.status, 200);
  assert.equal((await account.json()).researchAccess, 'owner');
  const paths = ['/api/derivatives', '/api/derivatives/history?market=0'];
  for (const path of paths) {
    for (const headers of [{}, {'Cf-Access-Jwt-Assertion': 'fixture-other'}, {Authorization: 'Bearer ' + 'x'.repeat(43)}]) {
      assert.equal((await handler(new Request(origin + path, {headers}), env)).status, 403);
    }
    assert.equal((await handler(new Request(origin + path, {headers: owner}), {...env, AM_RESEARCH_ENABLED: 'no'})).status, 403);
    assert.equal((await handler(new Request('https://wrong.example' + path, {headers: owner}), env)).status, 403);
    assert.equal((await handler(new Request(origin + path, {headers: owner, method: 'POST'}), env)).status, 405);
    const limited = {...env, RESEARCH_LIMIT: {limit: async () => ({success: false})}};
    assert.equal((await handler(new Request(origin + path, {headers: owner}), limited)).status, 429);
    const response = await handler(new Request(origin + path, {headers: owner}), env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
  assert.deepEqual(forwarded, paths.map(path => 'http://research.internal' + path));
});

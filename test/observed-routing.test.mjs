import assert from 'node:assert/strict';
import test from 'node:test';
import { observedWorker } from '../edge/observed/worker.mjs';

test('owner landing page resolves with platform HTML handling disabled', async () => {
  const paths = [];
  const handler = observedWorker({checkOwner: async token => token === 'owner'});
  const env = {
    AM_RESEARCH_ENABLED: 'yes',
    ASSETS: {fetch: async request => {
      const {pathname, search} = new URL(request.url);
      paths.push(pathname + search);
      return new Response('qualified asset', {
        status: ['/index.html', '/about.html'].includes(pathname) ? 200 : 404,
        headers: {'Content-Type':'text/html'}
      });
    }}
  };
  const request = (path, authorized = true) => handler(new Request(
    'https://research.blockchain-d7e.workers.dev' + path,
    {headers: authorized ? {'Cf-Access-Jwt-Assertion':'owner'} : {}}
  ), env);

  assert.equal((await request('/?utm_source=access')).status, 200);
  assert.equal((await request('/about')).status, 200);
  assert.equal((await request('/', false)).status, 403);
  assert.equal((await request('/index.html')).status, 404);
  assert.equal((await request('/worker.mjs')).status, 404);
  assert.equal((await request('/api/derivatives')).status, 403);
  assert.deepEqual(paths, ['/index.html','/about.html']);
});

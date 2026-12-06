import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {DEMO_POOL} from '../src/demo.mjs';
import {Miniflare} from 'miniflare';

if(process.env.AM_WORKER_QUALIFICATION_PROFILE!=='public-demo')test('bundled Worker runs in local workerd with disabled and synthetic profiles',async()=>{
  const root=resolve('.cloudflare/output/v1/workers/default');
  const config=JSON.parse(await readFile(resolve(root,'worker.config.json'),'utf8'));
  const modulesRoot=resolve(root,'bundle');
  const modules={};
  for(const name of await readdir(modulesRoot,{recursive:true})){
    if(name.endsWith('.js'))modules[name]={type:'esm',contents:await readFile(resolve(modulesRoot,name),'utf8')};
  }
  for(const preview of ['no','yes']){
    const env={AM_PREVIEW_AUTHORIZED:{type:'text',value:preview},
      AM_DATASET_MODE:{type:'text',value:'synthetic-demo'}};
    const mf=new Miniflare({host:'127.0.0.1',enableDevRegistry:false,workers:[{config:{
      name:config.name,compatibilityDate:config.compatibilityDate,compatibilityFlags:config.compatibilityFlags,
      manifest:{modulesRoot,mainModule:config.manifest.mainModule,modules},env
    }}]});
    try{
      const response=await mf.dispatchFetch('http://127.0.0.1/api/derivatives');
      assert.equal(response.status,preview==='yes'?200:503);
      assert.equal(response.headers.get('cache-control'),'no-store');
      assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
      if(preview==='yes'){
        assert.equal((await response.json()).dislocation.datasetMode,'synthetic-demo');
        const mutation=await mf.dispatchFetch('http://127.0.0.1/api/derivatives',{method:'POST'});
        assert.equal(mutation.status,405);
      }
    }finally{await mf.dispose();}
  }
});


if(process.env.AM_WORKER_QUALIFICATION_PROFILE==='public-demo')test('public profile serves actual assets and synthetic research without private bindings',async()=>{
  const root=resolve('.cloudflare/output/v1/workers/default');
  const config=JSON.parse(await readFile(resolve(root,'worker.config.json'),'utf8'));
  const allowed=['ASSETS','AM_PREVIEW_AUTHORIZED','AM_DATASET_MODE','AM_PUBLIC_DEMO_ONLY','AM_OBSERVED_DATA_AUTHORIZED',
    'AM_REDISTRIBUTION_AUTHORIZED','AM_PRIVATE_RESEARCH_AUTHORIZED','AM_HYPERDRIVE_ORIGIN_VERIFIED',
    'AM_DERIVATIVES_RESEARCH_AUTHORIZED','DEMO_LIMIT'];
  assert.deepEqual(Object.keys(config.env).sort(),allowed.sort());
  const env=config.env;
  assert.deepEqual(env.DEMO_LIMIT,{type:'rate-limit',namespace:'5101',simple:{limit:60,period:60}});
  assert.equal(env.AM_PUBLIC_DEMO_ONLY.value,'yes');
  assert.equal(env.AM_OBSERVED_DATA_AUTHORIZED.value,'no');
  assert.equal(env.AM_PRIVATE_RESEARCH_AUTHORIZED.value,'no');
  const modulesRoot=resolve(root,'bundle');
  const modules={};
  for(const name of await readdir(modulesRoot,{recursive:true})){
    if(name.endsWith('.js'))modules[name]={type:'esm',contents:await readFile(resolve(modulesRoot,name),'utf8')};
  }
  const mf=new Miniflare({host:'127.0.0.1',enableDevRegistry:false,workers:[{config:{
    name:config.name,compatibilityDate:config.compatibilityDate,compatibilityFlags:config.compatibilityFlags,
    manifest:{modulesRoot,mainModule:config.manifest.mainModule,modules},env,
    assets:{directory:resolve(root,'assets'),hasUserWorker:true,runWorkerFirst:true}
  }}]});
  try{
    const request=path=>mf.dispatchFetch('http://127.0.0.1'+path);
    const home=await request('/');
    assert.equal(home.status,200);
    assert.match(await home.text(),/SYNTHETIC DEMONSTRATION/);
    assert.equal((await request('/terminal.js')).status,200);
    const spot=await request('/api/intelligence?pool='+DEMO_POOL);
    assert.equal(spot.status,200);
    const lifecycle=await spot.json();
    assert.equal(lifecycle.datasetMode,'synthetic-demo');
    assert.equal(Object.keys(lifecycle.report.evidence.status).length,6);
    const response=await request('/api/derivatives');
    assert.equal(response.status,200);
    const result=await response.json();
    assert.equal(result.datasetMode,'synthetic-demo');
    assert.equal(Object.keys(result.dislocation.methods).length,6);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal((await request('/data/market.sqlite')).status,404);
    assert.equal((await request('/.env')).status,404);
  }finally{await mf.dispose();}
});

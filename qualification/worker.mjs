import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {Miniflare} from 'miniflare';

test('bundled Worker runs in local workerd with disabled and synthetic profiles',async()=>{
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

import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

function node(args,env){
  const result=spawnSync(process.execPath,args,{env,stdio:'inherit',timeout:60000});
  if(result.status!==0||result.error)throw Error('Worker profile command failed');
}

const [preload]=process.argv.slice(2);
const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,CI:'true'};
const staging=[
  ['solana-staging','solana-competition','5102'],
  ['coingecko-staging','coingecko-hackathon','5103']
];
for(const [profile,scope,namespace] of staging){
  node(['node_modules/vite/bin/vite.js','build'],{...env,AM_BUILD_PROFILE:profile});
  const config=JSON.parse(readFileSync('.cloudflare/output/v1/workers/default/worker.config.json','utf8'));
  assert.equal(config.name,'aftermarket-'+profile);
  assert.equal(config.env.AM_COMPETITION.value,scope);
  assert.equal(config.env.AM_PREVIEW_AUTHORIZED.value,'no');
  assert.equal(config.env.AM_DATASET_MODE.value,'disabled');
  assert.equal(config.env.AM_OBSERVED_DATA_AUTHORIZED.value,'no');
  assert.deepEqual(config.env.AM_RETENTION_POLICY,{type:'secret'});
  assert.deepEqual(config.env.AM_RESEARCH_TOKEN,{type:'secret'});
  assert.equal(config.env.RESEARCH_LIMIT.namespace,namespace);
  assert.equal(config.env.MARKET_READ,undefined);
  console.log('Verified disabled staging profile '+profile);
}
node(['node_modules/vite/bin/vite.js','build'],{...env,AM_BUILD_PROFILE:'public-demo'});
node([...(preload?['--import',preload]:[]),'--test','qualification/worker.mjs'],
  {...env,AM_WORKER_QUALIFICATION_PROFILE:'public-demo'});

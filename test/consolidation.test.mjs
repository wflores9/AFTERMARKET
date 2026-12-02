import test from 'node:test';
import assert from 'node:assert/strict';
import {appendFile,chmod,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../src/store.mjs';
import {retention} from '../src/retention.mjs';
import {purgeSqlite} from '../src/sqlite-retention.mjs';
import {loadSqliteResearch} from '../src/sqlite-research.mjs';
import {createBackup,verifyRestore} from '../src/recovery.mjs';
import {postgresConfig} from '../src/postgres-runtime.mjs';
import {corroborate} from '../src/rpc-corroboration.mjs';
import {now,rightsEnv,scope} from './rights-fixture.mjs';

export const pool='11111111111111111111111111111111';
const base='So11111111111111111111111111111111111111112';
const quote='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const asOf=new Date(now).toISOString();
const rights=()=>retention(rightsEnv,'backup',now);

test('retention requires matching, unexpired approval for each purpose',()=>{
  assert.equal(rights().scope,scope);
  assert.throws(()=>retention({...rightsEnv,AM_COMPETITION:'solana-competition'},'research',now));
  assert.throws(()=>retention(rightsEnv,'commercial',now));
  assert.throws(()=>retention(rightsEnv,'research',Date.UTC(2027,0,1)));
  assert.throws(()=>retention({},'backup',now));
});

test('database connection requires verified TLS and rejects query overrides',()=>{
  const url='postgres://reader:fixture@db.example/competition?sslmode=verify-full';
  assert.deepEqual(postgresConfig(url).ssl,{rejectUnauthorized:true});
  for(const raw of [url+'&sslmode=disable',url+'&options=-c%20ssl=off',
    url.replace('verify-full','require'),url.replace('postgres:','https:')]){
    assert.throws(()=>postgresConfig(raw));
  }
  assert.throws(()=>postgresConfig(url.replace('db.example','db-pooler.example'),{direct:true}));
});

test('SQLite restarts close abandoned reservations, enforce scope and reject corrupt snapshots',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'am-sqlite-'));
  const path=join(dir,'market.sqlite');
  try {
    const store=new Store(path,{scope});
    const limits={dailyLimit:2,minIntervalMs:3000};
    try{
      store.reserve('discover','1',now-120000,limits);
      store.reserve('discover','1',now,limits);
      assert.deepEqual(store.coverage().attempts.map(x=>x.outcome),['error','pending']);
    }finally{store.close();}
    await chmod(path,0o600);
    const options={asOf,includeEvidence:true,pool};
    assert.equal(loadSqliteResearch(path,options,rights()).observationCount,0);
    assert.throws(()=>loadSqliteResearch(path,options,{...rights(),scope:'solana-competition'}),/mismatch/);
    purgeSqlite(path,{scope,oldest:now,now});
    const key='a'.repeat(64);
    const bundle=await createBackup({kind:'sqlite',root:dir,source:path,key,rights:rights(),clock:()=>now});
    const restored=await verifyRestore({bundle,key,rights:rights(),clock:()=>now});
    assert.equal(restored.facts.observations,0);
    t.diagnostic('SQLite archive SHA-256 '+restored.sha256);
    await assert.rejects(verifyRestore({bundle,key:'b'.repeat(64),rights:rights(),clock:()=>now}),/authentication/);
    await appendFile(join(bundle,'market.sqlite'),'corrupt');
    await assert.rejects(verifyRestore({bundle,key,rights:rights(),clock:()=>now}),/digest/);
    await assert.rejects(verifyRestore({bundle,key,rights:rights(),clock:()=>Date.UTC(2027,0,1)}),/expired/);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('dual RPC fixes destinations and rejects divergence, disagreement and missing accounts',async()=>{
  const sample=(slot,supply='10',missing=false)=>{
    const mint={owner:program,executable:false,data:{program:'spl-token',parsed:{type:'mint',info:{isInitialized:true,decimals:6,supply}}}};
    return Response.json({jsonrpc:'2.0',id:1,result:{context:{slot},value:[missing?null:{owner:program,executable:false},mint,mint]}});
  };
  const config={pool,baseMint:base,quoteMint:quote,expectedProgram:program,
    secondary:'https://solana-rpc.publicnode.com/',authorized:true};
  const compare=(slot,supply,missing)=>corroborate({...config,fetchImpl:async(url,opts)=>{
    assert.equal(opts.redirect,'error');
    assert.equal(JSON.parse(opts.body).params[1].commitment,'finalized');
    return url===config.secondary?sample(slot,supply,missing):sample(100);
  }});
  assert.equal((await compare(101)).accountAgreement,'consistent');
  assert.equal((await compare(251)).reason,'slot-divergence');
  assert.equal((await compare(101,'11')).reason,'account-disagreement');
  assert.equal((await compare(101,'10',true)).reason,'missing-provider-evidence');
  await assert.rejects(corroborate({...config,secondary:'https://example.invalid/'}),/not allowed/);
});

test('local observed research rejects guests and serves a scoped SQLite record on the normal handler',async()=>{
  const {terminalHandler}=await import('../src/terminal.mjs');
  const dir=await mkdtemp(join(tmpdir(),'am-terminal-'));
  const database=join(dir,'market.sqlite');
  try {
    const store=new Store(database,{scope});
    try {
      const id=store.reserve('discover','1',now,{dailyLimit:1,minIntervalMs:3000});
      store.complete(id,{source:'coingecko',network:'solana',received:1,rejected:0,observedAt:asOf,
        pools:[{network:'solana',pool,baseMint:base,quoteMint:quote,dex:'fixture',createdAt:asOf,
          observedAt:asOf,liquidityUsd:2000,volume24hUsd:200,trades24h:1}]},now);
    } finally {store.close();}
    const token='c'.repeat(43);
    const env={...rightsEnv,AM_RESEARCH_TOKEN:token,AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',AM_OBSERVED_DATA_AUTHORIZED:'yes'};
    const handler=terminalHandler({database,env,clock:()=>now});
    async function invoke(authorization){
      let result;
      const url='/api/intelligence?pool='+pool;
      await handler({url,method:'GET',headers:{authorization}},{writeHead(status,headers){result={status,headers};},
        end(body){result.body=JSON.parse(body);}});
      return result;
    }
    assert.equal((await invoke()).status,403);
    const response=await invoke('Bearer '+token);
    assert.equal(response.status,200);
    assert.equal(response.headers['Cache-Control'],'no-store');
    assert.equal(response.body.report.competition,scope);
    assert.equal(response.body.report.marketFingerprint.pool,pool);
    assert.equal(response.body.report.evidence.status['Launchpad Intelligence'].unavailable,true);
    assert.match(response.body.recordSha256,/^[0-9a-f]{64}$/);
    env.AM_COMPETITION='solana-competition';
    assert.equal((await invoke('Bearer '+token)).status,503);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('SQLite purge removes expired market data and backup restores the retained observation',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'am-sqlite-replay-'));
  const path=join(dir,'market.sqlite');
  try {
    const store=new Store(path,{scope});
    const expired=now-86400000;
    const createdAt=new Date(expired).toISOString();
    try {
      const limits={dailyLimit:5,minIntervalMs:3000};
      for(const time of [expired,now]){
        const observedAt=new Date(time).toISOString();
        const id=store.reserve('discover','1',time,limits);
        store.complete(id,{source:'coingecko',network:'solana',received:1,rejected:0,observedAt,
          pools:[{network:'solana',pool,baseMint:base,quoteMint:quote,dex:'fixture',createdAt,observedAt,
            liquidityUsd:2000,volume24hUsd:200,trades24h:1}]},time);
      }
    } finally {store.close();}
    await chmod(path,0o600);
    assert.throws(()=>purgeSqlite(path,{scope:'solana-competition',oldest:now,now}),/mismatch/);
    const kept={...rights(),oldest:now};
    purgeSqlite(path,{scope,oldest:now,now});
    const reloaded=new Store(path,{scope});
    try {assert.deepEqual(reloaded.history(pool).map(row=>row.observedAt),[asOf]);}
    finally {reloaded.close();}
    const key='c'.repeat(64);
    const bundle=await createBackup({kind:'sqlite',root:dir,source:path,key,rights:kept,clock:()=>now});
    const restored=await verifyRestore({bundle,key,rights:kept,clock:()=>now});
    assert.equal(restored.facts.observations,1);
    t.diagnostic('Retained SQLite archive SHA-256 '+restored.sha256+'; restored one observation');
  } finally {await rm(dir,{recursive:true,force:true});}
});

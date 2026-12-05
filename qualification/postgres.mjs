import test from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {appendFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {migrate} from '../src/migrate-postgres.mjs';
import {capturePostgresSnapshot,createBackup,verifyRestore,withIsolatedPostgres} from '../src/recovery.mjs';
import {loadPostgresResearch} from '../src/postgres-runtime.mjs';
import {importObservations} from '../src/postgres-write.mjs';
import {importHistorical} from '../src/postgres-history.mjs';
import {makeRecord} from '../src/research-ledger.mjs';
import {edgeHandler} from '../edge/worker.mjs';
import {retention} from '../src/retention.mjs';
import {now,rightsEnv,scope} from '../test/rights-fixture.mjs';

const pool='11111111111111111111111111111111';
const at=offset=>new Date(now+offset*3600000).toISOString();
const row={pool,network:'solana',baseMint:'So11111111111111111111111111111111111111112',
  quoteMint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  dex:'fixture',createdAt:at(-8),observedAt:at(-8),liquidityUsd:2000,trades24h:10,volume24hUsd:200};
const bar={pool,timestamp:now/1000-4*3600,digest:'a'.repeat(64),receivedAt:now-3600000,
  endpoint:'fixture',source:'coingecko',interval:'hour',currency:'usd',token:'base',
  open:1,high:2,low:1,close:2,volume:100};

test('isolated PostgreSQL migration, conflicts, rights, all products and recovery',async t=>{
  const work=await mkdtemp(join(tmpdir(),'am-qual-pg-'));
  const backups=await mkdtemp(join(tmpdir(),'am-qual-backup-'));
  try {
    await withIsolatedPostgres(work,async({env,tool})=>{
      const db=new Pool({host:env.PGHOST,user:env.PGUSER,database:env.PGDATABASE});
      const client=await db.connect();
      let reader;
      try {
        await migrate(client);
        await migrate(client);
        await client.query('CREATE ROLE fixture_reader LOGIN NOINHERIT; CREATE ROLE fixture_writer LOGIN NOINHERIT; CREATE ROLE fixture_maintainer LOGIN NOINHERIT');
        tool('psql',['-X','-v','ON_ERROR_STOP=1','-v','reader=fixture_reader','-v','importer=fixture_writer',
          '-v','maintenance=fixture_maintainer','-v','scope='+scope,'-f','sql/rc04-roles.sql']);
        assert.deepEqual(await importObservations(client,[row]),{inserted:1,replayed:0});
        assert.deepEqual(await importObservations(client,[row]),{inserted:0,replayed:1});
        await assert.rejects(importObservations(client,[{...row,observedAt:at(-7)},{...row,liquidityUsd:9}]),/conflict/);
        assert.equal((await client.query('SELECT count(*) FROM aftermarket.observations')).rows[0].count,'1');
        assert.deepEqual(await importHistorical(client,[bar]),{inserted:1,replayed:0});
        assert.deepEqual(await importHistorical(client,[bar]),{inserted:0,replayed:1});
        await importHistorical(client,[{...bar,timestamp:bar.timestamp+3600,digest:'b'.repeat(64),receivedAt:now+3600000},
          {...bar,timestamp:bar.timestamp-3600,digest:'c'.repeat(64)},
          {...bar,timestamp:bar.timestamp-3600,digest:'d'.repeat(64),close:1}]);
        await client.query("INSERT INTO aftermarket.launchpad_evidence VALUES($1,'fixture-id','Fixture attribution',$2,$3)",[pool,at(-6),at(-5)]);
        await client.query('SET ROLE fixture_reader');
        await assert.rejects(client.query('DELETE FROM aftermarket.observations'),/permission denied/);
        await assert.rejects(client.query('SELECT aftermarket.purge_dataset($1,now())',[scope]),/permission denied/);
        await client.query('RESET ROLE');
        reader=new Pool({host:env.PGHOST,user:'fixture_reader',database:env.PGDATABASE});

        const token='a'.repeat(43);
        const edgeEnv={...rightsEnv,AM_HYPERDRIVE_ORIGIN_VERIFIED:'yes',AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'observed',
          AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_REDISTRIBUTION_AUTHORIZED:'yes',AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',
          AM_RESEARCH_TOKEN:token,MARKET_READ:{connectionString:'isolated-fixture'},RESEARCH_LIMIT:{limit:async()=>({success:true})}};
        const handler=edgeHandler({clock:()=>now,load:(_env,opts,policy)=>loadPostgresResearch(reader,opts,policy)});
        const url='https://fixture.invalid/api/intelligence?pool='+pool;
        assert.equal((await handler(new Request(url),edgeEnv)).status,403);
        const request=path=>new Request(path,{headers:{Authorization:'Bearer '+token}});
        const response=await handler(request(url),edgeEnv);
        assert.equal(response.status,200);
        assert.equal(response.headers.get('cache-control'),'no-store');
        const {report,recordSha256}=await response.json();
        assert.equal(Object.keys(report.evidence.status).length,6);
        assert.equal(report.evidence.historical.bars.length,1);
        assert.equal(report.evidence.historical.conflicts.length,1);
        assert.equal(report.observatory.attributedPools,1);
        assert.equal(report.evidence.holderRetention,'unavailable');
        assert.equal(report.marketFingerprint.pool,pool);
        assert.equal(makeRecord(report).recordSha256,recordSha256);
        const earlier=await handler(request(url+'&knowledgeAsOf='+encodeURIComponent(at(-7))),edgeEnv);
        const earlierReport=(await earlier.json()).report;
        assert.equal(earlierReport.observatory.attributedPools,0);
        assert.equal(earlierReport.evidence.historical.bars.length,0);
        await assert.rejects(loadPostgresResearch(db,{asOf:at(0)},{scope:'solana-competition'}),/mismatch/);

        const key='b'.repeat(64), rights=retention(rightsEnv,'backup',now);
        const bundle=await createBackup({kind:'postgres',root:backups,key,rights,clock:()=>now,
          snapshot:path=>capturePostgresSnapshot(db,scope,id=>tool('pg_dump',
            ['--format=custom','--schema=aftermarket','--snapshot='+id,'--file='+path]))});
        const restored=await verifyRestore({bundle,key,rights,clock:()=>now});
        assert.equal(restored.facts.bars,4);
        assert.equal(restored.facts.observations,1);
        t.diagnostic('PostgreSQL archive SHA-256 '+restored.sha256+'; restored '+restored.facts.observations+
          ' observation, '+restored.facts.bars+' bars and '+restored.facts.attributions+' attribution');
        t.diagnostic('Observed fixture report SHA-256 '+report.reportSha256+'; ledger record '+recordSha256);
        await assert.rejects(verifyRestore({bundle,key,rights:{...rights,scope:'solana-competition'},clock:()=>now}),/permission denied/);
        await assert.rejects(verifyRestore({bundle,key,rights,clock:()=>rights.expiresAt}),/expired/);
        await appendFile(join(bundle,'market.dump'),'corrupt');
        await assert.rejects(verifyRestore({bundle,key,rights,clock:()=>now}),/digest mismatch/);
        await client.query('SET ROLE fixture_maintainer');
        await assert.rejects(client.query('SELECT count(*) FROM aftermarket.observations'),/permission denied/);
        await assert.rejects(client.query('SELECT aftermarket.purge_dataset($1,$2::timestamptz)',['solana-competition',at(0)]),/retention scope/);


        await client.query('SELECT aftermarket.purge_dataset($1,$2::timestamptz)',[scope,at(0)]);
        await client.query('RESET ROLE');
        assert.equal((await client.query('SELECT count(*) FROM aftermarket.observations')).rows[0].count,'0');
        assert.equal((await client.query('SELECT count(*) FROM aftermarket.historical_bars')).rows[0].count,'0');
      } finally {client.release(true);try{await reader?.end();}finally{await db.end();}}
    });
  } finally {
    await rm(work,{recursive:true,force:true});
    await rm(backups,{recursive:true,force:true});
  }
});

test('derivative upgrade, least privilege, integrity, isolation and verified recovery',async t=>{
  const {derivativeReport}=await import('../src/derivatives-research.mjs');
  const {writePostgresDerivatives}=await import('../src/derivatives-postgres.mjs');
  const {evidence,atomic}=await import('../src/derivatives.mjs');
  const work=await mkdtemp(join(tmpdir(),'am-qualified-derivative-'));
  const backups=await mkdtemp(join(tmpdir(),'am-derivative-backup-'));
  const scope='solana-competition';
  const rights={scope,approval:'offline-derivatives',oldest:now-7200000,checkedAt:now,expiresAt:now+7200000,maxAgeMs:7200000};
  const r=evidence({scope,source:'drift',kind:'perpetual',market:'0',asset:'SOL',record:'synthetic-test-event',
    observedAt:at(-1),knownAt:at(0),reference:'synthetic-test-event',finality:'unverified',slot:1,
    metrics:{funding:atomic('20000000',9,'quote/base'),indexTwap:atomic('100000000',6,'quote/base')},outcome:null,depthBandBps:null});
  try{
    await withIsolatedPostgres(work,async({env,tool})=>{
      const db=new Pool({host:env.PGHOST,user:env.PGUSER,database:env.PGDATABASE});
      let owner,writer,reader;
      try{
        owner=await db.connect();
        // Simulate an already-provisioned RC 04.6 database before applying RC 04.7.
        const {readFile}=await import('node:fs/promises');
        const {createHash}=await import('node:crypto');
        const old=['db/001_market.sql','sql/rc04-historical.sql','sql/rc04-retention.sql','sql/rc04-consolidation.sql'];
        for(const file of old)await owner.query(await readFile(file,'utf8'));
        await owner.query('CREATE TABLE aftermarket.schema_migrations(path text PRIMARY KEY,sha256 text NOT NULL)');
        for(const file of old)await owner.query('INSERT INTO aftermarket.schema_migrations VALUES($1,$2)',
          [file,createHash('sha256').update(await readFile(file)).digest('hex')]);
        await owner.query(`CREATE ROLE d_reader LOGIN NOINHERIT; CREATE ROLE d_writer LOGIN NOINHERIT;
          CREATE ROLE d_spot LOGIN NOINHERIT; CREATE ROLE d_maintenance LOGIN NOINHERIT`);
        tool('psql',['-X','-v','ON_ERROR_STOP=1','-v','reader=d_reader','-v','importer=d_spot',
          '-v','maintenance=d_maintenance','-v','scope='+scope,'-f','sql/rc04-roles.sql']);
        const key='d'.repeat(64);
        const snapshot=path=>capturePostgresSnapshot(db,scope,id=>tool('pg_dump',
          ['--format=custom','--schema=aftermarket','--snapshot='+id,'--file='+path]));
        const legacy=await createBackup({kind:'postgres',root:backups,key,rights,clock:()=>now,snapshot});
        await migrate(owner);
        await migrate(owner);
        const legacyRestore=await verifyRestore({bundle:legacy,key,rights,clock:()=>now});
        assert.equal(legacyRestore.facts.derivatives,undefined);
        assert.equal(Object.keys(legacyRestore.facts.migrations).length,4);
        t.diagnostic('RC 04.6 PostgreSQL archive restored by RC 04.7 '+legacyRestore.sha256);
        tool('psql',['-X','-v','ON_ERROR_STOP=1','-v','reader=d_reader','-v','derivatives_writer=d_writer','-f','sql/rc04-derivative-roles.sql']);
        writer=await db.connect();
        await writer.query('SET ROLE d_writer');
        assert.deepEqual(await writePostgresDerivatives(writer,[r]),{inserted:1,replayed:0});
        assert.deepEqual(await writePostgresDerivatives(writer,[evidence({...r,knownAt:at(1)})]),{inserted:0,replayed:1});
        await assert.rejects(writePostgresDerivatives(writer,[evidence({...r,record:'new'}),
          evidence({...r,metrics:{funding:atomic('1',9,'quote/base')}})]),/conflict/);
        await assert.rejects(writer.query('DELETE FROM aftermarket.derivative_evidence'),/permission denied/);
        reader=new Pool({host:env.PGHOST,user:'d_reader',database:env.PGDATABASE});
        const opts={derivatives:true,asOf:at(0),knowledgeAsOf:at(0)};
        const visible=(await loadPostgresResearch(reader,opts,rights)).derivatives;
        assert.equal(visible.length,1);
        const research=derivativeReport(visible,opts).dislocation;
        assert.equal(research.markets[0].views.funding.metrics.latest.value,'0.0002');
        assert.equal(research.markets[0].views.basis.metrics.latest.state,'unavailable');
        assert.equal(research.evidence[0].receiptDigest,r.receiptDigest);
        t.diagnostic('Scoped PostgreSQL dislocation SHA-256 '+research.fingerprint);
        assert.equal((await loadPostgresResearch(reader,{...opts,knowledgeAsOf:at(-.5)},rights)).derivatives.length,0);
        await assert.rejects(loadPostgresResearch(reader,opts,{...rights,scope:'coingecko-hackathon'}),/mismatch/);
        const spot=evidence({...r,source:'jupiter-spot',record:'spot:1',
          reference:'So11111111111111111111111111111111111111112:1',
          metrics:{spot:atomic('98000000000',9,'USD/base')}});
        assert.deepEqual(await writePostgresDerivatives(writer,[spot]),{inserted:1,replayed:0});
        const native=evidence({...r,source:'velocity-onchain',finality:'finalized',record:'helius:1',fundingAt:at(-2),
          reference:'FDejXbUrSy6zayBCL5xuk2SXLHZgr8ppfFTLcHbyJorY:'+'a'.repeat(64)+':1',
          metrics:{funding:atomic('-1',9,'quote/base'),openInterest:atomic('9007199254740993',9,'base')}});
        assert.deepEqual(await writePostgresDerivatives(writer,[native]),{inserted:1,replayed:0});
        const loaded=(await loadPostgresResearch(reader,opts,rights)).derivatives;
        assert.equal(loaded.length,3);
        assert.deepEqual(loaded.find(row=>row.source==='velocity-onchain'),native);
        const bundle=await createBackup({kind:'postgres',root:backups,key,rights,clock:()=>now,snapshot});
        const restored=await verifyRestore({bundle,key,rights,clock:()=>now});
        assert.equal(restored.facts.derivatives,3);
        t.diagnostic('Derivatives PostgreSQL archive SHA-256 '+restored.sha256);
        await appendFile(join(bundle,'market.dump'),'bad');
        await assert.rejects(verifyRestore({bundle,key,rights,clock:()=>now}),/digest/);
        await owner.query('SET ROLE d_maintenance');
        await assert.rejects(owner.query('SELECT aftermarket.purge_spot_dataset($1,$2)',[scope,at(0)]),/permission denied/);
        await owner.query('SELECT aftermarket.purge_dataset($1,$2)',[scope,at(0)]);
        assert.equal((await loadPostgresResearch(reader,opts,rights)).derivatives.length,0);
      }finally{writer?.release(true);owner?.release(true);await reader?.end();await db.end();}
    });
  }finally{await rm(work,{recursive:true,force:true});await rm(backups,{recursive:true,force:true});}
});

test('staging preflight rejects a reader with write access',async()=>{
  const work=await mkdtemp(join(tmpdir(),'am-qual-stage-'));
  try{
    await withIsolatedPostgres(work,async({env,tool})=>{
      const psql=(database,...args)=>tool('psql',['-X','-v','ON_ERROR_STOP=1','-d',database,...args]);
      const database='aftermarket_sol_staging';
      psql(env.PGDATABASE,'-c','CREATE DATABASE aftermarket_sol_staging');
      const db=new Pool({host:env.PGHOST,user:env.PGUSER,database});
      try{
        const client=await db.connect();
        try{await migrate(client);}finally{client.release();}
        await db.query("CREATE ROLE stage_reader LOGIN NOINHERIT; INSERT INTO aftermarket.dataset_scope(scope) VALUES ('solana-competition')");
        await db.query('REVOKE CONNECT ON DATABASE aftermarket_sol_staging FROM PUBLIC; GRANT CONNECT ON DATABASE aftermarket_sol_staging TO stage_reader');
        await db.query('GRANT USAGE ON SCHEMA aftermarket TO stage_reader; GRANT SELECT ON aftermarket.dataset_scope, aftermarket.observations, aftermarket.derivative_evidence TO stage_reader');
        const verify=()=>psql(database,'-v','expected_scope=solana-competition','-v','read_role=stage_reader','-f','ops/neon-staging.sql');
        verify();
        await db.query('CREATE ROLE stage_writer LOGIN NOINHERIT; REVOKE TEMPORARY ON DATABASE aftermarket_sol_staging FROM PUBLIC');
        await db.query('GRANT CONNECT ON DATABASE aftermarket_sol_staging TO stage_writer; GRANT USAGE ON SCHEMA aftermarket TO stage_writer');
        const productionAudit=()=>psql(database,'-v','expected_scope=solana-competition',
          '-v','reader=stage_reader','-v','writer=stage_writer','-f','ops/postgres-production-audit.sql');
        productionAudit();
        await db.query('GRANT UPDATE ON aftermarket.observations TO stage_reader');
        assert.throws(productionAudit);
        assert.throws(verify);
      }finally{await db.end();}
    });
  }finally{await rm(work,{recursive:true,force:true});}
});

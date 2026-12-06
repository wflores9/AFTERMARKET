import {migrations} from './migrate-postgres.mjs';
import {backup,DatabaseSync} from 'node:sqlite';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {chmod,lstat,mkdir,mkdtemp,open,readFile,realpath,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {hasDerivativeTable} from './derivatives-sqlite.mjs';
import {assertSqliteScope} from './sqlite-research.mjs';
import {assertDatabaseScope,openPostgres,postgresConfig} from './postgres-runtime.mjs';

const archive = {sqlite:'market.sqlite',postgres:'market.dump'};
const hex = /^[0-9a-f]{64}$/;
const hmac = (key,body) => createHmac('sha256',Buffer.from(key,'hex')).update(JSON.stringify(body)).digest('hex');

async function privatePath(path, directory) {
  const stat=await lstat(path);
  if (!(directory?stat.isDirectory():stat.isFile()) || stat.mode&0o077 ||
      stat.uid!==process.getuid() || await realpath(path)!==resolve(path)) throw Error('Unsafe recovery path');
  return stat;
}

async function hashFile(path) {
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path))hash.update(chunk);
  return hash.digest('hex');
}

function sqliteFacts(path, scope) {
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    db.exec('PRAGMA query_only=ON');
    assertSqliteScope(db,scope);
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('SQLite integrity failure');
    const schema=db.prepare("SELECT name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").all();
    for(const name of ['pools','observations','historical_bars','attempts','observations_no_delete','observations_no_update']){
      if(!schema.some(row=>row.name===name))throw Error('SQLite schema mismatch');
    }
    if(db.prepare(`SELECT 1 FROM observations WHERE pool IS NOT json_extract(payload,'$.pool')
      OR observed IS NOT json_extract(payload,'$.observedAt') LIMIT 1`).get() ||
      db.prepare(`SELECT 1 FROM historical_bars WHERE pool IS NOT json_extract(payload,'$.pool')
      OR timestamp IS NOT json_extract(payload,'$.timestamp') OR digest IS NOT json_extract(payload,'$.digest') LIMIT 1`).get())throw Error('SQLite record identity failure');
    const baseline={
      schema:createHash('sha256').update(JSON.stringify(schema)).digest('hex'),
      observations:db.prepare('SELECT count(*) AS n FROM observations').get().n,
      bars:db.prepare('SELECT count(*) AS n FROM historical_bars').get().n,
      oldest:db.prepare(`SELECT min(at) AS at FROM (
        SELECT CAST(round((julianday(min(observed)) - 2440587.5)*86400000) AS INTEGER) AS at FROM observations
        UNION ALL SELECT min(timestamp)*1000 FROM historical_bars
        UNION ALL SELECT CAST(round((julianday(min(started)) - 2440587.5)*86400000) AS INTEGER) FROM attempts
      )`).get().at
    };
    if(!hasDerivativeTable(db))return baseline;
    const extra=db.prepare("SELECT count(*) AS derivatives, min(round(unixepoch(observed,'subsec')*1000)) AS oldest FROM derivative_evidence").get();
    return derivativeFacts(baseline,extra);
  } finally {db.close();}
}

const pgFactsSql=`SELECT json_build_object(
  'observations',(SELECT count(*) FROM aftermarket.observations),
  'bars',(SELECT count(*) FROM aftermarket.historical_bars),
  'pools',(SELECT count(*) FROM aftermarket.pools),
  'attempts',(SELECT count(*) FROM aftermarket.attempts),
  'rpc',(SELECT count(*) FROM aftermarket.rpc_evidence),
  'attributions',(SELECT count(*) FROM aftermarket.launchpad_evidence),
  'oldest',(SELECT min(at) FROM (
     SELECT floor(extract(epoch FROM min(observed_at))*1000) AS at FROM aftermarket.observations
     UNION ALL SELECT floor(extract(epoch FROM min(observed_at))*1000) FROM aftermarket.launchpad_evidence
     UNION ALL SELECT floor(extract(epoch FROM min(observed_at))*1000) FROM aftermarket.rpc_evidence
     UNION ALL SELECT min(bar_epoch)*1000 FROM aftermarket.historical_bars
     UNION ALL SELECT floor(extract(epoch FROM min(started_at))*1000) FROM aftermarket.attempts
  ) AS times),
  'scope',(SELECT scope FROM aftermarket.dataset_scope WHERE singleton),
  'invalid',(SELECT count(*) FROM aftermarket.observations WHERE
    (payload->>'observedAt')::timestamptz IS DISTINCT FROM observed_at),
  'schema',(SELECT md5(string_agg(relname||':'||attname||':'||format_type(atttypid,atttypmod),',' ORDER BY relname,attnum))
    FROM pg_attribute JOIN pg_class ON attrelid=pg_class.oid
    WHERE relnamespace='aftermarket'::regnamespace AND relkind='r' AND attnum>0 AND NOT attisdropped),
  'constraints',(SELECT md5(string_agg(conname||':'||pg_get_constraintdef(oid),',' ORDER BY conname))
    FROM pg_constraint WHERE connamespace='aftermarket'::regnamespace),
  'triggers',(SELECT md5(string_agg(tgname||':'||pg_get_triggerdef(pg_trigger.oid),',' ORDER BY tgname))
    FROM pg_trigger JOIN pg_class ON tgrelid=pg_class.oid
    WHERE relnamespace='aftermarket'::regnamespace AND NOT tgisinternal),
  'migrations',(SELECT json_object_agg(path,sha256 ORDER BY path) FROM aftermarket.schema_migrations)
) AS facts`;

const pgDerivativeFactsSql=`SELECT json_build_object(
  'derivatives',count(*),'oldest',floor(extract(epoch FROM min(observed_at))*1000)) AS facts
  FROM aftermarket.derivative_evidence`;

function derivativeFacts(baseline,extra){
  const [oldest]=[baseline.oldest,extra.oldest].filter(at=>at!==null).sort((a,b)=>a-b);
  return {...baseline,oldest:oldest??null,derivatives:extra.derivatives};
}

function pgTool(command,args,env={},timeout=120000) {
  const opts={encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout,maxBuffer:4*1024*1024,
    env:{PATH:process.env.PATH,LANG:'C',PGCONNECT_TIMEOUT:'5',...env}};
  try {return execFileSync(command,args,opts).trim();}
  catch {throw Error('PostgreSQL recovery tool failed: '+command);}
}

function pgCredentials(raw) {
  const config=postgresConfig(raw,{direct:true});
  const cert=process.env.AM_POSTGRES_SSLROOTCERT;
  if(!cert)throw Error('Backup CA bundle required');
  return {PGHOST:config.host,PGPORT:String(config.port),PGUSER:config.user,
    PGDATABASE:config.database,PGPASSWORD:config.password,PGSSLMODE:'verify-full',PGSSLROOTCERT:cert};
}

export async function capturePostgresSnapshot(pool,scope,dump) {
  const client=await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL idle_in_transaction_session_timeout='150s'");
    await assertDatabaseScope(client,scope);
    let {rows:[{facts}]}=await client.query(pgFactsSql);
    if(Object.hasOwn(facts.migrations,'sql/rc04-derivatives.sql')){
      const {rows:[extra]}=await client.query(pgDerivativeFactsSql);
      facts=derivativeFacts(facts,extra.facts);
    }
    const {rows:[{id}]}=await client.query('SELECT pg_export_snapshot() AS id');
    await dump(id);
    await client.query('COMMIT');
    return facts;
  } finally {client.release(true);}
}

async function postgresSnapshot(path,url,scope) {
  const credentials=pgCredentials(url);
  const pool=await openPostgres(url,{direct:true});
  try {
    return await capturePostgresSnapshot(pool,scope,id=>
      pgTool('pg_dump',['--format=custom','--no-password','--schema=aftermarket','--snapshot='+id,'--file='+path],credentials));
  } finally {await pool.end();}
}

export async function withIsolatedPostgres(work, run) {
  // initdb runs as the operator's unprivileged account. The Unix socket
  // directory is private, and the disposable cluster has no TCP listener.
  const pgBin=pgTool('pg_config',['--bindir']);
  const data=join(work,'cluster');
  const socket=join(work,'socket');
  await mkdir(socket,{mode:0o700});
  const inBin=name=>join(pgBin,name);
  pgTool(inBin('initdb'),['-D',data,'--no-sync','--username=am_restore','--auth=trust']);
  const env={PGHOST:socket,PGUSER:'am_restore',PGDATABASE:'postgres'};
  try {
    if(!/^[/A-Za-z0-9_.-]+$/.test(socket))throw Error('Invalid socket path');
    pgTool(inBin('pg_ctl'),['-D',data,'-w','-l',join(work,'postgres.log'),'-o',"-c listen_addresses='' -c unix_socket_directories="+socket,'start']);
    return await run({env,tool:(name,args)=>pgTool(inBin(name),args,env)});
  } finally {
    // A failed stop preserves the private cluster for operator cleanup.
    try {pgTool(inBin('pg_ctl'),['-D',data,'-w','-m','immediate','stop']);}
    catch(error){error.keepScratch=true;throw error;}
  }
}

async function postgresRestore(path, work) {
  return withIsolatedPostgres(work,({tool})=>{
    tool('pg_restore',['--dbname=postgres','--no-password','--no-owner','--no-acl','--exit-on-error','--single-transaction',path]);
    const read=sql=>JSON.parse(tool('psql',['-X','-At','-v','ON_ERROR_STOP=1','-c',sql]));
    const facts=read(pgFactsSql);
    return Object.hasOwn(facts.migrations,'sql/rc04-derivatives.sql')?derivativeFacts(facts,read(pgDerivativeFactsSql)):facts;
  });
}

function validMigrationFacts(facts){
  const history=facts.migrations??{};
  const count=Object.keys(history).length;
  return count>=4&&count<=migrations.length&&migrations.slice(0,count).every(path=>hex.test(history[path]??''));
}

function validateFacts(facts, kind, rights) {
  if (!(facts.oldest===null||Number.isSafeInteger(facts.oldest)&&facts.oldest>=rights.oldest) ||
      kind==='postgres'&&(facts.scope!==rights.scope||facts.invalid!==0||!facts.schema||!facts.constraints||!facts.triggers||!validMigrationFacts(facts)))throw Error('Backup has expired or inconsistent records');
}

export async function createBackup({kind,root,source,key,rights,clock=Date.now,snapshot=postgresSnapshot}) {
  if(!Object.hasOwn(archive,kind)||!hex.test(key??''))throw Error('Invalid backup settings');
  await privatePath(root,true);
  const work=await mkdtemp(join(root,'.pending-'));
  try {
    const payload=join(work,archive[kind]);
    let facts;
    if(kind==='sqlite'){
      await privatePath(source,false);
      const db=new DatabaseSync(source,{readOnly:true});
      try{await backup(db,payload);}finally{db.close();}
      const snapshotDb=new DatabaseSync(payload);
      try {
        snapshotDb.exec('PRAGMA journal_mode=DELETE; VACUUM');
      } finally {snapshotDb.close();}
      facts=sqliteFacts(payload,rights.scope);
    }else facts=await snapshot(payload,source,rights.scope);
    await chmod(payload,0o600);
    const sha256=await hashFile(payload);
    const now=clock();
    validateFacts(facts,kind,{...rights,oldest:rights.oldest+Math.max(0,now-rights.checkedAt)});
    const expires=Math.min(rights.expiresAt,facts.oldest===null?Infinity:facts.oldest+rights.maxAgeMs);
    if(expires<=now)throw Error('Backup expired while creating snapshot');
    const manifest={version:1,kind,scope:rights.scope,approval:rights.approval,createdAt:now,expires,sha256,facts};
    await writeFile(join(work,'manifest.json'),JSON.stringify({manifest,signature:hmac(key,manifest)})+'\n',{flag:'wx',mode:0o600});
    const out=join(root,kind+'-'+work.slice(-6));
    for(const path of [payload,join(work,'manifest.json'),work]){
      const file=await open(path,'r');
      try {await file.sync();}finally {await file.close();}
    }
    await rename(work,out);
    const parent=await open(root,'r');
    try {await parent.sync();}finally {await parent.close();}
    return out;
  } catch(error) {
    await rm(work,{recursive:true,force:true});
    throw error;
  }
}

export async function readManifest(bundle,key) {
  if(!hex.test(key??''))throw Error('Invalid recovery key');
  await privatePath(dirname(bundle),true);
  await privatePath(bundle,true);
  const file=join(bundle,'manifest.json');
  if((await privatePath(file,false)).size>16384)throw Error('Oversized manifest');
  const {manifest,signature}=JSON.parse(await readFile(file,'utf8'));
  if(!manifest||manifest.version!==1||!Object.hasOwn(archive,manifest.kind)||!hex.test(manifest.sha256??'')||
      !hex.test(signature??'')||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(hmac(key,manifest),'hex')))throw Error('Manifest authentication failed');
  return manifest;
}

export async function verifyRestore({bundle,key,rights,clock=Date.now}) {
  const manifest=await readManifest(bundle,key);
  if (manifest.scope!==rights.scope||manifest.approval!==rights.approval||clock()>=manifest.expires||clock()>=rights.expiresAt)throw Error('Backup permission denied or expired');
  const source=join(bundle,archive[manifest.kind]);
  await privatePath(source,false);
  validateFacts(manifest.facts,manifest.kind,rights);
  const work=await mkdtemp(join(tmpdir(),'am-restore-'));
  let keep=false;
  try {
    const path=join(work,archive[manifest.kind]);
    const {copyFile}=await import('node:fs/promises');
    await copyFile(source,path);
    if(await hashFile(path)!==manifest.sha256)throw Error('Backup digest mismatch');
    let facts;
    if(manifest.kind==='sqlite')facts=sqliteFacts(path,rights.scope);
    else facts=await postgresRestore(path,work);
    if(JSON.stringify(facts)!==JSON.stringify(manifest.facts))throw Error('Restored facts differ from snapshot');
    if(clock()>=manifest.expires||clock()>=rights.expiresAt)throw Error('Backup expired during restoration');
    return {kind:manifest.kind,scope:manifest.scope,facts,sha256:manifest.sha256};
  } catch(error) {keep=error.keepScratch===true;throw error;} finally {
    if(!keep)await rm(work,{recursive:true,force:true});
  }
}

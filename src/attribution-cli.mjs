import {open,stat} from 'node:fs/promises';
import {assertDatabaseScope,openPostgres} from './postgres-runtime.mjs';
import {retention,assertCurrentPolicy} from './retention.mjs';
import {publicKey} from './provider.mjs';

const env=process.env;
let pool, client, file;
try {
  if(env.AM_ATTRIBUTION_IMPORT_AUTHORIZED!=='yes')throw Error('Review authorization required');
  const rights=retention(env,'research');
  const path=process.argv[2];
  const info=path?await stat(path):null;
  if(!info?.isFile()||info.size>8192)throw Error('Invalid evidence file');
  file=await open(path,'r');
  const bytes=Buffer.alloc(8193);
  const {bytesRead}=await file.read(bytes,0,bytes.length);
  if(bytesRead>8192)throw Error('Evidence limit reached');
  const {pool:address,evidenceId,launchpad,observedAt}=JSON.parse(bytes.subarray(0,bytesRead));
  const observed=Date.parse(observedAt);
  if(!publicKey(address)||typeof evidenceId!=='string'||!evidenceId.trim()||evidenceId.length>256||
      typeof launchpad!=='string'||!launchpad.trim()||launchpad.length>80||
      !Number.isFinite(observed)||new Date(observed).toISOString()!==observedAt||
      observed<rights.oldest||observed>Date.now())throw Error('Invalid attribution evidence');
  pool=await openPostgres(env.AM_ATTRIBUTION_WRITE_URL);
  client=await pool.connect();
  await assertDatabaseScope(client,rights.scope);
  const current=assertCurrentPolicy(env,'research',rights,Date.now);
  if(observed<current.oldest)throw Error('Evidence expired');
  const values=[address,evidenceId,launchpad,observedAt];
  const result=await client.query(`INSERT INTO aftermarket.launchpad_evidence(pool,evidence_id,launchpad,observed_at)
    VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,values);
  if(!result.rowCount){
    const same=await client.query(`SELECT 1 FROM aftermarket.launchpad_evidence
      WHERE pool=$1 AND evidence_id=$2 AND launchpad=$3 AND observed_at=$4::timestamptz`,values);
    if(same.rowCount!==1)throw Error('Attribution conflict');
  }
  console.log(result.rowCount?'Reviewed attribution stored':'Reviewed attribution replayed');
} catch {
  console.error('Attribution import stopped');
  process.exitCode=1;
} finally {
  client?.release(true);
  try {await file?.close();}finally{await pool?.end();}
}

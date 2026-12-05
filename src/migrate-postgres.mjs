import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {openPostgres} from './postgres-runtime.mjs';

export const migrations=Object.freeze(['db/001_market.sql','sql/rc04-historical.sql','sql/rc04-retention.sql','sql/rc04-consolidation.sql','sql/rc04-derivatives.sql','sql/rc08-derivative-spot.sql','sql/rc06i-velocity-native.sql']);

export async function migrate(client) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='2s'");
    await client.query("SET LOCAL statement_timeout='30s'");
    await client.query('SELECT pg_advisory_xact_lock(446,1)');
    await client.query(`CREATE SCHEMA IF NOT EXISTS aftermarket;
      CREATE TABLE IF NOT EXISTS aftermarket.schema_migrations (
        path text PRIMARY KEY, sha256 text NOT NULL
      );
      REVOKE ALL ON aftermarket.schema_migrations FROM PUBLIC`);
    const {rows}=await client.query('SELECT path,sha256 FROM aftermarket.schema_migrations ORDER BY path');
    const applied=new Map(rows.map(row=>[row.path,row.sha256]));
    if(applied.size>migrations.length||migrations.slice(0,applied.size).some(path=>!applied.has(path)))throw Error('Invalid migration history');
    for(const path of migrations){
      const sql=await readFile(new URL('../'+path,import.meta.url),'utf8');
      const hash=createHash('sha256').update(sql).digest('hex');
      if(applied.has(path)){
        if(applied.get(path)!==hash)throw Error('Migration checksum mismatch');
        continue;
      }
      await client.query(sql.trim().replace(/^BEGIN;\s*/,'').replace(/\s*COMMIT;$/,''));
      await client.query('INSERT INTO aftermarket.schema_migrations VALUES($1,$2)',[path,hash]);
    }
    await client.query('COMMIT');
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }
}

export async function migrateConfigured(env=process.env) {
  if(env.AM_POSTGRES_MIGRATION_AUTHORIZED!=='yes')throw Error('Migration authorization required');
  const pool=await openPostgres(env.AM_POSTGRES_MIGRATION_URL,{direct:true});
  let client;
  try {client=await pool.connect();await migrate(client);}
  finally {client?.release();await pool.end();}
}

import {DatabaseSync} from 'node:sqlite';
import {importObservations} from './postgres-write.mjs';
let source,client;
try{
  if(process.env.AM_POSTGRES_IMPORT_AUTHORIZED!=='yes'||!process.env.AM_POSTGRES_WRITE_URL)throw Error('not authorized');
  const url=new URL(process.env.AM_POSTGRES_WRITE_URL);
  if(!['postgres:','postgresql:'].includes(url.protocol)||url.searchParams.get('sslmode')!=='verify-full')throw Error('verified TLS required');
  const {Client}=await import('pg');
  client=new Client({connectionString:url.toString(),connectionTimeoutMillis:5000});
  source=new DatabaseSync('data/market.sqlite',{readOnly:true});source.exec('PRAGMA query_only=ON; BEGIN');
  await client.connect();
  const rows=source.prepare('SELECT pool,observed,payload FROM observations ORDER BY observed,pool LIMIT 10001').all();
  if(rows.length>10000)throw Error('import limit');
  const observations=rows.map(r=>{const p=JSON.parse(r.payload);if(p.pool!==r.pool||p.observedAt!==r.observed)throw Error('key mismatch');return p;});
  let inserted=0,replayed=0;
  for(let i=0;i<observations.length;i+=500){const r=await importObservations(client,observations.slice(i,i+500));inserted+=r.inserted;replayed+=r.replayed;}
  console.log(JSON.stringify({inserted,replayed}));
}catch{console.error('Import stopped. Earlier batches may have committed; inspect the database before replay. No credentials logged.');process.exitCode=1;}
finally{source?.close();if(client)await client.end();}

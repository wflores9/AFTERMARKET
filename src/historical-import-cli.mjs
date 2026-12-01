import {DatabaseSync} from 'node:sqlite';
import {importHistorical} from './postgres-history.mjs';
let db,client;
try{
 if(process.env.AM_POSTGRES_IMPORT_AUTHORIZED!=='yes'||process.env.AM_DATA_TERMS_REVIEWED!=='yes'||!process.env.AM_POSTGRES_WRITE_URL)throw Error('Unauthorized');
 const url=new URL(process.env.AM_POSTGRES_WRITE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.searchParams.get('sslmode')!=='verify-full')throw Error('Verified TLS required');
 const {Client}=await import('pg');client=new Client({connectionString:url.toString(),connectionTimeoutMillis:5000});
 db=new DatabaseSync('data/market.sqlite',{readOnly:true});db.exec('PRAGMA query_only=ON; BEGIN');
 await client.connect();
 let batch=[],inserted=0,replayed=0;
 for(const row of db.prepare('SELECT pool,timestamp,digest,payload FROM historical_bars ORDER BY pool,timestamp,digest').iterate()){
 const p=JSON.parse(row.payload);if(p.pool!==row.pool||p.timestamp!==row.timestamp||p.digest!==row.digest)throw Error('Key mismatch');batch.push(p);
 if(batch.length===500){const r=await importHistorical(client,batch);inserted+=r.inserted;replayed+=r.replayed;batch=[];}
 }
 if(batch.length){const r=await importHistorical(client,batch);inserted+=r.inserted;replayed+=r.replayed;}
 console.log(JSON.stringify({inserted,replayed}));
}catch{console.error('Historical import stopped; replay committed batches after investigation.');process.exitCode=1;}
finally{db?.close();if(client)await client.end();}

import {DatabaseSync} from 'node:sqlite';
import {assertSqliteScope} from './sqlite-research.mjs';
import {assertDatabaseScope,openPostgres} from './postgres-runtime.mjs';
import {retention,assertCurrentPolicy} from './retention.mjs';
import {importObservations} from './postgres-write.mjs';
import {importHistorical} from './postgres-history.mjs';

export async function replaySqlite(kind, env = process.env) {
  if (env.AM_POSTGRES_IMPORT_AUTHORIZED !== 'yes') throw Error('Import approval required');
  const rights = retention(env,'research');
  const pool = await openPostgres(env.AM_POSTGRES_WRITE_URL);
  let source, client;
  try {
    source = new DatabaseSync('data/market.sqlite',{readOnly:true});
    source.exec('PRAGMA query_only=ON; BEGIN');
    assertSqliteScope(source,rights.scope);
    client = await pool.connect();
    await assertDatabaseScope(client,rights.scope);
    const bars = kind === 'historical';
    const rows = bars
      ? source.prepare('SELECT pool,timestamp,digest,payload FROM historical_bars WHERE timestamp>=? ORDER BY pool,timestamp,digest LIMIT 10001').all(Math.ceil(rights.oldest/1000))
      : source.prepare('SELECT pool,observed,payload FROM observations WHERE observed>=? ORDER BY observed,pool LIMIT 10001').all(new Date(rights.oldest).toISOString());
    if (rows.length > 10000) throw Error('Import row cap');
    const result = {inserted:0,replayed:0};
    for (let i=0;i<rows.length;i+=500) {
      const current = assertCurrentPolicy(env,'research',rights,Date.now);
      const payloads = rows.slice(i,i+500).map(row=>{
        const p=JSON.parse(row.payload);
        if(p.pool!==row.pool||(bars?p.timestamp!==row.timestamp||p.digest!==row.digest:p.observedAt!==row.observed))throw Error('Evidence key mismatch');
        const received=bars?p.receivedAt:Date.parse(p.observedAt);
        if(!Number.isSafeInteger(received)||received>Date.now())throw Error('Invalid evidence receipt');
        return p;
      }).filter(p=>(bars?p.timestamp*1000:Date.parse(p.observedAt))>=current.oldest);
      const batch=await (bars?importHistorical:importObservations)(client,payloads);
      result.inserted+=batch.inserted;
      result.replayed+=batch.replayed;
    }
    return result;
  } finally {
    client?.release(true);
    try {source?.close();} finally {await pool.end();}
  }
}

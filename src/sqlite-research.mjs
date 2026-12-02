import {readSqliteDerivatives} from './derivatives-sqlite.mjs';
import {DatabaseSync} from 'node:sqlite';
import {historicalContext} from './research-history.mjs';

export function assertSqliteScope(db, scope) {
  if (db.prepare('SELECT scope FROM dataset_scope WHERE singleton=1').get()?.scope !== scope) throw Error('SQLite competition mismatch');
}

export function loadSqliteResearch(path, options, policy) {
  const db = new DatabaseSync(path, {readOnly:true});
  try {
    db.exec('PRAGMA query_only=ON; BEGIN');
    assertSqliteScope(db, policy.scope);
    if(options.derivatives)return {histories:[],derivatives:readSqliteDerivatives(db,options,policy),competition:policy.scope,staleMs:policy.staleMs};
    const rows = db.prepare('SELECT pool, observed, payload FROM observations WHERE observed BETWEEN ? AND ? ORDER BY pool, observed LIMIT 5001')
      .all(new Date(policy.oldest).toISOString(), options.knowledgeAsOf ?? options.asOf);
    if (rows.length > 5000) throw Error('Research row limit');
    const grouped = new Map();
    for (const row of rows) {
      if(Buffer.byteLength(row.payload)>4096)throw Error('Observation payload limit');
      const item = JSON.parse(row.payload);
      if (item.datasetMode==='synthetic-demo'||item.pool !== row.pool || item.observedAt !== row.observed || item.network !== 'solana') throw Error('Observation identity mismatch');
      if (!grouped.has(row.pool)) grouped.set(row.pool, []);
      grouped.get(row.pool).push(item);
    }
    const cutoff = Date.parse(options.asOf);
    const knowledgeCutoff = Date.parse(options.knowledgeAsOf ?? options.asOf);
    let historical = null;
    if (options.pool && options.includeEvidence) {
      const bars = db.prepare(`SELECT pool, timestamp, digest, payload FROM historical_bars
        WHERE pool=? AND timestamp BETWEEN ? AND ? AND json_extract(payload,'$.receivedAt')<=?
        ORDER BY timestamp,digest LIMIT 10001`).all(options.pool,
          Math.ceil(Math.max(policy.oldest,cutoff-30*86400000)/1000),Math.floor(cutoff/1000)-3600,knowledgeCutoff);
      if (bars.length > 10000) throw Error('Historical row limit');
      historical = historicalContext(bars.map(row=>{
        const p=JSON.parse(row.payload);
        if(p.pool!==row.pool||p.timestamp!==row.timestamp||p.digest!==row.digest)throw Error('Historical identity mismatch');
        return p;
      }),{pool:options.pool,cutoff,knowledgeCutoff});
    }
    db.exec('COMMIT');
    return {histories:[...grouped.values()],observationCount:rows.length,historical,
      retentionApproval:policy.approval,competition:policy.scope,staleMs:policy.staleMs};
  } finally {db.close();}
}

import {DERIVATIVES_SCOPE,derivativeBatch,visibleEvidence} from './derivatives.mjs';
import {assertSqliteScope} from './sqlite-research.mjs';

export const derivativeTable=`CREATE TABLE IF NOT EXISTS derivative_evidence (
 scope TEXT NOT NULL CHECK (scope='solana-competition'),
 source TEXT NOT NULL CHECK (source IN ('drift','jupiter-prediction','jupiter-spot','velocity-onchain')),
 market TEXT NOT NULL, record TEXT NOT NULL, observed TEXT NOT NULL,
 known TEXT NOT NULL CHECK (known>=observed), digest TEXT NOT NULL CHECK (length(digest)=64),
 payload TEXT NOT NULL CHECK (length(payload)<=8192 AND json_valid(payload)
  AND json_extract(payload,'$.version') IS 'derivatives-evidence-v1'
  AND json_extract(payload,'$.scope') IS scope AND json_extract(payload,'$.source') IS source
  AND json_extract(payload,'$.market') IS market AND json_extract(payload,'$.record') IS record
  AND json_extract(payload,'$.observedAt') IS observed AND json_extract(payload,'$.knownAt') IS known
  AND json_extract(payload,'$.digest') IS digest),
 PRIMARY KEY(source,market,record)
) STRICT;
CREATE INDEX IF NOT EXISTS derivative_cutoff ON derivative_evidence(observed,known);`;

export function ensureDerivativeTable(db){
  const schema=db.prepare("SELECT sql FROM sqlite_schema WHERE name='derivative_evidence' AND type='table'").get();
  if(schema&&!schema.sql.includes("'velocity-onchain'")){
    db.exec('DROP INDEX IF EXISTS derivative_cutoff; ALTER TABLE derivative_evidence RENAME TO derivative_evidence_before_native');
    db.exec(derivativeTable);
    db.exec('INSERT INTO derivative_evidence SELECT * FROM derivative_evidence_before_native; DROP TABLE derivative_evidence_before_native');
  }else db.exec(derivativeTable);
}

export function hasDerivativeTable(db){
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='derivative_evidence'").get();
}

export function writeSqliteDerivatives(store,rows){
  const records=derivativeBatch(rows);
  return store.tx(()=>{
    const db=store.db;
    assertSqliteScope(db,DERIVATIVES_SCOPE);
    const save=db.prepare('INSERT INTO derivative_evidence VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING');
    const prior=db.prepare('SELECT digest FROM derivative_evidence WHERE source=? AND market=? AND record=?');
    let inserted=0;
    for(const r of records){
      if(save.run(r.scope,r.source,r.market,r.record,r.observedAt,r.knownAt,r.digest,JSON.stringify(r)).changes)inserted++;
      else if(prior.get(r.source,r.market,r.record)?.digest!==r.digest)throw Error('Derivative evidence conflict');
    }
    return {inserted,replayed:records.length-inserted};
  });
}

export function readSqliteDerivatives(db,options,policy){
  if(policy.scope!==DERIVATIVES_SCOPE)throw Error('Derivative competition mismatch');
  const rows=db.prepare(`SELECT payload FROM derivative_evidence WHERE scope=? AND observed>=? AND observed<=? AND known<=? AND (? IS NULL OR market=?)
    ORDER BY observed,source,market,record LIMIT 501`).all(policy.scope,new Date(Math.max(policy.oldest,Date.parse(options.asOf)-7*86400000)).toISOString(),
      options.asOf,options.knowledgeAsOf,options.market??null,options.market??null);
  if(rows.length>500)throw Error('Derivative research limit');
  return visibleEvidence(rows.map(row=>JSON.parse(row.payload)),{...options,oldest:policy.oldest});
}

export function reserveDerivative(store,source,now){
  // Shared durable bounded reservation budget per provider, including failures.
  store.tx(()=>{
    const db=store.db;
    assertSqliteScope(db,DERIVATIVES_SCOPE);
    const key='derivatives-quota:'+source;
    const cooldown=db.prepare('SELECT value FROM state WHERE key=?').get('derivatives-cooldown:'+source);
    if(cooldown&&(!Number.isSafeInteger(Number(cooldown.value))||now<Number(cooldown.value)))throw Error('Derivative provider cooldown');
    const prior=db.prepare('SELECT value FROM state WHERE key=?').get(key);
    if(prior&&(!Number.isFinite(Number(prior.value))||now-Number(prior.value)<(source==='velocity-onchain'?1800000:60000)))throw Error('Derivative provider budget exhausted');
    db.prepare('INSERT INTO state VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(now));
  });
}

export function recordDerivativeCooldown(store,source,now,delay){
  if(!['drift','jupiter-prediction','jupiter-spot','velocity-onchain'].includes(source)||!Number.isSafeInteger(now)||
     !Number.isSafeInteger(delay)||delay<60000||delay>86400000)throw Error('Invalid derivative cooldown');
  assertSqliteScope(store.db,DERIVATIVES_SCOPE);
  store.db.prepare(`INSERT INTO state VALUES (?,?) ON CONFLICT(key) DO UPDATE
    SET value=MAX(CAST(value AS INTEGER),CAST(excluded.value AS INTEGER))`)
    .run('derivatives-cooldown:'+source,String(now+delay));
}

export function* replayDerivativeBatches(store,policy,asOf){
  assertSqliteScope(store.db,DERIVATIVES_SCOPE);
  if(policy.scope!==DERIVATIVES_SCOPE)throw Error('Derivative competition mismatch');
  const options={asOf,knowledgeAsOf:asOf,oldest:policy.oldest};
  const rows=store.db.prepare(`SELECT payload FROM derivative_evidence WHERE scope=? AND observed>=? AND known<=?
    ORDER BY observed,source,market,record`).iterate(policy.scope,new Date(policy.oldest).toISOString(),asOf);
  let batch=[];
  for(const row of rows){
    batch.push(JSON.parse(row.payload));
    if(batch.length===500){yield visibleEvidence(batch,options);batch=[];}
  }
  if(batch.length)yield visibleEvidence(batch,options);
}

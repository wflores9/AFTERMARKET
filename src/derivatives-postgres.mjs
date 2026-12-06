import {DERIVATIVES_SCOPE,derivativeBatch,visibleEvidence} from './derivatives.mjs';
import {assertDatabaseScope} from './postgres-runtime.mjs';

export async function writePostgresDerivatives(client,rows){
  const records=derivativeBatch(rows);
  await client.query('BEGIN');
  try{
    await client.query("SET LOCAL statement_timeout='8s'");
    await client.query("SET LOCAL lock_timeout='2s'");
    await assertDatabaseScope(client,DERIVATIVES_SCOPE);
    let inserted=0;
    for(const r of records){
      const result=await client.query(`INSERT INTO aftermarket.derivative_evidence
        (scope,source,market,record,observed_at,known_at,digest,payload)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
        [r.scope,r.source,r.market,r.record,r.observedAt,r.knownAt,r.digest,JSON.stringify(r)]);
      if(result.rowCount)inserted++;
      else {
        const old=await client.query('SELECT digest FROM aftermarket.derivative_evidence WHERE source=$1 AND market=$2 AND record=$3',
          [r.source,r.market,r.record]);
        if(old.rows[0]?.digest!==r.digest)throw Error('Derivative evidence conflict');
      }
    }
    await client.query('COMMIT');
    return {inserted,replayed:records.length-inserted};
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }
}

export async function readPostgresDerivatives(client,options,policy){
  if(policy.scope!==DERIVATIVES_SCOPE)throw Error('Derivative competition mismatch');
  const {rows}=await client.query(`SELECT payload FROM aftermarket.derivative_evidence
    WHERE scope=$1 AND observed_at >= $2 AND observed_at <= $3 AND known_at <= $4 AND ($5::text IS NULL OR market=$5)
    ORDER BY observed_at,source,market,record LIMIT 501`,
    [policy.scope,new Date(Math.max(policy.oldest,Date.parse(options.asOf)-7*86400000)).toISOString(),options.asOf,options.knowledgeAsOf,options.market??null]);
  if(rows.length>500)throw Error('Derivative research limit');
  return visibleEvidence(rows.map(row=>row.payload),{...options,oldest:policy.oldest});
}

import {readPostgresDerivatives} from './derivatives-postgres.mjs';
import {postgresHistories} from './postgres-read.mjs';
import {readHistoricalContext} from './postgres-research.mjs';

export function postgresConfig(raw, {hyperdrive = false, direct = false} = {}) {
  const url = new URL(raw);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
      !url.username || !url.password || !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) ||
      url.hash || direct && url.hostname.includes('-pooler')) throw Error('Invalid database endpoint');
  const modes = url.searchParams.getAll('sslmode');
  if ((!hyperdrive && (modes.length !== 1 || modes[0] !== 'verify-full')) ||
      hyperdrive && (modes.length > 1 || modes.some(mode => mode !== 'verify-full')) ||
      [...url.searchParams.keys()].some(k => k !== 'sslmode')) throw Error('Invalid database TLS settings');
  return {
    host:url.hostname, port:Number(url.port || 5432), database:url.pathname.slice(1),
    user:decodeURIComponent(url.username), password:decodeURIComponent(url.password),
    // Hyperdrive owns transport and certificate verification on its upstream origin.
    ssl:hyperdrive ? false : {rejectUnauthorized:true},
    connectionTimeoutMillis:5000, query_timeout:10000,
    ...(hyperdrive ? {} : direct ? {statement_timeout:8000, idle_in_transaction_session_timeout:10000} : {})
  };
}

export async function openPostgres(raw, options = {}) {
  const config = postgresConfig(raw, options);
  const {Pool} = await import('pg');
  const pool = new Pool({...config, max:options.hyperdrive ? 1 : 4, idleTimeoutMillis:10000});
  // pg removes a failed idle connection. A subsequent checkout can reconnect.
  pool.on('error', () => {});
  return pool;
}

export async function assertDatabaseScope(client, scope) {
  const {rows} = await client.query('SELECT scope FROM aftermarket.dataset_scope WHERE singleton');
  if (rows.length !== 1 || rows[0].scope !== scope) throw Error('Database competition mismatch');
}

export async function loadPostgresResearch(pool, options, policy) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '8s'");
    await client.query("SET LOCAL lock_timeout='2s'");
    await assertDatabaseScope(client, policy.scope);
    if(options.derivatives){
      const derivatives=await readPostgresDerivatives(client,options,policy);
      await client.query('COMMIT');
      client.release();
      return {histories:[],derivatives,competition:policy.scope,staleMs:policy.staleMs};
    }
    const source = await postgresHistories(client.query.bind(client), {
      ...options, asOf:options.knowledgeAsOf??options.asOf, maxRows:5000, oldest:new Date(policy.oldest).toISOString()
    });
    const historical = options.includeEvidence && options.pool ? await readHistoricalContext(client, {
      pool:options.pool, cutoff:Date.parse(options.asOf),
      knowledgeCutoff:Date.parse(options.knowledgeAsOf ?? options.asOf), oldest:policy.oldest
    }) : null;
    let attributions=[], rpc=null;
    if(options.includeEvidence){
      const {rows}=await client.query(`SELECT pool, evidence_id AS "evidenceId", launchpad, observed_at AS "observedAt"
        FROM aftermarket.launchpad_evidence
        WHERE observed_at BETWEEN $1::timestamptz AND $2::timestamptz AND reviewed_at <= $3::timestamptz
        ORDER BY pool, evidence_id LIMIT 5001`,
      [new Date(policy.oldest).toISOString(),options.asOf,options.knowledgeAsOf??options.asOf]);
      if(rows.length>5000)throw Error('Attribution row cap');
      attributions=rows.map(row=>({...row,observedAt:new Date(row.observedAt).toISOString(),mode:'reviewed-attribution'}));
    }
    if(options.includeEvidence&&options.pool){
      const {rows}=await client.query(`SELECT observed_at, payload FROM aftermarket.rpc_evidence
        WHERE pool=$1 AND observed_at BETWEEN $2::timestamptz AND $3::timestamptz
        ORDER BY observed_at DESC LIMIT 1`,[options.pool,new Date(policy.oldest).toISOString(),options.knowledgeAsOf??options.asOf]);
      if(rows.length){
        const {payload,observed_at}=rows[0];
        if(!['consistent','unverified'].includes(payload?.accountAgreement)||
          payload.poolMintBinding!=='unverified'||payload.providerIndependence!=='not-qualified'||
          !Array.isArray(payload.evidence)||payload.evidence.length!==2||
          payload.evidence.some(provider=>provider.evidence!==null&&provider.evidence?.pool!==options.pool))
          throw Error('RPC evidence identity mismatch');
        rpc={...payload,observedAt:new Date(observed_at).toISOString()};
      }
    }
    await client.query('COMMIT');
    client.release();
    return {...source, historical, attributions, rpc, retentionApproval:policy.approval, competition:policy.scope, staleMs:policy.staleMs};
  } catch (error) {
    // Discard the checkout on timeout or failure, including an open transaction.
    client.release(true);
    throw error;
  }
}

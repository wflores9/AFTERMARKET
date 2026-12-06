import {assertDatabaseScope,openPostgres} from './postgres-runtime.mjs';
import {retention,assertCurrentPolicy} from './retention.mjs';
import {corroborate} from './rpc-corroboration.mjs';

export async function recordCorroboration(accounts, env=process.env) {
  if(env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes'||env.AM_SOLANA_RPC_NETWORK!=='solana-mainnet-beta'||
      env.AM_RPC_EVIDENCE_AUTHORIZED!=='yes')throw Error('RPC evidence authorization required');
  const rights=retention(env,'research');
  const pool=await openPostgres(env.AM_RPC_WRITE_URL);
  let client;
  try {
    client=await pool.connect();
    await assertDatabaseScope(client,rights.scope);
    assertCurrentPolicy(env,'research',rights,Date.now);
    const result=await corroborate({...accounts,secondary:'https://solana-rpc.publicnode.com/',authorized:true});
    const observedAt=new Date().toISOString();
    assertCurrentPolicy(env,'research',rights,Date.now);
    await client.query('INSERT INTO aftermarket.rpc_evidence(pool,observed_at,payload) VALUES($1,$2,$3::jsonb)',
      [accounts.pool,observedAt,JSON.stringify(result)]);
    return {observedAt,accountAgreement:result.accountAgreement,reason:result.reason};
  } finally {
    client?.release(true);
    await pool.end();
  }
}

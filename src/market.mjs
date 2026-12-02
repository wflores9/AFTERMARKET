import {boundedJSON,publicKey} from './provider.mjs';
export const NETWORK = 'solana';
export function nonnegative(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function count(value) {
  const n = nonnegative(value);
  return Number.isSafeInteger(n) ? n : null;
}
export function normalizePools(payload, observedAt) {
  const time = Date.parse(observedAt);
  if (!Number.isFinite(time) || !Array.isArray(payload?.data)) throw new Error('Invalid pool response or observation time');
  const pools = new Map(), conflicts = new Set();
  let rejected = 0;
  for (const row of payload.data) {
    const a = row?.attributes;
    const base = row?.relationships?.base_token?.data?.id;
    const quote = row?.relationships?.quote_token?.data?.id;
    const mint = typeof base === 'string' && base.startsWith('solana_') ? base.slice(7) : '';
    const quoteMint = typeof quote === 'string' && quote.startsWith('solana_') ? quote.slice(7) : '';
    const created = Date.parse(a?.pool_created_at);
    if (row?.type !== 'pool' || !publicKey(a?.address) || row.id !== 'solana_'+a.address || !publicKey(mint) || !publicKey(quoteMint) || !Number.isFinite(created) || created > time) {
      rejected++; continue;
    }
    const buys = count(a.transactions?.h24?.buys);
    const sells = count(a.transactions?.h24?.sells);
    const observation = {
      network: NETWORK, pool: a.address, baseMint: mint, quoteMint,
      name: typeof a.name === 'string' ? a.name.slice(0,200) : null,
      dex: typeof row.relationships?.dex?.data?.id === 'string' ? row.relationships.dex.data.id.slice(0,120) : null,
      createdAt: new Date(created).toISOString(), observedAt: new Date(time).toISOString(),
      liquidityUsd: nonnegative(a.reserve_in_usd),
      volume24hUsd: nonnegative(a.volume_usd?.h24),
      trades24h: buys === null || sells === null || !Number.isSafeInteger(buys+sells) ? null : buys+sells
    };
    if (conflicts.has(a.address)) {rejected++;continue;}
    const previous=pools.get(a.address);
    if(previous){
      rejected++;
      if(JSON.stringify(previous)!==JSON.stringify(observation)){
        pools.delete(a.address);
        conflicts.add(a.address);
        rejected++;
      }
    }else pools.set(a.address,observation);
  }
  return {source:'coingecko',network:NETWORK,observedAt:new Date(time).toISOString(),received:payload.data.length,rejected,pools:[...pools.values()]};
}
export async function discoverPools({apiKey,plan='demo',fetchImpl=fetch}={}) {
  if (!apiKey || !['demo','pro'].includes(plan)) throw new Error('Configure CoinGecko API key and plan');
  const host = plan === 'pro' ? 'https://pro-api.coingecko.com' : 'https://api.coingecko.com';
  const header = plan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
  const response = await fetchImpl(host+'/api/v3/onchain/networks/solana/new_pools?page=1', {
    headers:{[header]:apiKey,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('CoinGecko HTTP '+response.status);
  return normalizePools(await boundedJSON(response),new Date().toISOString());
}

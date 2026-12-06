// Pool-level measurements only; no wallet or token survival inference.
function valid(n) { return typeof n === 'number' && Number.isFinite(n) && n >= 0; }
export function liquidityRetention(baseline, latest) {
  if (!baseline || !latest || baseline.network !== latest.network || baseline.pool !== latest.pool ||
    !(Date.parse(latest.observedAt)>Date.parse(baseline.observedAt)) ||
    !valid(baseline.liquidityUsd) || baseline.liquidityUsd===0 || !valid(latest.liquidityUsd)) return null;
  const ratio = latest.liquidityUsd / baseline.liquidityUsd * 100;
  return Number.isFinite(ratio) ? ratio : null;
}
// Observed activity, not proof of project survival. Missing/partial data is unknown.
export function activityStatus(pool, {minLiquidityUsd=1000,minTrades24h=1}={}) {
  if (!valid(minLiquidityUsd) || !Number.isSafeInteger(minTrades24h) || minTrades24h<1) throw new Error('Invalid activity thresholds');
  if (!valid(pool?.liquidityUsd) || !Number.isSafeInteger(pool?.trades24h) || pool.trades24h<0) return 'unknown';
  return pool.liquidityUsd>=minLiquidityUsd && pool.trades24h>=minTrades24h ? 'active' : 'inactive';
}
export function cohortActivity(pools, options) {
  const counts={active:0,inactive:0,unknown:0};
  const seen=new Set();
  for (const p of pools) {
    const id=p?.network+':'+p?.pool;
    if (!p?.network || !p?.pool || seen.has(id)) throw new Error('Missing or duplicate pool identity');
    seen.add(id);
    counts[activityStatus(p,options)]++;
  }
  const known=counts.active+counts.inactive;
  return {...counts,total:pools.length,observedActivePct:known ? counts.active/known*100 : null,coveragePct:pools.length ? known/pools.length*100 : null};
}

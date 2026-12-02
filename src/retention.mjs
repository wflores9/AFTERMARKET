const DAY = 86400000;
const competitions = ['coingecko-hackathon', 'solana-competition'];
const actions = ['collect', 'derivatives-collect', 'research', 'backup', 'commercial'];
const iso = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;

function decision(env, action, now) {
  const scope = env?.AM_COMPETITION;
  if (!competitions.includes(scope) || !Number.isSafeInteger(now)) throw Error('Invalid data scope');
  const raw = env.AM_RETENTION_POLICY;
  if (typeof raw !== 'string' || raw.length > 4096) throw Error('Retention approval required');
  const p = JSON.parse(raw);
  if (p?.scope !== scope || typeof p.approval !== 'string' || !p.approval.trim() ||
      !iso(p.expiresAt) || !iso(p.approvedAt) || Date.parse(p.approvedAt) > now ||
      Date.parse(p.expiresAt)<=Date.parse(p.approvedAt) ||
      action!==null&&(Date.parse(p.expiresAt)<=now||p.permissions?.[action]!==true) ||
      !Number.isSafeInteger(p.maxAgeDays) || p.maxAgeDays < 1 || p.maxAgeDays > 3650 ||
      !Number.isSafeInteger(p.staleHours) || p.staleHours < 1 || p.staleHours > 720) throw Error('Retention approval invalid or expired');
  if ((action === 'collect' || action === 'commercial') && scope !== 'coingecko-hackathon') throw Error('Provider scope unavailable');
  return {scope, approval:p.approval, expiresAt:Date.parse(p.expiresAt), oldest:now-p.maxAgeDays*DAY, checkedAt:now, maxAgeMs:p.maxAgeDays*DAY, staleMs:p.staleHours*3600000};
}

export function retention(env, action, now=Date.now()) {
  if(!actions.includes(action))throw Error('Invalid data operation');
  return decision(env,action,now);
}

export function retentionMaintenance(env, now=Date.now()) {
  const policy=decision(env,null,now);
  return {...policy,oldest:policy.expiresAt<=now?now:policy.oldest};
}

export function assertCurrentPolicy(env, action, expected, clock) {
  const current = retention(env, action, clock());
  if (current.scope !== expected.scope || current.approval !== expected.approval ||
      current.expiresAt !== expected.expiresAt || current.maxAgeMs !== expected.maxAgeMs || current.staleMs !== expected.staleMs) throw Error('Retention approval changed');
  return current;
}

export function researchDeadline(source, policy) {
  let deadline=policy.expiresAt;
  const include=at=>{deadline=Math.min(deadline,at+policy.maxAgeMs);};
  for(const history of source.histories)for(const row of history)include(Date.parse(row.observedAt));
  for(const row of source.attributions??[])include(Date.parse(row.observedAt));
  for(const row of source.historical?.bars??[])include(row.timestamp*1000);
  for(const epoch of source.historical?.conflicts??[])include(epoch*1000);
  for(const row of source.derivatives??[])include(Date.parse(row.observedAt));
  if(source.rpc)include(Date.parse(source.rpc.observedAt));
  if(!Number.isFinite(deadline))throw Error('Invalid research retention boundary');
  return deadline;
}

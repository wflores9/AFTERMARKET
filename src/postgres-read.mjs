// Inject a trusted, least-privilege PostgreSQL query function; no driver or connection secret here.
export async function postgresHistories(query,{asOf,maxRows=20000}){
  if(typeof query!=='function'||typeof asOf!=='string'||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000)throw Error('invalid report parameters');
  const result=await query('SELECT pool, observed_at, payload FROM aftermarket.observations WHERE observed_at <= $1::timestamptz ORDER BY pool, observed_at LIMIT $2',[asOf,maxRows+1]);
  const rows=result?.rows;
  if(!Array.isArray(rows)||rows.length>maxRows)throw Error('invalid or oversized PostgreSQL report');
  const groups=new Map();
  for(const row of rows){
    const p=row.payload,observed=new Date(row.observed_at).toISOString();
    if(!p||p.pool!==row.pool||p.observedAt!==observed||p.network!=='solana'||observed>asOf)throw Error('observation key mismatch');
    if(!groups.has(row.pool))groups.set(row.pool,[]);
    groups.get(row.pool).push(p);
  }
  return {histories:[...groups.values()],observationCount:rows.length};
}

import {publicKey} from './provider.mjs';
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
export async function importObservations(client,rows){
  if(!client||typeof client.query!=='function'||!Array.isArray(rows)||rows.length>500)throw Error('invalid import batch');
  for(const p of rows){
    if(!p||Buffer.byteLength(JSON.stringify(p))>4096||p.datasetMode==='synthetic-demo'||p.network!=='solana'||![p.pool,p.baseMint,p.quoteMint].every(publicKey)||!iso(p.observedAt)||!iso(p.createdAt)||p.observedAt<p.createdAt)throw Error('invalid observation');
    for(const key of ['liquidityUsd','volume24hUsd','trades24h'])if(p[key]!==null&&(!Number.isFinite(p[key])||p[key]<0||key==='trades24h'&&!Number.isSafeInteger(p[key])))throw Error('invalid measure');
  }
  await client.query('BEGIN');
  try{
    await client.query("SET LOCAL statement_timeout='8s'");
    let inserted=0,replayed=0;
    for(const p of rows){
      await client.query('INSERT INTO aftermarket.pools(pool,base_mint,quote_mint,created_at,first_seen_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(pool) DO NOTHING',[p.pool,p.baseMint,p.quoteMint,p.createdAt,p.observedAt]);
      const identity=await client.query('SELECT 1 FROM aftermarket.pools WHERE pool=$1 AND base_mint=$2 AND quote_mint=$3 AND created_at=$4::timestamptz',[p.pool,p.baseMint,p.quoteMint,p.createdAt]);
      if(identity.rowCount!==1)throw Error('pool identity conflict');
      const saved=await client.query('INSERT INTO aftermarket.observations(pool,observed_at,payload) VALUES($1,$2,$3::jsonb) ON CONFLICT(pool,observed_at) DO NOTHING',[p.pool,p.observedAt,JSON.stringify(p)]);
      if(saved.rowCount===1)inserted++;
      else{
        const same=await client.query('SELECT 1 FROM aftermarket.observations WHERE pool=$1 AND observed_at=$2::timestamptz AND payload=$3::jsonb',[p.pool,p.observedAt,JSON.stringify(p)]);
        if(same.rowCount!==1)throw Error('observation conflict');replayed++;
      }
    }
    await client.query('COMMIT');return {inserted,replayed};
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}

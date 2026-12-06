import {historicalContext,researchEvidenceByProduct} from './research-history.mjs';
export async function readHistoricalContext(client,{pool,cutoff,knowledgeCutoff=cutoff,oldest=0}){
 if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)||!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(knowledgeCutoff))throw Error('Invalid scope');
 const r=await client.query("SELECT pool,bar_epoch,digest,payload FROM aftermarket.historical_bars WHERE pool=$1 AND bar_epoch >= $2 AND bar_epoch <= $3 AND (payload->>'receivedAt')::bigint <= $4 ORDER BY bar_epoch,digest LIMIT 10001",[pool,Math.max(0,Math.ceil(oldest/1000),Math.floor(cutoff/1000)-30*86400),Math.floor(cutoff/1000)-3600,knowledgeCutoff]);
 if(r.rows.length>10000)throw Error('Research scope exceeds limit');
 const rows=r.rows.map(r=>{if(r.payload.pool!==r.pool||r.payload.timestamp!==Number(r.bar_epoch)||r.payload.digest!==r.digest)throw Error('Evidence key mismatch');return r.payload;});
 return historicalContext(rows,{pool,cutoff,knowledgeCutoff});
}

export async function readResearch(client, options) {
  return researchEvidenceByProduct(await readHistoricalContext(client, options));
}

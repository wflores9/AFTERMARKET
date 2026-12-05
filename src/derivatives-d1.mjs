import {DERIVATIVES_SCOPE,derivativeBatch,visibleEvidence} from './derivatives.mjs';

const halfHour=1800000;
// Both endpoints of the seven-day window are inclusive.
const cap=337;

export async function writeD1Receipts(db,rows){
  const receipts=derivativeBatch(rows);
  if(receipts.length>50||receipts.some(row=>row.source!=='velocity-onchain'))throw Error('Invalid D1 receipt batch');
  if(!receipts.length)return {inserted:0,replayed:0};
  // A conflicting observation aborts the whole D1 batch via the NOT NULL constraint.
  // Matching observations preserve the first recorded knowledge time and payload.
  const writes=receipts.map(row=>db.prepare(`INSERT INTO native_receipt
    (market,record,observed,known,digest,payload) VALUES (?1,?2,?3,?4,?5,?6)
    ON CONFLICT (market,record) DO UPDATE SET digest=NULL WHERE native_receipt.digest<>excluded.digest`)
    .bind(row.market,row.record,row.observedAt,row.knownAt,row.digest,JSON.stringify(row)));
  const results=await db.batch(writes);
  if(results.length!==writes.length||results.some(result=>!result.success))throw Error('D1 receipt transaction failed');
  const inserted=results.reduce((n,result)=>n+result.meta.changes,0);
  return {inserted,replayed:receipts.length-inserted};
}

export async function readD1Receipts(db,options,policy){
  if(policy.scope!==DERIVATIVES_SCOPE)throw Error('D1 research scope mismatch');
  const oldest=Math.max(policy.oldest,Date.parse(options.asOf)-7*86400000);
  const market=options.market??null;
  const limit=cap+1;
  const lower=new Date(oldest).toISOString();
  const result=market===null?
    await db.prepare(`SELECT payload FROM native_receipt
      WHERE observed>=?1 AND observed<=?2 AND known<=?3
      ORDER BY observed,market,record LIMIT ?4`).bind(lower,options.asOf,options.knowledgeAsOf,limit).all():
    await db.prepare(`SELECT payload FROM native_receipt
      WHERE market=?1 AND observed>=?2 AND observed<=?3 AND known<=?4
      ORDER BY observed,record LIMIT ?5`).bind(market,lower,options.asOf,options.knowledgeAsOf,limit).all();
  if(!result.success||result.results.length>cap)throw Error('D1 research limit');
  return visibleEvidence(result.results.map(row=>JSON.parse(row.payload)),{...options,oldest});
}

export async function reserveD1Collection(db,now){
  if(!Number.isSafeInteger(now)||now<halfHour)throw Error('Invalid D1 budget time');
  const result=await db.prepare(`INSERT INTO native_budget VALUES (1,?1,0)
    ON CONFLICT(id) DO UPDATE SET reserved=excluded.reserved
    WHERE native_budget.reserved<=?2 AND native_budget.cooldown<=?1`).bind(now,now-halfHour).run();
  if(!result.success||result.meta.changes!==1)throw Error('D1 collection budget exhausted');
}

export async function coolDownD1Collection(db,now,delay){
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(delay)||delay<60000||delay>86400000)
    throw Error('Invalid D1 provider cooldown');
  await db.prepare('UPDATE native_budget SET cooldown=MAX(cooldown,?1) WHERE id=1').bind(now+delay).run();
}

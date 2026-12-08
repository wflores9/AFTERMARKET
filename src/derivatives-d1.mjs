import {DERIVATIVES_SCOPE,derivativeBatch,visibleEvidence} from './derivatives.mjs';

const halfHour=1800000;
// Both endpoints of the seven-day window are inclusive.
const cap=337;
const markets=['0','1','2'];
const researchSamples=16;
const liquidationSamples=64;
const pageSize=32;
const week=7*86400000;

function readScope(options,policy){
  if(policy.scope!==DERIVATIVES_SCOPE||options.market!=null&&!markets.includes(options.market))
    throw Error('D1 research scope mismatch');
  const oldest=Math.max(policy.oldest,Date.parse(options.asOf)-week);
  return {oldest,lower:new Date(oldest).toISOString()};
}

function decodeRows(result,options,oldest,limit){
  if(!result.success||result.results.length>limit)throw Error('D1 research limit');
  return visibleEvidence(result.results.map(row=>JSON.parse(row.payload)),{...options,oldest});
}

// Read newest eligible samples per market. Keeping the cap per instrument
// ensures a busy market cannot crowd out other instruments in comparisons.
export async function readD1ResearchReceipts(db,options,policy){
  const {oldest,lower}=readScope(options,policy);
  const selected=options.market==null?markets:[options.market];
  const results=await db.batch(selected.map(market=>db.prepare(`SELECT payload FROM native_receipt
    WHERE market=?1 AND observed>=?2 AND observed<=?3 AND known<=?4
    ORDER BY observed DESC,record DESC LIMIT ?5`)
    .bind(market,lower,options.asOf,options.knowledgeAsOf,researchSamples+1)));
  if(results.length!==selected.length)throw Error('D1 research batch incomplete');
  const rows=results.flatMap(result=>decodeRows(result,options,oldest,researchSamples+1).slice(-researchSamples));
  const coverage={sampleLimitPerMarket:researchSamples,
    truncatedMarkets:selected.filter((_,index)=>results[index].results.length>researchSamples)};
  // Finalized liquidation events keep their own cap across the selected markets.
  const liquidations=await db.prepare(`SELECT payload FROM liquidation_receipt
    WHERE market IN (`+selected.map((_,i)=>'?'+(i+4)).join(',')+`) AND observed>=?1 AND observed<=?2 AND known<=?3
    ORDER BY observed DESC,record DESC LIMIT `+(liquidationSamples+1))
    .bind(lower,options.asOf,options.knowledgeAsOf,...selected).all();
  const liquidationRows=decodeRows(liquidations,options,oldest,liquidationSamples+1);
  if(liquidationRows.some(row=>row.source!=='velocity-liquidation'||!selected.includes(row.market)))throw Error('D1 liquidation scope mismatch');
  rows.push(...liquidationRows.slice(-liquidationSamples));
  coverage.liquidationLimit=liquidationSamples;
  coverage.liquidationsTruncated=liquidations.results.length>liquidationSamples;
  if(!selected.includes('0'))return {rows,coverage};
  // Spot keeps its own per-source cap so it never displaces native samples.
  const spot=await db.prepare(`SELECT payload FROM spot_receipt
    WHERE market='0' AND observed>=?1 AND observed<=?2 AND known<=?3
    ORDER BY observed DESC,record DESC LIMIT ?4`)
    .bind(lower,options.asOf,options.knowledgeAsOf,researchSamples+1).all();
  const spotRows=decodeRows(spot,options,oldest,researchSamples+1);
  if(spotRows.some(row=>row.source!=='jupiter-spot'||row.market!=='0'))throw Error('D1 spot scope mismatch');
  return {rows:[...rows,...spotRows.slice(-researchSamples)],
    coverage:{...coverage,spotTruncated:spot.results.length>researchSamples}};
}

// A seek cursor is scoped by the requested market and the two explicit cutoffs.
export async function readD1HistoryPage(db,options,policy,cursor){
  const {oldest,lower}=readScope(options,policy);
  if(!options.market)throw Error('D1 market required');
  const result=await db.prepare(`SELECT payload FROM native_receipt
    WHERE market=?1 AND observed>=?2 AND observed<=?3 AND known<=?4
    AND (observed,record)<(?5,?6)
    ORDER BY observed DESC,record DESC LIMIT ?7`)
    .bind(options.market,lower,options.asOf,options.knowledgeAsOf,cursor?.observedAt??options.asOf,
      cursor?.record??'~',pageSize+1).all();
  const checked=decodeRows(result,options,oldest,pageSize+1);
  if(checked.length!==result.results.length)throw Error('D1 history cutoff mismatch');
  const rows=checked.sort((a,b)=>a.observedAt===b.observedAt?(a.record<b.record?1:-1):
    b.observedAt.localeCompare(a.observedAt)).slice(0,pageSize);
  const last=rows.at(-1);
  return {rows,next:result.results.length>pageSize&&last?{observedAt:last.observedAt,record:last.record}:null};
}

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

export async function writeD1SpotReceipts(db,rows){
  const receipts=derivativeBatch(rows);
  if(receipts.length>1||receipts.some(row=>row.source!=='jupiter-spot'||row.market!=='0'||row.finality!=='unverified'))
    throw Error('Invalid D1 spot batch');
  if(!receipts.length)return {inserted:0,replayed:0};
  const writes=receipts.map(row=>db.prepare(`INSERT INTO spot_receipt
    (market,record,observed,known,digest,payload) VALUES (?1,?2,?3,?4,?5,?6)
    ON CONFLICT (market,record) DO UPDATE SET digest=NULL WHERE spot_receipt.digest<>excluded.digest`)
    .bind(row.market,row.record,row.observedAt,row.knownAt,row.digest,JSON.stringify(row)));
  const results=await db.batch(writes);
  if(results.length!==writes.length||results.some(result=>!result.success))throw Error('D1 spot transaction failed');
  const inserted=results.reduce((n,result)=>n+result.meta.changes,0);
  return {inserted,replayed:receipts.length-inserted};
}

export async function writeD1LiquidationReceipts(db,rows){
  const receipts=derivativeBatch(rows);
  if(receipts.length>16||receipts.some(row=>row.source!=='velocity-liquidation'||row.finality!=='finalized'))
    throw Error('Invalid D1 liquidation batch');
  if(!receipts.length)return {inserted:0,replayed:0};
  const writes=receipts.map(row=>db.prepare(`INSERT INTO liquidation_receipt
    (market,record,signature,observed,known,digest,payload) VALUES (?1,?2,?3,?4,?5,?6,?7)
    ON CONFLICT (market,record) DO UPDATE SET digest=NULL WHERE liquidation_receipt.digest<>excluded.digest`)
    .bind(row.market,row.record,row.record.split(':')[0],row.observedAt,row.knownAt,row.digest,JSON.stringify(row)));
  const results=await db.batch(writes);
  if(results.length!==writes.length||results.some(result=>!result.success))throw Error('D1 liquidation transaction failed');
  const inserted=results.reduce((n,result)=>n+result.meta.changes,0);
  return {inserted,replayed:receipts.length-inserted};
}

// Signatures already persisted are not verified again (deduplication before any RPC request).
export async function knownD1LiquidationSignatures(db,signatures){
  if(!signatures.length)return new Set();
  if(signatures.length>1000)throw Error('D1 liquidation lookup limit');
  const result=await db.prepare('SELECT DISTINCT signature FROM liquidation_receipt WHERE signature IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(signatures)).all();
  if(!result.success)throw Error('D1 liquidation lookup failed');
  return new Set(result.results.map(row=>row.signature));
}

export async function verifyD1Batch(db,rows,clock,table='native_receipt'){
  if(!['native_receipt','spot_receipt','liquidation_receipt'].includes(table))throw Error('Invalid D1 receipt table');
  const current=new Date(clock()).toISOString();
  const reads=rows.map(row=>db.prepare('SELECT payload FROM '+table+' WHERE market=?1 AND record=?2')
    .bind(row.market,row.record));
  const results=await db.batch(reads);
  if(results.length!==rows.length)throw Error('D1 readback incomplete');
  for(const [index,result] of results.entries()){
    const [row]=decodeRows(result,{asOf:current,knowledgeAsOf:current},0,1);
    if(row?.digest!==rows[index].digest)throw Error('D1 readback mismatch');
  }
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

async function claimD1Collection(db,now){
  if(!Number.isSafeInteger(now)||now<halfHour)throw Error('Invalid D1 budget time');
  const result=await db.prepare(`INSERT INTO native_budget VALUES (1,?1,0)
    ON CONFLICT(id) DO UPDATE SET reserved=excluded.reserved
    WHERE native_budget.reserved<=?2 AND native_budget.cooldown<=?1`).bind(now,now-halfHour).run();
  if(!result.success)throw Error('D1 collection budget unavailable');
  return result.meta.changes===1;
}

export async function reserveD1Collection(db,now,{clock=Date.now,wait}={}){
  if(await claimD1Collection(db,now))return;
  if(wait){
    const row=await db.prepare('SELECT reserved,cooldown FROM native_budget WHERE id=1').first();
    const time=clock();
    const pending=row?.reserved+halfHour-time;
    // Cron delivery can be slightly earlier than the prior actual admission.
    // Wait only for a near-due interval, never for cooldown or a duplicate tick.
    if(row?.cooldown<=time&&Number.isSafeInteger(pending)&&pending>=-10000&&pending<=10000){
      if(pending>0)await wait(pending);
      if(await claimD1Collection(db,clock()))return;
    }
  }
  throw Error('D1 collection budget exhausted');
}

export async function coolDownD1Collection(db,now,delay){
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(delay)||delay<60000||delay>86400000)
    throw Error('Invalid D1 provider cooldown');
  await db.prepare('UPDATE native_budget SET cooldown=MAX(cooldown,?1) WHERE id=1').bind(now+delay).run();
}

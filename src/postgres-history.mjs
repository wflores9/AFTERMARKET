// Run schema migration with a separate administrator identity before import.
export async function importHistorical(client,rows){
 if(!Array.isArray(rows)||rows.length>500)throw Error('Invalid batch');
 await client.query('BEGIN');
 try{
 await client.query("SET LOCAL statement_timeout='8s'");
    await client.query("SET LOCAL lock_timeout='2s'");
 let inserted=0,replayed=0;
 for(const b of rows){
 if(!b||typeof b.endpoint!=='string'||b.endpoint.length>512||b.source!=='coingecko'||b.interval!=='hour'||b.currency!=='usd'||b.token!=='base'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(b.pool)||!/^[a-f0-9]{64}$/.test(b.digest)||!Number.isSafeInteger(b.timestamp)||b.timestamp<0||b.timestamp%3600!==0||!Number.isSafeInteger(b.receivedAt)||b.timestamp*1000+3600000>b.receivedAt||![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.low<0||b.volume<0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close))throw Error('Invalid historical evidence');
 const p=Object.fromEntries(['pool','timestamp','digest','receivedAt','source','endpoint','interval','currency','token','open','high','low','close','volume'].map(k=>[k,b[k]]));
 const args=[b.pool,b.timestamp,b.digest,JSON.stringify(p)];
 const r=await client.query('INSERT INTO aftermarket.historical_bars(pool,bar_epoch,digest,payload) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING',args);
 if(r.rowCount===1)inserted++;
 else{const same=await client.query("SELECT 1 FROM aftermarket.historical_bars WHERE pool=$1 AND bar_epoch=$2 AND digest=$3 AND payload - 'receivedAt' - 'endpoint' = $4::jsonb - 'receivedAt' - 'endpoint'",args);if(same.rowCount!==1)throw Error('Historical conflict');replayed++;}
 }
 await client.query('COMMIT');return {inserted,replayed};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}

import {derivativeReport} from './derivatives-research.mjs';
import {mkdirSync} from 'node:fs';
import {Store} from './store.mjs';
import {DERIVATIVES_SCOPE} from './derivatives.mjs';
import {collectComparableSpot} from './jupiter-spot.mjs';
import {collectVelocityMarket,collectVelocityMarkets} from './velocity-native.mjs';
import {collectDerivative} from './derivatives-providers.mjs';
import {recordDerivativeCooldown,reserveDerivative,readSqliteDerivatives,writeSqliteDerivatives,replayDerivativeBatches} from './derivatives-sqlite.mjs';
import {writePostgresDerivatives} from './derivatives-postgres.mjs';
import {openPostgres} from './postgres-runtime.mjs';
import {retention,assertCurrentPolicy} from './retention.mjs';
import {purgeSqlite} from './sqlite-retention.mjs';

const env=process.env;
const [command,provider,market,...extra]=process.argv.slice(2);
let store,pool,client;
try{
  if(env.AM_COMPETITION!==DERIVATIVES_SCOPE||env.AM_DERIVATIVES_STORAGE_AUTHORIZED!=='yes'||extra.length||
    !['collect','replay','report'].includes(command)||command==='replay'&&provider!==undefined||
    command==='report'&&(provider!==undefined||env.AM_DERIVATIVES_PRIVATE_REPORT_AUTHORIZED!=='yes'))throw Error('Derivative storage unauthorized');
  const action=command==='collect'?'derivatives-collect':'research';
  const rights=retention(env,action);
  const authorize=()=>assertCurrentPolicy(env,action,rights,Date.now);
  process.umask(0o077);
  mkdirSync('data',{recursive:true,mode:0o700});
  const path='data/market.sqlite';
  store=new Store(path,{scope:rights.scope});
  if(command==='collect'){
    purgeSqlite(path,rights);
    const collect=provider==='jupiter-spot'?collectComparableSpot:
      provider==='velocity-onchain'?(market==='all'?collectVelocityMarkets:collectVelocityMarket):collectDerivative;
    const rows=await collect({source:provider,market,env,authorize,
      reserve:(source,now)=>reserveDerivative(store,source,now),
      onCooldown:(source,now,delay)=>recordDerivativeCooldown(store,source,now,delay)});
    const current=authorize();
    console.log(JSON.stringify(writeSqliteDerivatives(store,rows.filter(row=>Date.parse(row.observedAt)>current.oldest))));
  }else if(command==='report'){
    const current=authorize();
    const asOf=new Date(current.checkedAt).toISOString();
    const options={asOf,knowledgeAsOf:asOf};
    const rows=readSqliteDerivatives(store.db,options,current);
    const report=derivativeReport(rows,options,{staleMs:current.staleMs});
    authorize();
    console.log(JSON.stringify(report));
    if(report.state==='unavailable')process.exitCode=1;
  }else{
    const asOf=new Date().toISOString();
    pool=await openPostgres(env.AM_DERIVATIVES_WRITE_URL);
    client=await pool.connect();
    const totals={inserted:0,replayed:0};
    store.db.exec('BEGIN');
    for(const rows of replayDerivativeBatches(store,authorize(),asOf)){
      const current=authorize();
      const result=await writePostgresDerivatives(client,rows.filter(row=>Date.parse(row.observedAt)>current.oldest));
      totals.inserted+=result.inserted;
      totals.replayed+=result.replayed;
    }
    store.db.exec('COMMIT');
    console.log(JSON.stringify(totals));
  }
}catch{
  console.error('Derivative operation denied or unavailable');
  process.exitCode=1;
}finally{store?.close();client?.release(true);await pool?.end();}

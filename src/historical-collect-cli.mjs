import {retention} from './retention.mjs';
import {purgeSqlite} from './sqlite-retention.mjs';
import {mkdirSync} from 'node:fs';
import {Store} from './store.mjs';
import {policy} from './hackathon-live.mjs';
import {fetchHistorical} from './historical-bars.mjs';
let store;
try{
 if(process.env.AM_COLLECTION_AUTHORIZED!=='yes'||process.env.AM_HISTORICAL_AUTHORIZED!=='yes')throw Error('Unauthorized');
 policy(process.env);process.umask(0o077);
 mkdirSync('data',{recursive:true,mode:0o700});
 const pool=process.env.AM_HISTORICAL_POOL;
 const before=Number(process.env.AM_HISTORICAL_BEFORE);
 if(!pool||!Number.isSafeInteger(before)||before<=0)throw Error('Explicit historical scope required');
 store=new Store('data/market.sqlite',{scope:process.env.AM_COMPETITION});
 purgeSqlite('data/market.sqlite',retention(process.env,'collect'));
 const result=await fetchHistorical({env:process.env,store,pool,before});
 console.log(JSON.stringify(result));if(result.state!=='stored')process.exitCode=1;
}catch{console.error('Historical collection stopped');process.exitCode=1;}
finally{store?.close();}

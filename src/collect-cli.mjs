import {retention} from './retention.mjs';
import {purgeSqlite} from './sqlite-retention.mjs';
import {mkdirSync,chmodSync} from 'node:fs';
import {Store} from './store.mjs';
import {collectHackathon,policy} from './hackathon-live.mjs';
let store;
try {
  if(process.env.AM_COLLECTION_AUTHORIZED!=='yes')throw new Error('Collection not authorized');
  policy(process.env);
  process.umask(0o077);
  mkdirSync('data',{recursive:true,mode:0o700});
  chmodSync('data',0o700);
  store=new Store('data/market.sqlite',{scope:process.env.AM_COMPETITION});
 purgeSqlite('data/market.sqlite',retention(process.env,'collect'));
  const summary=await collectHackathon({store,env:process.env});
  console.log(JSON.stringify({summary,coverage:store.coverage()}));
  if(summary.errors||summary.halted)process.exitCode=1;
}catch{console.error('Collector stopped: configuration, storage or upstream failure');process.exitCode=1;}
finally{store?.close();}

import {mkdirSync,chmodSync} from 'node:fs';
import {Store} from './store.mjs';
import {collect} from './collector.mjs';
let store;
try {
  if(process.env.AM_COLLECTION_AUTHORIZED!=='yes')throw new Error('Collection not authorized');
  process.umask(0o077);
  mkdirSync('data',{recursive:true,mode:0o700});
  chmodSync('data',0o700);
  store=new Store('data/market.sqlite');
  const summary=await collect({store,apiKey:process.env.CG_API_KEY,plan:process.env.CG_API_PLAN||'demo',dailyLimit:Number(process.env.AM_DAILY_REQUESTS||200)});
  console.log(JSON.stringify({summary,coverage:store.coverage()}));
  if(summary.errors||summary.halted)process.exitCode=1;
}catch{console.error('Collector stopped: configuration, storage or upstream failure');process.exitCode=1;}
finally{store?.close();}

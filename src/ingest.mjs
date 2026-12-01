import {mkdir,writeFile} from 'node:fs/promises';
import {discoverPools} from './market.mjs';
try {
  const snapshot=await discoverPools({apiKey:process.env.CG_API_KEY,plan:process.env.CG_API_PLAN||'demo'});
  await mkdir('data',{recursive:true,mode:0o700});
  const path='data/'+snapshot.observedAt.replaceAll(':','-')+'.json';
  await writeFile(path,JSON.stringify(snapshot,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({path,received:snapshot.received,accepted:snapshot.pools.length,rejected:snapshot.rejected}));
} catch(e) {
  // Do not log request headers, credentials or upstream bodies.
  console.error('Ingestion failed:', e instanceof Error && /^CoinGecko HTTP \d{3}$/.test(e.message) ? e.message : 'configuration, transport or validation failure');
  process.exitCode=1;
}

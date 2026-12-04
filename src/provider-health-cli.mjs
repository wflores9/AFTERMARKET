import {providerHealth} from './provider-health.mjs';

try{
  const health=providerHealth('data/market.sqlite',process.env.AM_COMPETITION);
  console.log(JSON.stringify(health));
  if(health.cooldowns.some(row=>row.state==='unavailable')||health.lastSuccessfulCollectionAt===null)
    process.exitCode=1;
}catch{
  console.error('Provider health unavailable for the configured dataset');
  process.exitCode=1;
}

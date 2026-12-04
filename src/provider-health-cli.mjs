import {providerHealth} from './provider-health.mjs';

try{
  const health=providerHealth('data/market.sqlite',process.env.AM_COMPETITION);
  const maxAge=Number(process.env.AM_PROVIDER_MAX_RECEIPT_AGE_SECONDS??7200);
  const budget=Number(process.env.AM_CG_MONTHLY_CREDITS??500000);
  if(!Number.isInteger(maxAge)||maxAge<60||maxAge>604800||!Number.isInteger(budget)||budget<1||budget>500000)
    throw Error('Invalid health thresholds');
  const alerts=[];
  if(health.cooldowns.some(row=>row.state==='unavailable'))alerts.push('provider-cooldown');
  if(health.receiptAgeSeconds===null||health.receiptAgeSeconds>maxAge)alerts.push('collection-stale-or-missing');
  if(health.usage?.creditsReserved>=Math.ceil(budget*0.8))alerts.push('monthly-credits-above-80-percent');
  console.log(JSON.stringify({...health,alerts}));
  if(alerts.length)
    process.exitCode=1;
}catch{
  console.error('Provider health unavailable for the configured dataset');
  process.exitCode=1;
}

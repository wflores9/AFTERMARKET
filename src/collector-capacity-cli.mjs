import {assertCollectorCapacity} from './collector-capacity.mjs';

try{
  const config={maxBytes:Number(process.env.AM_COLLECTOR_MAX_BYTES??268435456),
    minFreeBytes:Number(process.env.AM_COLLECTOR_MIN_FREE_BYTES??536870912)};
  console.log(JSON.stringify(assertCollectorCapacity('data',config)));
}catch{
  console.error('Collector capacity preflight failed');
  process.exitCode=1;
}

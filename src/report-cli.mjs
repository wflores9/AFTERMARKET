import {DEMO_CUTOFF,demoHistories} from './demo.mjs';
import {cohortReport} from './lifecycle.mjs';

const [mode,asOf=DEMO_CUTOFF,days='7',...extra]=process.argv.slice(2);
try {
  if(mode!=='--demo'||extra.length)throw Error('Observed export is disabled. Use --demo for synthetic fixtures.');
  if(!/^\d{1,2}$/.test(days)||Number(days)<1||Number(days)>90||
      !Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||asOf>DEMO_CUTOFF)throw Error('Invalid cutoff or horizon.');
  console.log(JSON.stringify({datasetMode:'synthetic-demo',...cohortReport(demoHistories(),{asOf,horizonDays:Number(days)})},null,2));
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}

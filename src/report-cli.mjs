import {reportFromDatabase} from './report.mjs';
try{
  const asOf=process.argv[2]??new Date().toISOString();
  const horizonDays=Number(process.argv[3]??7);
  if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90)throw Error('Invalid horizon');
  console.log(JSON.stringify(reportFromDatabase('data/market.sqlite',{asOf,horizonDays}),null,2));
}catch{console.error('Report failed: invalid parameters, unavailable database, row limit or inconsistent data');process.exitCode=1;}

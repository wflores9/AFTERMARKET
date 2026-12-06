import {DatabaseSync} from 'node:sqlite';
import {cohortReport} from './lifecycle.mjs';
export function reportFromDatabase(path,options,{maxRows=100000}={}){
  if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>1000000)throw Error('Invalid report row limit');
  if(typeof options?.asOf!=='string'||!Number.isFinite(Date.parse(options.asOf))||new Date(options.asOf).toISOString()!==options.asOf)throw Error('Expected canonical UTC timestamp');
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; BEGIN');
    const rows=db.prepare('SELECT pool,observed,payload FROM observations WHERE observed<=? ORDER BY pool,observed LIMIT ?').all(options.asOf,maxRows+1);
    if(rows.length>maxRows)throw Error('Report row limit exceeded; narrow dataset before reporting');
    const groups=new Map();
    for(const row of rows){
      const p=JSON.parse(row.payload);
      if(p.pool!==row.pool||p.observedAt!==row.observed)throw Error('Observation key mismatch');
      if(!groups.has(row.pool))groups.set(row.pool,[]);groups.get(row.pool).push(p);
    }
    const result=cohortReport([...groups.values()],options);
    db.exec('COMMIT');
    return {...result,observationCount:rows.length,source:'coingecko',scope:'discovered pools only'};
  }finally{db.close();}
}

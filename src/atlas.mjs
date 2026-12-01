import {DatabaseSync} from 'node:sqlite';
import {atlasFromHistories} from './atlas-core.mjs';
export {atlasFromHistories,AGES,ADDRESS} from './atlas-core.mjs';
export function readHistories(path,options,{maxRows=20000}={}){
  if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000)throw Error('invalid limit');
  if(typeof options?.asOf!=='string'||!Number.isFinite(Date.parse(options.asOf))||new Date(options.asOf).toISOString()!==options.asOf)throw Error('invalid cutoff');
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; BEGIN');
    const rows=db.prepare('SELECT pool,observed,payload FROM observations WHERE observed<=? ORDER BY pool,observed LIMIT ?').all(options.asOf,maxRows+1);
    if(rows.length>maxRows)throw Error('report row cap');
    const grouped=new Map();
    for(const r of rows){
      const p=JSON.parse(r.payload);
      if(p.pool!==r.pool||p.observedAt!==r.observed)throw Error('observation key mismatch');
      if(!grouped.has(r.pool))grouped.set(r.pool,[]);
      grouped.get(r.pool).push(p);
    }
    db.exec('COMMIT');
    return {histories:[...grouped.values()],observationCount:rows.length};
  }finally{db.close();}
}

export function readAtlas(path,options,limits){const {histories,observationCount}=readHistories(path,options,limits);return {...atlasFromHistories(histories,options),observationCount};}

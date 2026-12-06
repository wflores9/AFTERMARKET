import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {reportFromDatabase} from '../src/report.mjs';
const start='2026-11-01T00:00:00.000Z',end='2026-11-08T00:00:00.000Z',future='2026-11-09T00:00:00.000Z';
const opts={asOf:end,horizonDays:7};
function using(fn){
  const dir=mkdtempSync(join(tmpdir(),'am-report-')),path=join(dir,'market.sqlite'),db=new DatabaseSync(path);
  try{
    db.exec('CREATE TABLE observations(pool TEXT,observed TEXT,payload TEXT,PRIMARY KEY(pool,observed))');
    const insert=(observedAt,liquidityUsd,pool='a',key=pool)=>db.prepare('INSERT INTO observations VALUES(?,?,?)').run(key,observedAt,JSON.stringify({network:'solana',pool,baseMint:'base',quoteMint:'quote',dex:'dex',createdAt:start,observedAt,liquidityUsd,trades24h:2}));
    fn(path,insert);
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
}
test('read-only report uses database history and excludes future records',()=>using((path,insert)=>{insert(start,2000);insert(end,1000);insert(future,5000);const r=reportFromDatabase(path,opts);assert.equal(r.observationCount,2);assert.equal(r.cohorts[0].medianRetentionPct,50);assert.equal(r.discoveredPools,1);}));
test('row cap fails rather than silently truncating',()=>using((path,insert)=>{insert(start,2000);insert(end,1000);assert.throws(()=>reportFromDatabase(path,opts,{maxRows:1}),/row limit/);}));
test('mismatched database identity rejected',()=>using((path,insert)=>{insert(start,2000,'a','b');assert.throws(()=>reportFromDatabase(path,opts),/key mismatch/);}));
test('empty store produces no invented data',()=>using(path=>{const r=reportFromDatabase(path,opts);assert.equal(r.discoveredPools,0);assert.deepEqual(r.cohorts,[]);}));

import {monthlyCredits} from './store.mjs';
import {hasDerivativeTable} from './derivatives-sqlite.mjs';
import {DatabaseSync} from 'node:sqlite';
import {assertSqliteScope} from './sqlite-research.mjs';

export function purgeSqlite(path, {scope, oldest, now=Date.now()}) {
  if (!Number.isSafeInteger(oldest) || oldest > now) throw Error('Invalid cutoff');
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
    assertSqliteScope(db,scope);
    if(hasDerivativeTable(db))db.prepare('DELETE FROM derivative_evidence WHERE scope=? AND observed<?').run(scope,new Date(oldest).toISOString());
    db.exec('DROP TRIGGER observations_no_delete');
    db.prepare('DELETE FROM observations WHERE observed<?').run(new Date(oldest).toISOString());
    db.prepare('DELETE FROM historical_bars WHERE timestamp<?').run(Math.ceil(oldest/1000));
    db.exec(`DELETE FROM pools WHERE NOT EXISTS (SELECT 1 FROM observations WHERE observations.pool=pools.pool);
      CREATE TRIGGER observations_no_delete BEFORE DELETE ON observations
        BEGIN SELECT RAISE(ABORT,'immutable observation'); END;`);
    // Keep the current UTC budget and any still-active cooldown across expiry.
    const midnight = new Date(now).toISOString().slice(0,10)+'T00:00:00.000Z';
    const at=new Date(now).toISOString();
    const cutoff=new Date(oldest).toISOString();
    monthlyCredits(db,at);
    db.prepare("UPDATE attempts SET outcome='error',finished=? WHERE outcome='pending' AND started<?").run(at,cutoff);
    db.prepare("UPDATE attempts SET subject='expired' WHERE started<? AND outcome<>'pending'").run(cutoff);
    db.prepare("DELETE FROM attempts WHERE started<? AND outcome<>'pending'").run(
      new Date(Math.min(oldest,Date.parse(midnight))).toISOString());
    db.exec('COMMIT');
    if(db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy)throw Error('SQLite checkpoint blocked');
  } finally {db.close();}
}

import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const iso=t=>new Date(t).toISOString();
export class Store {
  constructor(path) {
    this.db=new DatabaseSync(path,{timeout:5000});
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS pools (pool TEXT PRIMARY KEY, base TEXT NOT NULL, quote TEXT NOT NULL, created TEXT NOT NULL, first_seen TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS observations (pool TEXT NOT NULL REFERENCES pools(pool), observed TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(pool,observed)) STRICT;
      CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, started TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('discover','refresh')), subject TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('pending','ok','error','rate_limited')), finished TEXT, received INTEGER, rejected INTEGER) STRICT;
      CREATE INDEX IF NOT EXISTS attempts_started ON attempts(started);
      CREATE INDEX IF NOT EXISTS attempts_subject ON attempts(kind,subject,started);
      CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TRIGGER IF NOT EXISTS observations_no_update BEFORE UPDATE ON observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;
      CREATE TRIGGER IF NOT EXISTS observations_no_delete BEFORE DELETE ON observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;`);
  }
  tx(fn) {this.db.exec('BEGIN IMMEDIATE');try {const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  close(){this.db.close();}
  reserve(kind,subject,now,{dailyLimit,minIntervalMs}){
    if(!['discover','refresh'].includes(kind)||typeof subject!=='string'||!Number.isSafeInteger(dailyLimit)||dailyLimit<1||dailyLimit>100000||!Number.isSafeInteger(minIntervalMs)||minIntervalMs<1000)throw new Error('Invalid request budget');
    const at=iso(now),day=at.slice(0,10);
    return this.tx(()=>{
      const cooldown=this.db.prepare("SELECT value FROM state WHERE key='cooldown'").get()?.value;
      if(cooldown&&cooldown>at)return null;
      const latest=this.db.prepare('SELECT MAX(started) AS latest FROM attempts').get().latest;
      if(latest&&now-Date.parse(latest)<minIntervalMs)return null;
      const used=this.db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE started>=? AND started<?').get(day+'T00:00:00.000Z',iso(Date.parse(day+'T00:00:00.000Z')+86400000)).n;
      if(used>=dailyLimit)return null;
      const id=randomUUID();
      this.db.prepare("INSERT INTO attempts(id,started,kind,subject,outcome) VALUES(?,?,?,?,'pending')").run(id,at,kind,subject);
      return id;
    });
  }
  complete(id,snapshot,now){
    if(snapshot.source!=='coingecko'||snapshot.network!=='solana'||!Array.isArray(snapshot.pools)||!Number.isSafeInteger(snapshot.received)||!Number.isSafeInteger(snapshot.rejected)||snapshot.received!==snapshot.rejected+snapshot.pools.length||snapshot.rejected<0)throw new Error('Invalid normalized snapshot');
    return this.tx(()=>{
      const attempt=this.db.prepare("SELECT * FROM attempts WHERE id=? AND outcome='pending'").get(id);
      if(!attempt||snapshot.observedAt<attempt.started||snapshot.observedAt>iso(now))throw new Error('Invalid observation time or attempt');
      if(attempt.kind==='refresh'&&(snapshot.pools.length!==1||snapshot.pools[0].pool!==attempt.subject))throw new Error('Refresh identity mismatch');
      for(const p of snapshot.pools){
        if(p.network!=='solana'||p.observedAt!==snapshot.observedAt||!address.test(p.pool)||!address.test(p.baseMint)||!address.test(p.quoteMint))throw new Error('Invalid pool identity');
        const prior=this.db.prepare('SELECT * FROM pools WHERE pool=?').get(p.pool);
        if(prior&&(prior.base!==p.baseMint||prior.quote!==p.quoteMint||prior.created!==p.createdAt))throw new Error('Pool identity changed');
        if(!prior)this.db.prepare('INSERT INTO pools VALUES(?,?,?,?,?)').run(p.pool,p.baseMint,p.quoteMint,p.createdAt,p.observedAt);
        const encoded=JSON.stringify(p);
        const old=this.db.prepare('SELECT payload FROM observations WHERE pool=? AND observed=?').get(p.pool,p.observedAt);
        if(old&&old.payload!==encoded)throw new Error('Conflicting observation');
        if(!old)this.db.prepare('INSERT INTO observations VALUES(?,?,?)').run(p.pool,p.observedAt,encoded);
      }
      this.db.prepare("UPDATE attempts SET outcome='ok',finished=?,received=?,rejected=? WHERE id=?").run(iso(now),snapshot.received,snapshot.rejected,id);
    });
  }
  fail(id,now,cooldownMs=0){
    this.tx(()=>{
      const result=this.db.prepare("UPDATE attempts SET outcome=?,finished=? WHERE id=? AND outcome='pending'").run(cooldownMs?'rate_limited':'error',iso(now),id);
      if(result.changes!==1)throw new Error('Attempt already finalized or absent');
      if(cooldownMs)this.db.prepare("INSERT INTO state VALUES('cooldown',?) ON CONFLICT(key) DO UPDATE SET value=MAX(value,excluded.value)").run(iso(now+cooldownMs));
    });
  }
  due(now,intervalMs,limit){
    return this.db.prepare(`SELECT p.pool FROM pools p LEFT JOIN
      (SELECT subject,MAX(started) last_attempt FROM attempts WHERE kind='refresh' GROUP BY subject) a ON p.pool=a.subject
      WHERE a.last_attempt IS NULL OR a.last_attempt<=? ORDER BY COALESCE(a.last_attempt,''),p.pool LIMIT ?`).all(iso(now-intervalMs),limit).map(r=>r.pool);
  }
  history(pool){return this.db.prepare('SELECT payload FROM observations WHERE pool=? ORDER BY observed').all(pool).map(r=>JSON.parse(r.payload));}
  coverage(){return {pools:this.db.prepare('SELECT COUNT(*) n FROM pools').get().n,observations:this.db.prepare('SELECT COUNT(*) n FROM observations').get().n,attempts:this.db.prepare('SELECT outcome,COUNT(*) n FROM attempts GROUP BY outcome ORDER BY outcome').all()};}
}

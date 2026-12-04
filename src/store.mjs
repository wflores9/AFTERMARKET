import {ensureDerivativeTable} from './derivatives-sqlite.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const iso=t=>new Date(t).toISOString();
// This counter contains no market data or request subjects and survives retention pruning.
export function monthlyCredits(db, at) {
  const month=at.slice(0,7), start=month+'-01T00:00:00.000Z';
  const end=new Date(start);
  end.setUTCMonth(end.getUTCMonth()+1);
  const key='credits:'+month;
  const prior=db.prepare('SELECT value FROM state WHERE key=?').get(key);
  if(prior)return {key,used:Number(prior.value)};
  const used=db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE started>=? AND started<?').get(start,end.toISOString()).n;
  db.prepare('INSERT INTO state VALUES(?,?)').run(key,String(used));
  db.prepare("DELETE FROM state WHERE key LIKE 'credits:%' AND key<?").run(key);
  return {key,used};
}
export class Store {
  constructor(path, {scope} = {}) {
    this.db=new DatabaseSync(path,{timeout:5000});
    try {
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS pools (pool TEXT PRIMARY KEY, base TEXT NOT NULL, quote TEXT NOT NULL, created TEXT NOT NULL, first_seen TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS observations (pool TEXT NOT NULL REFERENCES pools(pool), observed TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(pool,observed)) STRICT;
      CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, started TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('discover','refresh')), subject TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('pending','ok','error','rate_limited')), finished TEXT, received INTEGER, rejected INTEGER) STRICT;
      CREATE INDEX IF NOT EXISTS attempts_started ON attempts(started);
      CREATE INDEX IF NOT EXISTS attempts_subject ON attempts(kind,subject,started);
      CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TRIGGER IF NOT EXISTS observations_no_update BEFORE UPDATE ON observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;
      CREATE TRIGGER IF NOT EXISTS observations_no_delete BEFORE DELETE ON observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;`);
    this.tx(()=>{
      const schema=this.db.prepare("SELECT sql FROM sqlite_master WHERE name='attempts'").get().sql;
      if(!schema.includes("'historical'")){
        this.db.exec("ALTER TABLE attempts RENAME TO attempts_old; CREATE TABLE attempts (id TEXT PRIMARY KEY, started TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('discover','refresh','historical')), subject TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('pending','ok','error','rate_limited')), finished TEXT, received INTEGER, rejected INTEGER) STRICT; INSERT INTO attempts SELECT * FROM attempts_old; DROP TABLE attempts_old; CREATE INDEX attempts_started ON attempts(started); CREATE INDEX attempts_subject ON attempts(kind,subject,started);");
      }
      this.db.exec("CREATE INDEX IF NOT EXISTS observations_retention ON observations(observed)");
      this.db.exec("CREATE TABLE IF NOT EXISTS historical_bars (pool TEXT NOT NULL, timestamp INTEGER NOT NULL, digest TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(pool,timestamp,digest)) STRICT;");
      this.db.exec('CREATE INDEX IF NOT EXISTS historical_retention ON historical_bars(timestamp)');
      if(scope){
        this.db.exec('CREATE TABLE IF NOT EXISTS dataset_scope (singleton INTEGER PRIMARY KEY CHECK(singleton=1), scope TEXT NOT NULL) STRICT');
        const existing=this.db.prepare('SELECT scope FROM dataset_scope').get()?.scope;
        if(existing!==scope){
          if(existing||this.db.prepare('SELECT EXISTS(SELECT 1 FROM attempts) OR EXISTS(SELECT 1 FROM pools) OR EXISTS(SELECT 1 FROM historical_bars) AS occupied').get().occupied)throw Error('Existing SQLite dataset requires reviewed scope migration');
          this.db.prepare('INSERT INTO dataset_scope VALUES(1,?)').run(scope);
        }
      }
      if(scope==='solana-competition')ensureDerivativeTable(this.db);
    });
    } catch(error) {this.db.close();throw error;}
  }
  completeHistorical(id,bars,now){
    return this.tx(()=>{
      const attempt=this.db.prepare("SELECT * FROM attempts WHERE id=? AND outcome='pending' AND kind='historical'").get(id);
      if(!attempt||!Array.isArray(bars)||bars.length>168)throw Error('Invalid historical attempt');
      for(const b of bars){
        if(!b||typeof b.endpoint!=='string'||b.endpoint.length>512||b.timestamp<0||b.timestamp%3600!==0||b.pool!==attempt.subject||b.source!=='coingecko'||b.interval!=='hour'||b.currency!=='usd'||b.token!=='base'||!Number.isSafeInteger(b.timestamp)||!Number.isSafeInteger(b.receivedAt)||b.receivedAt<Date.parse(attempt.started)||b.receivedAt>now||b.timestamp*1000+3600000>b.receivedAt||!/^[a-f0-9]{64}$/.test(b.digest)||![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.low<0||b.volume<0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close))throw Error('Invalid historical evidence');
        const clean=Object.fromEntries(['pool','timestamp','open','high','low','close','volume','currency','token','interval','source','endpoint','receivedAt','digest'].map(k=>[k,b[k]]));
        const payload=JSON.stringify(clean);
        const prior=this.db.prepare('SELECT payload FROM historical_bars WHERE pool=? AND timestamp=? AND digest=?').get(b.pool,b.timestamp,b.digest);
        if(prior){const p=JSON.parse(prior.payload);for(const k of ['open','high','low','close','volume'])if(p[k]!==b[k])throw Error('Conflicting historical evidence');}
        else this.db.prepare('INSERT INTO historical_bars VALUES(?,?,?,?)').run(b.pool,b.timestamp,b.digest,payload);
      }
      this.db.prepare("UPDATE attempts SET outcome='ok',finished=?,received=?,rejected=0 WHERE id=?").run(iso(now),bars.length,id);
    });
  }
  historicalPage(pool,endpoint,oldest,now,maxAgeMs){
    const page=this.db.prepare(`SELECT count(*) AS count,min(timestamp) AS nextBefore
      FROM historical_bars WHERE pool=? AND timestamp>=? AND json_extract(payload,'$.endpoint')=?
      AND json_extract(payload,'$.receivedAt') BETWEEN ? AND ?
      GROUP BY json_extract(payload,'$.receivedAt')
      ORDER BY json_extract(payload,'$.receivedAt') DESC LIMIT 1`)
      .get(pool,Math.ceil(oldest/1000),endpoint,now-maxAgeMs,now);
    return page?.count?page:null;
  }
  historical(pool){return this.db.prepare('SELECT payload FROM historical_bars WHERE pool=? ORDER BY timestamp,digest').all(pool).map(r=>JSON.parse(r.payload));}
  tx(fn) {this.db.exec('BEGIN IMMEDIATE');try {const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  close(){this.db.close();}
  reserve(kind,subject,now,{dailyLimit,minIntervalMs,monthlyLimit=500000,creditCost=1}){
    if(!['discover','refresh','historical'].includes(kind)||typeof subject!=='string'||!Number.isSafeInteger(dailyLimit)||dailyLimit<1||dailyLimit>100000||!Number.isSafeInteger(minIntervalMs)||minIntervalMs<1000||!Number.isSafeInteger(monthlyLimit)||monthlyLimit<1||monthlyLimit>500000||!Number.isSafeInteger(creditCost)||creditCost<1||creditCost>monthlyLimit)throw new Error('Invalid request budget');
    const at=iso(now),day=at.slice(0,10);
    return this.tx(()=>{
      this.db.prepare("UPDATE attempts SET outcome='error',finished=? WHERE outcome='pending' AND started<?").run(at,iso(now-60000));
      const cooldown=this.db.prepare("SELECT value FROM state WHERE key='cooldown'").get()?.value;
      if(cooldown&&cooldown>at)return null;
      const latest=this.db.prepare('SELECT MAX(started) AS latest FROM attempts').get().latest;
      if(latest&&now-Date.parse(latest)<minIntervalMs)return null;
      const used=this.db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE started>=? AND started<?').get(day+'T00:00:00.000Z',iso(Date.parse(day+'T00:00:00.000Z')+86400000)).n;
      if(used>=dailyLimit)return null;
      const monthly=monthlyCredits(this.db,at);
      if(!Number.isSafeInteger(monthly.used)||monthly.used<0)throw Error('Invalid credit ledger');
      if(monthly.used+creditCost>monthlyLimit)return null;
      this.db.prepare('UPDATE state SET value=? WHERE key=?').run(String(monthly.used+creditCost),monthly.key);
      const id=randomUUID();
      this.db.prepare("INSERT INTO attempts(id,started,kind,subject,outcome) VALUES(?,?,?,?,'pending')").run(id,at,kind,subject);
      return id;
    });
  }
  complete(id,snapshot,now){
    if(snapshot.source!=='coingecko'||snapshot.network!=='solana'||!Array.isArray(snapshot.pools)||!Number.isSafeInteger(snapshot.received)||!Number.isSafeInteger(snapshot.rejected)||snapshot.received!==snapshot.rejected+snapshot.pools.length||snapshot.rejected<0)throw new Error('Invalid normalized snapshot');
    return this.tx(()=>{
      const attempt=this.db.prepare("SELECT * FROM attempts WHERE id=? AND outcome='pending'").get(id);
      if(!attempt||attempt.kind==='historical'||snapshot.observedAt<attempt.started||snapshot.observedAt>iso(now))throw new Error('Invalid observation time or attempt');
      if(attempt.kind==='refresh'&&(snapshot.pools.length!==1||snapshot.pools[0].pool!==attempt.subject))throw new Error('Refresh identity mismatch');
      for(const p of snapshot.pools){
        if(p.network!=='solana'||p.observedAt!==snapshot.observedAt||!address.test(p.pool)||!address.test(p.baseMint)||!address.test(p.quoteMint))throw new Error('Invalid pool identity');
        const prior=this.db.prepare('SELECT * FROM pools WHERE pool=?').get(p.pool);
        if(prior&&(prior.base!==p.baseMint||prior.quote!==p.quoteMint||prior.created!==p.createdAt))throw new Error('Pool identity changed');
        if(!prior)this.db.prepare('INSERT INTO pools VALUES(?,?,?,?,?)').run(p.pool,p.baseMint,p.quoteMint,p.createdAt,p.observedAt);
        const encoded=JSON.stringify(p);
        if(Buffer.byteLength(encoded)>4096)throw Error('Observation payload limit');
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

import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
const MINUTE=60000, DAY=86400000;
export const PLANS=Object.freeze(['explorer','analyst','professional','enterprise']);
const RANK=Object.freeze({explorer:0,analyst:1,professional:2,enterprise:3});
const FEATURES=Object.freeze({atlas:0,replay:1,export:2,api:3});
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const hash=s=>createHash('sha256').update(s).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
const planValid=p=>PLANS.includes(p);
export function entitlement(account,feature,{commercialEnabled=false,exportRights=false,beta=true}={}){
  if(!Object.hasOwn(FEATURES,feature))return false;
  if(feature==='atlas')return true;
  if(feature==='replay'&&beta===true)return true;
  if(commercialEnabled!==true||!account||account.active!==1||!planValid(account.plan))return false;
  // API access is not yet implemented; never advertise authorization.
  if(feature==='api')return false;
  if(feature==='export'&&exportRights!==true)return false;
  return RANK[account.plan]>=FEATURES[feature];
}
export class AccessStore{
  constructor(path){
    this.db=new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,plan TEXT NOT NULL CHECK(plan IN ('explorer','analyst','professional','enterprise')),active INTEGER NOT NULL CHECK(active IN (0,1)),created INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL,used INTEGER) STRICT;
      CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL,revoked INTEGER) STRICT;
      CREATE TABLE IF NOT EXISTS access_events(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),event TEXT NOT NULL,at INTEGER NOT NULL) STRICT;`);
  }
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const v=fn();this.db.exec('COMMIT');return v;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  close(){this.db.close();}
  event(account,event,now){this.db.prepare('INSERT INTO access_events(account,event,at) VALUES(?,?,?)').run(account,event,now);}
  create(plan='explorer',now=Date.now()){
    if(!planValid(plan))throw Error('invalid plan');
    return this.tx(()=>{const id=randomUUID();this.db.prepare('INSERT INTO accounts VALUES(?,?,1,?)').run(id,plan,now);this.event(id,'created',now);return id;});
  }
  invite(account,now=Date.now()){
    return this.tx(()=>{if(this.db.prepare('SELECT active FROM accounts WHERE id=?').get(account)?.active!==1)throw Error('account unavailable');
      // Reissuing an invitation invalidates outstanding invitations.
      this.db.prepare('UPDATE invites SET used=? WHERE account=? AND used IS NULL').run(now,account);
      const token=secret();this.db.prepare('INSERT INTO invites VALUES(?,?,?,NULL)').run(hash(token),account,now+15*MINUTE);
      this.event(account,'invite_issued',now);return token;});
  }
  redeem(token,now=Date.now()){
    if(typeof token!=='string'||!TOKEN.test(token))return null;
    return this.tx(()=>{const row=this.db.prepare('SELECT i.account FROM invites i JOIN accounts a ON a.id=i.account WHERE i.digest=? AND i.used IS NULL AND i.expires>? AND a.active=1').get(hash(token),now);
      if(!row)return null;
      this.db.prepare('UPDATE invites SET used=? WHERE digest=?').run(now,hash(token));
      const session=secret();this.db.prepare('INSERT INTO sessions VALUES(?,?,?,NULL)').run(hash(session),row.account,now+DAY);
      this.event(row.account,'signed_in',now);return session;});
  }
  resolve(token,now=Date.now()){
    if(typeof token!=='string'||!TOKEN.test(token))return null;
    return this.db.prepare('SELECT a.id,a.plan,a.active FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.digest=? AND s.expires>? AND s.revoked IS NULL AND a.active=1').get(hash(token),now)??null;
  }
  revoke(token,now=Date.now()){
    if(typeof token!=='string'||!TOKEN.test(token))return false;
    return this.tx(()=>{const row=this.db.prepare('SELECT account FROM sessions WHERE digest=? AND revoked IS NULL').get(hash(token));if(!row)return false;
      this.db.prepare('UPDATE sessions SET revoked=? WHERE digest=?').run(now,hash(token));this.event(row.account,'signed_out',now);return true;});
  }
  setPlan(id,plan,now=Date.now()){
    if(!planValid(plan))throw Error('invalid plan');
    return this.tx(()=>{if(this.db.prepare('UPDATE accounts SET plan=? WHERE id=? AND active=1').run(plan,id).changes!==1)throw Error('account unavailable');this.event(id,'plan_changed',now);});
  }
  disable(id,now=Date.now()){
    return this.tx(()=>{if(this.db.prepare('UPDATE accounts SET active=0 WHERE id=? AND active=1').run(id).changes!==1)throw Error('account unavailable');
      this.db.prepare('UPDATE sessions SET revoked=? WHERE account=? AND revoked IS NULL').run(now,id);
      this.db.prepare('UPDATE invites SET used=? WHERE account=? AND used IS NULL').run(now,id);this.event(id,'disabled',now);});
  }
}
export function cookieToken(header,secure=false){
  const prefix=secure?'__Host-am_session=':'am_session=';
  if(typeof header!=='string'||header.length>4096)return null;
  const matches=header.split(';').map(x=>x.trim()).filter(x=>x.startsWith(prefix));
  if(matches.length!==1)return null;
  const value=matches[0].slice(prefix.length);return TOKEN.test(value)?value:null;
}
export function sessionCookie(token,secure=false){
  if(token!==null&&!TOKEN.test(token))throw Error('invalid session');
  const name=secure?'__Host-am_session':'am_session';
  return name+'='+(token??'')+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+
    (token===null?0:86400)+(secure?'; Secure':'');
}

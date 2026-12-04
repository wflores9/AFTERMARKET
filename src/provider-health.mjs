import {DatabaseSync} from 'node:sqlite';
import {assertSqliteScope} from './sqlite-research.mjs';

export function providerHealth(path,scope,now=Date.now()){
  if(!['coingecko-hackathon','solana-competition'].includes(scope)||!Number.isSafeInteger(now))
    throw Error('Invalid health scope or time');
  const db=new DatabaseSync(path,{readOnly:true,timeout:5000});
  try{
    assertSqliteScope(db,scope);
    const at=new Date(now).toISOString();
    const keys=scope==='coingecko-hackathon'?['cooldown']:['derivatives-cooldown:drift','derivatives-cooldown:jupiter-prediction'];
    const state=db.prepare('SELECT value FROM state WHERE key=?');
    const cooldowns=keys.map(key=>{
      const value=state.get(key)?.value;
      const until=value&&(key==='cooldown'?Date.parse(value):Number(value));
      return {provider:key==='cooldown'?'coingecko':key.split(':')[1],
        state:value&&(!Number.isSafeInteger(until)||until>now)?'unavailable':'no-active-cooldown',
        retryAt:Number.isSafeInteger(until)&&until>now?new Date(until).toISOString():null};
    });
    const observations=scope==='coingecko-hackathon'?
      db.prepare("SELECT MAX(finished) at FROM attempts WHERE outcome='ok' AND finished<=?").get(at).at:
      db.prepare('SELECT MAX(known) at FROM derivative_evidence WHERE scope=? AND known<=?').get(scope,at).at;
    return {scope,checkedAt:at,cooldowns,lastSuccessfulCollectionAt:observations,
      receiptAgeSeconds:observations?Math.floor((now-Date.parse(observations))/1000):null};
  }finally{db.close();}
}

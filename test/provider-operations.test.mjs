import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/store.mjs';
import {purgeSqlite} from '../src/sqlite-retention.mjs';
import {collectHistoricalPages} from '../src/historical-bars.mjs';
import {retention} from '../src/retention.mjs';
import {recordDerivativeCooldown,reserveDerivative} from '../src/derivatives-sqlite.mjs';
import {scope,now,rightsEnv} from './rights-fixture.mjs';

const day=86400000;
const env={...rightsEnv,AM_HACKATHON_DATA_AUTHORIZED:'yes',AM_DATA_TERMS_REVIEWED:'yes',
  CG_API_PLAN:'pro',CG_API_KEY:'fixture-only',AM_DAILY_REQUESTS:'20',AM_MIN_INTERVAL_MS:'3000'};
function withStore(t,datasetScope=scope){
  const root=mkdtempSync(join(tmpdir(),'aftermarket-provider-'));
  const path=join(root,'market.sqlite');
  const store=new Store(path,{scope:datasetScope});
  t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});
  return {path,store};
}

test('CoinGecko reservation shares weighted monthly credits across request types and survives purge',t=>{
  const {path,store}=withStore(t);
  const budget={dailyLimit:10,minIntervalMs:1000,monthlyLimit:3,creditCost:2};
  const id=store.reserve('discover','1',now,budget);
  assert.ok(id);
  store.fail(id,now);
  purgeSqlite(path,{scope,oldest:now+2*day,now:now+2*day});
  const second=new Store(path,{scope});
  try{
    assert.equal(second.reserve('historical','pool',now+2*day,budget),null);
    assert.ok(second.reserve('refresh','pool',now+2*day,{...budget,creditCost:1}));
    assert.equal(store.reserve('discover','2',now+2*day+1000,budget),null);
    assert.ok(store.reserve('discover','1',Date.UTC(2027,0,1),budget));
  }finally{second.close();}
});

test('historical batches advance only on complete windows and may reuse fresh scoped receipts',async t=>{
  const {store}=withStore(t);
  let time=now;
  const before=now/1000;
  const requests=[];
  const options={store,env,pool:'1'.repeat(32),before,pages:2,cacheMs:300000,clock:()=>time,
    sleep:async ms=>{time+=ms;},fetchImpl:async url=>{
      const end=Number(new URL(url).searchParams.get('before_timestamp'));
      requests.push(end);
      return Response.json({data:{attributes:{ohlcv_list:[[end-3600,1,3,1,2,10]]}}});
    }};
  assert.deepEqual(await collectHistoricalPages(options),{
    state:'stored',pages:2,cachedPages:0,count:2,nextBefore:before-7200});
  assert.deepEqual(requests,[before,before-3600]);
  assert.equal((await collectHistoricalPages(options)).cachedPages,2);
  assert.equal(requests.length,2);
  assert.equal(store.historical(options.pool).length,2);
});

test('competition retention policy cannot authorize commercial use',()=>{
  const policy=JSON.parse(rightsEnv.AM_RETENTION_POLICY);
  policy.permissions.commercial=true;
  assert.throws(()=>retention({...rightsEnv,AM_RETENTION_POLICY:JSON.stringify(policy)},'commercial',now),/scope/);
});


test('provider retry-after is durable without stalling the other provider',t=>{
  const {path,store}=withStore(t,'solana-competition');
  reserveDerivative(store,'drift',now);
  recordDerivativeCooldown(store,'drift',now,120000);
  const second=new Store(path,{scope:'solana-competition'});
  try{
    assert.throws(()=>reserveDerivative(second,'drift',now+60000),/cooldown/);
    reserveDerivative(second,'jupiter-prediction',now+60000);
    reserveDerivative(second,'drift',now+120000);
  }finally{second.close();}
});

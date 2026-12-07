import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare} from 'miniflare';
import {buildObserved} from './build-observed-worker.mjs';

const failed=await readFile(process.argv[2],'utf8');
assert.equal(createHash('sha256').update(failed).digest('hex'),'d06057fa12869425495e6ef698bcc3bd47daa7f20b4a9d56caf099e32c0441c3');
const root=await mkdtemp(join(tmpdir(),'am-cron-'));
const markets=[
 ['SOL','d3414074a6c58d2f7debc5720cccf24c7cff5a4156a24cdaebd91a33b5608199'],
 ['BTC','65fa422769d6234252fb43526cfd1f13dbaba528ea2dfd90f20242e19b0252cf'],
 ['ETH','a2b2f1f7be459034ad5e2cdba5cfb508bafbd3246ae529d627d759a17f8377cb']
];
const credential='test-secret-never-log-this';
const slot=5000;
const now=Date.now();
const blockTime=Math.floor(now/1000)-8;
const bindings={AM_COMPETITION:'solana-competition',AM_RESEARCH_ENABLED:'yes',AM_VELOCITY_MARKET:'all',
 AM_VELOCITY_ONCHAIN_AUTHORIZED:'yes',AM_DERIVATIVES_STORAGE_AUTHORIZED:'yes',AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',
 AM_RETENTION_POLICY:JSON.stringify({scope:'solana-competition',approval:'local deterministic fixture',
   approvedAt:new Date(now-86400000).toISOString(),expiresAt:new Date(now+86400000).toISOString(),maxAgeDays:7,staleHours:1,
   permissions:{'derivatives-collect':true,research:true}}),AM_HELIUS_RPC_KEY:credential};
const env=Object.fromEntries(Object.entries(bindings).map(([name,value])=>[name,{type:'text',value}]));
env.EVIDENCE={type:'d1',id:'native-cron-proof'};
function fixtures(stale=false){
  return markets.map(([asset,id],i)=>{
    const bytes=Buffer.alloc(1560);
    bytes.write('0adf0c2c6bf537f7',0,'hex');
    bytes.write(id,8,'hex');
    bytes.writeBigUInt64LE(7000000000n,40);
    bytes.write(asset+'-PERP',424);
    bytes.writeBigInt64LE(1000n,496);
    bytes.writeBigInt64LE(BigInt(blockTime-100),520);
    bytes.writeUInt16LE(i,640);
    bytes[642]=1;
    bytes.writeBigUInt64LE(10000000n,656);
    bytes.writeBigUInt64LE(i===1&&stale?1n:BigInt(slot-1),1208);
    return {owner:'vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P',executable:false,space:1560,data:[bytes.toString('base64'),'base64']};
  });
}
async function run(contents,{label,old=false,fault}){
  const workerCode=old?
    "import app from './data.mjs';export default {async fetch(_r,e){try{await app.scheduled(null,e);return Response.json({ok:true})}catch{return Response.json({ok:false})}}};":
    "import {dataWorker} from './data.mjs';export default {async fetch(_r,e){const logs=[];try{await dataWorker({log:x=>logs.push(x)}).scheduled(null,e);return Response.json({ok:true,logs});}catch{return Response.json({ok:false,logs});}}};";
  const contacts=[];
  const m=new Miniflare({host:'127.0.0.1',port:0,enableDevRegistry:false,telemetry:{enabled:false},
    resourcePersistencePath:join(root,label),workers:[{config:{name:'proof',compatibilityDate:'2026-11-26',
     compatibilityFlags:['nodejs_compat'],manifest:{modulesRoot:root,mainModule:'test.mjs',modules:{
       'test.mjs':{type:'esm',contents:workerCode},'data.mjs':{type:'esm',contents}}},env},
     dev:{outboundService:{type:'fetcher',handler:async request=>{
       const url=new URL(request.url);
       assert.equal(url.origin,'https://mainnet.helius-rpc.com');
       assert.equal(url.searchParams.get('api-key'),credential);
       const {method,params}=await request.json();
       contacts.push(method);
       if(method==='getMultipleAccounts'){
         assert.equal(params[0].length,3);
         assert.equal(params[1].commitment,'finalized');
         if(fault==='status')return Response.json({error:'test'}, {status:401});
       }
       const result={getGenesisHash:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',getBlockTime:blockTime,
        getMultipleAccounts:{context:{slot},value:fixtures(fault==='identity')}}[method];
       return Response.json({jsonrpc:'2.0',id:1,result});
     }}}}]});
  try{
    const db=await m.getD1Database('EVIDENCE','proof');
    const schema=(await readFile('sql/rc06k-research-d1.sql','utf8')).split(';').filter(x=>x.trim());
    // The hosted rollback schema lacks the newer optional history index.
    await db.batch(schema.filter(sql=>!sql.includes('native_receipt_market_history')).map(sql=>db.prepare(sql)));
    const response=await m.dispatchFetch('http://127.0.0.1/');
    const result=await response.json();
    const rows=(await db.prepare('SELECT market,record FROM native_receipt ORDER BY market').all()).results;
    assert.equal(JSON.stringify(result).includes(credential),false);
    if(fault)assert.deepEqual(rows,[]);
    else assert.deepEqual(rows.map(x=>x.market),['0','1','2']);
    console.log(JSON.stringify({label,result,contacts,records:rows.length}));
    return result;
  }finally{await m.dispose();}
}
try{
  const base=await run(failed,{label:'failed-bundle-with-stale-btc',old:true,fault:'identity'});
  assert.deepEqual(base,{ok:false});
  await buildObserved(join(root,'corrected'));
  const candidate=await readFile(join(root,'corrected','data.mjs'),'utf8');
  for(const [fault,stage,status] of [['identity','market-identity',200],['status','rpc-response-status',401]]){
    const result=await run(candidate,{label:fault,fault});
    assert.equal(result.ok,false);
    assert.equal(result.logs[0].stage,stage);
    assert.equal(result.logs[0].rpcStatus,status);
  }
  const good=await run(candidate,{label:'healthy'});
  assert.equal(good.ok,true);
  assert.deepEqual(good.logs,[{event:'native-collection',outcome:'verified',stage:'d1-readback',slot,inserted:3,replayed:0}]);
}finally{await rm(root,{recursive:true,force:true});}

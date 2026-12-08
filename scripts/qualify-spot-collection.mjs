// RC 09 workerd qualification of hosted Jupiter SOL spot collection on research-data.
// Deterministic local fixtures only: this proves runtime behaviour, never market data.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare} from 'miniflare';
import {buildObserved} from './build-observed-worker.mjs';

const root=await mkdtemp(join(tmpdir(),'am-spot-'));
const helius='test-helius-never-log',jupiter='test-jupiter-key-never-log';
const slot=6000,now=Date.now(),blockTime=Math.floor(now/1000)-8;
const sol='So11111111111111111111111111111111111111112';
const ids=[['SOL','d3414074a6c58d2f7debc5720cccf24c7cff5a4156a24cdaebd91a33b5608199'],
  ['BTC','65fa422769d6234252fb43526cfd1f13dbaba528ea2dfd90f20242e19b0252cf'],
  ['ETH','a2b2f1f7be459034ad5e2cdba5cfb508bafbd3246ae529d627d759a17f8377cb']];
const accounts=()=>ids.map(([asset,id],i)=>{
  const b=Buffer.alloc(1560);
  b.write('0adf0c2c6bf537f7',0,'hex');b.write(id,8,'hex');b.writeBigUInt64LE(7000000000n,40);
  b.write(asset+'-PERP',424);b.writeBigInt64LE(1000n,496);b.writeBigInt64LE(BigInt(blockTime-100),520);
  b.writeUInt16LE(i,640);b[642]=1;b.writeBigUInt64LE(10000000n,656);b.writeBigUInt64LE(BigInt(slot-1),1208);
  return {owner:'vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P',executable:false,space:1560,data:[b.toString('base64'),'base64']};
});
const policy=JSON.stringify({scope:'solana-competition',approval:'local deterministic fixture',
  approvedAt:new Date(now-86400000).toISOString(),expiresAt:new Date(now+86400000).toISOString(),maxAgeDays:7,staleHours:1,
  permissions:{'derivatives-collect':true,research:true}});
const base={AM_COMPETITION:'solana-competition',AM_RESEARCH_ENABLED:'yes',AM_VELOCITY_MARKET:'all',
  AM_VELOCITY_ONCHAIN_AUTHORIZED:'yes',AM_DERIVATIVES_STORAGE_AUTHORIZED:'yes',AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',
  AM_RETENTION_POLICY:policy,AM_HELIUS_RPC_KEY:helius};
const spotFlags={AM_JUP_SPOT_NETWORK_AUTHORIZED:'yes',AM_RESEARCH_NETWORK_AUTHORIZED:'yes',
  AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',AM_JUP_SPOT_DATA_APPROVAL:'RC 09 local qualification',JUP_API_KEY:jupiter};
const harness=`import {dataWorker} from './data.mjs';
export default {async fetch(r,e){const logs=[];const app=dataWorker({log:x=>logs.push(x)});
 if(new URL(r.url).pathname==='/read')return app.fetch(new Request('http://research.internal/api/derivatives'),e);
 try{await app.scheduled(null,e);return Response.json({ok:true,logs});}catch{return Response.json({ok:false,logs});}}};`;

async function run(contents,{label,spot=true,fault=null,migrate=true}){
  const env=Object.fromEntries(Object.entries({...base,...spot?spotFlags:{}}).map(([k,v])=>[k,{type:'text',value:v}]));
  env.EVIDENCE={type:'d1',id:'spot-proof'};
  const contacts=[];
  const m=new Miniflare({host:'127.0.0.1',port:0,enableDevRegistry:false,telemetry:{enabled:false},
    resourcePersistencePath:join(root,label),workers:[{config:{name:'proof',compatibilityDate:'2026-11-26',
      compatibilityFlags:['nodejs_compat'],manifest:{modulesRoot:root,mainModule:'h.mjs',modules:{
        'h.mjs':{type:'esm',contents:harness},'data.mjs':{type:'esm',contents}}},env},
      dev:{outboundService:{type:'fetcher',handler:async request=>{
        const url=new URL(request.url);
        if(url.origin==='https://api.jup.ag'){
          contacts.push('jupiter');
          assert.equal(url.pathname,'/price/v3');assert.equal(url.searchParams.get('ids'),sol);
          assert.equal(request.headers.get('x-api-key'),jupiter);
          if(fault==='jupiter-status')return new Response('{}',{status:500});
          return Response.json({[sol]:{blockId:slot+2,usdPrice:131.123456789,decimals:9}});
        }
        assert.equal(request.headers.get('x-api-key'),null,'Jupiter key leaked to '+url.origin);
        const {method,params}=await request.json();
        if(url.origin==='https://mainnet.helius-rpc.com'){
          assert.equal(url.searchParams.get('api-key'),helius);contacts.push('helius:'+method);
          const result={getGenesisHash:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',getBlockTime:blockTime,
            getMultipleAccounts:{context:{slot},value:accounts()}}[method];
          return Response.json({jsonrpc:'2.0',id:1,result});
        }
        assert.ok(['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com'].includes(url.origin),url.origin);
        assert.equal(method,'getBlockTime');assert.deepEqual(params,[slot+2]);contacts.push('public:'+url.hostname);
        const skew=fault==='time-disagreement'&&url.hostname.startsWith('solana-rpc')?1:0;
        return Response.json({jsonrpc:'2.0',id:1,result:blockTime-2+skew});
      }}}}]});
  try{
    const db=await m.getD1Database('EVIDENCE','proof');
    const files=['sql/rc06k-research-d1.sql',...migrate?['sql/rc09-spot-d1.sql','sql/rc09-liquidation-d1.sql']:[]];
    for(const file of files){
      const schema=(await readFile(file,'utf8')).replace(/--.*$/gm,'').split(';').filter(x=>x.trim());
      await db.batch(schema.map(sql=>db.prepare(sql)));
    }
    const result=await (await m.dispatchFetch('http://127.0.0.1/collect')).json();
    const native=(await db.prepare('SELECT count(*) n FROM native_receipt').first()).n;
    const stored=migrate?(await db.prepare('SELECT payload FROM spot_receipt').all()).results.map(r=>JSON.parse(r.payload)):[];
    const read=await m.dispatchFetch('http://127.0.0.1/read');
    const report=await read.json();
    const text=JSON.stringify({result,report});
    assert.ok(!text.includes(helius)&&!text.includes(jupiter),'credential exposed');
    console.log(JSON.stringify({label,ok:result.ok,logs:result.logs,contacts,native,spot:stored.length,readStatus:read.status}));
    return {result,native,stored,report,status:read.status,contacts};
  }finally{await m.dispose();}
}

try{
  await buildObserved(join(root,'build'));
  const bundle=await readFile(join(root,'build','data.mjs'),'utf8');

  const ok=await run(bundle,{label:'healthy'});
  assert.equal(ok.result.ok,true);assert.equal(ok.native,3);assert.equal(ok.stored.length,1);
  assert.deepEqual(ok.result.logs.map(l=>[l.event,l.outcome]),[['native-collection','verified'],['spot-collection','verified']]);
  const [spot]=ok.stored;
  assert.equal(spot.source,'jupiter-spot');assert.equal(spot.finality,'unverified');
  assert.deepEqual(spot.metrics.spot,{value:'131123456789',scale:9,unit:'USD/base'});
  assert.equal(spot.observedAt,new Date((blockTime-2)*1000).toISOString());
  assert.equal(ok.status,200);
  const reported=ok.report.markets.find(x=>x.source==='jupiter-spot');
  assert.equal(reported.state,'unverified');assert.equal(reported.metrics.spot.value,'131123456789');
  assert.equal(ok.report.dislocation.evidence.some(x=>x.source==='jupiter-spot'),false,'spot without an aligned mark stays out of basis');
  assert.deepEqual(ok.contacts.filter(c=>c.startsWith('helius')).length,3);

  const down=await run(bundle,{label:'jupiter-500',fault:'jupiter-status'});
  assert.equal(down.result.ok,true);assert.equal(down.native,3);assert.equal(down.stored.length,0);
  assert.deepEqual(down.result.logs.at(-1),{event:'spot-collection',outcome:'failed',stage:'jupiter-request'});

  const split=await run(bundle,{label:'time-disagreement',fault:'time-disagreement'});
  assert.equal(split.native,3);assert.equal(split.stored.length,0);
  assert.equal(split.result.logs.at(-1).outcome,'unavailable');

  const off=await run(bundle,{label:'spot-disabled',spot:false});
  assert.equal(off.result.ok,true);assert.equal(off.native,3);assert.equal(off.stored.length,0);
  assert.equal(off.contacts.some(c=>c==='jupiter'||c.startsWith('public')),false);

  const unmigrated=await run(bundle,{label:'unmigrated-read',spot:false,migrate:false});
  assert.equal(unmigrated.native,3);assert.equal(unmigrated.status,503,'reads fail closed until the additive migration is applied');
  console.log('RC 09 hosted spot collection qualification passed: 5 scenarios.');
}finally{await rm(root,{recursive:true,force:true});}

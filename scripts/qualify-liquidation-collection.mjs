// RC 09 workerd qualification of hosted liquidation discovery and finalized verification.
// Replays genuine recorded responses (qualification/rc09-liquidation-recorded, captured
// 2026-12-08T04:32Z): the Velocity Data API page and api.mainnet-beta.solana.com finalized
// transactions. The second RPC destination replays the same recorded bytes, so agreement logic
// is exercised here; live two-destination agreement is a hosted acceptance check.
// Native Velocity accounts are deterministic local fixtures (runtime proof, not market data).
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare} from 'miniflare';
import {buildObserved} from './build-observed-worker.mjs';

const recorded='qualification/rc09-liquidation-recorded/';
const page=JSON.parse(await readFile(recorded+'stats-liquidations.json','utf8'));
const tx=new Map();
for(const name of await readdir(recorded))if(name.startsWith('tx-'))tx.set(name.slice(3,-5),JSON.parse(await readFile(recorded+name,'utf8')));
const sig=prefix=>[...tx.keys()].find(k=>k.startsWith(prefix));
const SOL=sig('5vw9kWYd'),BTC=sig('3mMZd61T'),ETH=sig('3UCJW5W2');
const root=await mkdtemp(join(tmpdir(),'am-liq-'));
const helius='test-helius-never-log';
const ids=[['SOL','d3414074a6c58d2f7debc5720cccf24c7cff5a4156a24cdaebd91a33b5608199'],
  ['BTC','65fa422769d6234252fb43526cfd1f13dbaba528ea2dfd90f20242e19b0252cf'],
  ['ETH','a2b2f1f7be459034ad5e2cdba5cfb508bafbd3246ae529d627d759a17f8377cb']];
const at=iso=>Date.parse(iso);

async function run({label,clock,persist=label,flags=true,provider=page,second='same',discovery=200}){
  const blockTime=Math.floor(clock/1000)-8,slot=Math.floor(clock/1000)-1700000000;
  const accounts=()=>ids.map(([asset,id],i)=>{
    const b=Buffer.alloc(1560);
    b.write('0adf0c2c6bf537f7',0,'hex');b.write(id,8,'hex');b.writeBigUInt64LE(7000000000n,40);
    b.write(asset+'-PERP',424);b.writeBigInt64LE(1000n,496);b.writeBigInt64LE(BigInt(blockTime-100),520);
    b.writeUInt16LE(i,640);b[642]=1;b.writeBigUInt64LE(10000000n,656);b.writeBigUInt64LE(BigInt(slot-1),1208);
    return {owner:'vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P',executable:false,space:1560,data:[b.toString('base64'),'base64']};
  });
  const vars={AM_COMPETITION:'solana-competition',AM_RESEARCH_ENABLED:'yes',AM_VELOCITY_MARKET:'all',
    AM_VELOCITY_ONCHAIN_AUTHORIZED:'yes',AM_DERIVATIVES_STORAGE_AUTHORIZED:'yes',AM_DERIVATIVES_NETWORK_AUTHORIZED:'yes',
    AM_RETENTION_POLICY:JSON.stringify({scope:'solana-competition',approval:'local qualification',
      approvedAt:new Date(clock-86400000).toISOString(),expiresAt:new Date(clock+86400000).toISOString(),maxAgeDays:7,staleHours:1,
      permissions:{'derivatives-collect':true,research:true}}),AM_HELIUS_RPC_KEY:helius,
    ...flags?{AM_VELOCITY_LIQUIDATION_AUTHORIZED:'yes',AM_RESEARCH_NETWORK_AUTHORIZED:'yes',
      AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',AM_VELOCITY_LIQUIDATION_DATA_APPROVAL:'RC 09 local qualification'}:{}};
  const env=Object.fromEntries(Object.entries(vars).map(([k,v])=>[k,{type:'text',value:v}]));
  env.EVIDENCE={type:'d1',id:'liq-proof'};
  const harness=`import {dataWorker} from './data.mjs';
export default {async fetch(r,e){const logs=[];const app=dataWorker({clock:()=>${clock},log:x=>logs.push(x)});
 if(new URL(r.url).pathname==='/read')return app.fetch(new Request('http://research.internal/api/derivatives'),e);
 try{await app.scheduled(null,e);return Response.json({ok:true,logs});}catch{return Response.json({ok:false,logs});}}};`;
  const contacts=[];
  const m=new Miniflare({host:'127.0.0.1',port:0,enableDevRegistry:false,telemetry:{enabled:false},
    resourcePersistencePath:join(root,persist),workers:[{config:{name:'proof',compatibilityDate:'2026-11-26',
      compatibilityFlags:['nodejs_compat'],manifest:{modulesRoot:root,mainModule:'h.mjs',modules:{
        'h.mjs':{type:'esm',contents:harness},'data.mjs':{type:'esm',contents:bundle}}},env},
      dev:{outboundService:{type:'fetcher',handler:async request=>{
        const url=new URL(request.url);
        if(url.href==='https://data.velocity.exchange/stats/liquidations'){
          contacts.push('discovery');assert.equal(request.method,'GET');assert.equal(request.headers.get('authorization'),null);
          return discovery===200?Response.json(provider):new Response('{}',{status:discovery});
        }
        const {method,params}=await request.json();
        if(url.origin==='https://mainnet.helius-rpc.com'){
          contacts.push('helius:'+method);
          const result={getGenesisHash:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',getBlockTime:blockTime,
            getMultipleAccounts:{context:{slot},value:accounts()}}[method];
          return Response.json({jsonrpc:'2.0',id:1,result});
        }
        assert.equal(method,'getTransaction');assert.equal(params[1].commitment,'finalized');
        const host=url.hostname;contacts.push('tx:'+host);
        const body=structuredClone(tx.get(params[0]));
        assert.ok(body,'unexpected signature');
        if(host==='solana-rpc.publicnode.com'){
          if(second==='null')body.result=null;
          if(second==='tampered')body.result.meta.logMessages=body.result.meta.logMessages.filter(l=>!l.startsWith('Program data: fxEA'));
        }else assert.equal(host,'api.mainnet-beta.solana.com');
        return Response.json(body);
      }}}}]});
  try{
    const db=await m.getD1Database('EVIDENCE','proof');
    for(const file of ['sql/rc06k-research-d1.sql','sql/rc09-spot-d1.sql','sql/rc09-liquidation-d1.sql']){
      const schema=(await readFile(file,'utf8')).replace(/--.*$/gm,'').split(';').filter(x=>x.trim());
      await db.batch(schema.map(sql=>db.prepare(sql)));
    }
    const result=await (await m.dispatchFetch('http://127.0.0.1/collect')).json();
    const stored=(await db.prepare('SELECT signature,payload FROM liquidation_receipt ORDER BY observed').all()).results;
    const native=(await db.prepare('SELECT count(*) n FROM native_receipt').first()).n;
    const read=await m.dispatchFetch('http://127.0.0.1/read');
    const report=await read.json();
    assert.ok(!JSON.stringify({result,report}).includes(helius),'credential exposed');
    const liq=result.logs.find(l=>l.event==='liquidation-collection');
    console.log(JSON.stringify({label,ok:result.ok,liq,contacts,native,stored:stored.length}));
    return {result,liq,stored,native,report,contacts,status:read.status};
  }finally{await m.dispose();}
}

let bundle;
try{
  await buildObserved(join(root,'build'));
  bundle=await readFile(join(root,'build','data.mjs'),'utf8');

  // A. Dec 5 12:00Z: BTC and ETH candidates inside 24 h; SOL is in the future; spot and market 3 filtered.
  const a=await run({label:'incremental-1',persist:'chain',clock:at('2026-12-05T12:00:00.000Z')});
  assert.equal(a.result.ok,true);assert.equal(a.native,3);
  assert.deepEqual(a.liq,{event:'liquidation-collection',outcome:'verified',stage:'d1-readback',candidates:2,verified:2,unavailable:0,rejected:0,inserted:2,replayed:0});
  assert.deepEqual(a.stored.map(r=>r.signature).sort(),[BTC,ETH].sort());
  assert.equal(a.contacts.filter(c=>c.startsWith('helius')).length,3,'no additional Helius requests');
  assert.equal(a.contacts.filter(c=>c.startsWith('tx:')).length,4);
  const eth=JSON.parse(a.stored.find(r=>r.signature===ETH).payload);
  assert.deepEqual(eth.metrics.liquidation,{value:'75416780',scale:6,unit:'USD'});
  assert.equal(eth.source,'velocity-liquidation');assert.equal(eth.finality,'finalized');assert.equal(eth.slot,477554369);
  assert.equal(eth.observedAt,'2026-12-04T23:14:27.000Z');assert.match(eth.reference,new RegExp('^'+ETH+':[a-f0-9]{64}:1$'));

  // B. Dec 6 17:00Z: SOL now inside the window, BTC and ETH outside it and already stored.
  const b=await run({label:'incremental-2',persist:'chain',clock:at('2026-12-06T17:00:00.000Z')});
  assert.equal(b.liq.candidates,1);assert.equal(b.liq.inserted,1);assert.equal(b.stored.length,3);
  const sol=JSON.parse(b.stored.find(r=>r.signature===SOL).payload);
  assert.deepEqual(sol.metrics.liquidation,{value:'104479279',scale:6,unit:'USD'});

  // C. 31 minutes later: every candidate is known, so no transaction is requested (deduplication).
  const c=await run({label:'deduplicated',persist:'chain',clock:at('2026-12-06T17:31:00.000Z')});
  assert.equal(c.liq.candidates,0);assert.equal(c.contacts.some(x=>x.startsWith('tx:')),false);assert.equal(c.stored.length,3);
  assert.equal(c.status,200);
  const solView=c.report.dislocation.markets.find(x=>x.source==='velocity-liquidation'&&x.market==='0');
  assert.equal(solView.views.liquidations.metrics.sampleNotional.value,'104.479279');
  assert.equal(solView.views.liquidations.metrics.sampleNotional.verification,'observed');

  const clock=at('2026-12-05T12:00:00.000Z');
  // D. Provider claim altered: quote does not match the decoded finalized event, so nothing is stored.
  const tampered={...page,records:page.records.map(r=>r.txSig===ETH?{...r,liquidatePerp_quoteAssetAmount:'75.416781'}:r)};
  const d=await run({label:'provider-claim-mismatch',clock,provider:tampered});
  assert.equal(d.liq.rejected,1);assert.equal(d.liq.verified,1);assert.deepEqual(d.stored.map(r=>r.signature),[BTC]);
  // E. Destinations disagree on transaction logs.
  const e=await run({label:'destination-disagreement',clock,second:'tampered'});
  assert.equal(e.liq.rejected,2);assert.equal(e.stored.length,0);
  // F. Second destination has not retained the transaction.
  const f=await run({label:'destination-unavailable',clock,second:'null'});
  assert.equal(f.liq.unavailable,2);assert.equal(f.stored.length,0);
  // G. Discovery failure keeps native receipts.
  const g=await run({label:'discovery-failure',clock,discovery:503});
  assert.equal(g.result.ok,true);assert.equal(g.native,3);assert.equal(g.liq.outcome,'failed');assert.equal(g.liq.stage,'liquidation-discovery');
  // H. Disabled: no discovery or transaction request.
  const h=await run({label:'disabled',clock,flags:false});
  assert.equal(h.liq,undefined);assert.equal(h.contacts.some(x=>x==='discovery'||x.startsWith('tx:')),false);
  console.log('RC 09 hosted liquidation qualification passed: 8 scenarios.');
}finally{await rm(root,{recursive:true,force:true});}

import {readD1ResearchReceipts,readD1HistoryPage,writeD1Receipts,writeD1SpotReceipts,writeD1LiquidationReceipts,knownD1LiquidationSignatures,verifyD1Batch,reserveD1Collection,coolDownD1Collection} from '../../src/derivatives-d1.mjs';
import {retention,assertCurrentPolicy,researchDeadline} from '../../src/retention.mjs';
import {researchParams} from '../../src/research-api.mjs';
import {derivativeReport} from '../../src/derivatives-research.mjs';
import {collectVelocityMarket,collectVelocityMarkets} from '../../src/velocity-native.mjs';
import {collectComparableSpot} from '../../src/jupiter-spot.mjs';
import {discoverVelocityLiquidations,verifyVelocityLiquidation,candidatesPerRun} from '../../src/velocity-liquidations.mjs';

// Workerd implements manual redirect handling. The collector rejects non-2xx responses.
const workerFetch=(url,init)=>fetch(url,{...init,redirect:'manual'});
const unavailable=()=>Response.json({error:'Research unavailable'},{status:503});
// Public distribution is limited to finalized on-chain observations decoded from the
// ledger. Provider-licensed inputs (Jupiter spot, provider-discovered liquidations)
// are never read into a public response, so no derived value can depend on them.
const publicRow=row=>row?.source==='velocity-onchain'&&row.finality==='finalized';
const ORIGINS=new Set(['http://research.internal','http://public.internal']);
export function dataWorker({clock=Date.now,fetchImpl=workerFetch,wait=ms=>scheduler.wait(ms),log=record=>console.log(record)}={}){
  // One Jupiter price request plus two public block-time reads, admitted by the same
  // D1 reservation as the native batch. A spot failure never discards native receipts.
  async function collectSpot(env,authorize){
    let stage='jupiter-request';
    try{
      const rows=await collectComparableSpot({market:'0',env,authorize,reserve:async()=>{},clock,fetchImpl});
      if(!rows.length){log({event:'spot-collection',outcome:'unavailable',stage});return;}
      const valid=authorize();
      if(rows.some(row=>Date.parse(row.observedAt)<valid.oldest))throw Error('Spot receipt outside retention');
      stage='d1-transaction-persistence';
      const saved=await writeD1SpotReceipts(env.EVIDENCE,rows);
      stage='d1-readback';
      await verifyD1Batch(env.EVIDENCE,rows,clock,'spot_receipt');
      log({event:'spot-collection',outcome:'verified',stage,slot:rows[0].slot,...saved});
    }catch{log({event:'spot-collection',outcome:'failed',stage});}
  }
  // One provider discovery request and at most two finalized getTransaction reads per candidate,
  // admitted by the same D1 reservation. No Helius request is made. Failures never discard native receipts.
  async function collectLiquidations(env,authorize){
    let stage='liquidation-discovery';
    const counts={candidates:0,verified:0,unavailable:0,rejected:0};
    try{
      authorize();
      const discovered=await discoverVelocityLiquidations({env,fetchImpl,clock});
      stage='d1-deduplication';
      const known=await knownD1LiquidationSignatures(env.EVIDENCE,[...new Set(discovered.map(c=>c.signature))]);
      const pending=discovered.filter(c=>!known.has(c.signature)).slice(0,candidatesPerRun);
      counts.candidates=pending.length;
      stage='finalized-transaction-verification';
      const rows=[];
      for(const candidate of pending){
        authorize();
        try{
          const result=await verifyVelocityLiquidation(candidate,{env,fetchImpl,clock});
          if(result.rows.length){counts.verified++;rows.push(...result.rows);}
          else if(result.reason==='transaction-unavailable')counts.unavailable++;
          else counts.rejected++;
        }catch{counts.rejected++;}
      }
      const valid=authorize();
      if(rows.some(row=>Date.parse(row.observedAt)<valid.oldest))throw Error('Liquidation receipt outside retention');
      stage='d1-transaction-persistence';
      const saved=await writeD1LiquidationReceipts(env.EVIDENCE,rows);
      stage='d1-readback';
      if(rows.length)await verifyD1Batch(env.EVIDENCE,rows,clock,'liquidation_receipt');
      log({event:'liquidation-collection',outcome:'verified',stage,...counts,...saved});
    }catch{log({event:'liquidation-collection',outcome:'failed',stage,...counts});}
  }
  return {
    async fetch(request,env){
      const url=new URL(request.url);
      const history=url.pathname==='/api/derivatives/history';
      if(request.method!=='GET'||!ORIGINS.has(url.origin)||!history&&url.pathname!=='/api/derivatives')
        return Response.json({error:'Not found'},{status:404});
      if(env.AM_RESEARCH_ENABLED!=='yes')return unavailable();
      let options,cursor;
      try{
        if(history){
          if(url.search.length>512)throw Error();
          const observedAt=url.searchParams.get('beforeAt'),record=url.searchParams.get('beforeRecord');
          for(const key of ['beforeAt','beforeRecord'])if(url.searchParams.getAll(key).length>1)throw Error();
          if(!['asOf','knowledgeAsOf','market'].every(key=>url.searchParams.has(key)))throw Error();
          if(observedAt!==null||record!==null){
            if(!observedAt||observedAt.length!==24||new Date(observedAt).toISOString()!==observedAt||
               !/^helius:[1-9]\d{0,15}$/.test(record??''))throw Error();
            cursor={observedAt,record};
          }
          url.searchParams.delete('beforeAt');
          url.searchParams.delete('beforeRecord');
          url.pathname='/api/derivatives';
        }
        options=researchParams(url,{now:clock()});
        if(history&&(!['0','1','2'].includes(options.market)||cursor?.observedAt>options.asOf))throw Error();
      }
      catch{return Response.json({error:'Invalid research query'},{status:400});}
      try{
        const rights=retention(env,'research',clock());
        const shared=url.origin==='http://public.internal';
        const read=history?await readD1HistoryPage(env.EVIDENCE,options,rights,cursor):
          await readD1ResearchReceipts(env.EVIDENCE,options,rights);
        const rows=shared?read.rows.filter(publicRow):read.rows,next=read.next;
        const coverage=shared&&read.coverage?{sampleLimitPerMarket:read.coverage.sampleLimitPerMarket,
          truncatedMarkets:read.coverage.truncatedMarkets,distribution:'public',publicSources:['velocity-onchain']}:read.coverage;
        const valid=assertCurrentPolicy(env,'research',rights,clock);
        const deadline=researchDeadline({histories:[],derivatives:rows},valid);
        if(clock()>=deadline)return unavailable();
        const payload=history?{...options,rows,next}:{...derivativeReport(rows,options,{staleMs:valid.staleMs}),coverage};
        return Response.json({...payload,validUntil:new Date(deadline).toISOString()});
      }catch{return unavailable();}
    },
    async scheduled(_controller,env){
      let stage='retention-authorization',rpcStatus=null,rpcMethod=null,rpcCode=null;
      const progress=(next,status,method,code=null)=>{
        stage=next;
        rpcCode=code;
        if(next==='helius-transport')rpcStatus=null;
        if(method!==undefined)rpcMethod=method;
        if(Number.isInteger(status)&&status>=100&&status<=599)rpcStatus=status;
      };
      try{
        if(env.AM_RESEARCH_ENABLED!=='yes'||env.AM_VELOCITY_ONCHAIN_AUTHORIZED!=='yes'||
           env.AM_DERIVATIVES_STORAGE_AUTHORIZED!=='yes'){
          log({event:'native-collection',outcome:'disabled',stage});
          return;
        }
        const rights=retention(env,'derivatives-collect',clock());
        const authorize=()=>assertCurrentPolicy(env,'derivatives-collect',rights,clock);
        const reserve=async(_source,now)=>{
          progress('d1-budget-admission');
          await reserveD1Collection(env.EVIDENCE,now,{clock,wait});
          const oldest=authorize().oldest;
          progress('d1-retention-maintenance');
          const result=await env.EVIDENCE.prepare('DELETE FROM native_receipt WHERE observed<?1')
            .bind(new Date(oldest).toISOString()).run();
          if(!result.success)throw Error('D1 retention maintenance unavailable');
          if(env.AM_VELOCITY_LIQUIDATION_AUTHORIZED==='yes'){
            const liq=await env.EVIDENCE.prepare('DELETE FROM liquidation_receipt WHERE observed<?1')
              .bind(new Date(oldest).toISOString()).run();
            if(!liq.success)throw Error('D1 liquidation retention maintenance unavailable');
          }
          if(env.AM_JUP_SPOT_NETWORK_AUTHORIZED==='yes'){
            const spot=await env.EVIDENCE.prepare('DELETE FROM spot_receipt WHERE observed<?1')
              .bind(new Date(oldest).toISOString()).run();
            if(!spot.success)throw Error('D1 spot retention maintenance unavailable');
          }
        };
        const collect=env.AM_VELOCITY_MARKET==='all'?collectVelocityMarkets:collectVelocityMarket;
        const rows=await collect({market:env.AM_VELOCITY_MARKET,env,authorize,reserve,
          clock,fetchImpl,progress,onCooldown:async(_source,now,delay)=>{
            progress('d1-provider-cooldown');
            await coolDownD1Collection(env.EVIDENCE,now,delay);
            progress('rpc-response-status');
          }});
        progress('retention-authorization');
        const valid=authorize();
        if(rows.some(row=>Date.parse(row.observedAt)<valid.oldest))throw Error('Native receipt outside retention');
        progress('d1-transaction-persistence');
        const saved=await writeD1Receipts(env.EVIDENCE,rows);
        progress('d1-readback');
        await verifyD1Batch(env.EVIDENCE,rows,clock);
        log({event:'native-collection',outcome:'verified',stage,slot:rows[0].slot,...saved});
        if(env.AM_JUP_SPOT_NETWORK_AUTHORIZED==='yes')await collectSpot(env,authorize);
        if(env.AM_VELOCITY_LIQUIDATION_AUTHORIZED==='yes')await collectLiquidations(env,authorize);
      }catch{
        log({event:'native-collection',outcome:'failed',stage,rpcStatus,rpcMethod,rpcCode});
        throw Error('Native collection unavailable');
      }
    }
  };
}
export default dataWorker();

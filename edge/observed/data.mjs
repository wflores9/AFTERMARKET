import {readD1ResearchReceipts,readD1HistoryPage,writeD1Receipts,verifyD1Batch,reserveD1Collection,coolDownD1Collection} from '../../src/derivatives-d1.mjs';
import {retention,assertCurrentPolicy,researchDeadline} from '../../src/retention.mjs';
import {researchParams} from '../../src/research-api.mjs';
import {derivativeReport} from '../../src/derivatives-research.mjs';
import {collectVelocityMarket,collectVelocityMarkets} from '../../src/velocity-native.mjs';

// Workerd implements manual redirect handling. The collector rejects non-2xx responses.
const workerFetch=(url,init)=>fetch(url,{...init,redirect:'manual'});
const unavailable=()=>Response.json({error:'Research unavailable'},{status:503});
export function dataWorker({clock=Date.now,fetchImpl=workerFetch,wait=ms=>scheduler.wait(ms),log=record=>console.log(record)}={}){
  return {
    async fetch(request,env){
      const url=new URL(request.url);
      const history=url.pathname==='/api/derivatives/history';
      if(request.method!=='GET'||url.origin!=='http://research.internal'||!history&&url.pathname!=='/api/derivatives')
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
        const {rows,next,coverage}=history?await readD1HistoryPage(env.EVIDENCE,options,rights,cursor):
          await readD1ResearchReceipts(env.EVIDENCE,options,rights);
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
      }catch{
        log({event:'native-collection',outcome:'failed',stage,rpcStatus,rpcMethod,rpcCode});
        throw Error('Native collection unavailable');
      }
    }
  };
}
export default dataWorker();

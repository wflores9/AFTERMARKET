import {readD1Receipts,writeD1Receipts,reserveD1Collection,coolDownD1Collection} from '../../src/derivatives-d1.mjs';
import {retention,assertCurrentPolicy,researchDeadline} from '../../src/retention.mjs';
import {researchParams} from '../../src/research-api.mjs';
import {derivativeReport} from '../../src/derivatives-research.mjs';
import {collectVelocityMarket} from '../../src/velocity-native.mjs';

// Workerd implements manual redirect handling. The collector rejects non-2xx responses.
const workerFetch=(url,init)=>fetch(url,{...init,redirect:'manual'});
const unavailable=()=>Response.json({error:'Research unavailable'},{status:503});
export function dataWorker({clock=Date.now,fetchImpl=workerFetch}={}){
  return {
    async fetch(request,env){
      const url=new URL(request.url);
      if(request.method!=='GET'||url.origin!=='http://research.internal'||url.pathname!=='/api/derivatives')
        return Response.json({error:'Not found'},{status:404});
      if(env.AM_RESEARCH_ENABLED!=='yes')return unavailable();
      let options;
      try{options=researchParams(url,{now:clock()});}
      catch{return Response.json({error:'Invalid research query'},{status:400});}
      try{
        const rights=retention(env,'research',clock());
        const rows=await readD1Receipts(env.EVIDENCE,options,rights);
        const valid=assertCurrentPolicy(env,'research',rights,clock);
        const deadline=researchDeadline({histories:[],derivatives:rows},valid);
        if(clock()>=deadline)return unavailable();
        return Response.json({...derivativeReport(rows,options,{staleMs:valid.staleMs}),
          validUntil:new Date(deadline).toISOString()});
      }catch{return unavailable();}
    },
    async scheduled(_controller,env){
      if(env.AM_RESEARCH_ENABLED!=='yes'||env.AM_VELOCITY_ONCHAIN_AUTHORIZED!=='yes'||
         env.AM_DERIVATIVES_STORAGE_AUTHORIZED!=='yes')return;
      try{
        const rights=retention(env,'derivatives-collect',clock());
        const authorize=()=>assertCurrentPolicy(env,'derivatives-collect',rights,clock);
        const reserve=async(_source,now)=>{
          await reserveD1Collection(env.EVIDENCE,now);
          await env.EVIDENCE.prepare('DELETE FROM native_receipt WHERE observed<?1')
            .bind(new Date(authorize().oldest).toISOString()).run();
        };
        const rows=await collectVelocityMarket({market:env.AM_VELOCITY_MARKET,env,authorize,reserve,
          clock,fetchImpl,onCooldown:(_source,now,delay)=>coolDownD1Collection(env.EVIDENCE,now,delay)});
        const valid=authorize();
        await writeD1Receipts(env.EVIDENCE,rows.filter(row=>Date.parse(row.observedAt)>=valid.oldest));
      }catch{throw Error('Native collection unavailable');}
    }
  };
}
export default dataWorker();

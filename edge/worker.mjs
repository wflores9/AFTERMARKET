import {operatorAuthorized} from '../src/research-auth.mjs';
import {researchParams,researchResponse} from '../src/research-api.mjs';
import {loadPostgresResearch,openPostgres} from '../src/postgres-runtime.mjs';
import {retention,assertCurrentPolicy,researchDeadline} from '../src/retention.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
async function liveHistories(env,opts,policy){
  const pool=await openPostgres(env.MARKET_READ.connectionString,{hyperdrive:true});
  try{return await loadPostgresResearch(pool,opts,policy);}
  finally{await pool.end();}
}
export function edgeHandler({load=liveHistories,clock=Date.now}={}){
  return async(request,env)=>{
    const url=new URL(request.url);
    if(env?.AM_PREVIEW_AUTHORIZED!=='yes')return json(503,{error:'Preview disabled'});
    if(request.method!=='GET')return json(405,{error:'method not allowed'});
    const demo=env.AM_DATASET_MODE==='synthetic-demo';
    const publicDemo=env.AM_PUBLIC_DEMO_ONLY==='yes';
    if(publicDemo&&(!demo||env.MARKET_READ||env.AM_RESEARCH_TOKEN||env.AM_RETENTION_POLICY||
      env.AM_OBSERVED_DATA_AUTHORIZED!=='no'||env.AM_PRIVATE_RESEARCH_AUTHORIZED!=='no'||
      typeof env.DEMO_LIMIT?.limit!=='function'))return json(503,{error:'Synthetic profile misconfigured'});
    // Observed data is intentionally inaccessible until separate rights, private
    // ingress, and live data gates are activated. Never fall back to fixtures.
    let rights;
    if(!demo){try{rights=retention(env,'research',clock());}catch{}}
    const live=!!rights&&env.AM_DATASET_MODE==='observed'&&env.AM_OBSERVED_DATA_AUTHORIZED==='yes'&&env.AM_REDISTRIBUTION_AUTHORIZED==='yes'&&env.AM_HYPERDRIVE_ORIGIN_VERIFIED==='yes'&&!!env.MARKET_READ?.connectionString&&env.AM_PRIVATE_RESEARCH_AUTHORIZED==='yes'&&typeof env.AM_RESEARCH_TOKEN==='string'&&typeof env.RESEARCH_LIMIT?.limit==='function';
    if(url.pathname==='/api/account')return json(200,{signedIn:false,plan:'explorer',billingEnabled:false,commercialEnabled:false,features:{atlas:demo,replay:demo,export:false,api:false},accountAvailable:false,privateResearch:!!live});
    if(['/api/atlas','/api/autopsy','/api/studio','/api/intelligence','/api/derivatives'].includes(url.pathname)){
      if(!demo&&url.pathname==='/api/derivatives'&&(env.AM_COMPETITION!=='solana-competition'||env.AM_DERIVATIVES_RESEARCH_AUTHORIZED!=='yes'))return json(503,{state:'unavailable'});
      if(!demo&&!live)return json(503,{state:'no-dataset',error:'Production data service not authorized'});
      let params;try{params=researchParams(url,{now:clock(),demo});}catch{return json(400,{error:'invalid research query'});}
      // A separate private operator API; never grants guest/browser access.
      if(live&&!demo&&!operatorAuthorized(request.headers.get('Authorization'),env.AM_RESEARCH_TOKEN))return json(403,{error:'Private research access required'});
      try{
        if(publicDemo){
          const ip=request.headers.get('CF-Connecting-IP')??'';
          const key=/^[0-9a-f:.]{3,45}$/i.test(ip)?ip:'anonymous';
          if(!(await env.DEMO_LIMIT.limit({key})).success)return json(429,{error:'Research limit reached'});
        }
        if(live&&!demo&&!(await env.RESEARCH_LIMIT.limit({key:'aftermarket-operator'})).success)return json(429,{error:'Research limit reached'});
        let deadline;
        const response=await researchResponse(url.pathname,params,{demo,load:async opts=>{
          const source=await load(env,opts,rights);
          deadline=researchDeadline(source,rights);
          return source;
        }});
        if(!demo){
          assertCurrentPolicy(env,'research',rights,clock);
          if(clock()>=deadline)throw Error('Research data expired');
          response.validUntil=new Date(deadline).toISOString();
        }
        return json(200,response);}
      catch{return json(503,{error:'Research service unavailable'});}
    }
    if(!['/','/about','/brand-mark.svg','/brand-mark-reversed.svg','/favicon.svg','/terminal.css','/terminal.js','/workspace-preview.webp'].includes(url.pathname))return json(404,{error:'not found'});
    if(!env.ASSETS)return json(503,{error:'Assets unavailable'});
    const assetRequest=url.pathname==='/about'?new Request(new URL('/about.html',request.url),{method:'GET'}):request;
    const r=await env.ASSETS.fetch(assetRequest);
    const out=new Headers(r.headers);for(const [k,v] of Object.entries(headers))out.set(k,v);
    return new Response(r.body,{status:r.status,headers:out});
  };
}
export default {fetch:edgeHandler()};

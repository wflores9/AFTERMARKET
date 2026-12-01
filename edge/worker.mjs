import {timingSafeEqual} from 'node:crypto';
import {researchParams,researchResponse} from '../src/research-api.mjs';
import {postgresHistories} from '../src/postgres-read.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
async function liveHistories(env,opts){
  const {Client}=await import('pg');
  const client=new Client({connectionString:env.MARKET_READ.connectionString,connectionTimeoutMillis:5000,query_timeout:8000});
  try{await client.connect();return await postgresHistories((sql,args)=>client.query(sql,args),{...opts,maxRows:5000});}
  finally{await client.end();}
}
function operatorAuthorized(request,env){
  const secret=env.AM_RESEARCH_TOKEN,header=request.headers.get('Authorization');
  if(typeof secret!=='string'||!(/^[A-Za-z0-9_-]{43}$/).test(secret)||typeof header!=='string'||!(/^Bearer [A-Za-z0-9_-]{43}$/).test(header))return false;
  return timingSafeEqual(Buffer.from(header.slice(7)),Buffer.from(secret));
}
export function edgeHandler({load=liveHistories,clock=Date.now}={}){
  return async(request,env)=>{
    const url=new URL(request.url);
    if(env?.AM_PREVIEW_AUTHORIZED!=='yes')return json(503,{error:'Preview disabled'});
    if(request.method!=='GET')return json(405,{error:'method not allowed'});
    const demo=env.AM_DATASET_MODE==='synthetic-demo';
    // Observed data is intentionally inaccessible until separate rights, private
    // ingress, and live data gates are activated. Never fall back to fixtures.
    const live=env.AM_DATASET_MODE==='observed'&&env.AM_OBSERVED_DATA_AUTHORIZED==='yes'&&env.AM_REDISTRIBUTION_AUTHORIZED==='yes'&&!!env.MARKET_READ?.connectionString&&env.AM_PRIVATE_RESEARCH_AUTHORIZED==='yes'&&typeof env.AM_RESEARCH_TOKEN==='string'&&typeof env.RESEARCH_LIMIT?.limit==='function';
    if(url.pathname==='/api/account')return json(200,{signedIn:false,plan:'explorer',billingEnabled:false,commercialEnabled:false,features:{atlas:demo,replay:demo,export:false,api:false},accountAvailable:false});
    if(['/api/atlas','/api/autopsy','/api/studio','/api/intelligence'].includes(url.pathname)){
      if(!demo&&!live)return json(503,{state:'no-dataset',error:'Production data service not authorized'});
      let params;try{params=researchParams(url,{now:clock(),demo});}catch{return json(400,{error:'invalid research query'});}
      // A separate private operator API; never grants guest/browser access.
      if(live&&!demo&&!operatorAuthorized(request,env))return json(403,{error:'Private research access required'});
      try{
        if(live&&!demo&&!(await env.RESEARCH_LIMIT.limit({key:'aftermarket-operator'})).success)return json(429,{error:'Research limit reached'});
        return json(200,await researchResponse(url.pathname,params,{demo,load:opts=>load(env,opts)}));}
      catch{return json(503,{error:'Research service unavailable'});}
    }
    if(!['/','/about','/brand-mark.svg','/brand-mark-reversed.svg','/favicon.svg','/terminal.css','/terminal.js'].includes(url.pathname))return json(404,{error:'not found'});
    if(!env.ASSETS)return json(503,{error:'Assets unavailable'});
    const assetRequest=url.pathname==='/about'?new Request(new URL('/about.html',request.url),{method:'GET'}):request;
    const r=await env.ASSETS.fetch(assetRequest);
    const out=new Headers(r.headers);for(const [k,v] of Object.entries(headers))out.set(k,v);
    return new Response(r.body,{status:r.status,headers:out});
  };
}
export default {fetch:edgeHandler()};

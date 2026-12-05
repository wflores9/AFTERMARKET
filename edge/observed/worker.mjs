import {operatorAuthorized} from '../../src/research-auth.mjs';
import {ownerAccess} from './access-jwt.mjs';

const headers={
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer','Strict-Transport-Security':'max-age=31536000',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
const json=(status,body)=>Response.json(body,{status,headers});
const assets=new Set(['/','/about','/brand-mark.svg','/brand-mark-reversed.svg','/favicon.svg','/terminal.css','/terminal.js']);

export function observedWorker({checkOwner=ownerAccess()}={}){
  return async (request,env)=>{
    const url=new URL(request.url);
    if(url.origin!=='https://research.blockchain-d7e.workers.dev'||env.AM_RESEARCH_ENABLED!=='yes'||
      !await checkOwner(request.headers.get('Cf-Access-Jwt-Assertion'),env))return json(403,{error:'Owner access required'});
    if(request.method!=='GET')return json(405,{error:'Method not allowed'});
    if(url.pathname==='/api/account')return json(200,{
      signedIn:true,ownerAccess:true,plan:'owner',accountAvailable:false,privateResearch:true,walletRead:false
    });
    if(url.pathname==='/api/derivatives'){
      if(!operatorAuthorized(request.headers.get('Authorization'),env.AM_RESEARCH_TOKEN))
        return json(403,{error:'Private research unlock required'});
      try{
        if(!(await env.RESEARCH_LIMIT.limit({key:'aftermarket-owner'})).success)
          return json(429,{error:'Research limit reached'});
        if(url.search.length>512)return json(400,{error:'Invalid research query'});
        const response=await env.RESEARCH_DATA.fetch('http://research.internal/api/derivatives'+url.search);
        return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
      }catch{return json(503,{error:'Research unavailable'});}
    }
    if(!assets.has(url.pathname))return json(404,{error:'Not found'});
    try{
      const path=url.pathname==='/'?'/index.html':url.pathname==='/about'?'/about.html':url.pathname;
      const response=await env.ASSETS.fetch(new Request(new URL(path,url.origin)));
      if(response.status!==200)return json(404,{error:'Not found'});
      return new Response(response.body,{headers:{...headers,
        'Content-Type':response.headers.get('Content-Type')??'application/octet-stream'}});
    }catch{return json(503,{error:'Assets unavailable'});}
  };
}
export default {fetch:observedWorker()};

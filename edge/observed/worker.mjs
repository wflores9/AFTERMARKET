import {operatorAuthorized} from '../../src/research-auth.mjs';
import {ownerAccess} from './access-jwt.mjs';

const headers={
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer','Strict-Transport-Security':'max-age=31536000',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
const json=(status,body)=>Response.json(body,{status,headers});
// The upload transport may store generic MIME metadata. Serve only the known
// asset routes and assign their media types independently of that metadata.
const assets=new Map([
  ['/',['/index.html','text/html; charset=utf-8']],
  ['/about',['/about.html','text/html; charset=utf-8']],
  ['/brand-mark.svg',['/brand-mark.svg','image/svg+xml']],
  ['/brand-mark-reversed.svg',['/brand-mark-reversed.svg','image/svg+xml']],
  ['/favicon.svg',['/favicon.svg','image/svg+xml']],
  ['/workspace-preview.webp',['/workspace-preview.webp','image/webp']],
  ['/terminal.css',['/terminal.css','text/css; charset=utf-8']],
  ['/terminal.js',['/terminal.js','text/javascript; charset=utf-8']]
]);

export function observedWorker({checkOwner=ownerAccess()}={}){
  return async (request,env)=>{
    const url=new URL(request.url);
    if(url.origin!=='https://research.blockchain-d7e.workers.dev'||env.AM_RESEARCH_ENABLED!=='yes'||
      !await checkOwner(request.headers.get('Cf-Access-Jwt-Assertion'),env))return json(403,{error:'Owner access required'});
    if(request.method!=='GET')return json(405,{error:'Method not allowed'});
    if(url.pathname==='/api/account')return json(200,{
      signedIn:true,ownerAccess:true,plan:'owner',accountAvailable:false,privateResearch:true,walletRead:false,workspace:'derivatives-replay'
    });
    if(url.pathname==='/api/derivatives'||url.pathname==='/api/derivatives/history'){
      if(!operatorAuthorized(request.headers.get('Authorization'),env.AM_RESEARCH_TOKEN))
        return json(403,{error:'Private research unlock required'});
      try{
        if(!(await env.RESEARCH_LIMIT.limit({key:'aftermarket-owner'})).success)
          return json(429,{error:'Research limit reached'});
        if(url.search.length>512)return json(400,{error:'Invalid research query'});
        const response=await env.RESEARCH_DATA.fetch('http://research.internal'+url.pathname+url.search);
        return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
      }catch{return json(503,{error:'Research unavailable'});}
    }
    const asset=assets.get(url.pathname);
    if(!asset)return json(404,{error:'Not found'});
    const [path,contentType]=asset;
    try{
      const response=await env.ASSETS.fetch(new Request(new URL(path,url.origin)));
      if(response.status!==200)return json(404,{error:'Not found'});
      return new Response(response.body,{headers:{...headers,
        'Content-Type':contentType}});
    }catch{return json(503,{error:'Assets unavailable'});}
  };
}
export default {fetch:observedWorker()};

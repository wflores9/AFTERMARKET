import {ownerAccess} from './access-jwt.mjs';
import {buildCoverage} from './coverage.mjs';

const headers={
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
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

// Public distribution covers finalized on-chain observations only. The data Worker
// applies that boundary on the public internal origin. Owner-only reads stay under
// /api/admin, behind Cloudflare Access and verified again here.
const PUBLIC_ORIGIN='http://public.internal',PRIVATE_ORIGIN='http://research.internal';
const lifecycleRoutes=['/api/atlas','/api/autopsy','/api/studio','/api/intelligence'];
const client=request=>(request.headers.get('CF-Connecting-IP')??'unknown').slice(0,64);
async function admit(env,keys){
  for(const key of keys)if(!(await env.RESEARCH_LIMIT.limit({key})).success)return false;
  return true;
}

export function observedWorker({checkOwner=ownerAccess()}={}){
  return async (request,env)=>{
    const url=new URL(request.url);
    if(url.origin!=='https://research.blockchain-d7e.workers.dev'||env.AM_RESEARCH_ENABLED!=='yes')
      return json(403,{error:'Research unavailable'});
    if(request.method!=='GET')return json(405,{error:'Method not allowed'});
    const admin=url.pathname==='/api/admin'||url.pathname.startsWith('/api/admin/');
    if(admin&&!await checkOwner(request.headers.get('Cf-Access-Jwt-Assertion'),env))
      return json(403,{error:'Owner access required'});
    const route=admin?'/api'+url.pathname.slice('/api/admin'.length):url.pathname;
    const origin=admin?PRIVATE_ORIGIN:PUBLIC_ORIGIN;
    const limits=admin?['aftermarket-owner']:['public:'+client(request)];
    if(route==='/api/account')return json(200,admin?{
      signedIn:true,ownerAccess:true,researchAccess:'owner',plan:'owner',accountAvailable:false,privateResearch:true,walletRead:false,workspace:'derivatives-replay'
    }:{
      signedIn:false,ownerAccess:false,researchAccess:'public',plan:'public',accountAvailable:false,privateResearch:false,walletRead:false,workspace:'derivatives-replay',
      distribution:'public',publicSources:['velocity-onchain'],
      excluded:['jupiter-spot','jupiter-prediction','velocity-liquidation']
    });
    if(route==='/api/coverage'){
      try{
        // Coverage fans out to bounded history reads, so it also takes a shared public budget.
        if(!await admit(env,admin?limits:[...limits,'public-coverage']))return json(429,{error:'Research limit reached'});
        const report=await buildCoverage({access:admin?'owner-only':'public',origin,
          fetchInternal:path=>env.RESEARCH_DATA.fetch(path)});
        return json(200,report);
      }catch{return json(503,{state:'unavailable',error:'Evidence coverage unavailable'});}
    }
    if(lifecycleRoutes.includes(route))
      return json(503,{datasetMode:'unavailable',state:'no-observed-history',
        error:'No licensed observed pool dataset has been connected'});
    if(route==='/api/derivatives'||route==='/api/derivatives/history'){
      try{
        if(!await admit(env,limits))return json(429,{error:'Research limit reached'});
        if(url.search.length>512)return json(400,{error:'Invalid research query'});
        const response=await env.RESEARCH_DATA.fetch(origin+route+url.search);
        return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
      }catch{return json(503,{error:'Research unavailable'});}
    }
    if(admin)return json(404,{error:'Not found'});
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

// Deployment preparation only. No database, account, or provider credentials bound.
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(env?.AM_PREVIEW_AUTHORIZED!=='yes')return json(503,{error:'Preview disabled'});
  if(request.method!=='GET')return json(405,{error:'method not allowed'});
  if(url.pathname==='/api/account')return json(200,{signedIn:false,plan:'explorer',billingEnabled:false,commercialEnabled:false,features:{atlas:false,replay:false,export:false,api:false}});
  if(url.pathname.startsWith('/api/'))return json(503,{state:'no-dataset',error:'Production data service not authorized'});
  if(!['/','/terminal.css','/terminal.js'].includes(url.pathname))return json(404,{error:'not found'});
  if(!env.ASSETS)return json(503,{error:'Assets unavailable'});
  const r=await env.ASSETS.fetch(request);
  const out=new Headers(r.headers);for(const [k,v] of Object.entries(headers))out.set(k,v);
  return new Response(r.body,{status:r.status,headers:out});
}};

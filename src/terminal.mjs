import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {readHistories} from './atlas.mjs';
import {AccessStore,entitlement} from './access.mjs';
import {accountRoute,accountContext} from './account-http.mjs';
import {researchParams,researchResponse} from './research-api.mjs';
import {readResearch} from './postgres-research.mjs';
import {limiter} from './abuse.mjs';
const assets=new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/about',['about.html','text/html; charset=utf-8']],
  ['/brand-mark.svg',['brand-mark.svg','image/svg+xml']],
  ['/brand-mark-reversed.svg',['brand-mark-reversed.svg','image/svg+xml']],
  ['/favicon.svg',['favicon.svg','image/svg+xml']],
  ['/terminal.css',['terminal.css','text/css; charset=utf-8']],
  ['/terminal.js',['terminal.js','text/javascript; charset=utf-8']]
]);
export function terminalHandler({database='data/market.sqlite',clock=Date.now,accessStore=null,researchClient=null,historyAuthorized=false,demo=false,policy=Object.freeze({beta:true,commercialEnabled:false,exportRights:false})}={}){
  const allow=limiter({limit:60,clock}),allowSignIn=limiter({limit:8,clock});
  return async (req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
    function send(status,type,body,extra={}){res.writeHead(status,{...headers,'Content-Type':type,...extra});res.end(body);}
    const json=(status,body,extra)=>send(status,'application/json; charset=utf-8',JSON.stringify(body),extra);
    if(typeof req.url!=='string'||req.url.length>512||!req.url.startsWith('/')||req.url.startsWith('//'))return json(400,{error:'invalid path'});
    try{
      const url=new URL(req.url,'http://localhost');
      if(req.headers?.host&&req.headers.host!=='127.0.0.1:4173')return json(403,{error:'host rejected'});
      const key=req.socket?.remoteAddress??'local';
      if(url.pathname.startsWith('/api/')&&(!allow(key)||url.pathname==='/api/account/sign-in'&&!allowSignIn(key)))return json(429,{error:'request limit reached'},{'Retry-After':'60'});
      if(['/api/account','/api/account/sign-in','/api/account/sign-out'].includes(url.pathname))return await accountRoute(req,url,{store:accessStore,policy,clock,json});
      if(req.method!=='GET')return json(405,{error:'method not allowed'});
      if(url.pathname==='/api/historical-evidence'){
        if(demo||!historyAuthorized||!researchClient)return json(503,{state:'unavailable'});
        if(!entitlement(accountContext(accessStore,req,clock()),'replay',policy))return json(403,{error:'research unavailable for this plan'});
        const pool=url.searchParams.get('pool'),cutoff=Number(url.searchParams.get('cutoff'));
        if(!pool||!url.searchParams.has('cutoff')||!Number.isSafeInteger(cutoff)||cutoff<0||cutoff>clock())return json(400,{error:'invalid scope'});
        return json(200,await readResearch(researchClient,{pool,cutoff,knowledgeCutoff:cutoff}));
      }
      if(['/api/atlas','/api/autopsy','/api/studio','/api/intelligence'].includes(url.pathname)){
        let params;try{params=researchParams(url,{now:clock(),demo});}catch{return json(400,{error:'invalid research query'});}
        if((url.pathname!=='/api/atlas'||url.searchParams.has('asOf'))&&!entitlement(accountContext(accessStore,req,clock()),'replay',policy))return json(403,{error:'research unavailable for this plan'});
        if(!demo&&!existsSync(database))return json(503,{state:'no-dataset',error:'No authorized market database is available.'});
        return json(200,await researchResponse(url.pathname,params,{demo,load:opts=>readHistories(database,opts)}));
      }
      const asset=assets.get(url.pathname);
      if(asset)return send(200,asset[1],readFileSync(new URL('../terminal/'+asset[0],import.meta.url)));
      return json(404,{error:'not found'});
    }catch{return json(503,{state:'unavailable',error:'Research dataset unavailable or exceeds local reporting limits.'});}
  };
}
export function startTerminal(){
  process.umask(0o077);
  const demo=process.argv.includes('--demo');
  const accessStore=!demo&&existsSync('data/access.sqlite')?new AccessStore('data/access.sqlite'):null;
  const server=createServer(terminalHandler({accessStore,demo}));
  server.on('close',()=>accessStore?.close());
  server.requestTimeout=10000;server.headersTimeout=5000;
  server.listen(4173,'127.0.0.1',()=>console.log('AFTERMARKET research preview: http://127.0.0.1:4173'));
  return server;
}

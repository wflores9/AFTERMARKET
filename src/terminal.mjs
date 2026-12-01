import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {readAtlas,readHistories,ADDRESS} from './atlas.mjs';
import {AccessStore,entitlement} from './access.mjs';
import {accountRoute,accountContext} from './account-http.mjs';
import {autopsy,studio} from './research.mjs';
import {limiter} from './abuse.mjs';
const assets=new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/terminal.css',['terminal.css','text/css; charset=utf-8']],
  ['/terminal.js',['terminal.js','text/javascript; charset=utf-8']]
]);
export function terminalHandler({database='data/market.sqlite',clock=Date.now,accessStore=null,policy=Object.freeze({beta:true,commercialEnabled:false,exportRights:false})}={}){
  const allow=limiter({limit:60,clock}),allowSignIn=limiter({limit:8,clock});
  return async (req,res)=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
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
      if(url.pathname==='/api/atlas'){
        if([...url.searchParams.keys()].some(k=>!['asOf','mint'].includes(k))||url.searchParams.getAll('asOf').length>1||url.searchParams.getAll('mint').length>1)return json(400,{error:'invalid query'});
        const asOf=url.searchParams.get('asOf')??new Date(clock()).toISOString(),mint=url.searchParams.get('mint')||null;
        if(!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||Date.parse(asOf)>clock()||mint!==null&&!ADDRESS.test(mint))return json(400,{error:'invalid cutoff or mint'});
        if(url.searchParams.has('asOf')&&!entitlement(accountContext(accessStore,req,clock()),'replay',policy))return json(403,{error:'Historical replay is not included in this plan'});
        if(!existsSync(database))return json(503,{state:'no-dataset',error:'No authorized market database is available.'});
        return json(200,readAtlas(database,{asOf,mint}));
      }
      if(['/api/autopsy','/api/studio'].includes(url.pathname)){
        const permitted=url.pathname==='/api/autopsy'?['asOf','pool']:['asOf','days','venue','band','quoteMint'];
        if([...url.searchParams.keys()].some(k=>!permitted.includes(k)||url.searchParams.getAll(k).length!==1))return json(400,{error:'invalid query'});
        const asOf=url.searchParams.get('asOf')??new Date(clock()).toISOString();
        if(!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||Date.parse(asOf)>clock())return json(400,{error:'invalid cutoff'});
        if(!entitlement(accountContext(accessStore,req,clock()),'replay',policy))return json(403,{error:'research unavailable for this plan'});
        if(!existsSync(database))return json(503,{state:'no-dataset',error:'No authorized market database is available.'});
        const {histories}=readHistories(database,{asOf});
        if(url.pathname==='/api/autopsy'){
          const pool=url.searchParams.get('pool');if(!pool||!ADDRESS.test(pool))return json(400,{error:'invalid pool address'});
          return json(200,autopsy(histories.find(h=>h[0]?.pool===pool)??[],{asOf}));
        }
        return json(200,studio(histories,{asOf,horizonDays:Number(url.searchParams.get('days')??7),venue:url.searchParams.get('venue'),band:url.searchParams.get('band'),quoteMint:url.searchParams.get('quoteMint')}));
      }
      const asset=assets.get(url.pathname);
      if(asset)return send(200,asset[1],readFileSync(new URL('../terminal/'+asset[0],import.meta.url)));
      return json(404,{error:'not found'});
    }catch{return json(503,{state:'unavailable',error:'Research dataset unavailable or exceeds local reporting limits.'});}
  };
}
export function startTerminal(){
  process.umask(0o077);
  const accessStore=existsSync('data/access.sqlite')?new AccessStore('data/access.sqlite'):null;
  const server=createServer(terminalHandler({accessStore}));
  server.on('close',()=>accessStore?.close());
  server.requestTimeout=10000;server.headersTimeout=5000;
  server.listen(4173,'127.0.0.1',()=>console.log('AFTERMARKET research preview: http://127.0.0.1:4173'));
  return server;
}

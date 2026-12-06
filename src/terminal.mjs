import {readWalletHoldings} from './solana-dedicated.mjs';
import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {AccessStore,entitlement} from './access.mjs';
import {accountRoute,accountContext} from './account-http.mjs';
import {researchParams,researchResponse} from './research-api.mjs';
import {researchEvidenceByProduct} from './research-history.mjs';
import {openPostgres,loadPostgresResearch} from './postgres-runtime.mjs';
import {retention,assertCurrentPolicy,researchDeadline} from './retention.mjs';
import {loadSqliteResearch} from './sqlite-research.mjs';
import {operatorAuthorized} from './research-auth.mjs';
import {limiter} from './abuse.mjs';
const assets=new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/about',['about.html','text/html; charset=utf-8']],
  ['/brand-mark.svg',['brand-mark.svg','image/svg+xml']],
  ['/brand-mark-reversed.svg',['brand-mark-reversed.svg','image/svg+xml']],
  ['/favicon.svg',['favicon.svg','image/svg+xml']],
  ['/workspace-preview.webp',['workspace-preview.webp','image/webp']],
  ['/terminal.css',['terminal.css','text/css; charset=utf-8']],
  ['/terminal.js',['terminal.js','text/javascript; charset=utf-8']]
]);
export function terminalHandler({database='data/market.sqlite',clock=Date.now,originHost='127.0.0.1:4173',accessStore=null,env={},postgres=null,demo=false,walletFetch=fetch,policy=Object.freeze({beta:true,commercialEnabled:false,exportRights:false})}={}){
  const declaredOrigin=env.AM_TERMINAL_HTTPS_ORIGIN;
  const secure=declaredOrigin!==undefined;
  if(secure&&!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(declaredOrigin))
    throw Error('Invalid terminal HTTPS origin');
  if(secure&&new URL(declaredOrigin).origin!==declaredOrigin)throw Error('Noncanonical terminal HTTPS origin');
  const origin=secure?declaredOrigin:'http://'+originHost;
  const allow=limiter({limit:60,clock}),allowSignIn=limiter({limit:8,clock});
  const allowWallet=limiter({limit:2,clock});
  return async (req,res)=>{
    const headers={'Cache-Control':'no-store',...(secure?{'Strict-Transport-Security':'max-age=31536000'}:{}),'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
    function send(status,type,body,extra={}){res.writeHead(status,{...headers,'Content-Type':type,...extra});res.end(body);}
    const json=(status,body,extra)=>send(status,'application/json; charset=utf-8',JSON.stringify(body),extra);
    if(typeof req.url!=='string'||req.url.length>512||!req.url.startsWith('/')||req.url.startsWith('//'))return json(400,{error:'invalid path'});
    try{
      const url=new URL(req.url,'http://localhost');
      if(req.headers?.host!==originHost&&(secure||req.headers?.host))return json(403,{error:'host rejected'});
      const key=req.socket?.remoteAddress??'local';
      if(url.pathname.startsWith('/api/')&&(!allow(key)||url.pathname==='/api/account/sign-in'&&!allowSignIn(key)))return json(429,{error:'request limit reached'},{'Retry-After':'60'});
      const privateResearch=!demo&&env.AM_PRIVATE_RESEARCH_AUTHORIZED==='yes'&&env.AM_OBSERVED_DATA_AUTHORIZED==='yes';
      const walletRead=privateResearch&&env.AM_COMPETITION==='solana-competition'&&env.AM_WALLET_READ_AUTHORIZED==='yes';
      if(url.pathname==='/api/wallet-holdings'){
        if(!walletRead)return json(404,{state:'unavailable'});
        if(req.method!=='POST')return json(405,{error:'method not allowed'});
        if(url.search||req.headers.origin!==origin||req.headers['content-type']!=='application/json'||
           !operatorAuthorized(req.headers.authorization,env.AM_RESEARCH_TOKEN))return json(403,{state:'unavailable'});
        if(!allowWallet('private-wallet-rpc'))return json(429,{state:'unavailable'},{'Retry-After':'60'});
        const rights=retention(env,'research',clock());
        let size=0;
        const chunks=[];
        for await(const part of req){
          size+=part.length;
          if(size>256)return json(400,{state:'unavailable'});
          chunks.push(part);
        }
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(!body||Object.keys(body).length!==1||typeof body.address!=='string')return json(400,{state:'unavailable'});
        const holdings=await readWalletHoldings({address:body.address,env,clock,fetchImpl:walletFetch});
        const current=assertCurrentPolicy(env,'research',rights,clock);
        return json(holdings.state==='rpc-agreement'?200:503,holdings,
          {'Research-Valid-Until':new Date(Math.min(current.expiresAt,clock()+60000)).toISOString()});
      }
      if(['/api/account','/api/account/sign-in','/api/account/sign-out'].includes(url.pathname))return await accountRoute(req,url,{store:accessStore,policy,clock,json,privateResearch,walletRead,origin,originHost,secure});
      if(req.method!=='GET')return json(405,{error:'method not allowed'});
      const allowed=()=>operatorAuthorized(req.headers?.authorization,env.AM_RESEARCH_TOKEN)||!!accountContext(accessStore,req,clock(),secure);
      let deadline;
      const load=async opts=>{
        const rights=retention(env,'research',clock());
        if(env.AM_PRIVATE_RESEARCH_AUTHORIZED!=='yes'||env.AM_OBSERVED_DATA_AUTHORIZED!=='yes')throw Error('Research unauthorized');
        const result=postgres?await loadPostgresResearch(await postgres(),opts,rights):loadSqliteResearch(database,opts,rights);
        assertCurrentPolicy(env,'research',rights,clock);
        deadline=researchDeadline(result,rights);
        if(clock()>=deadline)throw Error('Research data expired');
        return result;
      };
      if(url.pathname==='/api/historical-evidence'){
        if(!privateResearch)return json(503,{state:'unavailable'});
        if(!allowed())return json(403,{error:'Private research access required'});
        if(!entitlement(accountContext(accessStore,req,clock(),secure),'replay',policy))return json(403,{error:'research unavailable for this plan'});
        const pool=url.searchParams.get('pool'),rawCutoff=url.searchParams.get('cutoff'),cutoff=Number(rawCutoff);
        if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool??'')||[...url.searchParams].length!==2||!/^\d{1,13}$/.test(rawCutoff??'')||!Number.isSafeInteger(cutoff)||cutoff<0||cutoff>clock())return json(400,{error:'invalid scope'});
        const {historical}=await load({pool,asOf:new Date(cutoff).toISOString(),includeEvidence:true});
        return json(200,researchEvidenceByProduct(historical),{'Research-Valid-Until':new Date(deadline).toISOString()});
      }
      if(['/api/atlas','/api/autopsy','/api/studio','/api/intelligence','/api/derivatives'].includes(url.pathname)){
        let params;try{params=researchParams(url,{now:clock(),demo});}catch{return json(400,{error:'invalid research query'});}
        if((!demo||url.pathname!=='/api/atlas'||url.searchParams.has('asOf'))&&!entitlement(accountContext(accessStore,req,clock(),secure),'replay',policy))return json(403,{error:'research unavailable for this plan'});
        if(!demo&&(!privateResearch||!postgres&&!existsSync(database)))return json(503,{state:'no-dataset',error:'No authorized market database is available.'});
        if(!demo&&url.pathname==='/api/derivatives'&&(env.AM_COMPETITION!=='solana-competition'||env.AM_DERIVATIVES_RESEARCH_AUTHORIZED!=='yes'))return json(503,{state:'unavailable'});
        if(!demo&&!allowed())return json(403,{error:'Private research access required'});
        const response=await researchResponse(url.pathname,params,{demo,load});
        if(!demo){
          if(clock()>=deadline)throw Error('Research data expired');
          response.validUntil=new Date(deadline).toISOString();
        }
        return json(200,response);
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
  const env=process.env;
  let pool;
  const postgres=env.AM_POSTGRES_READ_URL?()=>pool??=(openPostgres(env.AM_POSTGRES_READ_URL).catch(error=>{
    pool=undefined;
    throw error;
  })):null;
  const server=createServer(terminalHandler({accessStore,demo,env,postgres}));
  server.on('close',()=>{
    accessStore?.close();
    if(pool)void pool.then(p=>p.end()).catch(()=>{});
  });
  for(const signal of ['SIGINT','SIGTERM']){
    const shutdown=()=>server.close();
    process.once(signal,shutdown);
    server.once('close',()=>process.removeListener(signal,shutdown));
  }
  server.requestTimeout=10000;server.headersTimeout=5000;
  server.listen(4173,'127.0.0.1',()=>console.log('AFTERMARKET research preview: http://127.0.0.1:4173'));
  return server;
}

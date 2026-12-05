import {cookieToken,sessionCookie,entitlement} from './access.mjs';
const ORIGIN='http://127.0.0.1:4173';
export function accountContext(store,req,now,secure=false){
  return store?.resolve(cookieToken(req.headers?.cookie,secure),now)??null;
}
export function accountView(account,policy){
  return {signedIn:!!account,plan:account?.plan??'explorer',billingEnabled:false,commercialEnabled:policy.commercialEnabled===true,features:{atlas:entitlement(account,'atlas',policy),replay:entitlement(account,'replay',policy),export:entitlement(account,'export',policy),api:false}};
}
async function readBody(req){
  if(req.headers?.['content-type']!=='application/json')throw Error('content type');
  let bytes=0;const chunks=[];
  for await(const part of req){bytes+=part.length;if(bytes>1024)throw Error('body limit');chunks.push(part);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function accountRoute(req,url,{store,policy,clock,json,privateResearch=false,walletRead=false,origin=ORIGIN,originHost='127.0.0.1:4173',secure=false}){
  if(url.search)return json(400,{error:'invalid query'});
  if(url.pathname==='/api/account'){
    if(req.method!=='GET')return json(405,{error:'method not allowed'});
    return json(200,{...accountView(accountContext(store,req,clock(),secure),policy),privateResearch,...(walletRead?{walletRead:true}:{})});
  }
  if(req.method!=='POST')return json(405,{error:'method not allowed'});
  if(req.headers?.origin!==origin||req.headers?.host!==originHost)return json(403,{error:'origin rejected'});
  if(!store)return json(503,{error:'Local accounts not enabled'});
  if(url.pathname==='/api/account/sign-out'){
    store.revoke(cookieToken(req.headers?.cookie,secure),clock());
    return json(200,{signedIn:false},{'Set-Cookie':sessionCookie(null,secure)});
  }
  try{
    const body=await readBody(req);
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||typeof body.invitation!=='string')return json(400,{error:'invalid invitation request'});
    const session=store.redeem(body.invitation,clock());
    if(!session)return json(401,{error:'Invitation unavailable or expired'});
    // Rotate the browser's previous session on successful redemption.
    store.revoke(cookieToken(req.headers?.cookie,secure),clock());
    return json(200,accountView(store.resolve(session,clock()),policy),{'Set-Cookie':sessionCookie(session,secure)});
  }catch{return json(400,{error:'Unable to accept invitation'});}
}

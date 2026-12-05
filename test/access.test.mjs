import test from 'node:test';
import assert from 'node:assert/strict';
import {AccessStore,entitlement,cookieToken,sessionCookie} from '../src/access.mjs';
import {accountView,accountRoute} from '../src/account-http.mjs';
import {terminalHandler} from '../src/terminal.mjs';
const now=Date.parse('2026-12-01T00:00:00Z'),day=86400000;
function using(fn){const s=new AccessStore(':memory:');try{return fn(s);}finally{s.close();}}
test('beta preserves atlas and replay without an account',()=>{assert.equal(entitlement(null,'atlas'),true);assert.equal(entitlement(null,'replay'),true);assert.equal(entitlement(null,'export'),false);});
test('unknown feature and disabled commercial flag fail closed',()=>{const a={plan:'enterprise',active:1};assert.equal(entitlement(a,'unknown',{commercialEnabled:true}),false);assert.equal(entitlement(a,'export',{exportRights:true}),false);});
test('export requires rights and professional or enterprise plan',()=>{const policy={commercialEnabled:true,exportRights:true};assert.equal(entitlement({plan:'analyst',active:1},'export',policy),false);assert.equal(entitlement({plan:'professional',active:1},'export',policy),true);assert.equal(entitlement({plan:'professional',active:1},'export',{commercialEnabled:true}),false);});
test('unimplemented API never grants access',()=>assert.equal(entitlement({plan:'enterprise',active:1},'api',{commercialEnabled:true,exportRights:true}),false));
test('invitation is single use and secrets are hashed at rest',()=>using(s=>{const id=s.create('analyst',now),i=s.invite(id,now),token=s.redeem(i,now);assert.ok(token);assert.equal(s.redeem(i,now),null);assert.equal(s.resolve(token,now).id,id);assert.notEqual(s.db.prepare('SELECT digest FROM invites').get().digest,i);assert.notEqual(s.db.prepare('SELECT digest FROM sessions').get().digest,token);}));
test('expired and superseded invitations rejected',()=>using(s=>{const id=s.create('explorer',now),old=s.invite(id,now),fresh=s.invite(id,now+1);assert.equal(s.redeem(old,now+2),null);assert.equal(s.redeem(fresh,now+16*60000),null);}));
test('session expires and logout revokes',()=>using(s=>{const id=s.create('explorer',now),t=s.redeem(s.invite(id,now),now);assert.equal(s.resolve(t,now+day),null);assert.equal(s.revoke(t,now+1),true);assert.equal(s.resolve(t,now+2),null);}));
test('plan changes apply to existing sessions and disable revokes',()=>using(s=>{const id=s.create('explorer',now),t=s.redeem(s.invite(id,now),now);s.setPlan(id,'professional',now+1);assert.equal(s.resolve(t,now+2).plan,'professional');s.disable(id,now+3);assert.equal(s.resolve(t,now+4),null);assert.throws(()=>s.invite(id,now+5));}));
test('malformed and duplicate cookies rejected',()=>{const token='a'.repeat(43);assert.equal(cookieToken('am_session='+token),token);assert.equal(cookieToken('am_session='+token+'; am_session='+token),null);assert.equal(cookieToken('am_session=invalid'),null);assert.match(sessionCookie(token),/HttpOnly; SameSite=Strict/);assert.match(sessionCookie(null),/Max-Age=0/);});
test('account view exposes no account ID or secret and never enables billing',()=>{const view=accountView({id:'private',plan:'enterprise',active:1},{commercialEnabled:true,exportRights:true});assert.equal(view.billingEnabled,false);assert.equal(view.features.export,true);assert.equal(Object.hasOwn(view,'id'),false);});
test('cross-origin invitation exchange rejected before credential processing',async()=>{let code;await accountRoute({method:'POST',headers:{origin:'https://evil.example',host:'127.0.0.1:4173'}},new URL('http://127.0.0.1:4173/api/account/sign-in'),{store:null,policy:{},clock:()=>now,json(s){code=s;}});assert.equal(code,403);});

test('protected sessions use host-only secure cookies without accepting preview cookies',()=>{
  const token='a'.repeat(43);
  const protectedCookie=sessionCookie(token,true);
  assert.match(protectedCookie,/^__Host-am_session=.*; Path=\/; HttpOnly; SameSite=Strict; Max-Age=86400; Secure$/);
  assert.equal(cookieToken(protectedCookie,true),token);
  assert.equal(cookieToken(sessionCookie(token),true),null);
  assert.equal(cookieToken('__Host-am_session='+token+'; __Host-am_session='+token,true),null);
  assert.match(sessionCookie(null,true),/Max-Age=0; Secure$/);
});

test('protected terminal requires exact HTTPS Origin and configured upstream Host',async()=>{
  const env={AM_TERMINAL_HTTPS_ORIGIN:'https://owner.example',AM_COMPETITION:'solana-competition',
    AM_PRIVATE_RESEARCH_AUTHORIZED:'yes',AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_WALLET_READ_AUTHORIZED:'yes',
    AM_RESEARCH_TOKEN:'a'.repeat(43)};
  assert.throws(()=>terminalHandler({env:{...env,AM_TERMINAL_HTTPS_ORIGIN:'https://owner.example/path'}}),/origin/);
  const handler=terminalHandler({env,walletFetch:()=>assert.fail('Rejected requests must not reach the provider')});
  async function request(url,host,origin){
    let received;
    await handler({url,method:'POST',headers:{host,origin,'content-type':'application/json',
      'x-forwarded-host':'owner.example','x-forwarded-proto':'https'}},{
      writeHead(status,headers){received={status,headers};},end(){}
    });
    return received;
  }
  for(const path of ['/api/account/sign-in','/api/wallet-holdings']){
    for(const origin of ['http://127.0.0.1:4173','https://owner.example.evil',undefined]){
      const result=await request(path,'127.0.0.1:4173',origin);
      assert.equal(result.status,403);
      assert.equal(result.headers['Strict-Transport-Security'],'max-age=31536000');
    }
    assert.equal((await request(path,'owner.example','https://owner.example')).status,403);
  }
  assert.equal((await request('/api/account/sign-in','127.0.0.1:4173','https://owner.example')).status,503);
  assert.equal((await request('/api/wallet-holdings','127.0.0.1:4173','https://owner.example')).status,403);
});

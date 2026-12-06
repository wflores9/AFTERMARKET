import {retention} from './retention.mjs';
import {collect} from './collector.mjs';
import {verifyPoolAccounts} from './solana-verify.mjs';
export const EXPIRY=Date.parse('2027-01-01T00:00:00Z');
export function policy(env,now=Date.now()){
 if(!Number.isFinite(now)||now>=EXPIRY||env.AM_HACKATHON_DATA_AUTHORIZED!=='yes'||env.AM_DATA_TERMS_REVIEWED!=='yes'||env.CG_API_PLAN!=='pro'||!env.CG_API_KEY)throw Error('Hackathon access not authorized');
 if(retention(env,'collect',now).scope!=='coingecko-hackathon')throw Error('Collection scope mismatch');
 const dailyLimit=Number(env.AM_DAILY_REQUESTS),minIntervalMs=Number(env.AM_MIN_INTERVAL_MS);
 if(!Number.isSafeInteger(dailyLimit)||dailyLimit<1||dailyLimit>200||!Number.isSafeInteger(minIntervalMs)||minIntervalMs<3000||minIntervalMs>60000)throw Error('Explicit conservative request budget required');
 const monthlyLimit=Number(env.AM_CG_MONTHLY_CREDITS??500000);
 if(!Number.isSafeInteger(monthlyLimit)||monthlyLimit<1||monthlyLimit>500000)throw Error('Invalid Analyst monthly credit budget');
 return {dailyLimit,minIntervalMs,monthlyLimit};
}
export async function collectHackathon({env,store,clock=Date.now,fetchImpl=fetch,sleep}){
 const limits=policy(env,clock());
 const governedStore={
  due: (...args)=>store.due(...args),
  reserve: (...args)=>{policy(env,clock());return store.reserve(...args);},
  complete: (...args)=>{policy(env,clock());return store.complete(...args);},
  fail: (...args)=>store.fail(...args)
 };
 return collect({store:governedStore,apiKey:env.CG_API_KEY,plan:'pro',...limits,clock,sleep,fetchImpl:async(url,options)=>{
 policy(env,clock());
 if(new URL(url).origin!=='https://pro-api.coingecko.com')throw Error('Unexpected provider');
 return fetchImpl(url,options);
 }});
}
export function compareAccountEvidence(a,b){
 const fields=['network','commitment','pool','baseMint','quoteMint','expectedProgram','poolAccount'];
 const comparable=fields.every(k=>a?.[k]!=null&&a[k]===b?.[k])&&a.commitment==='finalized'&&a.poolAccount==='expected-owner-observed'&&['base','quote'].every(k=>a[k]?.state==='mint-account-observed'&&b[k]?.state===a[k].state&&a[k].program===b[k].program&&a[k].decimals===b[k].decimals&&a[k].supply===b[k].supply);
 return {accountAgreement:comparable?'consistent':'unverified',poolMintBinding:'unverified',slots:[a?.slot??null,b?.slot??null],scope:'Account evidence comparison only; independent endpoint provenance and protocol decoding required.'};
}
export {verifyPoolAccounts};

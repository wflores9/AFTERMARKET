import {verifyPoolAccounts} from './solana-verify.mjs';
import {compareAccountEvidence} from './hackathon-live.mjs';
const PRIMARY='https://api.mainnet-beta.solana.com';
export async function corroborate({secondary,authorized=false,fetchImpl=fetch,maxSlotGap=150,...accounts}){
 if(authorized!==true||!Number.isSafeInteger(maxSlotGap)||maxSlotGap<0||maxSlotGap>150)throw Error('Unauthorized or invalid policy');
 const u=new URL(secondary);
 // Fixed secondary public endpoint; no arbitrary operator-supplied destinations.
 if(u.href!=='https://solana-rpc.publicnode.com/')throw Error('Secondary endpoint not allowed');
 const run=async(endpoint)=>verifyPoolAccounts({...accounts,authorized:true,fetchImpl:(url,opts)=>{
 if(url!==PRIMARY)throw Error('Unexpected RPC destination');
 return fetchImpl(endpoint,{...opts,redirect:'error'});
 }});
 return compareProviders([
   {endpoint:PRIMARY,run:()=>run(PRIMARY)},{endpoint:u.origin,run:()=>run(u.href)}
 ],maxSlotGap);
}

async function compareProviders(providers,maxSlotGap){
 const results=await Promise.allSettled(providers.map(provider=>provider.run()));
 const evidence=results.map((r,i)=>({endpoint:providers[i].endpoint,status:r.status,evidence:r.status==='fulfilled'?r.value:null}));
 const [a,b]=evidence.map(x=>x.evidence);
 const comparison=compareAccountEvidence(a,b);
 const slotGap=a&&b?Math.abs(a.slot-b.slot):null;
 const reason=!a||!b?'missing-provider-evidence':slotGap>maxSlotGap?'slot-divergence':comparison.accountAgreement!=='consistent'?'account-disagreement':null;
 const consistent=reason===null;
 return {evidence,slotGap,reason,accountAgreement:consistent?'consistent':'unverified',poolMintBinding:'unverified',providerIndependence:'not-qualified',scope:'Distinct RPC destinations; operational independence and protocol decoding require qualification.'};
}


const regions=new Set(['va','ny','la','slc','ams','fra','lon','jp','sg']);
const credential=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{16,160}$/.test(value);
export async function corroborateDedicated({accounts,env={},fetchImpl=fetch,maxSlotGap=150}){
 if(env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes'||env.AM_SOLANA_RPC_NETWORK!=='solana-mainnet-beta'||
    env.AM_DEDICATED_RPC_AUTHORIZED!=='yes'||!regions.has(env.AM_ORBITFLARE_REGION)||
    !credential(env.AM_HELIUS_RPC_KEY)||!credential(env.AM_ORBITFLARE_LICENSE_KEY)||
    !Number.isSafeInteger(maxSlotGap)||maxSlotGap<0||maxSlotGap>150)throw Error('Dedicated RPC qualification is unauthorized');

 const helius=new URL('https://mainnet.helius-rpc.com/');
 helius.searchParams.set('api-key',env.AM_HELIUS_RPC_KEY);
 const orbit=new URL('https://'+env.AM_ORBITFLARE_REGION+'.rpc.orbitflare.com/');
 const configured=[
   {url:helius,headers:{}},
   {url:orbit,headers:{'x-api-key':env.AM_ORBITFLARE_LICENSE_KEY}}
 ];
 return compareProviders(configured.map(({url,headers})=>({
   endpoint:url.origin,
   run:()=>verifyPoolAccounts({...accounts,authorized:true,fetchImpl:(_url,opts)=>
     fetchImpl(url.href,{...opts,headers:{...opts.headers,...headers},redirect:'error',referrerPolicy:'no-referrer'})})
 })),maxSlotGap);
}

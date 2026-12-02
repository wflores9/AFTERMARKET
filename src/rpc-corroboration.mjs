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
 const results=await Promise.allSettled([run(PRIMARY),run(u.href)]);
 const evidence=results.map((r,i)=>({endpoint:i?u.origin:PRIMARY,status:r.status,evidence:r.status==='fulfilled'?r.value:null}));
 const [a,b]=evidence.map(x=>x.evidence);
 const comparison=compareAccountEvidence(a,b);
 const slotGap=a&&b?Math.abs(a.slot-b.slot):null;
 const reason=!a||!b?'missing-provider-evidence':slotGap>maxSlotGap?'slot-divergence':comparison.accountAgreement!=='consistent'?'account-disagreement':null;
 const consistent=reason===null;
 return {evidence,slotGap,reason,accountAgreement:consistent?'consistent':'unverified',poolMintBinding:'unverified',providerIndependence:'not-qualified',scope:'Distinct RPC destinations; operational independence and protocol decoding require qualification.'};
}

import {qualifyDedicatedMainnet} from './solana-dedicated.mjs';
import {corroborateFinalizedTransaction} from './solana-finality.mjs';
import {collectJupiterSpot} from './jupiter-spot.mjs';
import {quoteLadder} from './liquidity.mjs';
import {verifyPoolAccounts} from './solana-verify.mjs';
import {corroborate,corroborateDedicated} from './rpc-corroboration.mjs';
import {recordCorroboration} from './rpc-store.mjs';
try{
  if(process.env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes')throw Error('not authorized');
  const [kind,a,b,c,...rest]=process.argv.slice(2);
  let result;
  if(kind==='quote')result=await quoteLadder({inputMint:a,outputMint:b,amounts:[c,...rest],apiKey:process.env.JUP_API_KEY,authorized:true});
  else if(kind==='verify'&&process.env.AM_SOLANA_RPC_NETWORK==='solana-mainnet-beta'&&rest.length===1)result=await verifyPoolAccounts({pool:a,baseMint:b,quoteMint:c,expectedProgram:rest[0],authorized:true});
  else if(kind==='corroborate-dedicated'&&rest.length===1){
    result=await corroborateDedicated({accounts:{pool:a,baseMint:b,quoteMint:c,expectedProgram:rest[0]},env:process.env});
    if(result.accountAgreement!=='consistent')process.exitCode=1;
  }
  else if(kind==='corroborate-record'&&rest.length===1)result=await recordCorroboration({pool:a,baseMint:b,quoteMint:c,expectedProgram:rest[0]});
  else if(kind==='corroborate'&&process.env.AM_SOLANA_RPC_NETWORK==='solana-mainnet-beta'&&rest.length===1)result=await corroborate({pool:a,baseMint:b,quoteMint:c,expectedProgram:rest[0],secondary:'https://solana-rpc.publicnode.com/',authorized:true});
  else if(kind==='qualify-mainnet'&&a&&b&&c===undefined){
    result=await qualifyDedicatedMainnet({account:a,signature:b,env:process.env});
    if(result.state!=='rpc-agreement')process.exitCode=1;
  }
  else if(kind==='finality'&&b===undefined)result=await corroborateFinalizedTransaction({signature:a,env:process.env});
  else if(kind==='spot-evidence'&&b===undefined)result=await collectJupiterSpot({mint:a,env:process.env});
  else throw Error('invalid command');
  console.log(JSON.stringify(result,null,2));
}catch{console.error('Research request stopped: configuration, authorization or provider failure');process.exitCode=1;}

import {quoteLadder} from './liquidity.mjs';
import {verifyPoolAccounts} from './solana-verify.mjs';
try{
  if(process.env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes')throw Error('not authorized');
  const [kind,a,b,c,...rest]=process.argv.slice(2);
  let result;
  if(kind==='quote')result=await quoteLadder({inputMint:a,outputMint:b,amounts:[c,...rest],apiKey:process.env.JUP_API_KEY,authorized:true});
  else if(kind==='verify'&&rest.length===1)result=await verifyPoolAccounts({pool:a,baseMint:b,quoteMint:c,expectedProgram:rest[0],authorized:true});
  else throw Error('invalid command');
  console.log(JSON.stringify(result,null,2));
}catch{console.error('Research request stopped: configuration, authorization or provider failure');process.exitCode=1;}

import {boundedJSON,publicKey} from './provider.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
function mint(a){
  const info=a?.data?.parsed?.info;
  return a?.executable===false&&[TOKEN,TOKEN22].includes(a.owner)&&a.data?.program===(a.owner===TOKEN?'spl-token':'spl-token-2022')&&a.data?.parsed?.type==='mint'&&info?.isInitialized===true&&Number.isInteger(info.decimals)&&info.decimals>=0&&info.decimals<=255&&typeof info.supply==='string'&&/^\d{1,20}$/.test(info.supply)&&BigInt(info.supply)<=18446744073709551615n?{state:'mint-account-observed',program:a.owner,decimals:info.decimals,supply:info.supply}:{state:'unverified'};
}
export async function verifyPoolAccounts({pool,baseMint,quoteMint,expectedProgram,authorized=false,fetchImpl=fetch}){
  if(authorized!==true||![pool,baseMint,quoteMint,expectedProgram].every(publicKey)||new Set([pool,baseMint,quoteMint]).size!==3)throw Error('invalid or unauthorized account verification');
  const r=await fetchImpl('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getMultipleAccounts',params:[[pool,baseMint,quoteMint],{encoding:'jsonParsed',commitment:'finalized'}]}),redirect:'error',signal:AbortSignal.timeout(10000)});
  const body=await boundedJSON(r);
  const slot=body?.result?.context?.slot,values=body?.result?.value;
  if(body.id!==1||body.jsonrpc!=='2.0'||body.error||!Number.isSafeInteger(slot)||slot<1||!Array.isArray(values)||values.length!==3)throw Error('invalid RPC response');
  const [p,b,q]=values;
  if(!p||!b||!q||![p,b,q].every(account=>publicKey(account.owner)&&typeof account.executable==='boolean'))throw Error('Missing or malformed account evidence');
  const base=mint(b),quote=mint(q);
  if(base.state!=='mint-account-observed'||quote.state!=='mint-account-observed')throw Error('Malformed mint evidence');
  return {network:'solana-mainnet-beta',commitment:'finalized',slot,pool,baseMint,quoteMint,expectedProgram,poolAccount:p?.executable===false&&p.owner===expectedProgram?'expected-owner-observed':'unverified',base,quote,poolMintBinding:'unverified',scope:'RPC account and owner evidence only; expected program supplied by operator. Protocol-specific pool decoding and independent RPC corroboration required.'};
}

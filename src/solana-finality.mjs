import {createHash} from 'node:crypto';
import {boundedJSON} from './provider.mjs';

const endpoints=['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com/'];
const signaturePattern=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

export async function corroborateFinalizedTransaction({signature,env={},fetchImpl=fetch}){
  if(env.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes'||env.AM_SOLANA_RPC_NETWORK!=='solana-mainnet-beta'||
     env.AM_FINALITY_EVIDENCE_AUTHORIZED!=='yes'||typeof signature!=='string'||!signaturePattern.test(signature))
    throw Error('Transaction corroboration unauthorized or invalid');

  const observations=await Promise.allSettled(endpoints.map(async endpoint=>{
    const response=await fetchImpl(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransaction',
        params:[signature,{commitment:'finalized',encoding:'base64',maxSupportedTransactionVersion:0}]})});
    if(response.redirected||response.url&&response.url.replace(/\/$/,'')!==endpoint.replace(/\/$/,''))throw Error('Unexpected RPC origin');
    const body=await boundedJSON(response,256*1024);
    if(body?.jsonrpc!=='2.0'||body.id!==1||body.error)throw Error('Invalid finality response');
    if(body.result===null)return null;
    const {slot,blockTime,transaction,meta}=body.result??{};
    if(!Number.isSafeInteger(slot)||slot<1||!Number.isSafeInteger(blockTime)||blockTime<1||
       !Array.isArray(transaction)||transaction.length!==2||transaction[1]!=='base64'||
       typeof transaction[0]!=='string'||transaction[0].length>2048||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(transaction[0])||meta?.err!==null)throw Error('Invalid transaction evidence');
    const bytes=Buffer.from(transaction[0],'base64');
    // Shortvec signature count is one byte for a valid packet of this size.
    if(bytes.length>1232||bytes[0]<1||bytes[0]>19||bytes.length<=1+64*bytes[0]||
       bytes.toString('base64')!==transaction[0]||encodeSignature(bytes.subarray(1,65))!==signature)
      throw Error('Transaction signature does not match');
    return {slot,blockTime,sha256:createHash('sha256').update(bytes).digest('hex')};
  }));
  const evidence=observations.map((result,index)=>({
    endpoint:new URL(endpoints[index]).origin,
    status:result.status==='rejected'?'failed':result.value?'observed':'missing',
    receipt:result.status==='fulfilled'?result.value:null
  }));
  const [a,b]=evidence.map(row=>row.receipt);
  const both=a&&b;
  const agreement=!!(both&&a.slot===b.slot&&a.blockTime===b.blockTime&&a.sha256===b.sha256);
  return {signature,evidence,finality:agreement?'rpc-agreement':'unverified',
    reason:agreement?null:both?'provider-disagreement':'missing-or-invalid-receipt',
    providerIndependence:'not-qualified',liquidation:'unverified',settlement:'unverified'};
}

function encodeSignature(bytes){
  const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let zeros=0;
  while(zeros<bytes.length&&bytes[zeros]===0)zeros++;
  let value=BigInt('0x'+bytes.toString('hex')), encoded='';
  while(value>0n){
    encoded=alphabet[Number(value%58n)]+encoded;
    value/=58n;
  }
  return '1'.repeat(zeros)+encoded;
}

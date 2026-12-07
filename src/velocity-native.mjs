import {createHash} from 'node:crypto';
import {atomic,DERIVATIVES_SCOPE,evidence} from './derivatives.mjs';
import {boundedJSON,retryDelay} from './provider.mjs';

const program='vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P';
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
// Mainnet program + perp_market + u16 LE index, verified against SDK 0.27.0.
// Layout offsets follow that SDK's 1,560-byte PerpMarket IDL.
const markets=new Map([
  ['0',['SOL','FDejXbUrSy6zayBCL5xuk2SXLHZgr8ppfFTLcHbyJorY','d3414074a6c58d2f7debc5720cccf24c7cff5a4156a24cdaebd91a33b5608199']],
  ['1',['BTC','7s5WRWA3GahueLNfNb8bbVnHnxCssK5YjGCR3wP6Aa1t','65fa422769d6234252fb43526cfd1f13dbaba528ea2dfd90f20242e19b0252cf']],
  ['2',['ETH','Bx7JoyYAmBLDPnEdQsPUEhs2dDu4Ga5PoW5BhhhAcChg','a2b2f1f7be459034ad5e2cdba5cfb508bafbd3246ae529d627d759a17f8377cb']]
]);
const discriminator='0adf0c2c6bf537f7';
const positiveInteger=value=>Number.isSafeInteger(value)&&value>0;
const signed128=(raw,offset)=>(raw.readBigInt64LE(offset+8)<<64n)+raw.readBigUInt64LE(offset);

export function decodeVelocityMarket({market,result,blockTime,receivedAt,progress=()=>{}}){
  progress('account-decoding');
  const mapping=markets.get(market),slot=result?.context?.slot,value=result?.value;
  if(!mapping||!positiveInteger(slot)||!positiveInteger(blockTime)||!positiveInteger(receivedAt)||
     blockTime*1000>receivedAt||receivedAt-blockTime*1000>120000||
     value?.owner!==program||value.executable!==false||value.space!==1560||
     !Array.isArray(value.data)||value.data.length!==2||value.data[1]!=='base64'||
     typeof value.data[0]!=='string'||value.data[0].length!==2080)throw Error('Invalid Velocity finalized account');
  const [asset,address,embedded]=mapping;
  const raw=Buffer.from(value.data[0],'base64');
  if(raw.length!==1560||raw.toString('base64')!==value.data[0])throw Error('Invalid Velocity account bytes');
  const long=signed128(raw,40),short=signed128(raw,56);
  const fill=raw.readBigUInt64LE(656),updateSlot=raw.readBigUInt64LE(1208);
  const fundingTime=raw.readBigInt64LE(520);
  progress('market-identity');
  if(raw.subarray(0,8).toString('hex')!==discriminator||raw.subarray(8,40).toString('hex')!==embedded||
     raw.subarray(424,456).toString().replace(/[\x00 ]+$/,'')!==asset+'-PERP'||
     raw.readUInt16LE(640)!==Number(market)||raw[642]!==1||raw.readUInt16LE(646)!==0||
     long<0n||short>0n||updateSlot===0n||updateSlot>BigInt(slot)||BigInt(slot)-updateSlot>300n||
     fundingTime<=0n||fundingTime>BigInt(blockTime))throw Error('Invalid Velocity market identity or state');
  progress('receipt-digest');
  const hash=createHash('sha256').update(raw).digest('hex');
  return evidence({scope:DERIVATIVES_SCOPE,source:'velocity-onchain',market,kind:'perpetual',asset,slot,
    record:'helius:'+slot,reference:address+':'+hash+':'+updateSlot,finality:'finalized',
    observedAt:new Date(blockTime*1000).toISOString(),knownAt:new Date(receivedAt).toISOString(),
    fundingAt:new Date(Number(fundingTime)*1000).toISOString(),outcome:null,depthBandBps:null,
    metrics:{funding:atomic(raw.readBigInt64LE(496).toString(),9,'quote/base'),
      openInterest:atomic((long> -short?long:-short).toString(),9,'base'),
      ...(fill>0n?{lastFill:atomic(fill.toString(),6,'quote/base')}:{})}});
}

export function collectVelocityMarket({market,...options}){
  return collectVelocityAccounts([market],options);
}

export function collectVelocityMarkets(options){
  return collectVelocityAccounts([...markets.keys()],options);
}

async function collectVelocityAccounts(indices,{env,authorize,reserve,onCooldown=()=>{},clock=Date.now,fetchImpl=fetch,progress=()=>{}}){
  const addresses=indices.map(index=>markets.get(index)?.[1]);
  if(addresses.some(address=>!address)||env.AM_COMPETITION!==DERIVATIVES_SCOPE||env.AM_DERIVATIVES_NETWORK_AUTHORIZED!=='yes'||
     env.AM_VELOCITY_ONCHAIN_AUTHORIZED!=='yes'||!env.AM_HELIUS_RPC_KEY)
    throw Error('Velocity RPC collection unauthorized');
  const url=new URL('https://mainnet.helius-rpc.com/');
  url.searchParams.set('api-key',env.AM_HELIUS_RPC_KEY);
  authorize();
  await reserve('velocity-onchain',clock());
  async function rpc(method,params,verification){
    progress('retention-authorization');
    authorize();
    progress('helius-transport',null,method);
    let response;
    try{
      response=await fetchImpl(url.href,{method:'POST',redirect:'error',referrerPolicy:'no-referrer',
        signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    }catch{throw Error('Velocity RPC transport unavailable');}
    progress('rpc-response-status',response.status,method);
    if(response.redirected||(response.url&&response.url!==url.href))throw Error('Unexpected RPC destination');
    if(response.status===429||response.status===503){
      const now=clock();
      await onCooldown('velocity-onchain',now,retryDelay(response.headers.get('retry-after'),now));
    }
    if(response.ok)progress('rpc-response-body',response.status,method);
    const body=await boundedJSON(response,16384);
    progress('rpc-response-envelope',response.status,method);
    if(body?.jsonrpc!=='2.0'||body.id!==1||!body||typeof body!=='object')throw Error('Invalid Velocity RPC envelope');
    if(Object.hasOwn(body,'error')){
      const code=body.error?.code;
      // Emit a bounded numeric JSON-RPC code only, never the provider error message or data.
      progress('rpc-provider-error',response.status,method,
        Number.isInteger(code)&&code>=-32768&&code<=-32000?code:null);
      throw Error('Velocity RPC provider error');
    }
    if(!Object.hasOwn(body,'result'))throw Error('Invalid Velocity RPC envelope');
    progress(verification,response.status,method);
    return body.result;
  }
  if(await rpc('getGenesisHash',[],'genesis-verification')!==genesis)throw Error('Unexpected Solana network');
  const commitment={commitment:'finalized',encoding:'base64'};
  const batch=addresses.length>1;
  const result=await rpc(batch?'getMultipleAccounts':'getAccountInfo',[batch?addresses:addresses[0],commitment],'finalized-account-retrieval');
  const slot=result?.context?.slot;
  const values=batch?result?.value:[result?.value];
  if(!positiveInteger(slot)||!Array.isArray(values)||values.length!==indices.length)
    throw Error('Invalid finalized account batch');
  const blockTime=await rpc('getBlockTime',[slot],'finalized-block-time');
  if(!positiveInteger(blockTime))throw Error('Invalid finalized block time');
  authorize();
  const receivedAt=clock();
  return indices.map((market,index)=>decodeVelocityMarket({
    market,result:{context:result.context,value:values[index]},blockTime,receivedAt,progress
  }));
}

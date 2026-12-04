import {fingerprint} from './intelligence.mjs';
import {boundedJSON,publicKey} from './provider.mjs';

const mainnet='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const tokenPrograms=[
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
];
const wrappedSol='So11111111111111111111111111111111111111112';
const regions=new Set(['va','ny','la','slc','ams','fra','lon','jp','sg']);
const credential=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{16,160}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0;
const tokenAmount=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(value)&&BigInt(value)<=18446744073709551615n;
const methods=new Set(['getGenesisHash','getSlot','getBalance','getTokenAccountsByOwner','getAccountInfo','getTransaction']);

export function dedicatedRpc(env,fetchImpl=fetch){
  if(env?.AM_RESEARCH_NETWORK_AUTHORIZED!=='yes'||env.AM_SOLANA_RPC_NETWORK!=='solana-mainnet-beta'||
     env.AM_DEDICATED_RPC_AUTHORIZED!=='yes'||!regions.has(env.AM_ORBITFLARE_REGION)||
     !credential(env.AM_HELIUS_RPC_KEY)||!credential(env.AM_ORBITFLARE_LICENSE_KEY))
    throw Error('Dedicated RPC access is unavailable or unauthorized');
  const helius=new URL('https://mainnet.helius-rpc.com/');
  helius.searchParams.set('api-key',env.AM_HELIUS_RPC_KEY);
  const endpoints=[
    ['helius',helius.href,{}],
    ['orbitflare','https://'+env.AM_ORBITFLARE_REGION+'.rpc.orbitflare.com/',{'x-api-key':env.AM_ORBITFLARE_LICENSE_KEY}]
  ];
  return endpoints.map(([provider,url,credentials])=>({provider,async call(method,params){
    if(!methods.has(method))throw Error('RPC method not allowed');
    let response;
    try{
      response=await fetchImpl(url,{method:'POST',redirect:'error',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json',...credentials},signal:AbortSignal.timeout(3000),
        body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    }catch{throw Error('RPC transport unavailable');}
    if(response.redirected||response.url&&response.url!==url)throw Error('Unexpected RPC destination');
    const body=await boundedJSON(response,512*1024);
    if(body?.id!==1||body.jsonrpc!=='2.0'||body.error||!Object.hasOwn(body,'result'))throw Error('Invalid RPC envelope');
    return body.result;
  }}));
}

function context(result){
  const slot=result?.context?.slot;
  if(!uint(slot)||slot===0||!Object.hasOwn(result,'value'))throw Error('Invalid RPC context');
  return {slot,value:result.value};
}
async function network(rpc,read){
  const [genesis,tip]=await Promise.all([rpc.call('getGenesisHash',[]),rpc.call('getSlot',[{commitment:'finalized'}])]);
  if(genesis!==mainnet||!uint(tip)||tip===0)throw Error('Solana mainnet identity or slot not verified');
  const observation=await read(rpc,tip);
  return {provider:rpc.provider,genesis,finalizedSlot:tip,...observation};
}

async function compare(env,fetchImpl,read){
  const endpoints=dedicatedRpc(env,fetchImpl);
  const outcomes=await Promise.allSettled(endpoints.map(rpc=>network(rpc,read)));
  const providers=outcomes.map((outcome,i)=>outcome.status==='fulfilled'?outcome.value:
    {provider:endpoints[i].provider,state:'unavailable'});
  const missing=outcomes.some(outcome=>outcome.status==='rejected');
  const slots=missing?[]:providers.map(p=>p.finalizedSlot);
  const slotGap=missing?null:Math.abs(slots[0]-slots[1]);
  return {providers,slotGap,reason:missing?'provider-unavailable':slotGap>150?'finalized-slot-divergence':null,
    providerIndependence:'not-qualified'};
}
const nearTip=(slot,tip)=>slot>=tip-150&&slot<=tip+150;

export async function qualifyDedicatedMainnet({account,signature,env,fetchImpl=fetch}){
  if(!publicKey(account)||typeof signature!=='string'||!(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/).test(signature))
    throw Error('Valid account and transaction signature required');
  const result=await compare(env,fetchImpl,async(rpc,tip)=>{
    const [raw,transaction]=await Promise.all([
      rpc.call('getAccountInfo',[account,{encoding:'base64',commitment:'finalized',dataSlice:{offset:0,length:0}}]),
      rpc.call('getTransaction',[signature,{encoding:'json',commitment:'finalized',maxSupportedTransactionVersion:1}])
    ]);
    const {slot,value}=context(raw);
    if(!nearTip(slot,tip)||!publicKey(value?.owner)||!uint(value.lamports)||typeof value.executable!=='boolean'||
       !uint(transaction?.slot)||transaction.slot===0||transaction.slot>tip+150||
       transaction?.transaction?.signatures?.[0]!==signature||
       !['legacy',0,1].includes(transaction.version)||!uint(transaction.blockTime)||transaction.blockTime===0||
       !transaction.transaction.message||typeof transaction.transaction.message!=='object'||Array.isArray(transaction.transaction.message)||!transaction.meta||!Object.hasOwn(transaction.meta,'err'))
      throw Error('Invalid or missing finalized evidence');
    return {account:{slot,owner:value.owner,lamports:String(value.lamports),executable:value.executable},
      transaction:{slot:transaction.slot,signature,version:transaction.version,blockTime:transaction.blockTime,
        messageSha256:fingerprint(transaction.transaction.message),success:transaction.meta.err===null}};
  });
  if(!result.reason){
    const [a,b]=result.providers;
    if(a.account.owner!==b.account.owner||a.account.lamports!==b.account.lamports||a.account.executable!==b.account.executable||
       a.transaction.slot!==b.transaction.slot||a.transaction.version!==b.transaction.version||
       a.transaction.blockTime!==b.transaction.blockTime||a.transaction.messageSha256!==b.transaction.messageSha256||
       a.transaction.success!==b.transaction.success||
       Math.abs(a.account.slot-b.account.slot)>150)result.reason='provider-disagreement';
  }
  return {...result,state:result.reason?'unavailable':'rpc-agreement'};
}

export async function readWalletHoldings({address,env,fetchImpl=fetch,clock=Date.now}){
  if(env?.AM_WALLET_READ_AUTHORIZED!=='yes'||!publicKey(address))throw Error('Wallet read unavailable or unauthorized');
  const result=await compare(env,fetchImpl,async(rpc,tip)=>{
    const commitment={commitment:'finalized',minContextSlot:tip};
    const replies=await Promise.all([
      rpc.call('getBalance',[address,commitment]),
      ...tokenPrograms.map(programId=>rpc.call('getTokenAccountsByOwner',[address,{programId},{...commitment,encoding:'jsonParsed'}]))
    ]);
    const [balance,...tokens]=replies.map(context);
    if(!uint(balance.value)||[balance,...tokens].some(row=>row.slot<tip||!nearTip(row.slot,tip)))throw Error('Invalid or stale wallet response');
    const totals=new Map(),seen=new Set();
    for(const [index,entry] of tokens.entries()){
      if(!Array.isArray(entry.value)||entry.value.length>200)throw Error('Wallet account response limit');
      for(const row of entry.value){
        const parsed=row.account?.data?.parsed, info=parsed?.info, quantity=info?.tokenAmount;
        if(!publicKey(row.pubkey)||seen.has(row.pubkey)||row.account?.owner!==tokenPrograms[index]||
           parsed?.type!=='account'||info?.owner!==address||!publicKey(info.mint)||!tokenAmount(quantity?.amount)||
           !Number.isInteger(quantity.decimals)||quantity.decimals<0||quantity.decimals>255)throw Error('Invalid wallet token evidence');
        seen.add(row.pubkey);
        const prior=totals.get(info.mint);
        if(prior&&prior.decimals!==quantity.decimals)throw Error('Conflicting token precision');
        totals.set(info.mint,{decimals:quantity.decimals,amount:(prior?.amount??0n)+BigInt(quantity.amount)});
      }
    }
    const holdings=[...totals].filter(([,row])=>row.amount>0n).sort(([a],[b])=>a.localeCompare(b))
      .map(([mint,row])=>({mint,...row,amount:String(row.amount)}));
    return {slots:[balance.slot,...tokens.map(row=>row.slot)],nativeLamports:String(balance.value),holdings};
  });
  const [a,b]=result.providers;
  if(!result.reason&&(a.nativeLamports!==b.nativeLamports||JSON.stringify(a.holdings)!==JSON.stringify(b.holdings)||
     a.slots.some((slot,index)=>Math.abs(slot-b.slots[index])>150)))result.reason='provider-disagreement';
  if(result.reason)return {state:'unavailable',reason:result.reason};
  return {state:'rpc-agreement',knownAt:new Date(clock()).toISOString(),slotGap:result.slotGap,
    providerIndependence:result.providerIndependence,nativeLamports:a.nativeLamports,holdings:a.holdings,
    exposure:{asset:'SOL',wrappedMint:wrappedSol,wrappedAtomic:a.holdings.find(row=>row.mint===wrappedSol&&row.decimals===9)?.amount??'0',
      relatedResearch:'SOL perpetual market',valuation:'unavailable',positions:'unavailable'}};
}

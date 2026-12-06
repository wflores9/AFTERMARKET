import test from 'node:test';
import assert from 'node:assert/strict';
import {dedicatedRpc,qualifyDedicatedMainnet,readWalletHoldings} from '../src/solana-dedicated.mjs';

const now=Date.UTC(2026,11,4), address='1'.repeat(32), signature='2'.repeat(88);
const mint='So11111111111111111111111111111111111111112';
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const env={AM_RESEARCH_NETWORK_AUTHORIZED:'yes',AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',
  AM_DEDICATED_RPC_AUTHORIZED:'yes',AM_WALLET_READ_AUTHORIZED:'yes',AM_ORBITFLARE_REGION:'ny',
  AM_HELIUS_RPC_KEY:'a'.repeat(24),AM_ORBITFLARE_LICENSE_KEY:'b'.repeat(24)};
const ctx=(value,slot)=>({context:{slot},value});
function fixtures(change=(value)=>value){
 return async(url,opts)=>{
  const host=new URL(url),helius=host.hostname==='mainnet.helius-rpc.com';
  assert.ok(helius||host.hostname==='ny.rpc.orbitflare.com');
  assert.equal(opts.redirect,'error');
  assert.equal(host.searchParams.get('api-key'),helius?env.AM_HELIUS_RPC_KEY:null);
  assert.equal(opts.headers['x-api-key'],helius?undefined:env.AM_ORBITFLARE_LICENSE_KEY);
  const {method,params}=JSON.parse(opts.body);
  const slot=helius?550:551;
  if(method==='getTransaction')assert.equal(params[1].maxSupportedTransactionVersion,1);
  if(method!=='getGenesisHash')assert.match(JSON.stringify(params),/finalized/);
  const results={
    getGenesisHash:genesis,getSlot:slot,getBalance:ctx(2000000000,slot),
    getAccountInfo:ctx({owner:address,lamports:1000,executable:false},slot),
    getTransaction:{slot:553,version:1,blockTime:now/1000,
      transaction:{signatures:[signature],message:{accountKeys:[address]}},meta:{err:null}},
    getTokenAccountsByOwner:ctx(params[1]?.programId?.startsWith('Tokenkeg')?[{
      pubkey:mint,account:{owner:params[1].programId,data:{parsed:{type:'account',
        info:{owner:address,mint,tokenAmount:{amount:'9007199254740993',decimals:9}}}}}
    }]:[],slot)
  };
  return Response.json({jsonrpc:'2.0',id:1,result:change(results[method],method,helius)});
 };
}

test('dedicated mainnet verifies full genesis, finalized slots, account and requested signature',async()=>{
 const q=await qualifyDedicatedMainnet({account:address,signature,env,fetchImpl:fixtures()});
 assert.equal(q.state,'rpc-agreement');
 assert.equal(q.slotGap,1);
 assert.equal(q.providers[0].transaction.signature,signature);
 assert.equal(q.providers[0].transaction.version,1);
 assert.match(q.providers[0].transaction.messageSha256,/^[a-f0-9]{64}$/);
 const mismatch=await qualifyDedicatedMainnet({account:address,signature,env,fetchImpl:fixtures((value,method,helius)=>
   !helius&&method==='getTransaction'?{...value,transaction:{...value.transaction,message:{accountKeys:[mint]}}}:value)});
 assert.equal(mismatch.reason,'provider-disagreement');
 assert.equal(q.providerIndependence,'not-qualified');
 assert.equal(JSON.stringify(q).includes(env.AM_HELIUS_RPC_KEY),false);
 const wrong=await qualifyDedicatedMainnet({account:address,signature,env,fetchImpl:fixtures((value,method,helius)=>
   !helius&&method==='getGenesisHash'?'other':value)});
 assert.equal(wrong.state,'unavailable');
 await assert.rejects(dedicatedRpc(env,()=>assert.fail('no write requests'))[0].call('sendTransaction',[]),/not allowed/);
});

test('wallet holdings preserve atomic units and withhold disagreements or unauthorized evidence',async()=>{
 const receipts=await readWalletHoldings({address,env,clock:()=>now,fetchImpl:fixtures()});
 assert.equal(receipts.holdings[0].amount,'9007199254740993');
 assert.equal(receipts.nativeLamports,'2000000000');
 assert.equal(receipts.exposure.wrappedAtomic,'9007199254740993');
 assert.equal(receipts.exposure.valuation,'unavailable');
 const disagree=await readWalletHoldings({address,env,fetchImpl:fixtures((value,method,helius)=>
   !helius&&method==='getBalance'?{...value,value:0}:value)});
 assert.deepEqual(disagree,{state:'unavailable',reason:'provider-disagreement'});
 const stale=await readWalletHoldings({address,env,fetchImpl:fixtures((value,method)=>
   method==='getBalance'?{...value,context:{slot:1}}:value)});
 assert.equal(stale.state,'unavailable');
 await assert.rejects(readWalletHoldings({address,env:{...env,AM_WALLET_READ_AUTHORIZED:'no'},
   fetchImpl:()=>assert.fail('no unauthorized calls')}),/unauthorized/);
});

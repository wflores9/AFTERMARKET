import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeHandler} from '../edge/worker.mjs';
import {corroborateDedicated} from '../src/rpc-corroboration.mjs';

const url='https://fixture.invalid/api/derivatives';
const demo={
  AM_PREVIEW_AUTHORIZED:'yes',AM_DATASET_MODE:'synthetic-demo',AM_PUBLIC_DEMO_ONLY:'yes',
  AM_OBSERVED_DATA_AUTHORIZED:'no',AM_PRIVATE_RESEARCH_AUTHORIZED:'no',
  DEMO_LIMIT:{limit:async()=>({success:true})}
};

test('public demo cannot load an observed dataset, use private bindings, or run without its limiter',async()=>{
  const handle=edgeHandler({load:async()=>assert.fail('must never load private evidence')});
  for(const changes of [{AM_DATASET_MODE:'observed'},{MARKET_READ:{}},{AM_RESEARCH_TOKEN:'fixture'},
    {AM_RETENTION_POLICY:'fixture'},{DEMO_LIMIT:undefined},{AM_PRIVATE_RESEARCH_AUTHORIZED:'yes'}]){
    assert.equal((await handle(new Request(url),{...demo,...changes})).status,503);
  }
  const success=await handle(new Request(url),demo);
  assert.equal(success.status,200);
  assert.equal((await success.json()).datasetMode,'synthetic-demo');
});

test('public anonymous API respects the demo limiter without leaking identifiers',async()=>{
  const handle=edgeHandler();
  let key;
  const response=await handle(new Request(url,{headers:{'CF-Connecting-IP':'untrusted value'}}),{
    ...demo,DEMO_LIMIT:{limit:async args=>{key=args.key; return {success:false};}}
  });
  assert.equal(key,'anonymous');
  assert.equal(response.status,429);
  assert.equal(response.headers.get('cache-control'),'no-store');
});

const token='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const accounts={
  pool:'11111111111111111111111111111111',
  baseMint:'So11111111111111111111111111111111111111112',
  quoteMint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  expectedProgram:'11111111111111111111111111111111'
};
const env={
  AM_RESEARCH_NETWORK_AUTHORIZED:'yes',AM_SOLANA_RPC_NETWORK:'solana-mainnet-beta',
  AM_DEDICATED_RPC_AUTHORIZED:'yes',AM_ORBITFLARE_REGION:'ny',
  AM_HELIUS_RPC_KEY:'fixture-helius-credential',AM_ORBITFLARE_LICENSE_KEY:'fixture-orbit-credential'
};
function reply(slot,supply='1'){
  const mint={owner:token,executable:false,data:{program:'spl-token',parsed:{type:'mint',
    info:{isInitialized:true,decimals:6,supply}}}};
  return Response.json({id:1,jsonrpc:'2.0',result:{context:{slot},
    value:[{owner:accounts.expectedProgram,executable:false},mint,mint]}});
}

test('dedicated RPC qualification sends one read to each approved origin and strips secrets from evidence',async()=>{
  const calls=[];
  const result=await corroborateDedicated({accounts,env,fetchImpl:async(endpoint,options)=>{
    calls.push(new URL(endpoint));
    const request=JSON.parse(options.body);
    assert.equal(request.method,'getMultipleAccounts');
    assert.equal(request.params[1].commitment,'finalized');
    assert.equal(options.redirect,'error');
    if(endpoint.includes('orbitflare.com'))assert.equal(options.headers['x-api-key'],env.AM_ORBITFLARE_LICENSE_KEY);
    else assert.equal(options.headers['x-api-key'],undefined);
    return reply(950+calls.length);
  }});
  assert.deepEqual(calls.map(item=>item.origin),['https://mainnet.helius-rpc.com','https://ny.rpc.orbitflare.com']);
  assert.equal(calls[0].searchParams.get('api-key'),env.AM_HELIUS_RPC_KEY);
  assert.equal(calls[1].search,'');
  assert.equal(result.accountAgreement,'consistent');
  assert.equal(result.poolMintBinding,'unverified');
  assert.equal(result.providerIndependence,'not-qualified');
  assert.doesNotMatch(JSON.stringify(result),/credential/);
});

test('dedicated RPC fails closed on unauthorized region, missing approval, lag, disagreement, and transport errors',async()=>{
  const noFetch=async()=>assert.fail('must not call RPC');
  for(const delta of [{AM_ORBITFLARE_REGION:'ny.evil.test'},{AM_DEDICATED_RPC_AUTHORIZED:'no'},{AM_HELIUS_RPC_KEY:''}]){
    await assert.rejects(corroborateDedicated({accounts,env:{...env,...delta},fetchImpl:noFetch}),/unauthorized/);
  }
  const lag=await corroborateDedicated({accounts,env,fetchImpl:async(u)=>reply(u.includes('helius')?1000:1240)});
  assert.equal(lag.reason,'slot-divergence');
  const mismatch=await corroborateDedicated({accounts,env,fetchImpl:async(u)=>reply(1000,u.includes('helius')?'1':'2')});
  assert.equal(mismatch.reason,'account-disagreement');
  const failed=await corroborateDedicated({accounts,env,fetchImpl:async(u)=>{
    if(u.includes('helius'))throw Error('request failed for '+u);
    return reply(1000);
  }});
  assert.equal(failed.reason,'missing-provider-evidence');
  assert.doesNotMatch(JSON.stringify(failed),/credential/);
});

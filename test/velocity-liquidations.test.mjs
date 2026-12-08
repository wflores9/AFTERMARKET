// RC 09: decoder compatibility and USD normalization against genuine recorded finalized transactions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {attributeVelocityLiquidations} from '../src/velocity-liquidation-attribution.mjs';
import {decodeVelocityPerpLiquidation} from '../src/drift-liquidation-decode.mjs';
import {evidence} from '../src/derivatives.mjs';

const dir=new URL('../qualification/rc09-liquidation-recorded/',import.meta.url);
const page=JSON.parse(readFileSync(new URL('stats-liquidations.json',dir)));
const recorded=readdirSync(dir).filter(n=>n.startsWith('tx-')).map(n=>[n.slice(3,-5),JSON.parse(readFileSync(new URL(n,dir))).result]);

test('pinned decoder matches every recorded provider claim exactly',()=>{
  assert.equal(recorded.length,3);
  for(const [signature,tx] of recorded){
    const claim=page.records.find(r=>r.txSig===signature);
    const [event]=attributeVelocityLiquidations(tx,{signature,slot:claim.slot});
    assert.equal(event.market,String(claim.liquidatePerp_marketIndex));
    assert.equal(event.liquidationId,Number(claim.liquidationId));
    assert.equal(event.observedAt,new Date(claim.ts*1000).toISOString());
    assert.equal(event.quoteNotional.value,claim.liquidatePerp_quoteAssetAmount.replace(/^-/,'').replace('.',''));
    assert.equal(BigInt(event.baseAmount.value),BigInt(claim.liquidatePerp_baseAssetAmount.replace('.','')));
    assert.equal(event.oraclePrice.value,claim.liquidatePerp_oraclePrice.replace('.',''));
    const abs=v=>v<0n?-v:v;
    assert.equal(BigInt(event.quoteNotional.value),abs(BigInt(event.baseAmount.value))*BigInt(event.oraclePrice.value)/10n**9n);
  }
});

test('a quote leg inconsistent with base × oracle fails closed',()=>{
  const [signature,tx]=recorded[0];
  const line=tx.meta.logMessages.find(l=>l.startsWith('Program data: fxEA'));
  const bytes=Buffer.from(line.slice(14),'base64');
  const good=decodeVelocityPerpLiquidation(bytes.toString('base64'));
  assert.equal(good.state,'decoded-unverified');
  // Locate the signed quote amount and change it by one unit.
  const quote=BigInt(good.quoteNotional.value);
  for(let i=8;i<bytes.length-8;i++){
    const v=bytes.readBigInt64LE(i);
    if(v===quote||v===-quote){bytes.writeBigInt64LE(v+1n,i);break;}
  }
  assert.deepEqual(decodeVelocityPerpLiquidation(bytes.toString('base64')),{state:'unavailable',reason:'quote-oracle-mismatch'});
  assert.ok(signature);
});

test('liquidation evidence admits only finalized, signature-keyed USD events in reviewed markets',()=>{
  const sig='5vw9kWYdea7tgW7rT4hxRQk3pNzjoby1jjYzNzK29v8ecdLoo5UUKtAbvX1LbC3e7rFioXuxXaHmG3Uck9r4v7er';
  const record=sig+':'+'a'.repeat(64);
  const base={scope:'solana-competition',source:'velocity-liquidation',kind:'perpetual',market:'0',asset:'SOL',record,
    reference:record+':4',finality:'finalized',slot:478251034,observedAt:'2026-12-06T16:35:26.000Z',knownAt:'2026-12-06T16:40:00.000Z',
    outcome:null,depthBandBps:null,metrics:{liquidation:{value:'104479279',scale:6,unit:'USD'}}};
  assert.equal(evidence(base).source,'velocity-liquidation');
  for(const change of [{finality:'unverified'},{market:'3',asset:'SOL'},{asset:'BTC'},{record:'helius:1',reference:'helius:1:4'},
    {reference:record+':x'},{metrics:{liquidation:{value:'0',scale:6,unit:'USD'}}},{metrics:{liquidation:{value:'1',scale:2,unit:'USD'}}},
    {metrics:{funding:{value:'1',scale:9,unit:'quote/base'}}},{fundingAt:'2026-12-06T16:00:00.000Z'}])
    assert.throws(()=>evidence({...base,...change}),undefined,JSON.stringify(change));
});

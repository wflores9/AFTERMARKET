import {createHash} from 'node:crypto';
import {driftMarkets} from './drift-orderbook.mjs';

export const layoutRevision='13e8e9b8d614f3b62e3a65a8c372c819e6529aeb';
// @velocity-exchange/sdk 0.27.0, Velocity IDL 2.169.0, for the separate deployed program.
export const velocityLayoutRevision='velocity-sdk@0.27.0/idl-2.169.0';
const discriminator=createHash('sha256').update('event:LiquidationRecord').digest().subarray(0,8);

// Decodes the pinned event layout only. Transaction/program attribution is a separate gate.
export function decodeDriftPerpLiquidation(encoded){
  return decodePerpLiquidation(encoded,layoutRevision,60);
}

export function decodeVelocityPerpLiquidation(encoded){
  return decodePerpLiquidation(encoded,velocityLayoutRevision,68);
}

function decodePerpLiquidation(encoded,layoutRevision,spotRecordBytes){
  if(typeof encoded!=='string'||encoded.length>4096||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw Error('Invalid liquidation event encoding');
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.toString('base64')!==encoded||!bytes.subarray(0,8).equals(discriminator))
    throw Error('Invalid liquidation event discriminator');
  let position=8;
  function take(length){
    if(position+length>bytes.length)throw Error('Truncated liquidation event');
    const section=bytes.subarray(position,position+length);
    position+=length;
    return section;
  }
  function optional(length){
    const flag=take(1)[0];
    if(flag>1)throw Error('Invalid liquidation option');
    if(flag)take(length);
  }
  const timestamp=take(8).readBigInt64LE();
  const type=take(1)[0];
  take(64+16+16+8); // user, liquidator, margin requirement, collateral, margin freed
  const liquidationId=take(2).readUInt16LE();
  const bankrupt=take(1)[0];
  const canceled=take(4).readUInt32LE();
  if(type>5||bankrupt>1||canceled>256||timestamp<1n||timestamp>253402300799n)throw Error('Invalid liquidation event header');
  take(canceled*4);
  const market=String(take(2).readUInt16LE());
  const oracle=take(8).readBigInt64LE();
  const base=take(8).readBigInt64LE();
  const quote=take(8).readBigInt64LE();
  take(8+8+4+4+8+8); // remaining perp fields
  take(spotRecordBytes+52+52); // spot and the two cross-product records
  take(2+16+16); // perp bankruptcy prefix
  optional(32);
  optional(16);
  take(16+50+1); // perp funding delta, spot bankruptcy, flags
  if(position!==bytes.length)throw Error('Unexpected liquidation event suffix');
  if(type!==0)return {state:'unavailable',reason:'outside-perp-liquidation-scope'};
  const asset=driftMarkets.get(market);
  if(!asset||oracle<=0n||base===0n||quote===0n)return {state:'unavailable',reason:'missing-or-unsupported-perp-amount'};
  // Velocity: the quote leg equals floor(|base| × oracle) at base scale 9 and USD oracle scale 6,
  // with opposite sign. A mismatch means the layout or unit assumption no longer holds.
  if(layoutRevision===velocityLayoutRevision){
    const abs=value=>value<0n?-value:value;
    if((base>0n)===(quote>0n)||abs(quote)!==abs(base)*oracle/1000000000n)
      return {state:'unavailable',reason:'quote-oracle-mismatch'};
  }
  return {state:'decoded-unverified',layoutRevision,market,asset,liquidationId,
    baseAmount:{value:String(base),scale:9,unit:'base'},oraclePrice:{value:String(oracle),scale:6,unit:'USD/base'},
    observedAt:new Date(Number(timestamp)*1000).toISOString(),
    quoteNotional:{value:String(quote<0n?-quote:quote),scale:6,unit:'protocol-quote'},
    eventSha256:createHash('sha256').update(bytes).digest('hex')};
}

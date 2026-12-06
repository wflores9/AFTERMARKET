import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalContext} from '../src/research-history.mjs';
const cutoff=Date.UTC(2026,11,1),pool='11111111111111111111111111111111';
const bar={pool,source:'coingecko',interval:'hour',currency:'usd',token:'base',timestamp:cutoff/1000-3600,receivedAt:cutoff,digest:'a'.repeat(64),open:1,high:2,low:1,close:2,volume:3};
test('future knowledge excluded',()=>assert.equal(historicalContext([{...bar,receivedAt:cutoff+1}],{pool,cutoff}).bars.length,0));
test('conflicting versions excluded',()=>{const r=historicalContext([bar,{...bar,close:1,digest:'b'.repeat(64)}],{pool,cutoff});assert.equal(r.bars.length,0);assert.equal(r.conflicts.length,1);});
test('liquidity injection ignored',()=>{const r=historicalContext([{...bar,liquidityUsd:100}],{pool,cutoff});assert.equal(r.bars[0].liquidityUsd,undefined);assert.equal(r.liquidity.state,'not-provided-by-ohlcv');});

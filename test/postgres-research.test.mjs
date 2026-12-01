import test from 'node:test';
import assert from 'node:assert/strict';
import {readResearch} from '../src/postgres-research.mjs';
const pool='11111111111111111111111111111111',cutoff=Date.UTC(2026,11,1);
test('empty history remains missing across six products',async()=>{const result=await readResearch({query:async()=>({rows:[]})},{pool,cutoff});assert.equal(Object.keys(result).length,6);for(const p of Object.values(result)){assert.deepEqual(p.historicalContext.bars,[]);assert.equal(p.historicalContext.liquidity.state,'not-provided-by-ohlcv');}});
test('mismatched storage identity fails closed',async()=>{await assert.rejects(readResearch({query:async()=>({rows:[{pool,bar_epoch:0,digest:'a',payload:{pool:'wrong'}}]})},{pool,cutoff}),/key mismatch/);});

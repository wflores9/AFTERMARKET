import test from 'node:test';
import assert from 'node:assert/strict';
import {policy,EXPIRY,collectHackathon} from '../src/hackathon-live.mjs';
const env={AM_HACKATHON_DATA_AUTHORIZED:'yes',AM_DATA_TERMS_REVIEWED:'yes',CG_API_PLAN:'pro',CG_API_KEY:'fixture-only',AM_DAILY_REQUESTS:'20',AM_MIN_INTERVAL_MS:'3000'};
test('explicit authorization and conservative budget',()=>{assert.deepEqual(policy(env,EXPIRY-1),{dailyLimit:20,minIntervalMs:3000});});
test('expiry boundary fails closed',()=>{assert.throws(()=>policy(env,EXPIRY));assert.throws(()=>policy(env,NaN));});
for(const key of Object.keys(env))test('missing '+key+' fails closed',()=>{const e={...env};delete e[key];assert.throws(()=>policy(e,EXPIRY-1));});
test('invalid budget fails closed',()=>{for(const v of ['0','201','1.5','Infinity'])assert.throws(()=>policy({...env,AM_DAILY_REQUESTS:v},EXPIRY-1));});
test('unauthorized collection cannot touch store or network',async()=>{await assert.rejects(collectHackathon({env:{},store:new Proxy({},{get(){assert.fail('store accessed');}}),fetchImpl(){assert.fail('network accessed');}}));});

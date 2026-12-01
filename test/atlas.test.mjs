import test from 'node:test';
import assert from 'node:assert/strict';
import {atlasFromHistories,AGES} from '../src/atlas.mjs';
import {terminalHandler} from '../src/terminal.mjs';
const base='So11111111111111111111111111111111111111112',quote='11111111111111111111111111111111';
const start=Date.parse('2026-11-01T00:00:00.000Z'),at=d=>new Date(start+d*86400000).toISOString();
const p=(d,n=2000)=>({network:'solana',pool:'pool-a',baseMint:base,quoteMint:quote,dex:'dex',createdAt:at(0),observedAt:at(d),liquidityUsd:n,trades24h:1});
test('atlas compares identical cohort at five ages',()=>{const r=atlasFromHistories([[p(0),p(1,1000),p(3,500)]],{asOf:at(3)});assert.deepEqual(r.ages,AGES);assert.equal(r.groups[0].cells[0].medianRetentionPct,50);assert.equal(r.groups[0].cells[1].medianRetentionPct,25);assert.equal(r.groups[0].cells[2].notMature,1);});
test('atlas exposes missing endpoint and cutoff excludes future pools',()=>{const r=atlasFromHistories([[p(0),p(8)], [{...p(9),pool:'future'}]],{asOf:at(7)});assert.equal(r.poolCount,1);assert.equal(r.groups[0].cells[2].unknown,1);});
test('mint search returns pool history without altering universe',()=>{const r=atlasFromHistories([[p(0),p(1)]],{asOf:at(1),mint:base});assert.equal(r.poolCount,1);assert.equal(r.matches.length,1);assert.equal(r.matches[0].ages[0].retention,100);});
test('invalid mint and cutoff rejected',()=>{assert.throws(()=>atlasFromHistories([],{asOf:'bad'}));assert.throws(()=>atlasFromHistories([],{asOf:at(0),mint:'bad'}));});
test('empty dataset remains empty',()=>{const r=atlasFromHistories([],{asOf:at(0)});assert.equal(r.poolCount,0);assert.deepEqual(r.groups,[]);});
async function invoke(method,url){let status,headers,body;await terminalHandler({database:'/nonexistent/aftermarket.sqlite',clock:()=>Date.parse(at(30))})({method,url},{writeHead(s,h){status=s;headers=h;},end(b){body=b;}});return {status,headers,body};}
test('missing database explicitly unavailable',async()=>{const r=await invoke('GET','/api/atlas');assert.equal(r.status,503);assert.equal(JSON.parse(r.body).state,'no-dataset');});
test('terminal rejects mutations and duplicate query parameters',async()=>{assert.equal((await invoke('POST','/api/atlas')).status,405);assert.equal((await invoke('GET','/api/atlas?mint=a&mint=b')).status,400);});
test('static allowlist and strict security headers',async()=>{const r=await invoke('GET','/');assert.equal(r.status,200);assert.match(r.headers['Content-Security-Policy'],/frame-ancestors 'none'/);assert.equal((await invoke('GET','/src/store.mjs')).status,404);});

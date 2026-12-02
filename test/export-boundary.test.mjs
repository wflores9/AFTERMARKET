import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {researchParams,researchResponse} from '../src/research-api.mjs';
import {fingerprint} from '../src/intelligence.mjs';

const cli=name=>fileURLToPath(new URL('../src/'+name+'-cli.mjs',import.meta.url));
test('observed CLI export is off even when supplied legacy authorization flags',()=>{
  const result=spawnSync(process.execPath,[cli('report')],{encoding:'utf8',
    env:{AM_OBSERVED_DATA_AUTHORIZED:'yes',AM_COMPETITION:'coingecko-hackathon'}});
  assert.equal(result.status,1);
  assert.equal(result.stdout,'');
  assert.match(result.stderr,/Observed export is disabled/);
  const output=execFileSync(process.execPath,[cli('report'),'--demo'],{encoding:'utf8'});
  assert.equal(JSON.parse(output).datasetMode,'synthetic-demo');
});

test('ledger persists built-in synthetic ancestry and rejects relabelled reports',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'am-qual-ledger-'));
  const path=join(cwd,'fixture.json');
  const url=new URL('https://fixture.invalid/api/intelligence');
  try {
    const {report}=await researchResponse(url.pathname,researchParams(url,{demo:true}),{demo:true});
    await writeFile(path,JSON.stringify(report));
    const run=(...args)=>execFileSync(process.execPath,[cli('ledger'),...args],{cwd,encoding:'utf8'}).trim();
    const parent=run('record',path),child=run('record',path,parent);
    assert.notEqual(parent,child);
    assert.equal(JSON.parse(run('verify',child)).verifiedRecords,2);
    const {reportSha256,...body}=report;
    const relabelled={...body,competition:'coingecko-hackathon'};
    await writeFile(path,JSON.stringify({...relabelled,reportSha256:fingerprint(relabelled)}));
    assert.equal(spawnSync(process.execPath,[cli('ledger'),'record',path],{cwd}).status,1);
    const observed={...body,datasetMode:'observed'};
    await writeFile(path,JSON.stringify({...observed,reportSha256:fingerprint(observed)}));
    assert.equal(spawnSync(process.execPath,[cli('ledger'),'record',path],{cwd}).status,1);
  } finally {await rm(cwd,{recursive:true,force:true});}
});

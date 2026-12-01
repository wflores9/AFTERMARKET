import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const expected=process.argv[2];
if(!expected||!/^[0-9a-f]{40}$/.test(expected)||git('rev-parse','HEAD')!==expected||git('status','--porcelain')!==''){console.error('Require exact full commit SHA and clean checkout.');process.exit(1);}
const [major,minor]=process.versions.node.split('.').map(Number);
if(major!==22||minor<16){console.error('Node 22.16+ required');process.exit(1);}
const files=[];
function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.(mjs|js)$/.test(p))files.push(p);}}
for(const dir of ['src','edge','test','terminal','scripts'])walk(dir);
const steps=[];
function step(name,args){const r=spawnSync(process.execPath,args,{encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});const output=(r.stdout??'')+(r.stderr??'');steps.push({name,exitCode:r.status,output});if(output)process.stdout.write(output);return r.status===0&&!r.error;}
let pass=true;for(const f of files.sort())if(!step('syntax '+f,['--check',f]))pass=false;
if(pass)pass=step('consolidated regression',['--test','--test-concurrency=1']);
if(git('rev-parse','HEAD')!==expected||git('status','--porcelain')!=='')pass=false;
const report={commit:expected,node:process.version,startedScope:'offline source syntax and fixture regression only',pass,steps,unqualified:['live provider evidence','browser/device tests','PostgreSQL integration and migrations','Cloudflare build/runtime','security review','data rights','production release']};
const encoded=JSON.stringify(report,null,2)+'\n';mkdirSync('data/qualification',{recursive:true,mode:0o700});writeFileSync('data/qualification/'+expected+'.json',encoded,{mode:0o600});console.log('Evidence SHA-256: '+createHash('sha256').update(encoded).digest('hex'));console.log(pass?'OFFLINE FIXTURE QUALIFICATION PASS — NOT RELEASE AUTHORIZATION':'OFFLINE QUALIFICATION FAILED');process.exitCode=pass?0:1;

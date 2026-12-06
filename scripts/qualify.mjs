import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readdirSync,mkdtempSync,chownSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

if(process.env.AM_QUALIFICATION_AUTHORIZED!=='yes'){
  console.error('Founder authorization is required to execute qualification.');
  process.exit(1);
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const expected=process.argv[2];
const clean=()=>git('rev-parse','HEAD')===expected&&git('status','--porcelain')==='';
if(!/^[0-9a-f]{40}$/.test(expected??'')||!clean()){
  console.error('Require the exact full commit SHA and a clean checkout.');
  process.exit(1);
}
const [major,minor]=process.versions.node.split('.').map(Number);
if(major!==22||minor<16){
  console.error('Node 22.16+ required');
  process.exit(1);
}
process.umask(0o077);
const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,
  AM_QUALIFY_CHROMIUM:process.env.AM_QUALIFY_CHROMIUM,
  AM_QUALIFY_BROWSERS_PATH:process.env.AM_QUALIFY_BROWSERS_PATH,
  AM_QUALIFICATION_SCREENSHOTS:join('data','qualification',expected+'-screenshots'),CI:'true'};
const files=[];
function walk(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory())walk(path);
    else if(/\.(mjs|js)$/.test(path))files.push(path);
  }
}
for(const dir of ['src','edge','test','terminal','scripts','qualification'])walk(dir);
const steps=[];
// PostgreSQL refuses to initialize a cluster as root. When qualification runs
// as root (for example a disposable container), run only the database step as
// a dedicated unprivileged account with a private temporary directory. The
// candidate checkout must be readable, never writable, by that account. Fail
// closed when no unprivileged account is available; never run initdb as root.
function unprivileged(){
  if(typeof process.getuid!=='function'||process.getuid()!==0)return {};
  const user=process.env.AM_QUALIFY_PG_USER||'postgres';
  if(!/^[a-z_][a-z0-9_-]{0,31}$/.test(user))throw Error('Invalid unprivileged qualification account');
  const id=flag=>Number(execFileSync('id',[flag,user],{encoding:'utf8'}).trim());
  const uid=id('-u'),gid=id('-g');
  if(!Number.isInteger(uid)||uid===0||!Number.isInteger(gid)||gid===0)throw Error('Unprivileged qualification account required');
  const scratch=mkdtempSync(join(tmpdir(),'am-qual-unprivileged-'));
  chownSync(scratch,uid,gid);
  return {uid,gid,scratch,user};
}
function step(name,args,{uid,gid,scratch,libraryPath}={}){
  const run=scratch?{...env,TMPDIR:scratch,HOME:scratch}:libraryPath?{...env,LD_LIBRARY_PATH:libraryPath}:env;
  const result=spawnSync(process.execPath,args,{env:run,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024,...(scratch?{uid,gid}:{})});
  const output=(result.stdout??'')+(result.stderr??'');
  steps.push({name,exitCode:result.status,error:result.error?.code??null,output});
  if(output)process.stdout.write(output);
  return result.status===0&&!result.error&&!/^# skipped [1-9]/m.test(output);
}
// Direct test-side fetches fail closed. RPC and market adapters use explicit
// fixture fetch implementations. Browser requests have a separate origin allowlist.
const offlineFetch='data:text/javascript,'+encodeURIComponent("globalThis.fetch=async()=>{throw Error('Qualification prohibits direct provider requests')};");
const tests=['--import',offlineFetch,'--test'];
const syntax=files.sort().map(path=>step('syntax '+path,['--check',path]));
const pass=syntax.every(Boolean)&&[
  step('complete dependency lock metadata',['scripts/verify-lock.mjs']),
  step('repository history secret scan',['scripts/scan-history.mjs']),
  step('fixture regression',[...tests,'--test-concurrency=1',...readdirSync('test').filter(name=>name.endsWith('.test.mjs')).sort().map(name=>join('test',name))]),
  (()=>{
    let identity;
    try{identity=unprivileged();}
    catch(error){steps.push({name:'isolated PostgreSQL and restore',exitCode:null,error:error.message,output:''});return false;}
    try{return step('isolated PostgreSQL and restore'+(identity.user?' (unprivileged '+identity.user+')':''),[...tests,'qualification/postgres.mjs'],identity);}
    finally{if(identity.scratch)rmSync(identity.scratch,{recursive:true,force:true});}
  })(),
  step('desktop, tablet and mobile browser',[...tests,'qualification/browser.mjs']),
  step('Chromium, Firefox and WebKit cross-engine and accessibility',[...tests,'qualification/engines.mjs'],
    {libraryPath:process.env.AM_QUALIFY_BROWSER_LIBS}),
  step('Cloudflare candidate bundle',['node_modules/vite/bin/vite.js','build']),
  step('local workerd smoke',[...tests,'qualification/worker.mjs']),
  step('isolated staging and public Worker profiles',['scripts/qualify-worker-profiles.mjs',offlineFetch])
].every(Boolean)&&clean();
const report={commit:expected,node:process.version,pass,steps,
  scope:'Local source, fixtures, disposable PostgreSQL, browser and build',
  unqualified:['live provider evidence','deployed Cloudflare and Neon','data rights','production release','production recovery objectives']};
const encoded=JSON.stringify(report,null,2)+'\n';
mkdirSync('data/qualification',{recursive:true,mode:0o700});
writeFileSync('data/qualification/'+expected+'.json',encoded,{flag:'w',mode:0o600});
console.log('Evidence SHA-256 '+createHash('sha256').update(encoded).digest('hex'));
console.log(pass?'Local qualification passed; release authorization is separate.':'Local qualification failed.');
process.exitCode=pass?0:1;

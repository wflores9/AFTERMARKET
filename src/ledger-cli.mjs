import {readFileSync,mkdirSync,writeFileSync,existsSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {makeRecord,verifyRecord} from './research-ledger.mjs';
import {researchParams,researchResponse} from './research-api.mjs';

const dir='data/research-ledger';
function readJSON(path){
  const s=statSync(path);
  if(!s.isFile()||s.size>1048576)throw Error('Invalid ledger file');
  return JSON.parse(readFileSync(path,'utf8'));
}

async function verifySyntheticReport(report){
  if(report.datasetMode!=='synthetic-demo')throw Error('Observed ledger persistence is disabled');
  const url=new URL('https://fixture.invalid/api/intelligence');
  if(report.pool!==null)url.searchParams.set('pool',report.pool);
  url.searchParams.set('asOf',report.asOf);
  url.searchParams.set('knowledgeAsOf',report.knowledgeAsOf);
  url.searchParams.set('days',report.horizonDays);
  const generated=await researchResponse(url.pathname,researchParams(url,{demo:true}),{demo:true});
  if(generated.report.reportSha256!==report.reportSha256)throw Error('Report differs from the built-in synthetic fixture');
}

async function read(id){
  if(!/^[a-f0-9]{64}$/.test(id??''))throw Error('Invalid record ID');
  const record=readJSON(join(dir,id+'.json'));
  if(!verifyRecord(record)||record.recordSha256!==id)throw Error('Invalid record');
  await verifySyntheticReport(record.report);
  return record;
}

try{
  process.umask(0o077);
  const [command,arg,parent,...extra]=process.argv.slice(2);
  if(extra.length||!arg)throw Error('Invalid command');
  if(command==='record'){
    const report=readJSON(arg);
    await verifySyntheticReport(report);
    if(parent)await read(parent);
    const record=makeRecord(report,parent??null);
    mkdirSync(dir,{recursive:true,mode:0o700});
    const path=join(dir,record.recordSha256+'.json');
    if(existsSync(path))await read(record.recordSha256);
    else writeFileSync(path,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(record.recordSha256);
  }else if(command==='verify'&&!parent){
    let id=arg;
    const seen=new Set();
    while(id!==null){
      if(seen.has(id)||seen.size>=10000)throw Error('Invalid ancestry');
      seen.add(id);
      id=(await read(id)).parent;
    }
    console.log(JSON.stringify({verifiedRecords:seen.size,head:arg,scope:'Synthetic hash-linked records'}));
  }else throw Error('Invalid command');
}catch{
  console.error('Ledger operation failed. Only built-in synthetic fixture reports may be persisted.');
  process.exitCode=1;
}

import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {makeRecord,verifyRecord} from './research-ledger.mjs';
const dir='data/research-ledger';
try{
 process.umask(0o077);const [cmd,arg,parent]=process.argv.slice(2);
 const read=id=>{if(!/^[a-f0-9]{64}$/.test(id??''))throw Error('invalid id');const r=JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'));if(!verifyRecord(r)||r.recordSha256!==id)throw Error('invalid record');return r;};
 if(cmd==='record'&&arg){
  const report=JSON.parse(readFileSync(arg,'utf8'));
  if(parent&&read(parent).report.datasetMode!==report.datasetMode)throw Error('dataset mode mismatch');
  const record=makeRecord(report,parent??null);mkdirSync(dir,{recursive:true,mode:0o700});
  const path=join(dir,record.recordSha256+'.json');
  if(existsSync(path))read(record.recordSha256);else writeFileSync(path,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(record.recordSha256);
 }else if(cmd==='verify'&&arg&&!parent){
  let id=arg,count=0,mode=null;const seen=new Set();
  while(id!==null){if(seen.has(id)||count>=10000)throw Error('invalid ancestry');seen.add(id);const r=read(id);if(mode!==null&&r.report.datasetMode!==mode)throw Error('dataset mode mismatch');mode=r.report.datasetMode;id=r.parent;count++;}
  console.log(JSON.stringify({verifiedRecords:count,head:arg,scope:'local hash-linked ancestry only; not a signature or trusted timestamp'}));
 }else throw Error('invalid command');
}catch{console.error('Ledger operation failed');process.exitCode=1;}

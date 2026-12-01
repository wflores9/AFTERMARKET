import {fingerprint,INTELLIGENCE_VERSION} from './intelligence.mjs';
const hex=/^[a-f0-9]{64}$/;
export function makeRecord(report,parent=null){
 if(!report||report.methodology!==INTELLIGENCE_VERSION||!['observed','synthetic-demo'].includes(report.datasetMode)||!hex.test(report.datasetSha256??'')||parent!==null&&!hex.test(parent))throw Error('invalid ledger record');
 const {reportSha256,...body}=report;if(!hex.test(reportSha256??'')||fingerprint(body)!==reportSha256)throw Error('report digest mismatch');
 const record={schema:'research-ledger-v1',parent,report};
 return {...record,recordSha256:fingerprint(record)};
}
export function verifyRecord(record){
 try{const {recordSha256,...body}=record;return body.schema==='research-ledger-v1'&&makeRecord(body.report,body.parent).recordSha256===recordSha256&&fingerprint(body)===recordSha256;}catch{return false;}
}

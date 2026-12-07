import {decodeVelocityPerpLiquidation} from './drift-liquidation-decode.mjs';

const velocity='vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P';
const id='[1-9A-HJ-NP-Za-km-z]{32,44}';
const call=new RegExp('^Program ('+id+') invoke \\[([1-9]\\d*)\\]$');
const returned=new RegExp('^Program ('+id+') (?:success|failed:.*)$');
const signatureFormat=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

// Call with a successful getTransaction response explicitly requested at
// finalized commitment. Transaction attribution never implies feed coverage.
export function attributeVelocityLiquidations(transaction,{signature,slot}){
  if(!signatureFormat.test(signature??'')||!Number.isSafeInteger(slot)||slot<1||
     transaction?.slot!==slot||transaction.transaction?.signatures?.[0]!==signature||
     transaction.meta?.err!==null||!Array.isArray(transaction.meta.logMessages)||
     transaction.meta.logMessages.length>2048)
    throw Error('Invalid finalized liquidation transaction');
  const stack=[],events=new Map();
  for(const line of transaction.meta.logMessages){
    if(typeof line!=='string'||line==='Log truncated')throw Error('Incomplete transaction logs');
    const entry=call.exec(line);
    if(entry){
      if(Number(entry[2])!==stack.length+1)throw Error('Invalid program call depth');
      stack.push(entry[1]);
      continue;
    }
    const exit=returned.exec(line);
    if(exit){
      if(stack.pop()!==exit[1])throw Error('Invalid program return');
      continue;
    }
    const payload=/^Program data: ([A-Za-z0-9+/]+={0,2})$/.exec(line);
    if(!payload||stack.at(-1)!==velocity)continue;
    const bytes=Buffer.from(payload[1],'base64');
    // An invocation can emit several event types. Only a liquidation event
    // enters the pinned decoder and a malformed liquidation fails closed.
    if(bytes.subarray(0,8).toString('hex')!=='7f11006cb60de735')continue;
    const row=decodeVelocityPerpLiquidation(payload[1]);
    if(row.state==='decoded-unverified'){
      const {state,...fact}=row;
      events.set(row.eventSha256,{...fact,signature,slot,record:signature+':'+row.eventSha256,
        attribution:'finalized-velocity-program',coverage:'transaction-only'});
    }
  }
  if(stack.length)throw Error('Incomplete program returns');
  return [...events.values()];
}

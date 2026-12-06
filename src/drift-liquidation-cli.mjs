import {decodeDriftPerpLiquidation} from './drift-liquidation-decode.mjs';

try{
  let input='';
  process.stdin.setEncoding('utf8');
  for await(const chunk of process.stdin){
    if(input.length+chunk.length>4097)throw Error('Input limit exceeded');
    input+=chunk;
  }
  console.log(JSON.stringify(decodeDriftPerpLiquidation(input.trim())));
}catch{
  console.error('Liquidation event rejected');
  process.exitCode=1;
}

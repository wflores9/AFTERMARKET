// Fictional fixture dataset; identifiers do not represent actual pools or mints.
export const DEMO_CUTOFF='2026-11-30T23:59:59.999Z';
export const DEMO_POOL='Demo111111111111111111111111111111111111';
export const DEMO_MINT='Demo222222222222222222222222222222222222';
const QUOTE='Demo333333333333333333333333333333333333';
export function demoHistories(){
 const start=Date.parse('2026-10-30T00:00:00.000Z'),values=[[12000,14000,10500,6000,1800,500],[15000,16000,14000,12000,10000,9000],[2300,2200,null,800,0,0],[2400,2600,2800,3000,3300,4000]];
 return values.map((series,i)=>[0,1,3,7,14,30].flatMap((day,j)=>series[j]===null?[]:[{datasetMode:'synthetic-demo',network:'solana',pool:i===0?DEMO_POOL:'Demo'+String(i+4).repeat(39),baseMint:DEMO_MINT,quoteMint:QUOTE,dex:i<2?'DEMO-VENUE-A':'DEMO-VENUE-B',createdAt:new Date(start).toISOString(),observedAt:new Date(start+day*86400000).toISOString(),liquidityUsd:series[j],trades24h:series[j]===0?0:Math.max(1,Math.floor(series[j]/100)),volume24hUsd:series[j]/2}]));
}

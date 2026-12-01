// Run from any checkout by passing the repository root as the argument.
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {syncedDataset,syncedSeries}=await import(pathToFileURL(resolve(process.argv[2], 'V6_BO/public/nova/kline-synced-history.js')));
const bars=[],market=[];
for(let t=Date.UTC(2025,0,1);bars.length<200;t+=86400000){
  const d=new Date(t);
  if([0,6].includes(d.getUTCDay()))continue;
  const date=d.toISOString().slice(0,10),knownAt=t+7.25*3600000;
  const close=10+(bars.length%7)*.1;
  bars.push({date,knownAt,code:'600000',role:'stock',period:'日K',source:'V6/synthetic',open:10,high:11,low:9,close,volume:500,volumeUnit:'shares',priceBasis:'unadjusted'});
  market.push({date,knownAt,source:'synthetic',trend:'震荡'});
}
const data=syncedDataset({bars,market},Date.UTC(2025,11,31)),times=[];
let result;
for(let run=0;run<6;run++){
  const start=performance.now();
  result=syncedSeries(data,'600000');
  if(run)times.push(Math.round(performance.now()-start));
}
console.log(JSON.stringify({samples:result.samples.length,timesMs:times,sha256:createHash('sha256').update(JSON.stringify(result)).digest('hex')}));

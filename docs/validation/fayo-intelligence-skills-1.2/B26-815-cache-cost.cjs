'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{performance}=require('node:perf_hooks');
const current='/workspace/fayo-141-b26/V6_BO',baseline='/workspace/fayo-141-l29/V6_BO';
const {retainStockObservation}=require(current+'/src/core/stock-observation-store');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'b26-cost-')),day='2026-12-04';let at=Date.now();
const dates=[];for(let t=Date.parse(day+'T00:00:00Z');dates.length<120;t-=86400000){const date=new Date(t);if(![0,6].includes(date.getUTCDay()))dates.unshift(date.toISOString().slice(0,10));}
const stock={symbol:'600000',name:'isolated synthetic cost sample',source:'eastmoney',provider:'eastmoney',priceBasis:'unadjusted',observedAt:at,bars:dates.map(date=>({date,open:10,high:11,low:9,close:10,volume:100000,knownAt:at}))};
const options={observationRoot:path.join(dir,'observations'),evidenceRoot:path.join(dir,'evidence'),workspaceRoot:path.join(dir,'workspace')};
const percentile=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.ceil(p*a.length)-1];
(async()=>{try{
 retainStockObservation(options.observationRoot,{stock,observedAt:at});at=Date.now();
 const results=[];
 for(const [name,root] of [['original',baseline],['candidate',current]]){
  let fetches=0;const run=require(root+'/src/research/automatic-research').createAutomaticResearch({paths:()=>options,getDay:()=>day,defaultSymbol:()=>stock.symbol,clock:()=>at,fetchHistory:async()=>{fetches++;throw Error('benchmark forbids network');}});
  const warm=await run(stock.symbol),durations=[];
  for(let i=0;i<100;i++){const begin=performance.now(),result=await run(stock.symbol);durations.push(performance.now()-begin);if(result!==warm)throw Error('expected shared result');}
  if(fetches)throw Error('unexpected history adapter call');
  results.push({name,samples:durations.length,p50Ms:percentile(durations,.5),p95Ms:percentile(durations,.95),maxMs:Math.max(...durations),historyFetches:fetches,stats:run.reuseStats()});
 }
 fs.writeFileSync('/workspace/141-b26-cache-cost.json',JSON.stringify({scope:'single local process, synthetic120bar archive, real original private file readers, sequential warm-cache sample; not supplier or production performance certification',baselineCommit:'2108bf56a4c6f2fa88077fdf9b081e5543f1d952',candidateCommit:'c9b1d5abb22578e486e92171f1128864142e0662',results},null,2)+'\n');
 console.log(JSON.stringify(results.map(({name,samples,p50Ms,p95Ms,maxMs,historyFetches})=>({name,samples,p50Ms,p95Ms,maxMs,historyFetches}))));
}finally{fs.rmSync(dir,{recursive:true,force:true});}})().catch(error=>{console.error(error.message);process.exitCode=1;});

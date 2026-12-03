#!/usr/bin/env node
'use strict';
// Frozen synthetic load only: no market lookup, trading, persistence or sends.
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto'),{performance}=require('node:perf_hooks');
if(!process.argv.includes('--child')){
 const results=[];
 for(const mode of ['uncached','shared']){
  const child=spawnSync(process.execPath,[__filename,'--child',mode],{encoding:'utf8',maxBuffer:1024*1024});
  if(child.status!==0)throw Error(child.stderr||'benchmark child failed');
  results.push(JSON.parse(child.stdout));
 }
 if(results[0].outputHash!==results[1].outputHash)throw Error('scanner behavior differs');
 const git=args=>{const r=spawnSync('git',args,{cwd:__dirname,encoding:'utf8'});if(r.status!==0)throw Error('git provenance unavailable');return r.stdout.trim();};
 const parent=git(['rev-parse','HEAD']),dirty=git(['status','--porcelain'])!=='';
 console.log(JSON.stringify({scope:'250 synthetic stocks × 95 bars; two original scanner variants; five measured repetitions',
  sourceSha:dirty?null:parent,sourceParentSha:parent,workingSourcePrecommit:dirty,
  identicalOutputs:true,results,medianReduction:1-results[1].medianMs/results[0].medianMs},null,2));
}else{
 const mode=process.argv.at(-1),indicators=require('../src/strategy/historical-indicators');
 if(mode==='uncached')indicators.createHistoricalIndicatorContext=()=>undefined;
 const scanners=[require('../src/strategy/universe-scanner'),require('../src/strategy/research-v2-universe-scanner')];
 const now=Date.parse('2026-04-06T10:00:00+08:00');Date.now=()=>now;
 const stocks=Array.from({length:250},(_,symbol)=>({code:String(600000+symbol),name:'研究样本',
  isST:symbol%23===0,suspended:symbol%31===0,feed:{source:'eastmoney',timestamp:now-1000},
  bars:Array.from({length:95},(_,i)=>{
   const close=10+symbol/100+i/20+Math.sin(i/3)*.2;
   return {date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:close,close,high:close+.3,low:close-.3,volume:1000+i*11};
  })}));
 const run=()=>scanners.map(scanner=>scanner.scanUniverse({stocks,now,maxAgeMs:15000}));
 run();const elapsed=[];let output;
 for(let i=0;i<5;i++){const begin=performance.now();output=run();elapsed.push(performance.now()-begin);}
 const outputHash=createHash('sha256').update(JSON.stringify(output)).digest('hex');
 elapsed.sort((a,b)=>a-b);
 console.log(JSON.stringify({mode,outputHash,medianMs:elapsed[2],minMs:elapsed[0],maxMs:elapsed[4],
  maxRssKiB:process.resourceUsage().maxRSS,heapUsedBytes:process.memoryUsage().heapUsed}));
}

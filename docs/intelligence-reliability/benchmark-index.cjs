'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module');
const {performance}=require('node:perf_hooks');
const file=path.resolve(process.argv[2]||'V6_BO/src/core/adaptive-market-lab.js');
const source=fs.readFileSync(file,'utf8');
const before=source.replace(
 'maximumKnownAt=Math.max(maximumKnownAt,Date.parse(bars[i].knownAt));\n  const known=maximumKnownAt<=cut',
 'const known=bars.slice(0,i+1).every(b=>Date.parse(b.knownAt)<=cut)');
if(source===before)throw Error('The benchmark replacement did not match the tested implementation');
function load(text){
 const mod={exports:{}};
 vm.runInNewContext(Module.wrap(text),{}, {filename:file})(mod.exports,Module.createRequire(file),mod,file,path.dirname(file));
 return mod.exports.indexForecast;
}
const dates=Array.from({length:600},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const bars=dates.map((date,i)=>({date,knownAt:date+'T15:05:00+08:00',close:100+i*.3+Math.sin(i)*.1}));
const run=(forecast,count)=>{
 const start=performance.now(),cpu=process.cpuUsage();
 let result;
 for(let i=0;i<count;i++)result=forecast(bars);
 const use=process.cpuUsage(cpu);
 return {elapsedMs:performance.now()-start,cpuMs:(use.user+use.system)/1000,result};
};
const baselineSource=require('node:child_process').execFileSync('git',['show','c958da0:V6_BO/src/core/adaptive-market-lab.js'],{encoding:'utf8'});
const baseline=load(baselineSource);
const old=load(before),current=load(source),warmup=5,iterations=30,results=[];
run(old,warmup);run(current,warmup);
for(let i=0;i<8;i++){
 const pair=i%2?[run(current,iterations),run(old,iterations)]:[run(old,iterations),run(current,iterations)];
 const [a,b]=i%2?pair.reverse():pair;
 if(JSON.stringify(a.result)!==JSON.stringify(b.result))throw Error('Different forecasts');
 delete a.result;delete b.result;
 results.push({before:a,after:b});
}
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const oldReport=baseline(bars),newReport=current(bars);
for(const h of newReport.history)delete h.returnInterval;
delete newReport.outOfSample.pointComparison;
delete newReport.outOfSample.returnIntervalReview;
if(JSON.stringify(oldReport)!==JSON.stringify(newReport))throw Error('Original report fields changed');
const total=[];
run(baseline,warmup);
for(let i=0;i<8;i++){
 const pair=i%2?[run(current,iterations),run(baseline,iterations)]:[run(baseline,iterations),run(current,iterations)];
 const [a,b]=i%2?pair.reverse():pair;
 delete a.result;delete b.result;
 total.push({before:a,after:b});
}
console.log(JSON.stringify({baseline:'c958da0c151255dc72abd762726e884cc3a3aadd',
 totalCostIncludingNewDiagnostics:{results:total,medianCpuMs:{before:median(total.map(x=>x.before.cpuMs)),after:median(total.map(x=>x.after.cpuMs))},
 medianElapsedMs:{before:median(total.map(x=>x.before.elapsedMs)),after:median(total.map(x=>x.after.elapsedMs))}},
 originalFieldsEqual:true,node:process.version,measuredAt:new Date().toISOString(),samples:600,
 method:'Same interval implementation in both arms; only replace the availability prefix maximum with the previous prefix scan. Alternating eight rounds of thirty forecasts after five warmups. Equality checked for the full returned report.',
 sourceSha256:require('node:crypto').createHash('sha256').update(source).digest('hex'),warmup,iterations,results,
 medianCpuMs:{before:median(results.map(x=>x.before.cpuMs)),after:median(results.map(x=>x.after.cpuMs))},
 medianElapsedMs:{before:median(results.map(x=>x.before.elapsedMs)),after:median(results.map(x=>x.after.elapsedMs))}},null,2));

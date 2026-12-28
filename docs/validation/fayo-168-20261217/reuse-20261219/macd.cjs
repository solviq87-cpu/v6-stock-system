// Run from this directory. No requests or signal production.
const {execFileSync}=require('node:child_process');
const {strict:assert}=require('node:assert');
const {bars}=require('../../fayo-strategy-comparison-20261128/source-receipt.json').stock;
const current=require('../../../../V6_BO/analysis.js').calcMACD;
const oldSource=execFileSync('git',['show','ac685781c4f1c67c087f2943fe204d590b40b07f:V6_BO/analysis.js'],{encoding:'utf8'});
const base=require('node:vm').runInThisContext(oldSource.slice(oldSource.indexOf('function ema(arr, n)'),oldSource.indexOf('// 日K合成周K'))+'\ncalcMACD');
for(let i=0;i<=bars.length;i++)assert.deepEqual(base(bars.slice(0,i)),current(bars.slice(0,i)));
const input=Array.from({length:5582},()=>bars.map(r=>({...r})));
const before=[],after=[];
function trial(fn,out){
 const t=performance.now(),values=input.map(rows=>fn(rows));
 out.push(+(performance.now()-t).toFixed(3));
 assert.deepEqual(values.at(-1),base(bars));
}
for(let i=0;i<24;i++)if(i%2){trial(current,after);trial(base,before)}else{trial(base,before);trial(current,after)}
console.log(JSON.stringify({node:process.version,rows:bars.length,replays:input.length,value:current(bars),before:before.slice(3),after:after.slice(3)}));

'use strict';
// Force only the first deadline in this isolated process. All data, workers,
// admission limits and backoff on the next attempt are unchanged.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const budget=require('../src/server/worker-admission-budget');
const {createCloseScanRuntime}=require('../src/server/close-scan-runtime');
const sectors=JSON.parse(fs.readFileSync(process.env.FAYO_SECTOR_FILE));
const product=JSON.parse(fs.readFileSync(process.argv[2]));
const stats=()=>budget.stats().jobs.find(j=>j.type==='close-review');
async function verify(){
 const warnings=[];
 let faultAt;
 const runtime=createCloseScanRuntime({
  directory:path.join(process.env.FAYO_DATA_ROOT,'fayo-history'),
  histories:process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter),
  dayOf:()=>product.day,priorDayOf:()=>product.priorDay,sectorsOf:()=>sectors,
  warn:code=>{warnings.push(code);faultAt=performance.now();}
 });
 const timer=global.setTimeout;
 try{
  global.setTimeout=(fn,ms,...args)=>timer(fn,ms===120000?1:ms,...args);
  runtime.refresh();
 }finally{global.setTimeout=timer;}
 try{
  for(let n=0;n<200&&stats().admitted<2;n++)await sleep(20);
  const delay=Math.round(performance.now()-faultAt);
  assert.deepEqual(warnings,['CLOSE_TIMEOUT']);
  assert(delay>=990&&stats().admitted===2);
  assert.equal(runtime.read(),null);
  for(let i=0;i<100;i++)runtime.refresh();
  for(let n=0;n<600&&!runtime.read();n++)await sleep(100);
  const scan=runtime.read();
  assert.equal(scan.snapshotId,product.snapshot);
  assert.deepEqual(scan.counts,product.counts);
  assert.equal(stats().admitted,2);assert.equal(stats().active,0);
  return {forcedFirstDeadlineMs:1,admissions:stats().admitted,retryDelayMs:delay,additionalRefreshes:100,
    warnings,snapshot:scan.snapshotId,active:stats().active,unchangedCounts:true};
 }finally{runtime.close();}
}
verify().then(x=>fs.writeFileSync(process.argv[3],JSON.stringify(x,null,2)+'\n',{flag:'wx'})).catch(e=>{console.error(e);process.exitCode=1;});

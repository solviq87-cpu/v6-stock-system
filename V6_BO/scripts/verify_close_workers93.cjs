'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {createCloseScanRuntime}=require('../src/server/close-scan-runtime');
const {readPage,reviewedScope}=require('../src/server/close-fourteen-page');
const {startCloseRead}=require('../src/server/close-read-worker');
const budget=require('../src/server/worker-admission-budget');
const stats=()=>budget.stats().jobs.find(j=>j.type==='close-review');
const dec21=process.argv[4]==='--dec21';
const day=dec21?'2026-12-21':'2026-12-18',histories=process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter);
const directory=path.join(process.env.FAYO_DATA_ROOT,'fayo-history');
const dates=new Set(require('../src/core/research-calendar-source').readResearchCalendar({symbol:'600000',asOf:Date.now()}).tradeDates);
async function waitFor(read){
 for(let n=0;n<1200;n++){
  const result=read();if(result)return result;
  await sleep(100);
 }
 throw Error('未按期完成');
}
async function verify(){
 const warnings=[],begin=performance.now(),cpu=process.cpuUsage();
 let selected=day;
 const sectors=dec21?null:JSON.parse(fs.readFileSync(process.env.FAYO_SECTOR_FILE,'utf8'));
 const product=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
 const options={directory,histories,sectorsOf:()=>sectors,dayOf:()=>selected,priorDayOf:()=>dec21?'2026-12-18':'2026-12-17',warn:w=>warnings.push(w)};
 const runtime=createCloseScanRuntime(options);
 try{
  for(let i=0;i<32;i++)runtime.refresh();
  const scan=await waitFor(runtime.read);
  assert.equal(stats().admitted,1);
  const use=process.cpuUsage(cpu);
  const perf={elapsedMs:Math.round(performance.now()-begin),cpuMs:Math.round((use.user+use.system)/1000),maxRssKiB:process.resourceUsage().maxRSS};
  assert.equal(scan.snapshotId,product.snapshot);
  assert.deepEqual(scan.counts,product.counts);
  const sectorOnly=scan.items.filter(r=>r.hit.length===1&&r.hit[0].id===5).map(r=>({code:r.code,sector:r.sector,reason:r.hit[0].text}));
  assert.equal(sectorOnly.length,dec21?0:1);
  if(dec21)assert.equal(scan.candidates.length,26);
  console.log('published',scan.snapshotId,scan.counts.scored,perf);
  let lookups=0;
  const session=d=>dates.has(d),boards=()=>{lookups++;return null;};
  const page=(offset,signal)=>readPage(runtime,new URLSearchParams({scope:'close',day,snapshot:scan.snapshotId,offset}),
    histories,session,boards,signal);
  const all=Array.from({length:32},()=>new AbortController());
  const reads=Promise.allSettled(all.map(c=>page(0,c.signal)));
  all.slice(0,16).forEach(c=>c.abort());
  const results=await reads;
  assert.equal(stats().admitted,2);assert.equal(lookups,2);
  assert(results.slice(0,16).every(r=>r.reason?.name==='AbortError'));
  assert(results.slice(16).every(r=>r.status==='fulfilled'&&r.value===results[16].value));
  assert.equal(reviewedScope(scan,()=>null).reviewed,25);
  const c=new AbortController();
  const abort=page(25,c.signal);
  c.abort();
  await assert.rejects(abort,{name:'AbortError'});
  await waitFor(()=>stats().active===0);
  assert.equal(reviewedScope(scan,()=>null).reviewed,25);
  const other=page(dec21?25:50);
  selected=null;
  await assert.rejects(other,/批次已更换/);
  assert.equal(runtime.read(),null);
  selected=day;
  assert.equal(reviewedScope(scan,()=>null).reviewed,25);
  // A lost date retires the original object, even if the same date returns.
  assert.equal(runtime.read(),null);
  runtime.refresh();
  const restored=await waitFor(runtime.read);
  assert.notEqual(restored,scan);
  assert.equal(restored.snapshotId,scan.snapshotId);
  assert.deepEqual(restored.counts,scan.counts);
  assert.equal(reviewedScope(restored,()=>null)?.reviewed??0,0);
  assert.equal((await page(0)).offset,0);
  const retry=await page(25);
  assert.equal(retry.offset,25);
  const count=reviewedScope(restored,()=>null).reviewed;
  assert.equal(count,dec21?26:50);
  // The same worker path and actual inputs, with a forced deadline in this process only.
  const timed=startCloseRead(require.resolve('../src/server/close-scan-runtime'),
    {kind:'close-market',day,directory,histories},1);
  await assert.rejects(timed.result,{code:'CLOSE_TIMEOUT'});
  assert.equal(stats().active,0);
  assert.equal(runtime.read(),restored);
  const stop=createCloseScanRuntime(options);
  stop.refresh();stop.close();
  await waitFor(()=>stats().active===0);
  assert.equal(stop.read(),null);
  assert.deepEqual(warnings,[]);
  return {day,reopenedWithNewIdentity:true,sectorOnly,sectorInput:sectors?.members.length??0,boardLookupsPerFlight:2,snapshot:scan.snapshotId,counts:scan.counts,perf,refreshCalls:32,scanStarts:1,
   subscribers:32,readStarts:1,aborted:16,completed:16,reviewed:count,allCancelledUnpublished:true,
   changedSessionRejected:true,forcedTimeoutIsolated:true,shutdownReleased:true,stats:stats(),historicalOnly:true};
 }finally{runtime.close();}
}
verify().then(r=>fs.writeFileSync(process.argv[2],JSON.stringify(r,null,2)+'\n',{flag:'wx'})).catch(e=>{console.error(e);process.exitCode=1;});

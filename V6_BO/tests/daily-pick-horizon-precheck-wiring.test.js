'use strict';
// WB-87: the T+ due-horizon read-only precheck must be visible on the real
// 15s chain: server.js tracedInterval('daily-pick-review') ->
// daily-pick-runtime sweep('daily-pick-update') -> research-workspace-job
// result.result -> daily-pick-runtime status().
// Pure node:test/assert with built-ins only: no fixture, network, fs write,
// 0600/0700 permission mode, symlink, flock or real-machine dependency.
// Red state = overwrite the two production files with
// `git show HEAD:V6_BO/src/server/research-workspace-job.js` and
// `git show HEAD:V6_BO/src/server/daily-pick-runtime.js`; the injected
// status() assertions and the source-literal wiring assertions then fail.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
const {pickReviewHorizonPrecheck}=require('../src/core/pick-review-precheck');
const ROOT=path.resolve(__dirname,'..'),REPO=path.dirname(ROOT);
const jobSource=()=>fs.readFileSync(path.join(ROOT,'src/server/research-workspace-job.js'),'utf8');
const runtimeSource=()=>fs.readFileSync(path.join(ROOT,'src/server/daily-pick-runtime.js'),'utf8');
const headSource=file=>execFileSync('git',['show','HEAD:V6_BO/'+file],
 {cwd:REPO,encoding:'utf8',maxBuffer:4*1024*1024});
const day='2026-11-25',at=Date.parse(day+'T15:30:00+08:00');
const dates=Array.from({length:35},(_,i)=>new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10))
 .filter(d=>![0,6].includes(new Date(d).getUTCDay()));
const through=dates.at(-1),availableDays=dates.filter((_,i)=>i%2===0);
const report=()=>pickReviewHorizonPrecheck({tradeDates:dates,availableDays,through,prioritySlot:0});
// Inject only the original job receipt; the runtime owns the real sweep.
async function tick(result){
 const calls=[];
 const runtime=createDailyPickRuntime({enabled:()=>true,now:()=>at,options:()=>({}),
  session:()=>({openDay:false,minute:970,day}),
  job:async payload=>{calls.push(payload);return {ok:true,result};}});
 await runtime.tick();
 return {status:runtime.status(),calls};
}
const STATUS_KEYS=['pendingProducerPublications','pendingProducerBytes','producerIssue','producerFailures','horizonPrecheck'];

test('WB-87 status() reads the descriptive due-horizon precheck from the real chain',async()=>{
 const expected=report(),{status}=await tick({day:null,needed:[],horizonPrecheck:expected});
 assert.notEqual(status.horizonPrecheck,null);
 assert.deepEqual(status.horizonPrecheck,expected);
 assert.equal(status.horizonPrecheck.schemaVersion,1);
 assert.equal(status.horizonPrecheck.scope,'pick-review-horizon-precheck-read-only');
 assert.equal(status.horizonPrecheck.through,through);
 assert.equal(status.horizonPrecheck.calendarSessions,dates.length);
 assert.equal(status.horizonPrecheck.priorityHorizon,1);
 assert.deepEqual(status.horizonPrecheck.dueHorizons,[1,3,5,10,20]);
 assert.deepEqual(status.horizonPrecheck.missingCohorts,
  expected.horizons.filter(row=>row.status==='due-cohort-missing').map(row=>row.days));
 assert.equal(typeof status.horizonPrecheck.nextSweepDay==='string'||
  status.horizonPrecheck.nextSweepDay===null,true);
 assert.equal(typeof status.horizonPrecheck.nextSweepBacklog,'boolean');
 for(const row of status.horizonPrecheck.horizons){
  assert.equal(typeof row.due,'boolean');
  assert.equal(row.due,row.cohortDay!==null);
  assert.equal(['not-yet-due','due-cohort-present','due-cohort-missing'].includes(row.status),true);
 }
 const trigger=status.horizonPrecheck.automaticTrigger;
 assert.equal(trigger.kind,'in-process-interval');
 assert.equal(trigger.intervalMs,15000);
 assert.equal(trigger.externalTimerDeployed,false);
 assert.match(trigger.entry,/daily-pick-review/);
 assert.match(trigger.entry,/daily-pick-update/);
 assert.match(status.horizonPrecheck.manualEntry,/daily-pick-update/);
 assert.equal(status.horizonPrecheck.writes,false);
 assert.equal(status.horizonPrecheck.acceptanceClaimed,false);
 assert.equal(status.horizonPrecheck.canTrade,false);
});

test('WB-87 pre-existing sweep and status fields keep their exact shape',async()=>{
 const {status,calls}=await tick({day:null,backlog:true,needed:[],horizonPrecheck:report()});
 assert.equal(calls.length,1);
 assert.equal(calls[0].action,'daily-pick-update');
 assert.equal(calls[0].guardWorkspaceWrite,true);
 assert.equal(calls[0].prioritySlot,0);
 assert.equal(calls[0].through,'2026-11-25');
 assert.deepEqual(Object.keys(status).sort(),[...STATUS_KEYS].sort());
 assert.equal(status.pendingProducerPublications,0);
 assert.equal(status.pendingProducerBytes,0);
 assert.equal(status.producerIssue,null);
 assert.deepEqual(status.producerFailures,[]);
});

test('WB-87 malformed or forged precheck fails closed to unknown without changing the sweep',async()=>{
 const base=report();
 const forged=[
  null,'not-an-object',[],{},
  {...base,schemaVersion:2},
  {...base,scope:'some-other-scope'},
  {...base,writes:true},{...base,canTrade:true},{...base,acceptanceClaimed:true},
  {...base,executed:true},{...base,traded:true},
  {...base,automaticTrigger:{...base.automaticTrigger,externalTimerDeployed:true}},
  {...base,automaticTrigger:{...base.automaticTrigger,kind:'systemd-cron'}},
  {...base,automaticTrigger:{...base.automaticTrigger,intervalMs:1000}},
  {...base,automaticTrigger:{...base.automaticTrigger,note:'external cron deployed'}},
  {...base,automaticTrigger:{...base.automaticTrigger,cron:'* * * * *'}},
  {...base,horizons:base.horizons.map((row,i)=>i===0?{...row,status:'executed'}:row)},
  {...base,horizons:base.horizons.map((row,i)=>i===0?{...row,executed:true}:row)},
  {...base,horizons:base.horizons.map((row,i)=>i===0?{...row,due:'executed'}:row)},
  {...base,dueHorizons:[...base.dueHorizons,99]},
  {...base,missingCohorts:'none'},
  {...base,nextSweepDay:'not-a-date'},
  {...base,nextSweepBacklog:'no'},
  {...base,through:'not-a-date'},
  {...base,calendarSessions:-1},
  {...base,priorityHorizon:7},
  {...base,manualEntry:'cron'}
 ];
 for(let i=0;i<forged.length;i++){
  const {status,calls}=await tick({day:null,needed:[],horizonPrecheck:forged[i]});
  assert.equal(status.horizonPrecheck,null,'forged case '+i);
  assert.deepEqual(Object.keys(status).sort(),[...STATUS_KEYS].sort());
  assert.equal(calls.length,1,'forged case '+i);
 }
 const good=await tick({day:null,needed:[],horizonPrecheck:base});
 assert.deepEqual(good.status.horizonPrecheck,base);
});

test('WB-87 a missing precheck stays unknown and never blocks the original sweep',async()=>{
 for(const result of [{day:null,needed:[]},{day:null,backlog:false,needed:[],horizonPrecheck:undefined}]){
  const {status,calls}=await tick(result);
  assert.equal(status.horizonPrecheck,null);
  assert.equal(calls.length,1);
  assert.equal(status.pendingProducerPublications,0);
 }
});

test('WB-87 the daily-pick-update worker wires the precheck to the same read (source literal)',()=>{
 const src=jobSource();
 assert.match(src,/require\('\.\.\/core\/pick-review-precheck'\)\.pickReviewHorizonPrecheck/);
 assert.match(src,/output\.horizonPrecheck=/);
 assert.match(src,/\{tradeDates:dates,availableDays,through:p\.through,prioritySlot:p\.prioritySlot,after:p\.after\}/);
 assert.match(src,/const availableDays=api\.dateList\(p\.root\);/);
 assert.match(src,/api\.dueReviewDay\(availableDays,dates,p\)/);
 assert.match(src,/readResearchCalendar\(\{asOf:Date\.now\(\),calendarFile:p\.calendarFile\}\)\.tradeDates/);
 const wiring=src.slice(src.indexOf('output.horizonPrecheck='),src.indexOf('return {ok:true,result:output};'));
 assert.ok(wiring.length>0);
 assert.doesNotMatch(wiring,/setInterval|setTimeout|tracedInterval|cron|systemd|writeFile|dailyReview/);
 // Compared with `git show HEAD:V6_BO/src/server/research-workspace-job.js`:
 // the wiring is a delta of shape only, not a second calendar/roster read,
 // a second engine, or a new timer.
 const head=headSource('src/server/research-workspace-job.js');
 const count=(text,pattern)=>(text.match(pattern)||[]).length;
 for(const pattern of [/readResearchCalendar\(\{asOf:Date\.now\(\),calendarFile:p\.calendarFile\}\)/g,
   /api\.dateList\(p\.root\)/g,/setTimeout\(/g,/setInterval\(/g,/tracedInterval\(/g]){
  assert.equal(count(src,pattern),count(head,pattern),String(pattern));
 }
 assert.doesNotMatch(src,/tracedInterval\(/);
});

test('WB-87 runtime validates the precheck shape read-only and exposes it via status()',()=>{
 const src=runtimeSource();
 assert.match(src,/function validHorizonPrecheck\(report\)/);
 assert.match(src,/validHorizonPrecheck\(result\.result\.horizonPrecheck\)\?result\.result\.horizonPrecheck:null/);
 assert.match(src,/trigger\.externalTimerDeployed!==false/);
 assert.match(src,/report\.writes===false&&report\.acceptanceClaimed===false&&report\.canTrade===false/);
 assert.match(src,/producerFailures\.map\(\(\{snapshot,\.\.\.failure\}\)=>\(\{\.\.\.failure,snapshotRetained:!!snapshot\}\)\),horizonPrecheck\}/);
 assert.doesNotMatch(src,/setInterval|setTimeout|tracedInterval/);
 const head=headSource('src/server/daily-pick-runtime.js');
 assert.match(head,/status:\(\)=>\(\{pendingProducerPublications/);
});

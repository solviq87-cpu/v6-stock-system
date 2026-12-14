'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createBreadthDailyTracker,projectBreadthDay}=require('../src/core/market-breadth-daily');
const capture=(date,pcts)=>({date,source:'eastmoney-clist-unverified-live',
 universeSize:pcts.length,retrievedAt:date+'T07:05:00.000Z',startedAt:date+'T07:04:00.000Z',
 stocks:pcts.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,amount:100*(i+1)}))});
function tmp(t,prefix){const dir=fs.mkdtempSync(path.join(os.tmpdir(),prefix));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}

test('breadth accumulation persists across restart; missing day stays unknown, never filled',t=>{
 const root=path.join(tmp(t,'fayo-breadth-'),'journal');
 const first=createBreadthDailyTracker({storeRoot:root,authorize:()=>true});
 const a=first.observe(capture('2026-12-08',[-1,-2,1]),{});
 assert.equal(a.accumulated,true);assert.equal(a.persistence.status,'stored');
 assert.equal(a.persistence.restartSafe,true);
 first.noteGap('2026-12-09','capture-blocked:stale');
 first.observe(capture('2026-12-10',[1,2,3]),{});
 // Simulated restart: a brand-new tracker over the same private journal.
 const restarted=createBreadthDailyTracker({storeRoot:root,authorize:()=>true});
 const read=restarted.read(['2026-12-08','2026-12-09','2026-12-10']);
 assert.equal(read.observedDays,2);assert.equal(read.unknownDays,1);
 assert.deepEqual(read.recoverySequence.runs.map(r=>r.length),[1,1]);
 assert.deepEqual(read.notedGaps,[{date:'2026-12-09',reason:'capture-blocked:stale'}]);
 assert.equal(read.forwardFilled,false);
 // Identical repeat after restart is idempotent, not a second record.
 const repeat=restarted.observe(capture('2026-12-10',[1,2,3]),{});
 assert.equal(repeat.accumulated,true);assert.equal(restarted.exportRecords().length,2);
 assert.equal(createBreadthDailyTracker({storeRoot:root}).exportRecords().length,2);
});

test('same-date identity conflict persists as conflict, never a silent winner',t=>{
 const root=path.join(tmp(t,'fayo-breadth-conflict-'),'journal');
 const tracker=createBreadthDailyTracker({storeRoot:root,authorize:()=>true});
 tracker.observe(capture('2026-12-08',[1,2,-1]),{});
 const conflict=tracker.observe(capture('2026-12-08',[-1,-2,1]),{});
 assert.equal(conflict.day.status,'conflict');assert.equal(conflict.day.up,null);
 const restarted=createBreadthDailyTracker({storeRoot:root,authorize:()=>true});
 const read=restarted.read(['2026-12-08']);
 assert.equal(read.observedDays,0);assert.equal(read.unknownDays,1);
 assert.equal(restarted.exportRecords().length,2);
});

test('unauthorized or corrupt store fails closed and never claims accumulation',t=>{
 const root=path.join(tmp(t,'fayo-breadth-auth-'),'journal');
 const denied=createBreadthDailyTracker({storeRoot:root,authorize:()=>false});
 const out=denied.observe(capture('2026-12-08',[1,-1]),{});
 assert.equal(out.accumulated,false);assert.equal(out.observedDays,0);
 assert.equal(out.persistence.status,'blocked');assert.equal(out.persistence.restartSafe,false);
 assert.equal(createBreadthDailyTracker({storeRoot:root}).exportRecords().length,0);
 // Foreign event in the dedicated journal: load is blocked, history unclaimed.
 const store=require('../src/core/research-workspace-store');
 const foreign=path.join(tmp(t,'fayo-breadth-foreign-'),'journal');
 store.appendEvent(foreign,'diagnostic',{type:'something-else'},{requestId:'foreign_event_1'});
 const blocked=createBreadthDailyTracker({storeRoot:foreign,authorize:()=>true});
 assert.equal(blocked.read().persistence.status,'blocked');
 assert.match(blocked.read().persistence.reason,/foreign/);
 assert.equal(blocked.observe(capture('2026-12-08',[1,-1]),{}).accumulated,false);
 // Tampered stored record (digest mismatch) is likewise rejected on load.
 const tamperedRoot=path.join(tmp(t,'fayo-breadth-tamper-'),'journal');
 const good=projectBreadthDay(capture('2026-12-08',[1,-1]));
 store.appendEvent(tamperedRoot,'diagnostic',
  {type:'market-breadth-daily-record',record:{...good,up:99}},{requestId:'breadth_tampered_1'});
 const tampered=createBreadthDailyTracker({storeRoot:tamperedRoot,authorize:()=>true});
 assert.equal(tampered.read().observedDays,0);
 assert.match(tampered.read().persistence.reason,/invalid-record/);
});

test('original research entry persists breadth via breadthDailyRoot without extra fetch',async t=>{
 const {researchLiveMarket}=require('../src/core/live-market-research');
 const root=path.join(tmp(t,'fayo-breadth-entry-'),'journal');
 let calls=0;
 const run=(date,pcts)=>researchLiveMarket({now:Date.parse(date+'T07:06:00.000Z'),
  breadthDailyRoot:root,breadthDailyAuthorize:()=>true,
  breadthExpectedDates:['2026-12-08','2026-12-09','2026-12-10'],
  fetchSnapshot:async()=>{calls++;return capture(date,pcts);}});
 const first=await run('2026-12-08',[-1,-2,1]);
 assert.equal(first.breadthDaily.persistence.status,'stored');
 const second=await run('2026-12-10',[1,2,3]);
 assert.equal(calls,2);assert.equal(second.breadthDaily.observedDays,2);
 assert.equal(second.breadthDaily.unknownDays,1);assert.equal(second.rankingModified,false);
 // The journal alone (fresh tracker = restart) carries both days.
 assert.equal(createBreadthDailyTracker({storeRoot:root}).read().observedDays,2);
});

// --- scanCode frozen-archive readback ---
const {encodeScanStages}=require('../src/core/candidate-scan-coverage');
const {captureProducerPublication,freezeProducerPublication,readFrozenScanStage}=require('../src/core/pick-producer-freeze');
const scanDay='2026-11-20',scanAt=Date.parse(scanDay+'T10:10:00+08:00');
function publishScan(root,scanStages,capturedAt=scanAt){
 const sourceContext={day:scanDay,snapshotVersion:'c'.repeat(64),receivedAt:scanAt-60000,
  finishedAt:capturedAt,...(scanStages===undefined?{}:{scanStages})};
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:scanDay,
  rows:[{code:'600000',name:'原研究',price:10,quoteSource:'tencent',tradeDate:scanDay,
   quoteAt:scanAt-500,receivedAt:scanAt-250,priceBasis:'unadjusted',canTrade:false}],
  strategyVersion:'original-native-rule',ruleFingerprint:'a'.repeat(64),sourceContext},{capturedAt});
 return freezeProducerPublication(root,publication,{now:capturedAt,authorize:()=>true});
}
const scanArchive=()=>encodeScanStages(new Map([['600000','published'],['000001','not-scored']]),
 {day:scanDay,snapshotVersion:'c'.repeat(64),receivedAt:scanAt-60000,finishedAt:scanAt});

test('historical scanCode reads the frozen archive after restart',async t=>{
 const root=path.join(tmp(t,'fayo-scan-frozen-'),'picks');
 publishScan(root,scanArchive());
 // No in-memory state involved: pure journal readback.
 const hit=readFrozenScanStage({root,day:scanDay,code:'600000'});
 assert.equal(hit.stage,'published');assert.equal(hit.status,'valid');
 assert.equal(hit.source,'frozen-candidate-pool-archive');
 assert.equal(hit.rejectionCauseVerified,false);assert.ok(hit.freezeHash);
 assert.equal(readFrozenScanStage({root,day:scanDay,code:'000001'}).stage,'not-scored');
 assert.equal(readFrozenScanStage({root,day:scanDay,code:'600009'}).stage,'outside-received-universe');
 const missing=readFrozenScanStage({root,day:'2026-11-19',code:'600000'});
 assert.equal(missing.stage,'not-recorded');assert.equal(missing.status,'unknown');
 assert.equal(readFrozenScanStage({root,day:'2026-02-30',code:'600000'}).status,'invalid-day');
 assert.equal(readFrozenScanStage({root,day:scanDay,code:'bad'}).status,'invalid-code');
 // Same read through the original workspace job (server scanDay path).
 const reply=await require('../src/server/research-workspace-job').runWorkspaceJob(
  {root,action:'scan-stage-read',day:scanDay,code:'000001'});
 assert.equal(reply.ok,true);assert.equal(reply.result.stage,'not-scored');
});

test('legacy or conflicting latest freeze fails closed, never falls back to an earlier scan',t=>{
 const legacyRoot=path.join(tmp(t,'fayo-scan-legacy-'),'picks');
 publishScan(legacyRoot,undefined);
 const legacy=readFrozenScanStage({root:legacyRoot,day:scanDay,code:'600000'});
 assert.equal(legacy.stage,'unknown');assert.equal(legacy.status,'unknown');
 const root=path.join(tmp(t,'fayo-scan-conflict-'),'picks');
 publishScan(root,scanArchive());
 const tampered=structuredClone(scanArchive());tampered.groups.published='600001';
 publishScan(root,tampered,scanAt+60000);
 const out=readFrozenScanStage({root,day:scanDay,code:'600000'});
 assert.equal(out.stage,'unknown');assert.equal(out.status,'conflict');
 assert.equal(out.freezeCount,2);
});

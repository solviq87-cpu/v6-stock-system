'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildSystemReadiness,PROTOCOL}=require('../src/core/system-readiness');
const now=Date.parse('2026-11-25T10:00:00+08:00');
const quote=(patch={})=>({price:10,quoteSource:'tencent',quoteAt:now-15000,receivedAt:now-100,canTrade:true,...patch});
const row=(result,id)=>result.components.find(x=>x.id===id);
test('readiness retains actual writer times, does not expose private details or create success on reads',()=>{
 const taskRows={trendScan:{ok:false,done:'fail',lastAttemptAt:now-20,lastSuccessAt:now-100,error:'secret /private/path'}};
 const input={now,version:'fixture',session:{trading:true},taskRows,risk:{lastObservedAt:now-100,lastError:'private password',accountChecks:{pool:now-10,pre:now-20},accountErrors:{pool:'private /tmp/account'}}};
 const before=structuredClone(input),a=buildSystemReadiness(input),b=buildSystemReadiness({...input,now:now+10});
 assert.equal(a.protocol,PROTOCOL);assert.equal(a.readOnly,true);assert.equal(a.canTrade,false);assert.equal(a.canNotify,false);assert.equal(a.writesAccount,false);
 assert.equal(row(a,'task/trendScan').status,'failed');assert.equal(row(a,'task/trendScan').lastSuccessAt,now-100);
 assert.equal(row(b,'task/trendScan').lastSuccessAt,now-100);assert.equal(row(a,'task/kbf').lastSuccessAt,null);
 assert.equal(row(a,'risk-observation').status,'failed');assert.equal(row(a,'risk-observation').lastSuccessAt,now-100);
 assert.doesNotMatch(JSON.stringify(a),/secret|private password|\/private\/path|\/tmp\/account/);assert.deepEqual(input,before);
 assert.ok(a.dependencies.every(d=>d.ready===false));
});
test('exact original quote age boundary, invalid reception, fake or readonly observations and closed snapshots stay distinct',()=>{
 const run=(quotes,trading=true)=>row(buildSystemReadiness({now,session:{trading},quoteRows:quotes}),'quotes');
 assert.equal(run([quote()]).status,'normal');assert.equal(run([quote()]).latestOriginalQuoteAt,now-15000);
 for(const q of [quote({quoteAt:now-15001}),quote({quoteAt:now+1}),quote({quoteAt:null}),quote({receivedAt:null}),quote({receivedAt:now+1}),quote({canTrade:false,readOnlyBackup:true}),quote({synthetic:true})]){
  const actual=run([q]);assert.equal(actual.status,'missing-data');assert.equal(actual.tradePermissionCertified,false);
 }
 const stale=run([quote({quoteAt:now-86400000})],false);assert.equal(stale.status,'historical-snapshot');assert.equal(stale.latestOriginalQuoteAt,now-86400000);
 assert.equal(run([]).status,'unverified');assert.equal(run([quote(),quote({quoteAt:null})]).coverage.universeCoverage,null);
});
test('shared worker diagnostic exposes fixed declarations without promising RSS, load or delivery',()=>{
 const worker={available:true,background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:2,declaredOldGenerationSizeMb:576},
  risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:1,declaredOldGenerationSizeMb:128},jobs:[{secret:'must not escape'}]};
 const a=buildSystemReadiness({now,worker,notificationConfigured:true});
 assert.equal(row(a,'worker-budget').status,'normal');assert.equal(row(a,'worker-budget').lastSuccessAt,null);
 assert.equal(row(a,'worker-budget').productionLoadCertified,false);assert.equal(row(a,'worker-budget').processRssCertified,false);
 assert.equal(row(a,'notification').status,'unverified');assert.equal(row(a,'notification').deliveryCertified,false);
 assert.doesNotMatch(JSON.stringify(a),/must not escape/);
 worker.background.active=3;assert.equal(row(buildSystemReadiness({now,worker}),'worker-budget').status,'unverified');
});
test('replica, absent inputs, future writer times and insufficient samples cannot claim operational success',()=>{
 const r=buildSystemReadiness({now,replica:true,taskRows:{trendScan:{ok:true,done:'yield',lastAttemptAt:now+1,lastSuccessAt:now+1}},
  background:{lastResult:{status:'collected'},lastSuccessAt:now},plans:{status:'observing',lastSuccessAt:now},feedback:{status:'submitted',lastSuccessAt:now}});
 for(const id of ['risk-observation','plan-observer','history-financial','feedback'])assert.equal(row(r,id).status,'unconfigured');
 assert.equal(row(r,'task/trendScan').status,'unverified');assert.equal(row(r,'task/trendScan').lastAttemptAt,null);
});

test('explicit source conflicts cannot certify current or closed-session observations',()=>{
 for(const flag of [{sourceConflict:true},{conflict:true},{evidenceStatus:'conflict'},{quoteStatus:'conflict'}]){
  for(const trading of [true,false]){
   const input={now,session:{trading},quoteRows:[quote(flag)]};
   const actual=row(buildSystemReadiness(input),'quotes');
   assert.equal(actual.status,'missing-data');assert.equal(actual.reasonCodes[0],'QUOTE_SOURCE_CONFLICT');
   assert.equal(actual.coverage.conflictingRows,1);assert.equal(actual.coverage.invalidOrUnknown,1);
   assert.equal(actual.coverage.recentOriginal,0);assert.equal(actual.coverage.datedHistorical,0);
   assert.equal(actual.latestOriginalQuoteAt,null);assert.equal(actual.lastSuccessAt,null);
   assert.equal(actual.tradePermissionCertified,false);
  }
 }
 const mixed=row(buildSystemReadiness({now,session:{trading:true},quoteRows:[quote(),quote({sourceConflict:true,quoteAt:now-1,receivedAt:now})]}),'quotes');
 assert.equal(mixed.status,'missing-data');assert.equal(mixed.coverage.recentOriginal,1);assert.equal(mixed.coverage.conflictingRows,1);
 assert.equal(mixed.latestOriginalQuoteAt,now-15000);assert.equal(mixed.lastSuccessAt,now-100);
});

test('a completed yielding periodic task needs its own success receipt, not an older or impossible timestamp',()=>{
 const inspect=patch=>row(buildSystemReadiness({now,taskRows:{trendScan:{ok:true,done:'yield',lastAttemptAt:now-10,lastSuccessAt:now-10,...patch}}}),'task/trendScan');
 assert.equal(inspect({}).status,'normal');
 const older=inspect({lastSuccessAt:now-100});assert.equal(older.status,'unverified');
 assert.equal(older.lastSuccessAt,now-100);assert.equal(older.reasonCodes[0],'TASK_CURRENT_SUCCESS_UNVERIFIED');
 for(const lastSuccessAt of [now-5,now+1]){
  const bad=inspect({lastSuccessAt});assert.equal(bad.status,'unverified');assert.equal(bad.lastSuccessAt,null);
  assert.equal(bad.reasonCodes[0],'TASK_RECEIPT_TIME_CONFLICT');
 }
 const missing=inspect({lastSuccessAt:null});assert.equal(missing.status,'unverified');assert.equal(missing.lastSuccessAt,null);
 const failed=inspect({ok:false,done:'fail',lastSuccessAt:now-5});assert.equal(failed.status,'failed');assert.equal(failed.lastSuccessAt,null);
 const empty=inspect({done:'empty',lastSuccessAt:now-100});assert.equal(empty.status,'missing-data');assert.equal(empty.lastSuccessAt,now-100);
 const noAttempt=inspect({lastAttemptAt:null});assert.equal(noAttempt.status,'unverified');assert.equal(noAttempt.lastSuccessAt,null);
});

test('risk health requires both original account checks to belong to the completed observation',()=>{
 const inspect=patch=>row(buildSystemReadiness({now,risk:{running:false,attemptSequence:2,completedSequence:2,lastAttemptAt:now-40,lastObservedAt:now-20,accountChecks:{pool:now-30,pre:now-25},...patch}}),'risk-observation');
 assert.equal(inspect({}).status,'normal');
 for(const checks of [{pool:now-30},{pool:now-10,pre:now-25},{pool:now-30,pre:now+1}]){
  const actual=inspect({accountChecks:checks});assert.equal(actual.status,'unverified');
  assert.equal(actual.reasonCodes[0],'RISK_ACCOUNT_RECEIPTS_UNVERIFIED');
  assert.equal(actual.lastSuccessAt,now-20);assert.equal(actual.riskSafetyCertified,false);
 }
 assert.equal(inspect({accountErrors:{pre:'private /tmp/account'}}).status,'failed');
});


test('historical completion receipts cannot certify an in-flight or mismatched current task',()=>{
 const risk={running:false,attemptSequence:3,completedSequence:3,lastAttemptAt:now-40,lastObservedAt:now-10,accountChecks:{pool:now-30,pre:now-20}};
 const plan={status:'observing',running:false,attemptSequence:2,completedSequence:2,lastAttemptAt:now-20,lastCompletedAt:now-5,lastSuccessAt:now-21};
 const a={kind:'history',code:'600000',day:'2026-11-25',at:now-50};
 const background={running:false,lastAttempt:a,lastResult:{...a,status:'collected',completedAt:now-20},lastSuccessAt:now-20};
 const attemptHash='a'.repeat(64),feedback={status:'submitted',running:false,lastAttempt:{day:'2026-11-25',recordedAt:now-30,attemptHash},lastResult:{day:'2026-11-25',attemptHash,status:'submitted',recordedAt:now-10},lastSuccessAt:now-10};
 const inspect=(key,value,id)=>row(buildSystemReadiness({now,[key]:value}),id);
 assert.equal(inspect('risk',risk,'risk-observation').status,'normal');
 for(const patch of [{running:true},{completedSequence:2},{lastAttemptAt:now-25},{attemptSequence:undefined}])assert.equal(inspect('risk',{...risk,...patch},'risk-observation').status,'unverified');
 assert.equal(inspect('plans',plan,'plan-observer').status,'normal');
 for(const patch of [{running:true},{completedSequence:1},{lastCompletedAt:now-30},{lastSuccessAt:now+1}])assert.equal(inspect('plans',{...plan,...patch},'plan-observer').status,'unverified');
 assert.equal(inspect('background',background,'history-financial').status,'normal');
 assert.equal(inspect('background',{...background,lastAttempt:{...a,at:now-5}},'history-financial').status,'unverified');
 assert.equal(inspect('background',{...background,lastSuccessAt:now-21},'history-financial').status,'unverified');
 assert.equal(inspect('feedback',feedback,'feedback').status,'normal');
 assert.equal(inspect('feedback',{...feedback,lastAttempt:{...feedback.lastAttempt,attemptHash:'b'.repeat(64)}},'feedback').status,'unverified');
 assert.equal(inspect('feedback',{...feedback,lastResult:{status:'unrecorded-next-day'}},'feedback').status,'unverified');
});

test('eight receipt groups retain missing, fault, degraded and unconfigured states without certifying production',()=>{
 const empty=buildSystemReadiness({now});
 const summary=empty.selfCheck;
 assert.equal(summary.scope,'original-runtime-receipts-only');
 assert.equal(summary.modules.length,8);
 assert.equal(new Set(summary.modules.map(m=>m.id)).size,8);
 assert.deepEqual(summary.counts,{normal:0,degraded:0,fault:0,unconfigured:0,unchecked:8});
 assert.equal(summary.status,'unchecked');assert.equal(summary.productionCertified,false);
 assert.equal(summary.tradePermissionCertified,false);
 const componentIds=summary.modules.flatMap(m=>m.componentIds);
 assert.equal(new Set(componentIds).size,componentIds.length);
 assert.deepEqual([...componentIds].sort(),empty.components.map(c=>c.id).sort());
 const get=(input,id)=>buildSystemReadiness({now,...input}).selfCheck.modules.find(m=>m.id===id);
 assert.equal(get({session:{trading:true},quoteRows:[quote()]},'market').status,'normal');
 assert.equal(get({session:{trading:false},quoteRows:[quote()]},'market').status,'degraded');
 assert.equal(get({session:{trading:true},quoteRows:[quote({sourceConflict:true})]},'market').status,'fault');
 assert.equal(get({replica:true},'risk').status,'unconfigured');
 assert.equal(get({notificationConfigured:false},'notifications').status,'unconfigured');
 assert.equal(get({taskRows:{trendScan:{ok:false,done:'fail',lastAttemptAt:now}}},'strategy').status,'fault');
 assert.equal(get({taskRows:{trendScan:{ok:true,done:'yield',lastAttemptAt:now,lastSuccessAt:now}}},'strategy').status,'unchecked');
 const fault=buildSystemReadiness({now,session:{trading:true},quoteRows:[quote({sourceConflict:true})],replica:true});
 assert.equal(fault.selfCheck.status,'fault');assert.equal(fault.canTrade,false);
 assert.equal(fault.selfCheck.counts.fault,1);
 assert.equal(Object.values(fault.selfCheck.counts).reduce((a,b)=>a+b,0),8);
 assert.equal(fault.writesAccount,false);
});

// H09/H11: existing diagnostics must preserve timing populations and pressure semantics.
test('H11 readiness keeps elapsed and batch timing populations separate and verifies counts',()=>{
 const {createRuntimeTrace}=require('../src/core/runtime-trace');let mono=0;
 const trace=createRuntimeTrace({clock:()=>now,monotonic:()=>mono});
 trace.sync('factor.evaluate',()=>{mono+=2;});const b=trace.batch('factor.evaluate');b.run(()=>{mono+=4;});b.run(()=>{mono+=6;});b.end();
 const s=trace.summary(),project=input=>buildSystemReadiness({now,trace:input}).runtimeTrace;
 const r=project(s),timing=r.timingBreakdown.hooks.find(x=>x.stage==='factor.evaluate');
 assert.equal(r.legacyDurationBasis,'mixed-elapsed-and-batch-totals');assert.equal(r.timingBreakdown.status,'observed');
 assert.deepEqual(timing.elapsedSpan,{samples:1,timedSamples:1,p50Ms:2,p95Ms:2});
 assert.deepEqual(timing.sumOfActualCalls,{samples:1,timedSamples:1,p50Ms:10,p95Ms:10});
 assert.equal(r.timingBreakdown.endToEndCertified,false);
 const legacy={...s};delete legacy.timingBreakdown;assert.equal(project(legacy).timingBreakdown.status,'not-observed');
 for(const mutate of [x=>{x.timingBreakdown[0].stage=x.timingBreakdown[1].stage;},x=>{x.timingBreakdown.find(v=>v.stage==='factor.evaluate').elapsedSpan.samples=2;},x=>{x.timingBreakdown.find(v=>v.stage==='factor.evaluate').sumOfActualCalls.p95Ms=-1;},x=>{x.observedSpanCount++;}]){
  const bad=structuredClone(s);mutate(bad);assert.equal(project(bad).timingBreakdown.status,'invalid-evidence');assert.deepEqual(project(bad).timingBreakdown.hooks,[]);
 }
});
test('H09 impossible worker occupancy is unknown; full slots do not certify host exhaustion',()=>{
 const worker={available:true,background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:2,declaredOldGenerationSizeMb:576},risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:1,declaredOldGenerationSizeMb:128}};
 const get=value=>row(buildSystemReadiness({now,worker:value}),'worker-budget');
 assert.deepEqual(get(worker).admissionPressure,{background:'full',risk:'full'});assert.equal(get(worker).productionLoadCertified,false);
 for(const [lane,patch] of [['background',{active:0,declaredOldGenerationSizeMb:192}],['background',{active:1,declaredOldGenerationSizeMb:500}],['risk',{active:1,declaredOldGenerationSizeMb:1}],['risk',{active:0,declaredOldGenerationSizeMb:128}]]){
  const invalid=get({...worker,[lane]:{...worker[lane],...patch}});assert.equal(invalid.status,'unverified');assert.equal(invalid.admissionPressure,null);
 }
});

test('H05 readiness only exposes reconciled local market-to-publication samples',()=>{
 const {createRuntimeTrace}=require('../src/core/runtime-trace');let at=now-1000;
 const t=createRuntimeTrace({clock:()=>at,monotonic:()=>at});
 t.sync('task.pool',()=>{t.sync('market.universe',()=>{at+=3;});at+=5;t.sync('candidate.publish',()=>{at+=7;});});
 const s=t.summary(),get=value=>buildSystemReadiness({now,trace:value}).runtimeTrace.marketPublicationTiming;
 assert.equal(get(s).pairedSamples,1);assert.equal(get(s).p95Ms,12);assert.equal(get(s).realRerankLatencyMs,null);
 const bad=structuredClone(s);bad.marketPublicationTiming.pairedSamples=5;assert.equal(get(bad).status,'invalid-evidence');
 const old={...s};delete old.marketPublicationTiming;assert.equal(get(old).status,'not-observed');
 const legacy={...s,marketPublicationTiming:{...s.marketPublicationTiming,scope:'retained-original-sibling-spans-only'}};assert.equal(get(legacy).status,'not-observed');
 const wrongClock=structuredClone(s);wrongClock.marketPublicationTiming.clockBasis='local-wall-receipt-times';assert.equal(get(wrongClock).status,'invalid-evidence');
});

test('H09/H11 readiness respects the shared adaptive limit and existing draining workers',()=>{
 const worker={scope:'declared-worker-v8-old-generation-only',available:true,background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,declaredOldGenerationSizeMb:192},
  risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:0},
  adaptiveAdmission:{enabled:true,mode:'limited',maxNewBackgroundWorkers:1,riskReservationChanged:false,hostCapacityCertified:false,
   localObservation:{mode:'limited',status:'observed',sample:{logicalCpus:4,availableBytes:400*1024*1024},cooldownMs:60000}}};
 const get=w=>row(buildSystemReadiness({now,worker:w}),'worker-budget');
 const r=get(worker);assert.equal(r.status,'normal');assert.equal(r.adaptiveAdmission.backgroundLimit,1);
 assert.deepEqual(r.declaredAdmissionPressure,{background:'slots-available',risk:'slots-available'});
 assert.deepEqual(r.admissionPressure,{background:'full',risk:'slots-available'});
 assert.equal(r.adaptiveAdmission.backgroundState,'at-limit');assert.equal(r.adaptiveAdmission.currentResourceSampleCertified,false);
 const draining=get({...worker,background:{...worker.background,active:2,declaredOldGenerationSizeMb:384}});
 assert.equal(draining.adaptiveAdmission.backgroundState,'draining');assert.equal(draining.admissionPressure.background,'full');
 const unknown=structuredClone(worker);unknown.adaptiveAdmission.localObservation={mode:'limited',status:'clock-unverified',sample:null,cooldownMs:60000};
 assert.equal(get(unknown).admissionPressure.background,'full');assert.equal(get(unknown).adaptiveAdmission.localObservation.availableBytes,null);
 const nested=structuredClone(worker);nested.adaptiveAdmission.localObservation=null;assert.equal(get(nested).admissionPressure.background,'full');
 const disabled=structuredClone(worker);disabled.adaptiveAdmission={enabled:false,mode:'disabled-or-unavailable',maxNewBackgroundWorkers:2,localObservation:null,riskReservationChanged:false,hostCapacityCertified:false};
 assert.equal(get(disabled).admissionPressure.background,'slots-available');assert.equal(get(disabled).adaptiveAdmission.status,'disabled');
 for(const mutate of [w=>{w.adaptiveAdmission.maxNewBackgroundWorkers=2;},w=>{w.adaptiveAdmission.riskReservationChanged=true;},w=>{w.adaptiveAdmission.localObservation.mode='normal';},w=>{w.adaptiveAdmission.localObservation.sample.availableBytes=-1;}]){
  const bad=structuredClone(worker);mutate(bad);const report=get(bad);
  assert.equal(report.status,'unverified');assert.equal(report.admissionPressure,null);assert.equal(report.adaptiveAdmission.status,'invalid-evidence');
 }
});

test('recent cross-date observations are historical in readiness and preserve the actual reason',()=>{
 const at=Date.parse('2026-11-07T00:00:01+08:00');
 const old={code:'600519',price:10,quoteSource:'tencent',quoteAt:at-2000,receivedAt:at};
 const report=buildSystemReadiness({now:at,session:{trading:true},quoteRows:[old]});
 const component=report.components.find(x=>x.id==='quotes');
 assert.equal(component.coverage.recentOriginal,0);assert.equal(component.coverage.datedHistorical,1);
 assert.equal(component.diagnosticReasonCounts['different-trade-date'],1);
 assert.equal(component.status,'missing-data');
});

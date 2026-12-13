'use strict';
// Only new intake/candidate boundaries. Explicit synthetic source records are
// kept synthetic and therefore MUST NOT produce four-class research candidates.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const R=path.resolve(__dirname,'../../../../..'),S=require(path.join(R,'V6_BO/src/core/research-workspace-store'));
const K=require(path.join(R,'V6_BO/src/core/research-knowledge-index')),W=require(path.join(R,'V6_BO/src/core/research-workspace'));
const {makeHypothesisOperations,projectHypotheses,TYPE}=require('./consumer.cjs');
const {SYSTEMS}=require(path.join(R,'V6_BO/src/core/independent-strategy-attribution'));
if(process.env.DTL54_CONTROL_AUTHORIZED!=='bounded-reviewed-once'||process.argv.length!==3)throw Error('需要已单独批准的有界控制入口');
const P=process.argv[2],input=path.join(P,'synthetic-source'),output=path.join(P,'candidate-journal'),t0=Date.now()-10000;
const result={schemaVersion:1,classification:'explicit-artificial-new-intake-boundaries-not-four-class-market-research',controls:[],failure:null,
 realHistoricalSamples:0,modelsInvoked:0,oldStudiesRerun:false,positiveFourClassPath:'not-executed-requires-qualified-frozen-common-cohort',newFees:0};
const control=(id,fn)=>{const row={id,passed:false};result.controls.push(row);row.actual=fn();row.passed=true;};
let ops,first;
try{
 control('empty-source-persists-explicit-needs-data',()=>{
  ops=makeHypothesisOperations({workspaceRoot:input,journalRoot:output});first=ops.runOnce({asOf:t0});
  assert.equal(first.result.state,'needs-data');assert.equal(first.result.reason,'NO_ANALYSIS_RECEIPTS');assert.deepEqual(first.result.hypotheses,[]);
  assert.equal(S.readEvents(output).length,1);return {eventHash:first.eventHash,state:first.result.state};
 });
 control('same-identity-confirms-durable-reuse-without-new-time',()=>{
  const r=ops.runOnce({asOf:t0+1});assert.equal(r.reused,true);assert.equal(r.eventHash,first.eventHash);
  assert.equal(r.result.asOf,t0);assert.equal(S.readEvents(output).length,1);return {sameHash:true,originalEvidenceCutoff:r.result.asOf,newEvents:0};
 });
 control('fresh-process-reads-candidate-state-without-running-statistics',()=>{
  const r=cp.spawnSync(process.execPath,['--max-old-space-size=128',path.join(__dirname,'consumer.cjs'),'view',input,output],{encoding:'utf8',timeout:5000});
  fs.writeFileSync(path.join(P,'view.stdout.raw'),r.stdout,{flag:'wx',mode:0o600});fs.writeFileSync(path.join(P,'view.stderr.raw'),r.stderr,{flag:'wx',mode:0o600});
  assert.equal(r.status,0);const view=JSON.parse(r.stdout);assert.equal(view.records[0].eventHash,first.eventHash);assert.equal(view.records[0].sourceCurrent,true);
  return {childExit:r.status,sameHash:true,newEvents:0};
 });
 control('explicit-synthetic-source-is-excluded-not-cleared',()=>{
  const d={asOf:t0+100,tradeDate:new Date(t0+100).toISOString().slice(0,10),symbol:'600000',provider:'tencent',synthetic:true,sampleSet:'test',
   researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false,systems:[],bars:[]};
  S.appendEvent(input,'analysis',d,{requestId:'dtl54_explicit_synthetic_source',now:t0+100});
  const r=ops.runOnce({asOf:t0+200});assert.equal(r.result.state,'needs-data');assert.equal(r.result.hypotheses.length,0);
  assert.equal(r.result.quarantinedAnalysisCount,1);assert.equal(S.readEvents(input)[0].data.synthetic,true);
  assert.notEqual(r.eventHash,first.eventHash);return {state:r.result.state,quarantinedAnalyses:1,syntheticFlagPreserved:true};
 });
 control('historical-prefix-reuses-original-empty-evidence',()=>{
  const r=ops.runOnce({asOf:t0});assert.equal(r.reused,true);assert.equal(r.eventHash,first.eventHash);
  assert.equal(r.result.sourceAnalysisCount,0);return {sameOldHash:true,lateSourceNotBackfilled:true};
 });
 control('original-storage-review-retains-metadata-but-timeline-is-not-connected',()=>{
  const n=S.readEvents(output).length,view=W.workspaceView(output,{}, {now:Date.now()});
  assert.equal(view.timeline.length,0);assert.equal(view.storageReview.records.rows.filter(e=>e.kind==='diagnostic').length,n);
  assert.equal(view.knowledgeIndex.rows.length,0);assert.equal(view.researchProblems.total,0);
  return {diagnosticMetadataInOriginalStorageReview:n,originalTimelineProjection:0,knowledgeIndexed:0,forecastProblems:0,formalConfiguredRootNotConnected:true};
 });
 control('candidate-is-not-disguised-as-knowledge-or-forecast',()=>{
  const events=S.readEvents(output),n=events.length;let rejected=false;
  try{K.saveKnowledge(output,{action:'record-knowledge',requestId:'dtl54_must_not_fake_knowledge',expectedRevision:n,
   value:{sourceId:events.at(-1).hash,previousId:null,validUntil:Date.now()+60000}},{beforeCommit:()=>true});}
  catch(e){rejected=e.code==='KNOWLEDGE_SOURCE';}
  assert.equal(rejected,true);assert.equal(S.readEvents(output).length,n);
  assert.throws(()=>makeHypothesisOperations({workspaceRoot:input,journalRoot:input}));
  assert.throws(()=>makeHypothesisOperations({workspaceRoot:input,journalRoot:output,settings:{horizon:2}}));
  return {originalKnowledgeRejectsUnsupportedType:true,eventsUnchanged:n,overlapAndInvalidHorizonRejected:true};
 });
 control('corrupt-source-chain-is-not-saved-as-new-hypothesis',()=>{
  const original=path.join(input,'000001.json'),raw=fs.readFileSync(original),n=S.readEvents(output).length;
  fs.writeFileSync(path.join(P,'synthetic-source-before-corruption.json'),raw,{flag:'wx',mode:0o600});
  fs.writeFileSync(original,'{explicit synthetic corruption',{mode:0o600});
  assert.throws(()=>ops.runOnce());assert.equal(S.readEvents(output).length,n);
  return {rejected:true,candidateEventsUnchanged:n,onlyNewPrivateSyntheticFixtureCorrupted:true};
 });
 control('pure-mock-post-gate-four-class-reference-projection-not-real-intake',()=>{
  // No S.appendEvent, original scorer or qualification is invoked in this unit.
  // Mock purpose flags remain set. These are NOT claimed journal receipts.
  const versions=Object.fromEntries(SYSTEMS.map(s=>[s,'mock-unit-v1'])),scopeFingerprint=S.digest('mock-scope'),costFingerprint=S.digest('mock-cost');
  const group={id:S.digest('mock-group'),provider:'mock-not-vendor',regime:'mock',horizon:1,versions,costFingerprint,scopeFingerprint,rows:[]},events=[],rows=[];
  for(let i=0;i<4;i++){
   const symbol='60000'+i,verdict=i<2?'pass':'fail',net=i%2?-1:1,evidence=[];
   for(const system of SYSTEMS){
    const runId=S.digest(['mock-run',i,system]),entry=S.digest(['mock-entry',i,system]),exit=S.digest(['mock-exit',i,system]);evidence.push(runId);
    for(const id of [runId,entry,exit])events.push({kind:'unit-mock-not-journal-record',hash:id,inputHash:S.digest(id),data:{symbol,provider:group.provider,synthetic:true}});
    rows.push({symbol,signalDate:'2026-11-02',entryDate:'2026-11-03',exitDate:'2026-11-04',provider:group.provider,horizon:1,scopeFingerprint,costFingerprint,
     system,version:versions[system],runId,entryOutcomeRunId:entry,exitOutcomeRunId:exit,signalAt:t0,recordedAt:t0,outcomeKnownAt:t0,synthetic:true});
   }
   group.rows.push({symbol,signalDate:'2026-11-02',entryDate:'2026-11-03',exitDate:'2026-11-04',netReturnPct:net,priceReturnPct:net+.1,
    verdicts:Object.fromEntries(SYSTEMS.map(s=>[s,verdict])),evidence});
  }
  const outcomeReview={selectedPositive:1,selectedNegative:1,rejectedPositive:1,rejectedNegative:1,selectedFlat:0,rejectedFlat:0,denominator:4};
  const projected=projectHypotheses(events,rows,{groups:[group]},{groups:[{id:group.id,status:'mock-not-statistical-evidence',systems:SYSTEMS.map(system=>({system,outcomeReview}))}]});
  assert.equal(projected.hypotheses.length,4);assert.equal(projected.unavailableGroups.length,0);
  for(const h of projected.hypotheses){assert.equal(h.status,'unverified-hypothesis-candidate');assert.deepEqual(h.fourClassCounts,{selectedPositive:1,selectedNegative:1,rejectedPositive:1,rejectedNegative:1});
   assert.equal(h.descriptiveContrast.difference,0);assert.equal(h.canTrain,false);assert.equal(h.autoPromotion,false);assert.equal(h.productionApproved,false);}
  const broken=structuredClone(group);broken.rows[0].evidence[0]='not-a-source-hash';
  const invalid=projectHypotheses(events,rows,{groups:[broken]},{groups:[{id:group.id,systems:SYSTEMS.map(system=>({system,outcomeReview}))}]});
  assert.ok(invalid.unavailableGroups.some(g=>g.reason==='ORIGINAL_MEMBER_REFERENCES_UNAVAILABLE'));
  assert.ok(events.every(e=>e.data.synthetic));assert.ok(rows.every(r=>r.synthetic));
  return {pureMockOnly:true,projectedSystems:4,classCountsPerSystem:[1,1,1,1],missingReferenceRejected:true,
   verifiedReadToCohortPositivePathExecuted:false,modelOrMarketCalculation:false};
 });
 control('original-maturity-boundary-changes-identity-once-not-daily',()=>{
  const source=path.join(P,'maturity-synthetic-source'),journal=path.join(P,'maturity-candidate-journal');
  const at=d=>Date.parse(d+'T16:30:00+08:00');
  S.appendEvent(source,'analysis',{schemaVersion:1,symbol:'600000',provider:'tencent',asOf:at('2026-11-02'),tradeDate:'2026-11-02',
   tradeDates:['2026-11-02','2026-11-03','2026-11-04'],systems:[],bars:[],synthetic:true,sampleSet:'test'},
   {requestId:'dtl54_maturity_negative_source',now:at('2026-11-02')});
  const original=S.readEvents(source)[0].hash,m=makeHypothesisOperations({workspaceRoot:source,journalRoot:journal,settings:{horizon:1}});
  const before=m.runOnce({asOf:at('2026-11-03')}),after=m.runOnce({asOf:at('2026-11-04')}),later=m.runOnce({asOf:at('2026-11-05')});
  assert.notEqual(before.eventHash,after.eventHash);assert.equal(later.reused,true);assert.equal(later.eventHash,after.eventHash);
  assert.equal(S.readEvents(source)[0].hash,original);assert.equal(S.readEvents(journal).length,2);
  assert.equal(after.result.hypotheses.length,0);assert.equal(after.result.quarantinedAnalysisCount,1);
  return {sameOriginalPrefix:true,newIdentityAtDeclaredMaturity:true,noDailyTimestampChurn:true,candidateEvents:2,
   explicitSyntheticStillExcluded:true,qualifiedPositivePathExecuted:false};
 });
 result.status='completed-new-intake-boundaries-and-pure-mock-unit-only';
}catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
result.loadedSources=Object.keys(require.cache).filter(p=>p.startsWith(R+path.sep)).sort().map(p=>({path:path.relative(R,p),sha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex')}));
fs.writeFileSync(path.join(P,'result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
process.stdout.write(JSON.stringify(result)+'\n');process.exitCode=result.failure?1:0;

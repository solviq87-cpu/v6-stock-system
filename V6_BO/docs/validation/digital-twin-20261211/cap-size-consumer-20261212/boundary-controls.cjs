'use strict';
// Only three reviewed defect families. No old12/hook6/528d execution or capacity evaluation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../../../../..'),S=require(path.join(ROOT,'V6_BO/src/core/research-workspace-store'));
const {makeCapacityOperations,qualified,reservation,confirmStoredEvent,settingsFor,STORE_LIMITS}=require('./consumer.cjs');
if(process.argv.length!==3||process.env.DTL40_BOUNDARY_CONTROL!=='bounded-once')throw Error('bounded new boundary controls only');
const PRIVATE=process.argv[2],old=path.join('/workspace/private-dtl','cap-size-consumer-new-consumer-wiring-once-20261212','artificial-inputs'),capture=path.join(old,'original-capture');
const read=n=>JSON.parse(fs.readFileSync(n,'utf8')),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const source={cohort:read(path.join(capture,'cohort-2026-11-09.json')),features:read(path.join(capture,'features-2026-11-09.json')),receipt:read(path.join(capture,'receipt-2026-11-09.json')),liquidity:read(path.join(old,'liquidity.json'))};
const evidence={};for(const [n,x]of Object.entries(source))evidence[n]={jsonSha256:hash(x)};
const result={schemaVersion:1,classification:'synthetic-new-consumer-boundary-controls-only',status:'running',controls:[],failure:null,
 inputOrigin:'Exact previously preserved artificial producer files read-only, no refreeze/old producer rerun',inputIdentities:evidence,
 capacityCalls:0,old12Rerun:false,hook6Rerun:false,old528dRerun:false,realHistoricalSamples:0,newFees:0};
function control(id,fn){const x={id,passed:false};result.controls.push(x);x.actual=fn();x.passed=true;}
const missing=path.join(PRIVATE,'missing-capture'),liquidity=path.join(PRIVATE,'missing-liquidity.json'),journal=path.join(PRIVATE,'durability-journal');
try{
 control('needs-data-reuse-reconfirms-directory-fsync',()=>{
  const ops=makeCapacityOperations({captureDir:missing,signalDay:'2026-11-09',liquidityFile:liquidity,journalRoot:journal});
  const original=fs.fsyncSync;let fail=true,dirCalls=0,first=false,second=false;
  fs.fsyncSync=fd=>{if(fs.fstatSync(fd).isDirectory()){dirCalls++;if(fail)throw Object.assign(Error('synthetic directory fsync EIO'),{code:'EIO'});}return original(fd);};
  try{try{ops.runOnce();}catch(e){first=e.code==='EIO';}assert.equal(first,true);assert.equal(S.readEvents(journal).length,1);
   try{ops.runOnce();}catch(e){second=e.code==='EIO';}assert.equal(second,true);assert.equal(S.readEvents(journal).length,1);
   fail=false;const r=ops.runOnce();assert.equal(r.reused,true);assert.equal(r.result.capacityModelCalls,0);assert.ok(dirCalls>=3);return {firstDirectoryFailure:first,reuseStillRejectsUndurable:second,afterRepairReused:r.reused,dirFsyncCalls:dirCalls,events:1};
  }finally{fs.fsyncSync=original;}
 });
 control('common-completed-reuse-helper-confirms-original-fsync',()=>{
  const j=path.join(PRIVATE,'completed-durability-control'),event=S.appendEvent(j,'diagnostic',{type:'dtl40-durability-control-only',synthetic:true,state:'synthetic-completed-persistence-control',capacityCalls:0},{requestId:'dtl40_completed_durability_control'}),original=fs.fsyncSync;
  let rejected=false,calls=0;
  fs.fsyncSync=fd=>{if(fs.fstatSync(fd).isDirectory()){calls++;throw Object.assign(Error('synthetic directory fsync EIO'),{code:'EIO'});}return original(fd);};
  try{try{confirmStoredEvent(j,event);}catch(e){rejected=e.code==='EIO';}assert.equal(rejected,true);}finally{fs.fsyncSync=original;}
  const reused=confirmStoredEvent(j,event);assert.equal(reused.reused,true);assert.equal(reused.hash,event.hash);return {unitOnlySyntheticEvent:true,directoryFailureRejects:rejected,dirFsyncCalls:calls,repairedReuseSameHash:true};
 });
 function changed(mutator){
  const x=structuredClone(source);mutator(x);
  const {fingerprint:oldCohort,...cohort}=x.cohort;x.cohort={...cohort,fingerprint:hash(cohort)};
  const {fingerprint:oldFeatures,...features}=x.features;features.cohortFingerprint=x.cohort.fingerprint;x.features={...features,fingerprint:hash(features)};
  const {integrity,...receipt}=x.receipt;receipt.cohortFingerprint=x.cohort.fingerprint;receipt.featureFingerprint=x.features.fingerprint;x.receipt={...receipt,integrity:hash(receipt)};
  const q=qualified(Object.fromEntries(Object.entries(x).map(([k,data])=>[k,{data}])),Date.now());
  assert.ok(q.reasons.some(r=>r.code==='ORIGINAL_CAPTURE_RECEIPT_OR_COHORT_REJECTED'));return {reasons:q.reasons,capacityCalls:0};
 }
 control('future-cohort-freeze-rejected-despite-self-consistent-seals',()=>changed(x=>{x.cohort.frozenAt=Date.now()+60000;}));
 control('same-day-cohort-freeze-must-equal-episode-original-cutoff',()=>changed(x=>{x.cohort.frozenAt-=1000;}));
 control('cohort-feed-must-match-original-price-feed',()=>changed(x=>{x.cohort.feed.provider='different-synthetic-provider';}));
 control('receipt-clock-must-equal-original-capture-clock',()=>changed(x=>{x.receipt.createdAt+=1;}));
 const f=source.features.features[0],config=settingsFor(),size={symbol:f.symbol,valueYuan:1000000000},prior={date:'2026-11-06',volume:100,amount:1000},joined=[{feature:f,size,prior}],partition={groups:[{id:'synthetic-budget-only',members:[{symbol:f.symbol}]}]},base={type:'synthetic-reservation-math-only',canTrade:false};
 const input={eventCount:0,storedBytes:0,base,joined,partition,config};
 control('finite-small-output-three-event-reservation-available',()=>{const r=reservation(input);assert.equal(r.ok,true);assert.equal(r.requiredEvents,3);return r;});
 control('1999-existing-events-backpressure-before-any-capacity',()=>{const r=reservation({...input,eventCount:1999});assert.equal(r.ok,false);assert.equal(r.reason,'EVENT_COUNT_RESERVE_UNAVAILABLE');return {...r,originalJournalNotFilledForTest:true,capacityCalls:0};});
 control('128MiB-near-full-backpressure-before-any-capacity',()=>{const r=reservation({...input,storedBytes:STORE_LIMITS.totalBytes-1});assert.equal(r.ok,false);assert.equal(r.reason,'TOTAL_BYTES_RESERVE_UNAVAILABLE');return {...r,capacityCalls:0};});
 control('oversized-prior-extra-cannot-create-unpersistable-result',()=>{const huge={...prior,syntheticExtra:'x'.repeat(STORE_LIMITS.eventBytes)};const r=reservation({...input,joined:[{feature:f,size,prior:huge}]});assert.equal(r.ok,false);assert.equal(r.reason,'SINGLE_EVENT_RESERVE_EXCEEDED');return {...r,capacityCalls:0};});
 control('registered-phase-still-reserves-result-and-failure',()=>{const r=reservation({...input,eventCount:1999,registered:true});assert.equal(r.ok,false);assert.equal(r.requiredEvents,2);return {...r,capacityCalls:0};});
 control('nonfinite-output-input-is-refused-before-capacity',()=>{const r=reservation({...input,joined:[{feature:f,size,prior:{...prior,amount:NaN}}]});assert.equal(r.ok,false);assert.equal(r.reason,'OUTPUT_NOT_FINITE_BOUNDED_JSON');return {...r,capacityCalls:0};});
 result.status='completed-reviewed-boundary-controls-only';
}catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
fs.writeFileSync(path.join(PRIVATE,'boundary-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(result));process.exitCode=result.failure?1:0;

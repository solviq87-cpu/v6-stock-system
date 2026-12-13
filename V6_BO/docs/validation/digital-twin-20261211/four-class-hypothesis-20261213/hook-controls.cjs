'use strict';
// Four opt-in hook controls only. The original monitor cycle is real; history,
// native operations and hypothesis factory are explicit stubs, not market work.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createArchiveMonitor}=require('../archive-monitor.cjs');
const ROOT=path.resolve(__dirname,'../../../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
if(process.argv.length!==3||process.env.DTL54_HOOK_AUTHORIZED!=='bounded-reviewed-once')throw Error('需要单独批准的4控制入口');
const P=process.argv[2],archive=path.join(P,'stub-plan'),output=path.join(P,'stub-monitor'),manifest=path.join(P,'hypotheses-input.json');
const save=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2)+'\n',{mode:0o600});
fs.mkdirSync(archive,{mode:0o700});
const plan={schemaVersion:1,provider:'tencent',paused:false,dailyLimit:1,tasks:[{symbol:'600000'}]};save(path.join(archive,'plan.json'),plan);
const input={schemaVersion:1,mode:'dtl54-hypotheses-monitor-input',workspaceRoot:path.join(P,'no-real-source'),settings:{horizon:5}};save(manifest,input);
const fixed=[path.join(__dirname,'../archive-monitor.cjs'),path.join(__dirname,'consumer.cjs')].map(f=>({f,sha256:sha(fs.readFileSync(f))}));
const guard=()=>{for(const x of fixed)assert.equal(sha(fs.readFileSync(x.f)),x.sha256);};
let ticks=0,factories=0,calls=0,native=0,fail=false,monitor;
const dependencies={runHistoryTick:async()=>{ticks++;return {status:'explicit-stub-awaiting-evidence'};},
 readHistoryStatus:()=>({asOf:Date.now(),rows:[{symbol:'600000',status:'pending',resultHash:null,seriesHead:null}]}),
 makeOperations:()=>({status:()=>({running:false}),runOnce:()=>{native++;throw Error('native must not run in this stub-plan group');}}),
 makeHypothesisOperations:options=>{factories++;assert.equal(options.workspaceRoot,input.workspaceRoot);assert.equal(options.journalRoot,path.join(output,'hypotheses-workspace'));
  return {runOnce:()=>{calls++;if(fail)throw Error('explicit stub consumer failure');return {updated:calls===1,reused:calls!==1,eventHash:'a'.repeat(64),
   result:{state:'needs-data',identity:'b'.repeat(64),hypotheses:[],sourceAnalysisCount:0,commonMatureCandidates:0,privatePath:'must-not-leak',privateCases:['must-not-leak']}};}};}};
const create=enabled=>createArchiveMonitor({archiveRoot:archive,monitorRoot:output,sourceCommit:'33ee0634c2e3241e6992a7baa47eb61a10959ea7',sourceGuard:guard,dependencies,...(enabled?{hypothesesManifestFile:manifest}:{})});
const result={schemaVersion:1,classification:'explicit-stub-only-hypotheses-hook-controls-not-consumer-or-market-study',controls:[],failure:null,
 realHistoricalSamples:0,actualNativeCalls:0,actualConsumerCalls:0,oldTenControlsRerun:false,newFees:0};
async function once(){assert.equal(monitor.runOnce().reason,'started');return monitor.drain();}
async function control(id,fn){const c={id,passed:false};result.controls.push(c);c.actual=await fn();c.passed=true;}
(async()=>{try{
 await control('default-no-call-no-fields-no-hypothesis-journal',async()=>{
  monitor=create(false);const r=await once();assert.equal(r.reason,'awaiting-current-projection');assert.equal(factories,0);assert.equal(calls,0);
  assert.equal(Object.hasOwn(r,'hypotheses'),false);assert.equal(Object.hasOwn(monitor.status().archiveMonitor,'lastHypotheses'),false);
  assert.equal(fs.existsSync(path.join(output,'hypotheses-workspace')),false);await monitor.close();
  return {factoryCalls:0,consumerCalls:0,extraField:false,journalCreated:false};
 });
 await control('explicit-same-cycle-calls-fixed-factory-and-reuses-stub',async()=>{
  monitor=create(true);const first=await once(),second=await once();assert.equal(factories,1);assert.equal(calls,2);
  assert.equal(first.hypotheses.status,'needs-data');assert.equal(second.hypotheses.reused,true);assert.equal(second.hypotheses.eventHash,first.hypotheses.eventHash);
  assert.deepEqual(second.hypotheses.counts,{hypotheses:0,sourceAnalyses:0,commonMatureCandidates:0});
  assert.equal(JSON.stringify(monitor.status()).includes('must-not-leak'),false);assert.equal(native,0);
  return {fixedFactoryCalls:1,stubConsumerCalls:2,stubIdentityReused:true,casesAndPathsExposed:false,realConsumerExecuted:false};
 });
 await control('paused-plan-does-not-call-hypotheses',async()=>{
  const n=calls;save(path.join(archive,'plan.json'),{...plan,paused:true});const r=await once();assert.equal(r.reason,'paused-by-plan');
  assert.equal(r.hypotheses.status,'paused-by-plan');assert.equal(calls,n);return {newCalls:0,status:r.hypotheses.status};
 });
 await control('bad-manifest-and-stub-failure-stay-isolated',async()=>{
  save(path.join(archive,'plan.json'),plan);save(manifest,{schemaVersion:1,mode:'bad-stub-contract'});const bad=await once();
  assert.equal(bad.reason,'awaiting-current-projection');assert.equal(bad.hypotheses.status,'blocked-input-or-consumer-failure');
  assert.equal(bad.hypotheses.diagnosticSaved,true);assert.equal(monitor.status().lastError,null);
  save(manifest,input);fail=true;const broken=await once();assert.equal(broken.reason,'awaiting-current-projection');
  assert.equal(broken.hypotheses.code,'DTL_MONITOR_HYPOTHESES_FAILED');assert.equal(broken.hypotheses.diagnosticSaved,true);assert.equal(monitor.status().lastError,null);
  assert.equal(native,0);return {manifestFailureIsolated:true,stubConsumerFailureIsolated:true,mainLastError:null,diagnosticsSaved:true};
 });
 result.status='completed-four-stub-hook-controls';
}catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
finally{if(monitor)await monitor.close();}
result.stubHistoryTickCalls=ticks;result.stubFactoryCalls=factories;result.stubConsumerCalls=calls;result.actualNativeCalls=native;
result.loadedSources=Object.keys(require.cache).filter(f=>f.startsWith(ROOT+path.sep)).map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))}));
fs.writeFileSync(path.join(P,'hook-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(result));process.exitCode=result.failure?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});

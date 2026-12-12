'use strict';
// Only new opt-in hook controls. Actual original history tick, no provider data delivery/native scan.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../../../../..'),sourceCommit='48cee0a29b2778bded0ddb30653b607857d95362';
const {createArchiveMonitor}=require('../archive-monitor.cjs');
const backfill=require(path.join(ROOT,'V6_BO/src/strategy/history-receipt-backfill'));
const {makeOperations}=require(path.join(ROOT,'V6_BO/src/core/continuous-research-ops'));
const S=require(path.join(ROOT,'V6_BO/src/core/research-workspace-store'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
if(process.argv.length!==3||process.env.DTL40_CAPACITY_HOOK_CONTROL!=='bounded-once')throw Error('bounded hook launcher required');
const PRIVATE=process.argv[2],archiveRoot=path.join(PRIVATE,'artificial-archive-plan'),monitorRoot=path.join(PRIVATE,'monitor'),captureDir=path.join(PRIVATE,'not-yet-imported-capture'),liquidityFile=path.join(PRIVATE,'not-yet-imported-liquidity.json'),manifestFile=path.join(PRIVATE,'capacity-manifest.json');
fs.mkdirSync(archiveRoot,{mode:0o700});
const save=(p,x)=>fs.writeFileSync(p,JSON.stringify(x,null,2)+'\n',{mode:0o600});
const plan={schemaVersion:1,paused:false,provider:'tencent',dailyLimit:1,from:'2026-11-06',to:'2026-11-09',tasks:[{symbol:'600000',receiptHash:'a'.repeat(64)}]};
save(path.join(archiveRoot,'plan.json'),plan);
const manifest={schemaVersion:1,mode:'dtl40-capacity-monitor-input',captureDir,signalDay:'2026-11-09',liquidityFile};save(manifestFile,manifest);
const bound=[path.join(ROOT,'V6_BO/docs/validation/digital-twin-20261211/archive-monitor.cjs'),path.join(__dirname,'consumer.cjs')].map(file=>({file,sha256:sha(fs.readFileSync(file))}));
let tickCalls=0,nativeOpsCalls=0,monitor=null;
const trace=[],result={schemaVersion:1,classification:'synthetic-pending-plan-real-original-history-tick-and-capacity-hook-controls',synthetic:true,controls:[],status:'running',failure:null,
 sourceGuardLimit:'new uncommitted candidate helper SHA fixture guard plus outer fixed Git/source guards; full clean-Git CLI validateMonitorSource not invoked in this control',
 actualCapacityCalls:0,actualNativeOpsRunCalls:0,marketDataDelivered:0,externalProviderCalls:0,trainingCalls:0,newFees:0};
const dependencies={
 runHistoryTick:async root=>{tickCalls++;const r=await backfill.runHistoryTick(root);trace.push({type:'original-history-tick',call:tickCalls,status:r.status});return r;},
 makeOperations:conf=>{const ops=makeOperations(conf);return {...ops,runOnce:()=>{nativeOpsCalls++;return ops.runOnce();}};}
};
const sourceGuard=()=>{for(const x of bound)assert.equal(sha(fs.readFileSync(x.file)),x.sha256);};
function create(optIn){return createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit,sourceGuard,dependencies,...(optIn?{capacityManifestFile:manifestFile}:{})});}
async function once(){assert.equal(monitor.runOnce().reason,'started');return monitor.drain();}
async function control(id,fn){const c={id,passed:false};result.controls.push(c);c.actual=await fn();c.passed=true;}
(async()=>{
 try{
  await control('default-no-hook-no-capacity-workspace',async()=>{monitor=create(false);const r=await once();assert.equal(r.reason,'awaiting-current-projection');assert.equal(Object.hasOwn(r,'capacity'),false);assert.equal(Object.hasOwn(monitor.status().archiveMonitor,'lastCapacity'),false);assert.equal(fs.existsSync(path.join(monitorRoot,'capacity-workspace')),false);assert.equal(nativeOpsCalls,0);await monitor.close();monitor=null;return {reason:r.reason,tickStatus:r.tickStatus,capacityProperty:false,nativeRunCalls:0};});
  let firstHash;
  await control('original-tick-calls-real-capacity-consumer-needs-data',async()=>{monitor=create(true);const r=await once();assert.equal(r.reason,'awaiting-current-projection');assert.equal(r.error,undefined);assert.equal(r.capacity.status,'needs-data');assert.equal(r.capacity.capacityModelCalls,0);assert.equal(r.capacity.reasons.length,4);assert.equal(nativeOpsCalls,0);const events=S.readEvents(path.join(monitorRoot,'capacity-workspace'));assert.equal(events.length,1);firstHash=r.capacity.eventHash;return {reason:r.reason,tickStatus:r.tickStatus,capacity:r.capacity,eventCount:events.length,nativeRunCalls:0};});
  await control('same-original-tick-incremental-hook-deduplicates',async()=>{const r=await once();assert.equal(r.capacity.reused,true);assert.equal(r.capacity.eventHash,firstHash);assert.equal(S.readEvents(path.join(monitorRoot,'capacity-workspace')).length,1);assert.equal(nativeOpsCalls,0);return {tickStatus:r.tickStatus,eventHash:r.capacity.eventHash,reused:true,nativeRunCalls:0};});
  await control('monitor-restart-restores-original-capacity-journal',async()=>{await monitor.close();monitor=create(true);const r=await once();assert.equal(r.capacity.reused,true);assert.equal(r.capacity.eventHash,firstHash);assert.equal(nativeOpsCalls,0);return {eventHash:r.capacity.eventHash,reused:true,nativeRunCalls:0};});
  await control('capacity-input-failure-isolated-from-main-tick',async()=>{save(manifestFile,{schemaVersion:1,mode:'invalid-control-contract'});const r=await once();assert.equal(r.reason,'awaiting-current-projection');assert.equal(r.error,undefined);assert.equal(r.capacity.status,'blocked-input-or-consumer-failure');assert.equal(r.capacity.code,'DTL_MONITOR_CAPACITY_FAILED');assert.equal(r.capacity.diagnosticSaved,true);assert.equal(monitor.status().lastError,null);assert.equal(nativeOpsCalls,0);return {reason:r.reason,tickStatus:r.tickStatus,capacity:r.capacity,mainLastError:null,nativeRunCalls:0};});
  await control('paused-plan-skips-capacity-without-new-events',async()=>{save(manifestFile,manifest);save(path.join(archiveRoot,'plan.json'),{...plan,paused:true});const n=S.readEvents(path.join(monitorRoot,'capacity-workspace')).length,r=await once();assert.equal(r.reason,'paused-by-plan');assert.equal(r.capacity.status,'paused-by-plan');assert.equal(S.readEvents(path.join(monitorRoot,'capacity-workspace')).length,n);assert.equal(nativeOpsCalls,0);return {reason:r.reason,tickStatus:r.tickStatus,capacity:r.capacity,events:n,nativeRunCalls:0};});
  result.status='completed-new-opt-in-tick-hook-controls';
 }catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
 finally{if(monitor)await monitor.close();}
 result.actualHistoryTickCalls=tickCalls;result.actualNativeOpsRunCalls=nativeOpsCalls;result.trace=trace;
 result.journalEvents=fs.existsSync(path.join(monitorRoot,'capacity-workspace'))?S.readEvents(path.join(monitorRoot,'capacity-workspace')).map(e=>({hash:e.hash,state:e.data.state,capacityModelCalls:e.data.capacityModelCalls})):[];
 const budget=path.join(archiveRoot,'offline-budget.json');if(fs.existsSync(budget))result.originalBudget=JSON.parse(fs.readFileSync(budget));
 fs.writeFileSync(path.join(PRIVATE,'hook-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(result));process.exitCode=result.failure?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});

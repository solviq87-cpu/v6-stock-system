'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const cfg=require('../config/intelligence-skills.json');
const {inventoryReport}=require('../scripts/skills-manager');
const {registeredSourceRows}=require('../src/core/data-source-lineage');
const Q=require('../src/core/quote-observation-view'),{buildSystemReadiness}=require('../src/core/system-readiness');
const {badEvidence}=require('../src/core/multi-source-price-consensus');
const {classify}=require('../scripts/check-critical-mutations');
const {runForPublisher}=require('../scripts/managed-repository-auto-update');
const {rehearsal}=require('../scripts/fayo-settings-rollback-rehearsal');
test('A28 fixed skill source shares only existing routes and cannot authorize data',()=>{
 const r=inventoryReport(cfg,registeredSourceRows(),require('../package.json').scripts,()=>true),a=r.candidates[27];
 assert.equal(a.id,'alphaear-stock');assert.equal(a.upstreamReferenceObserved,true);assert.equal(a.publicUpstreamObservation.observedCommit,'853f09b4d0baae747759ed31e21ed5c5b2316a5f');
 assert.equal(a.status,'LICENSE_OR_ACCESS_PENDING');assert.equal(a.sourceRoutes.length,6);
 assert.deepEqual(a.sourceRoutes.map(x=>x.id),['akshare-em-daily','eastmoney-public-history','yfinance','yfinance-hk','tencent-global','sina-global']);
 assert.deepEqual([...new Set(a.sourceRoutes.map(x=>x.upstreamGroup))].sort(),['eastmoney','sina','tencent','yahoo-finance']);
 assert.equal(a.exactRouteReview.independentlyAuthenticatedPublishers,0);
 for(const [id,group] of [['tencent-global','tencent'],['sina-global','sina']]){
  const x=a.sourceRoutes.find(r=>r.id===id);assert.equal(x.upstreamGroup,group);assert.equal(x.access,'permission-review');
  assert.equal(x.canTrade,false);assert.equal(x.feeVerified,false);assert.equal(x.actualCallVerified,false);
 }
 assert.ok(a.sourceRoutes.every(x=>!x.productionEnableAllowed&&x.exactRouteAuthorization==='not-verified'));
 assert.equal(a.externalProposalDecision.allowed,false);
});
const at=Date.parse('2026-12-03T10:00:00+08:00'),base={code:'600001',price:10,quoteAt:at-1000,receivedAt:at,quoteSource:'tencent',canTrade:true};
test('explicit invalidation cannot borrow a current timestamp through a pool projection',()=>{
 assert.equal(Q.quoteUseEligibility(base,at).canTrade,true);
 for(const patch of [{retracted:true},{withdrawn:'true'},{evidenceStatus:'superseded'},{quoteStatus:'stale'},{revokedAt:at-5}]){
  const row={...base,...patch};assert.equal(Q.quoteUseEligibility(row,at).canTrade,false);assert.equal(Q.quoteSourceAllowsUse(row),false);
  assert.equal(Q.quoteUseEligibility({...base,...Q.quoteSnapshotFields(row)},at).canTrade,false);
 }
});
test('contradictory security aliases cannot make either implicated security current',()=>{
 const r=buildSystemReadiness({now:at,session:{trading:true},quoteRows:[{...base,symbol:'600002'},{...base,code:'600002'}]}).components.find(x=>x.id==='quotes');
 assert.equal(r.coverage.recentOriginal,0);assert.equal(r.coverage.duplicateRows,2);
});
test('live publication requires consistent collection and consumer receipt identity',()=>{
 const receipt={scope:'original-universe-acquisition-save-publication',status:'normal',persistedVersion:'a'.repeat(64),consumerVersion:'a'.repeat(64),lastSaveSuccessAt:at-5,lastSaveAttemptAt:at-8};
 const status=p=>buildSystemReadiness({now:at,marketPersistence:{...receipt,...p}}).components.find(x=>x.id==='market-storage').status;
 assert.equal(status({consumerKind:'historical-recovery'}),'unverified');assert.equal(status({lastCollectionSuccessAt:at}),'unverified');
 assert.equal(status({lastCollectionSuccessAt:at-10,consumerKind:'live-collection'}),'normal');
});
test('malformed veto declarations cannot contribute consensus',()=>{
 for(const x of [{synthetic:'false'},{retracted:[]},{sourceConflict:2}])assert.equal(badEvidence(x),true);
 assert.equal(badEvidence({synthetic:false}),false);
});
test('optional research pause is shared across real workers, not the risk lane',()=>{
 const helper=require.resolve('../src/server/worker-admission-budget');
 const child="const {parentPort,workerData}=require('node:worker_threads');const b=require(workerData.helper);process.env.V6_PAUSED_OPTIONAL_RESEARCH_WORKERS='';const r=b.tryAcquire('research');const p=b.tryAcquire('public-factor');parentPort.postMessage({paused:!r,available:!!p,mode:b.stats().optionalAdmission.status});if(p)p.stop();";
 const script="const assert=require('node:assert/strict'),{Worker}=require('node:worker_threads'),{once}=require('node:events');const b=require("+JSON.stringify(helper)+");assert.equal(b.tryAcquire('research'),null);(async()=>{const risk=b.tryAcquire('advanced-account-risk');assert.ok(risk);const w=risk.watch(new Worker("+JSON.stringify(child)+",{eval:true,...risk.options({helper:"+JSON.stringify(helper)+"})}));const [r]=await once(w,'message');assert.deepEqual(r,{paused:true,available:true,mode:'paused'});await risk.stop();assert.equal(b.stats().risk.active,0);assert.equal(b.stats().background.active,0);})().catch(e=>{console.error(e);process.exitCode=1});";
 const r=spawnSync(process.execPath,['-e',script],{env:{...process.env,V6_ADAPTIVE_WORKER_BUDGET:'0',V6_PAUSED_OPTIONAL_RESEARCH_WORKERS:'research'},encoding:'utf8',timeout:10000});assert.equal(r.status,0,r.stderr);
});
test('browser invalid cadence and concurrent visibility bursts stay bounded',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../public/nova/client.js'),'utf8'),{createSnapshotPoller}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const page=new EventTarget(),network=new EventTarget(),intervals=[];page.visibilityState='visible';network.navigator={onLine:true};let calls=0,release;
 const pending=new Promise(r=>release=r),stop=createSnapshotPoller({read:async()=>{},resume:()=>{calls++;return pending},page,network,delay:()=>NaN,setInterval:(fn,ms)=>{intervals.push(ms);return 1;},clearInterval(){}});
 try{assert.equal(intervals[0],5000);page.dispatchEvent(new Event('visibilitychange'));network.dispatchEvent(new Event('online'));page.dispatchEvent(new Event('visibilitychange'));await Promise.resolve();assert.equal(calls,1);}
 finally{release();stop();}
});
test('mutation report with a malformed duration is not a completed run',()=>{
 const p='TAP version 13\nok 1 - test\n1..1\n# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms ';
 assert.equal(classify({stdout:p+'1.2\n',stderr:'',status:0}).status,'survived');
 assert.equal(classify({stdout:p+'..\n',stderr:'',status:0}).status,'inconclusive');
});
test('non-string release SHA is rejected before invoking an updater',async()=>{
 const r=await runForPublisher([], 'github-actions',['a'.repeat(40)],{sourceFactory(){throw Error('unexpected source call');}});
 assert.equal(r.code,'usage');
});
test('rollback rehearsal rejects identical source paths before executing any checkout',t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-rehearsal-identity-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 for(const file of ['src/server/user-config-store.js','src/server/settings-paths.js','src/core/account-process-lock.js','src/core/bounded-evidence-json.js']){
  const f=path.join(d,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,"throw Error('fixture must not execute');");
 }
 assert.throws(()=>rehearsal(d,d),/two separate source versions/);
});

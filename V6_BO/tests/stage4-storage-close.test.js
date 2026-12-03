'use strict';
// Disposable private research chains only. No cleanup/repair is exposed by the report.
// cpSync directory modes vary across Node22 patches; precreate only test clone roots through the original strict private creator.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace');
const {fixture,at}=require('./helpers/research-workspace-fixtures');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-storage-close-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,root:path.join(dir,'workspace')};}
const bytes=root=>fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).reduce((s,n)=>s+fs.statSync(path.join(root,n)).size,0);
function review(root,query={}){const result=W.workspaceView(root,query).storageReview;assert.ok(result,'original workspace view must consume the report');return result;}
test('L02 absent history is unconfirmed, GET creates nothing and never authorizes deleting chain records',t=>{
 const {root}=setup(t),r=review(root);assert.equal(r.availability,'not-present');assert.equal(fs.existsSync(root),false);
 assert.equal(r.coverage.expectedRecords,null);assert.equal(r.coverage.completeHistoryCertified,false);
 assert.equal(r.retention.deletableCommittedRecords,0);assert.equal(r.retention.automaticDeletionAuthorized,false);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
});
test('L03/L07 cutoff-visible counts and bytes do not pretend to be physical partitions or historical disk usage',t=>{
 const {root}=setup(t),now=at(70);
 const a=S.appendEvent(root,'diagnostic',{symbol:'600000',tradeDate:'2026-10-01',asOf:now,status:'completed'},{now,requestId:'storage-count-first'});
 S.appendEvent(root,'diagnostic',{symbol:'600001',tradeDate:'2026-10-02',asOf:now+1000,status:'failed',secret:'never-projected'},{now:now+1000,requestId:'storage-count-later'});
 const rawBytes=bytes(root),r=review(root,{asOf:now,symbol:'600000'});
 assert.equal(r.counts.physicalCommitted,2);assert.equal(r.counts.cutoffVisible,1);assert.equal(r.counts.hiddenAfterCutoff,1);assert.equal(r.counts.selected,1);
 assert.equal(r.readCost.committedJsonBytes,rawBytes);assert.equal(r.readCost.verifiedFiles,2);assert.equal(r.readCost.physicalPartitionRead,false);
 assert.equal(r.readCost.historicalDiskUsageCertified,false);assert.equal(r.readCost.currentPhysicalObservation,true);
 assert.equal(r.growth.physicalCommittedBytes,rawBytes);assert.equal(r.partitions[0].tradeDate,'2026-10-01');
 assert.equal(r.records.rows[0].runId,a.hash);assert.ok(!JSON.stringify(r).includes('never-projected'));assert.ok(!JSON.stringify(r.records).includes('600001'));
 assert.equal(r.growth.byRecordedDay.reduce((sum,x)=>sum+x.bytes,0),rawBytes);
});
test('L05 legacy inner records remain visible with unknown fields rather than fabricated zero or success',t=>{
 const {root}=setup(t),now=at(70);
 const legacy=S.appendEvent(root,'analysis',{symbol:'600000',asOf:now,tradeDate:'2026-10-01'},{now,requestId:'storage-legacy-analysis'});
 const current=S.appendEvent(root,'analysis',{symbol:'600000',asOf:now,tradeDate:'2026-10-01',schemaVersion:1,conditions:[],evidence:[],sourceRefs:[]},{now,requestId:'storage-empty-analysis'});
 const r=review(root),a=r.records.rows.find(x=>x.runId===legacy.hash),b=r.records.rows.find(x=>x.runId===current.hash);
 assert.equal(a.compatibility.status,'legacy-partial');assert.equal(a.compatibility.conditionCount,null);assert.equal(a.compatibility.evidenceCount,null);assert.equal(a.compatibility.sourceReferenceCount,null);
 assert.equal(b.compatibility.conditionCount,0);assert.equal(b.compatibility.evidenceCount,0);assert.equal(b.compatibility.sourceReferenceCount,0);assert.equal(a.compatibility.canAssumePassed,false);
 assert.equal(r.counts.cutoffVisible,2);assert.equal(S.readEvents(root)[0].data.conditions,undefined);
});
test('L04 original run hashes, diagnostic parent and external source references have separate verification scope',t=>{
 const {root}=setup(t),options={workspaceRoot:root},run=W.saveObservation(fixture(),options),now=Date.now()-1;
 const diagnostic=S.appendEvent(root,'diagnostic',{asOf:now,runId:run.runId,status:'completed',stages:[{stage:'read',status:'completed'}]},{now:Date.now(),requestId:'storage-lineage-diagnostic'});
 const r=review(root),a=r.records.rows.find(x=>x.runId===run.runId),b=r.records.rows.find(x=>x.runId===diagnostic.hash);
 assert.equal(a.lineage.inputEvidence.observation.status,'declared-hash-only');assert.ok(a.lineage.code.fingerprint);
 assert.equal(a.lineage.inputEvidence.externalObjectsVerified,false);assert.equal(a.lineage.workerIdentity,null);assert.equal(a.lineage.randomSeed,null);
 assert.equal(b.lineage.parent.runId,run.runId);assert.equal(b.lineage.parent.status,'resolved-in-visible-chain');assert.equal(r.coverage.externalReferenceClosureCertified,false);
});
test('L03 partition counters, deterministic pagination and unresolved references preserve unknown identity and dates',t=>{
 const {root}=setup(t),now=at(70);
 S.appendEvent(root,'diagnostic',{runId:'b'.repeat(64),symbol:'600000',tradeDate:'2026-02-30'},{now,requestId:'storage-page-first'});
 S.appendEvent(root,'diagnostic',{runId:'c'.repeat(64),status:'failed'},{now:now+1,requestId:'storage-page-second'});
 const r=review(root,{offset:1,limit:1});assert.equal(r.counts.selected,2);assert.equal(r.records.total,2);assert.equal(r.records.rows.length,1);
 assert.equal(r.records.rows[0].sequence,1);assert.equal(r.records.rows[0].tradeDate,null);assert.equal(r.records.rows[0].lineage.parent.status,'not-found-in-visible-chain');
 assert.equal(r.identity.unknownSymbolRecords,1);assert.equal(r.identity.unknownTradeDateRecords,2);assert.equal(r.partitions.reduce((s,p)=>s+p.records,0),2);
});
test('L02/L03 report reuses the original single verified chain read and preserves immutable files',t=>{
 const {root}=setup(t),now=at(70);for(let i=0;i<3;i++)S.appendEvent(root,'diagnostic',{asOf:now+i},{now:now+i,requestId:'storage-one-read-'+i});
 const names=fs.readdirSync(root),before=names.map(n=>[n,fs.readFileSync(path.join(root,n)).toString('hex')]);let reads=0;
 const old=fs.openSync;t.mock.method(fs,'openSync',function(file,...args){if(/^\d{6}\.json$/.test(path.basename(String(file))))reads++;return old.call(this,file,...args);});
 const r=review(root);assert.equal(r.counts.physicalCommitted,3);assert.equal(reads,3,'no second file pass for report');
 t.mock.restoreAll();assert.deepEqual(fs.readdirSync(root).map(n=>[n,fs.readFileSync(path.join(root,n)).toString('hex')]),before);
});
test('L03 corrupt/missing/unknown files cannot become a successful zero-count report or be repaired',t=>{
 const {root}=setup(t);S.appendEvent(root,'diagnostic',{status:'completed'},{requestId:'storage-corrupt-file'});
 fs.renameSync(path.join(root,'000001.json'),path.join(root,'000002.json'));const names=fs.readdirSync(root);
 assert.throws(()=>W.workspaceView(root),/链缺失/);assert.deepEqual(fs.readdirSync(root),names);
});
test('L02 fixture setup preserves original creator and rejects existing public permissions under umask022',t=>{
 const {dir}=setup(t),{spawnSync}=require('node:child_process'),storeFile=require.resolve('../src/core/research-workspace-store');
 // Isolate the controlled umask from the test runner and concurrently running tests.
 const code=`const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),S=require(process.argv[1]);
 process.umask(0o022);const parent=process.argv[2],root=path.join(parent,'created'),event=S.appendEvent(root,'diagnostic',{status:'completed'},{requestId:'umask_original_creator'});
 assert.equal(fs.statSync(root).mode&0o777,0o700);assert.equal(fs.statSync(path.join(root,'000001.json')).mode&0o777,0o600);assert.equal(S.readEvents(root)[0].hash,event.hash);
 const bad=path.join(parent,'insecure');fs.mkdirSync(bad,{mode:0o755});assert.equal(fs.statSync(bad).mode&0o777,0o755);
 assert.throws(()=>S.privateRoot(bad,true),/0700/);assert.throws(()=>S.appendEvent(bad,'diagnostic',{status:'completed'},{requestId:'umask_bad_directory'}),/0700/);
 assert.equal(fs.statSync(bad).mode&0o777,0o755);assert.deepEqual(fs.readdirSync(bad),[]);
 console.log(JSON.stringify({node:process.version,umask:process.umask().toString(8),createdDirectoryMode:'700',createdFileMode:'600',existing755Rejected:true,existing755Unchanged:true}));`;
 const child=spawnSync(process.execPath,['-e',code,storeFile,dir],{encoding:'utf8'});assert.equal(child.status,0,child.stderr||child.stdout);
 const receipt=JSON.parse(child.stdout);assert.equal(receipt.umask,'22');assert.equal(receipt.existing755Rejected,true);assert.equal(receipt.existing755Unchanged,true);
});
test('L02-L07 original authenticated HTTP worker consumes the report without mutation, path exposure or viewer access',{timeout:20000},async t=>{
 const {root}=setup(t);S.appendEvent(root,'diagnostic',{status:'completed'},{requestId:'storage-http-diagnostic'});
 const {createFixture}=require('./helpers/v6-studio-fixture'),app=await createFixture({count:0});t.after(()=>app.close());
 const target=path.join(app.tmp,'data/research-workspace');S.privateRoot(target,true);fs.cpSync(root,target,{recursive:true});const before=S.readEvents(target);
 const reply=await app.request('/api/research/workspace');assert.equal(reply.status,200);const r=reply.body.result.storageReview;assert.ok(r);
 assert.equal(r.counts.cutoffVisible,1);assert.equal(r.retention.deletableCommittedRecords,0);assert.equal(r.coverage.completeHistoryCertified,false);
 assert.ok(!JSON.stringify(r).includes(app.tmp));assert.match(reply.headers['cache-control'],/no-store/);assert.deepEqual(S.readEvents(target),before);
 for(const token of ['',app.viewerToken]){const denied=await app.request('/api/research/workspace','GET',null,token);assert.ok(denied.status===403||denied.body.locked===true);assert.equal(denied.body.result,undefined);}
});
test('L05 original HTTP retains a legacy run identity and readable unknowns while valid later analyses still evaluate',{timeout:20000},async t=>{
 const {root}=setup(t),now=at(70),legacy=S.appendEvent(root,'analysis',{symbol:'600000',tradeDate:'2026-10-01',asOf:now},{now,requestId:'storage-http-legacy-run'});
 const valid=W.saveObservation(fixture(),{workspaceRoot:root});const original=S.readEvents(root);
 const {createFixture}=require('./helpers/v6-studio-fixture'),app=await createFixture({count:0});t.after(()=>app.close());const target=path.join(app.tmp,'data/research-workspace');S.privateRoot(target,true);fs.cpSync(root,target,{recursive:true});
 const reply=await app.request('/api/research/workspace?runId='+legacy.hash);assert.equal(reply.status,200,JSON.stringify(reply.body));assert.equal(reply.body.ok,true);
 const v=reply.body.result;assert.equal(v.runs.total,2);assert.equal(v.selectedRun.id,legacy.hash);assert.equal(v.selectedRun.systems,undefined);
 assert.equal(v.readCompatibility.selected.numericalEvaluation,'unavailable');assert.equal(v.readCompatibility.quarantinedAnalysisCount,1);
 assert.equal(v.storageReview.counts.cutoffVisible,2);assert.ok(v.storageReview.records.rows.some(r=>r.runId===legacy.hash));
 assert.equal(v.forecastEvaluation.input,null);assert.deepEqual(S.readEvents(root),original);
 const current=await app.request('/api/research/workspace?runId='+valid.runId);assert.equal(current.body.result.readCompatibility.selected.numericalEvaluation,'available');
 assert.ok(current.body.result.scorecard.attempts.length>0);
});
test('L05 missing cutoffs, future schemas and invalid inner shapes remain catalogued without replacing known uncertainty',t=>{
 const {root}=setup(t),D=require('../src/core/research-workspace-decision'),d=D.buildWorkspaceDecision(fixture());
 const variants=[v=>delete v.asOf,v=>v.schemaVersion=99,v=>v.systems=null,v=>v.conditions=[null],v=>v.bars=[null],v=>v.tradeDates=['2026-02-30']];
 for(let i=0;i<variants.length;i++){
  const v=structuredClone(d);variants[i](v);S.appendEvent(root,'analysis',v,{now:at(70)+i,requestId:'storage-legacy-variant-'+i});
 }
 const result=W.workspaceView(root);assert.equal(result.runs.total,variants.length);assert.equal(result.storageReview.counts.cutoffVisible,variants.length);
 assert.equal(result.readCompatibility.quarantinedAnalysisCount,variants.length);assert.equal(result.scorecard.attempts.length,0);
 assert.equal(result.quality.status,'unavailable');assert.equal(result.forecastEvaluation.input,null);
 const first=S.readEvents(root)[0];assert.equal(W.workspaceView(root,{runId:first.hash}).selectedRun.id,first.hash);assert.equal(first.data.asOf,undefined);
});
test('L05 supported original watch, coverage-only and Sina closed daily research records are not silently quarantined',t=>{
 const {root}=setup(t),D=require('../src/core/research-workspace-decision'),d=D.buildWorkspaceDecision(fixture());
 d.systems[0].verdict='watch';d.systems[1].verdict='coverage-only';d.provider='sina';
 const e=S.appendEvent(root,'analysis',d,{now:at(70),requestId:'storage-known-verdicts'}),v=W.workspaceView(root,{runId:e.hash});
 assert.equal(v.readCompatibility.quarantinedAnalysisCount,0);assert.equal(v.selectedRun.systems[0].verdict,'watch');assert.equal(v.selectedRun.systems[1].verdict,'coverage-only');
 assert.ok(v.scorecard.attempts.length>0);assert.equal(v.readCompatibility.selected.evidenceCertified,false);
});
test('L05 newer incompatible research cannot make an earlier complete holding assessment appear current',t=>{
 const {root}=setup(t),D=require('../src/core/research-workspace-decision'),data=D.buildWorkspaceDecision(fixture()),now=Date.now()-1000;
 const original=S.appendEvent(root,'analysis',data,{now,requestId:'storage-defense-previous'});
 const legacy=S.appendEvent(root,'analysis',{symbol:data.symbol,provider:data.provider,asOf:data.asOf+1,tradeDate:data.tradeDate},{now:now+1,requestId:'storage-defense-legacy'});
 const clock=Date.now(),accounts={fourteen:{positions:{[data.symbol]:{name:'隔离持仓',shares:100,cost:10,buyTs:now}}}},before=JSON.stringify(accounts),quotes=new Map([[data.symbol,{wireQuote:{price:11,quoteAt:clock-1,receivedAt:clock,quoteSource:'tencent',canTrade:true}}]]);
 const result=W.workspaceView(root,{runId:legacy.hash},{accounts,quotes,now:clock});
 assert.equal(result.defense.rows[0].status,'research-structure-unavailable');assert.equal(result.defense.rows[0].currentRunId,legacy.hash);
 assert.equal(result.defense.rows[0].latestReadableRunId,original.hash);assert.equal(result.defense.rows[0].conditionsEvaluation,'unavailable');
 assert.equal(result.marketPosition.status,'unknown');assert.match(result.marketPosition.reason,/旧记录/);assert.equal(JSON.stringify(accounts),before);
});
test('L05 compatibility quarantine is scoped to current same-security/source and cannot clear a later valid holding read',t=>{
 const D=require('../src/core/research-workspace-decision');
 for(const scenario of ['later-complete','different-security','different-provider','known-older-backfill']){
  const {root}=setup(t),data=D.buildWorkspaceDecision(fixture()),now=Date.now()-1000;
  const first=S.appendEvent(root,'analysis',data,{now,requestId:'storage-scope-original'});
  const bad={symbol:scenario==='different-security'?'600001':data.symbol,provider:scenario==='different-provider'?'eastmoney':data.provider,asOf:scenario==='known-older-backfill'?data.asOf-1:data.asOf+1,tradeDate:data.tradeDate};
  const legacy=S.appendEvent(root,'analysis',bad,{now:now+1,requestId:'storage-scope-legacy'});let expected=first.hash;
  if(scenario==='later-complete')expected=S.appendEvent(root,'analysis',{...data,asOf:data.asOf+2},{now:now+2,requestId:'storage-scope-later'}).hash;
  const clock=Date.now(),accounts={fourteen:{positions:{[data.symbol]:{shares:100,cost:10,buyTs:now}}}},quotes=new Map([[data.symbol,{wireQuote:{price:11,quoteAt:clock-1,receivedAt:clock,quoteSource:'tencent',canTrade:true}}]]);
  const result=W.workspaceView(root,{runId:scenario==='different-security'?first.hash:legacy.hash},{accounts,quotes,now:clock});
  assert.equal(result.defense.rows[0].currentRunId,expected,scenario);assert.equal(result.defense.rows[0].status,'observed-unverified',scenario);
  assert.equal(result.defense.rows[0].conditionsEvaluation,undefined,scenario);
 }
});
test('L05 an unknown-source current incompatible record blocks fallback only inside its received cutoff',t=>{
 const {root}=setup(t),D=require('../src/core/research-workspace-decision'),data=D.buildWorkspaceDecision(fixture()),now=Date.now()-1000;
 const prior=S.appendEvent(root,'analysis',data,{now,requestId:'storage-source-prior'}),old=S.appendEvent(root,'analysis',{symbol:data.symbol,asOf:data.asOf+1,tradeDate:data.tradeDate},{now:now+1,requestId:'storage-source-unknown'});
 const clock=Date.now(),accounts={fourteen:{positions:{[data.symbol]:{shares:100,cost:10,buyTs:now}}}},quotes=new Map([[data.symbol,{wireQuote:{price:11,quoteAt:clock-1,receivedAt:clock,quoteSource:'tencent',canTrade:true}}]]);
 const current=W.workspaceView(root,{}, {accounts,quotes,now:clock});assert.equal(current.defense.rows[0].currentRunId,old.hash);assert.equal(current.defense.rows[0].latestReadableRunId,prior.hash);
 const originalPrefix=W.workspaceView(root,{}, {accounts,quotes,now});assert.equal(originalPrefix.defense.rows[0].currentRunId,prior.hash);assert.notEqual(originalPrefix.defense.rows[0].status,'research-structure-unavailable');
 assert.equal(originalPrefix.readCompatibility.quarantinedAnalysisCount,0);
});

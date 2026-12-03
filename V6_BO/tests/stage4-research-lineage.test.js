'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace');
const {runWorkspaceJob}=require('../src/server/research-workspace-job'),{fixture}=require('./helpers/research-workspace-fixtures');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-job-lineage-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return{dir,root:path.join(dir,'workspace'),observationRoot:path.join(dir,'observations')};}
const settings=requestId=>({action:'preferences',requestId,expectedRevision:0,value:{objective:'不能抄进执行元数据的私密研究自由文本',horizonDays:20,excludedSymbols:['600001'],unresolved:['原文仍缺']}});
test('L04 actual registered worker captures new receipt, and same request across workers reuses original immutable identity',async t=>{
 const {root}=setup(t),input=settings('lineage_settings_001'),payload={action:'settings',root,input,guardWorkspaceWrite:true,privatePath:'/private/never-copy',apiKey:'never-copy-secret',runtimeRelease:{sourceSha:'f'.repeat(40)}};
 const first=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(first.ok,true,JSON.stringify(first));const event=S.readEvents(root)[0];
 assert.ok(event.executionReceipt,'actual worker must persist execution metadata on its original event');
 const x=event.executionReceipt;assert.equal(x.schemaVersion,1);assert.equal(x.job.action,'settings');assert.ok(x.worker.threadId>0);assert.equal(x.worker.kind,'node-worker-thread');
 assert.match(x.job.id,/^[a-f0-9]{64}$/);assert.match(x.worker.traceId,/^[a-f0-9]{32}$/);assert.match(x.worker.spanId,/^[a-f0-9]{32}$/);
 assert.equal(x.parameters.requested.horizonDays,20);assert.equal(x.parameters.effective.horizonDays,20);assert.equal(x.parameters.requested.excludedSymbolCount,1);
 assert.equal(x.outputDataHash,event.inputHash);assert.equal(x.source.runtimeReleaseSha,null);assert.match(x.source.implementationFingerprint,/^[a-f0-9]{64}$/);
 for(const secret of ['never-copy','私密研究自由文本',root])assert.ok(!JSON.stringify(x).includes(secret));assert.equal(x.randomness.seed,null);
 const M=require('../src/core/research-job-metadata');
 for(const mutate of [r=>r.parameters.requested.password='never-copy-secret',r=>r.source.runtimeReleaseSha='f'.repeat(40),r=>r.worker.privatePath='/private/never-copy']){
  const bad=structuredClone(x);mutate(bad);const {fingerprint,...body}=bad;bad.fingerprint=S.digest(body);assert.equal(M.readExecutionReceipt(bad,{inputHash:event.inputHash,asOf:Date.now()}).status,'invalid-execution-receipt');
 }
 assert.equal(M.readExecutionReceipt(x,{inputHash:'0'.repeat(64),asOf:Date.now()}).status,'invalid-execution-receipt');
 assert.equal(M.readExecutionReceipt(x,{inputHash:event.inputHash,asOf:x.capturedAt-1}).status,'not-known-by-cutoff');
 assert.equal(S.digest({kind:event.kind,data:event.data}),event.inputHash);const {hash,...body}=event;assert.equal(S.digest(body),hash);
 const before=fs.readFileSync(path.join(root,'000001.json'));const second=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(second.ok,true);assert.equal(second.reused,true);assert.equal(second.recordId,first.recordId);
 assert.equal(S.readEvents(root).length,1);assert.deepEqual(fs.readFileSync(path.join(root,'000001.json')),before);
 const row=W.workspaceView(root).storageReview.records.rows[0];assert.equal(row.lineage.workerIdentity.threadId,x.worker.threadId);assert.equal(row.lineage.parameters.effective.horizonDays,20);assert.equal(row.lineage.output.recordHash,event.hash);assert.equal(row.lineage.output.dataHash,event.inputHash);
});
test('L04 actual review worker links observation input and analysis/diagnostic siblings without recording source paths',async t=>{
 const p=setup(t),f=fixture();f.stock.bars=f.stock.bars.map(b=>Object.fromEntries(['date','open','high','low','close','volume','amount'].map(k=>[k,b[k]])));
 require('../src/core/stock-observation-store').retainStockObservation(p.observationRoot,{stock:f.stock,observedAt:f.asOf});
 const options={workspaceRoot:p.root,observationRoot:p.observationRoot,memoryRoot:path.join(p.dir,'memory'),calendarFile:path.resolve(__dirname,'../config/research-calendar-2026.json')};
 const r=await runWorkspaceJob({action:'review',options,input:{symbol:'600000',provider:'tencent',requestId:'lineage_review_001'},guardWorkspaceWrite:true},{authorize:()=>true});assert.equal(r.ok,true,JSON.stringify(r));
 const events=S.readEvents(p.root),a=events.find(e=>e.kind==='analysis'),d=events.find(e=>e.kind==='diagnostic');assert.ok(a.executionReceipt);assert.ok(d.executionReceipt);
 assert.equal(a.executionReceipt.job.id,d.executionReceipt.job.id);assert.equal(a.executionReceipt.inputs.observationHash,a.data.observationHash);assert.equal(a.executionReceipt.inputs.bundleHash,a.data.bundleHash??null);
 assert.equal(a.executionReceipt.parameters.effective.symbol,'600000');assert.equal(a.executionReceipt.parameters.effective.provider,'tencent');assert.equal(a.executionReceipt.inputs.requestFingerprint,a.data.requestFingerprint);
 assert.ok(!JSON.stringify(a.executionReceipt).includes(p.dir));assert.equal(a.canTrade,false);assert.equal(a.canNotify,false);
 const before=events.map(e=>fs.readFileSync(path.join(p.root,String(e.sequence).padStart(6,'0')+'.json')));const retry=await runWorkspaceJob({action:'review',options,input:{symbol:'600000',provider:'tencent',requestId:'lineage_review_001'},guardWorkspaceWrite:true},{authorize:()=>true});assert.equal(retry.runId,r.runId);assert.equal(retry.reused,true);assert.equal(S.readEvents(p.root).length,2);assert.deepEqual(S.readEvents(p.root).map(e=>fs.readFileSync(path.join(p.root,String(e.sequence).padStart(6,'0')+'.json'))),before);
});
test('L04 legacy direct records remain unknown; fake client data does not manufacture a worker identity',t=>{
 const {root}=setup(t),e=S.appendEvent(root,'diagnostic',{executionReceipt:{worker:{threadId:999}},status:'completed'},{requestId:'lineage_old_record'}),before=fs.readFileSync(path.join(root,'000001.json'));
 assert.equal(e.executionReceipt,undefined);const l=W.workspaceView(root).storageReview.records.rows[0].lineage;assert.equal(l.workerIdentity,null);assert.equal(l.parameters,null);assert.equal(l.randomSeed,null);assert.deepEqual(fs.readFileSync(path.join(root,'000001.json')),before);
});
test('L04 original authenticated HTTP writer and same GET expose actual lineage; revoked roles receive no result',{timeout:20000},async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),app=await createFixture({count:0});t.after(()=>app.close());
 const input=settings('lineage_http_001'),saved=await app.request('/api/research/workspace','POST',input);assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal(saved.body.ok,true);
 const read=await app.request('/api/research/workspace');assert.equal(read.status,200);const row=read.body.result.storageReview.records.rows.find(r=>r.kind==='preferences');assert.ok(row.lineage.workerIdentity);assert.equal(row.lineage.parameters.effective.horizonDays,20);assert.equal(row.lineage.output.recordHash,saved.body.recordId);
 assert.match(read.headers['cache-control'],/no-store/);assert.ok(!JSON.stringify(row.lineage).includes(app.tmp));
 for(const tok of ['',app.viewerToken]){const denied=await app.request('/api/research/workspace','GET',null,tok);assert.ok(denied.status===403||denied.body.locked===true);assert.equal(denied.body.result,undefined);}
});
test('L04 original authorization rejection creates neither records nor an execution identity',async t=>{
 const {root}=setup(t),r=await runWorkspaceJob({action:'settings',root,input:settings('lineage_denied_001'),guardWorkspaceWrite:true},{authorize:()=>false});assert.equal(r.httpStatus,403);assert.equal(fs.existsSync(root),false);
});

test('L04 source fingerprint cache follows actual module identities and cannot reuse changed or symlinked source',t=>{
 const {dir}=setup(t),core=path.join(dir,'src/core'),server=path.join(dir,'src/server');fs.mkdirSync(core,{recursive:true});fs.mkdirSync(server,{recursive:true});
 for(const file of ['research-job-metadata.js','bounded-evidence-json.js','research-workspace-store.js'])fs.copyFileSync(path.resolve(__dirname,'../src/core',file),path.join(core,file));
 fs.copyFileSync(path.resolve(__dirname,'../src/server/research-workspace-job.js'),path.join(server,'research-workspace-job.js'));
 const M=require(path.join(core,'research-job-metadata.js')),a=M.observeImplementation();assert.equal(a.status,'observed-runtime-module-files');assert.match(a.implementationFingerprint,/^[a-f0-9]{64}$/);assert.ok(Object.isFrozen(a.modules));
 assert.equal(M.observeImplementation().implementationFingerprint,a.implementationFingerprint);
 fs.appendFileSync(path.join(core,'research-workspace-store.js'),'\n// private test copy changed\n');const b=M.observeImplementation();assert.notEqual(b.implementationFingerprint,a.implementationFingerprint);
 fs.renameSync(path.join(server,'research-workspace-job.js'),path.join(server,'saved-job.js'));fs.symlinkSync(path.join(server,'saved-job.js'),path.join(server,'research-workspace-job.js'));
 const invalid=M.observeImplementation();assert.equal(invalid.status,'unavailable');assert.equal(invalid.implementationFingerprint,null);assert.deepEqual(invalid.modules,[]);
});

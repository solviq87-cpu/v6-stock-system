'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const E=require('../src/core/intelligence-evolution');
const store=require('../src/core/research-workspace-store');
const asOf=Date.parse('2026-11-23T14:00:00+08:00');
test('model diagnosis binds original visible numeric inputs, not later archive revisions or future records',async t=>{
 t.mock.timers.enable({apis:['Date'],now:asOf});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-diagnostic-cache-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'archive'),workspaceRoot=path.join(dir,'workspace'),code='600001';
 const {shortlineJob}=await import('../src/research/shortline/store.mjs');
 const stored=await shortlineJob({root,book:'main',replica:false});
 assert.equal(stored.ok,true);const archive=stored.state;
 const created=await E.runStoredEvolutionDiagnostics({root,workspaceRoot,query:{code,asOf},
  input:{symbol:code,asOf,requestId:'model-cache-original-diagnosis'}});
 assert.equal(created.ok,true);
 // The original journal assigns the real commit time and all input fingerprints.
 const cutoff=created.recordedAt,[diagnostic]=store.readEvents(workspaceRoot,{asOf:cutoff});
 assert.equal(diagnostic.hash,created.recordId);
 const read=(state,receipt=diagnostic)=>E.buildEvolutionReport({archive:state,events:[receipt],code,asOf:cutoff});
 const base=await read(archive);
 assert.equal(base.sources.diagnosticRecord,diagnostic.hash);
 const oldImplementation=structuredClone(diagnostic);oldImplementation.data.implementationFingerprint='0'.repeat(64);
 assert.equal((await read(archive,oldImplementation)).sources.diagnosticRecord,null,'a different implementation cannot reuse the old diagnosis');
 const future=structuredClone(archive);future.revision=900;future.checks.push({id:'late',code:'600001',createdAt:cutoff+1,asOf:cutoff+1});
 assert.equal((await read(future)).sources.diagnosticRecord,diagnostic.hash);
 assert.equal((await read(future)).sources.modelInputsFingerprint,base.sources.modelInputsFingerprint);
 const changed=structuredClone(archive);changed.checks.push({id:'known',code:'600001',createdAt:cutoff-1,asOf:cutoff-1});
 assert.equal((await read(changed)).sources.diagnosticRecord,null,'changed learning inputs invalidate saved diagnosis');
 const unbound=structuredClone(diagnostic);delete unbound.data.modelInputsFingerprint;
 assert.equal((await read(archive,unbound)).sources.diagnosticRecord,null,'old receipt cannot certify new actual model execution');
 const legacyData=structuredClone(diagnostic.data);delete legacyData.stage4InputsFingerprint;
 const legacyRoot=path.join(dir,'legacy-workspace');
 const saved=store.appendEvent(legacyRoot,'diagnostic',legacyData,{requestId:'legacy-cache-missing-stage4',now:cutoff});
 const [legacy]=store.readEvents(legacyRoot,{asOf:cutoff});
 assert.equal(legacy.hash,saved.hash);
 assert.equal((await read(archive,legacy)).sources.diagnosticRecord,null,'a receipt without the cross-asset inputs cannot certify this diagnosis');
 assert.deepEqual(store.readEvents(legacyRoot),[legacy],'the valid original journal entry remains readable and unchanged');
});
test('model cache binds safe operator identity and preserves teaching markers without exposing executable paths',async()=>{
 const archive={sampleScope:'test',checks:[],plans:[],trades:[],bars:[]};
 assert.equal(E.modelDiagnosticArchive(archive,asOf).sampleScope,'test');
 const trusted={identity:{status:'configured',scriptSha256:'a'.repeat(64)},config:{script:'/private/one.py'}};
 const first=await E.modelDiagnosticIdentity(archive,asOf,trusted);
 assert.equal(await E.modelDiagnosticIdentity(archive,asOf,{...trusted,config:{script:'/private/two.py'}}),first,'private path is not serialized into cache identity');
 assert.notEqual(await E.modelDiagnosticIdentity(archive,asOf,{...trusted,identity:{...trusted.identity,scriptSha256:'b'.repeat(64)}}),first);
});
test('strict original settlement maturity invalidates cache while unchanged effective inputs remain reusable',async()=>{
 const {feedbackFixture}=require('./helpers/intelligence-feedback-fixture'),f=await feedbackFixture();
 const boundary=Math.max(...f.state.trades.map(r=>Date.parse(r.createdAt))),trusted={identity:{status:'not-configured'}};
 const first=await E.modelDiagnosticIdentity(f.state,boundary,trusted);
 const matured=await E.modelDiagnosticIdentity(f.state,boundary+1,trusted);
 assert.notEqual(first,matured,'the exact original 505-to-510 training-row boundary invalidates the earlier receipt');
 assert.equal(await E.modelDiagnosticIdentity(f.state,boundary+1000,trusted),matured,'query milliseconds alone do not invalidate the audit');
});
test('nested future factor values do not alter past cache inputs or edit frozen source records',async()=>{
 const {feedbackFixture}=require('./helpers/intelligence-feedback-fixture'),f=await feedbackFixture();
 const cutoff=Date.parse(f.calendar.days[70]+'T23:59:59.999+08:00'),source=structuredClone(f.state),trusted={identity:{status:'not-configured'}};
 source.checks[0].factorObservations['TL-01'].knownAt=cutoff+1;
 const before=JSON.stringify(source),first=await E.modelDiagnosticIdentity(source,cutoff,trusted);
 assert.equal(JSON.stringify(source),before);
 source.checks[0].factorObservations['TL-01'].value=99999;
 assert.equal(await E.modelDiagnosticIdentity(source,cutoff,trusted),first);
});

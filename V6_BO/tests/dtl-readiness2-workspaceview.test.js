'use strict';
// DTL slice C2: (1) formal readiness caller supplies dtlEvidence (waiting
// when unconfigured/missing, invalid-receipt fail-closed when corrupt,
// reusing the #1093 dtlRerun section + evidence envelope); (2) detection
// projection (#1079) consumed by workspaceView via the original daily-pick
// review producer, pending QS/C ruling, read-only.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {assessDtlDataReceiptReadiness}=require('../src/core/dtl-data-receipt-readiness');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const {dtlEvidenceForReadiness,readDtlEvidenceForReadiness}
 =require('../src/core/dtl-rerun-schedule');
const W=require('../src/core/research-workspace');
const asOf=Date.parse('2026-12-13T12:00:00+08:00');
const tmp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-c2-'));
 fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;};
const section=(dir,evidenceFile)=>({schemaVersion:1,
 mode:'v6-dtl-rerun-schedule',evidenceFile,
 journalDir:path.join(dir,'journal'),
 admission:{authorized:true,researchOnly:true,canTrade:false}});

test('assess: bad evidence is invalid-receipt for every check, never throws',()=>{
 for(const bad of [null,[],'evidence',42,true]){
  const r=assessDtlDataReceiptReadiness({asOf,evidence:bad});
  assert.ok(r.rows.length>0);
  assert.ok(r.rows.every(row=>row.status==='invalid-receipt'
   &&row.missing.includes('evidence-not-object')
   &&row.acceptanceClaimed===false&&row.dispatchAllowed===false),String(bad));
  assert.equal(r.counts['invalid-receipt'],r.rows.length);
  assert.deepEqual(r.unknownEvidenceKeys,[]);
  assert.equal(r.acceptanceClaimed,false);assert.equal(r.canTrade,false);
 }
 const waiting=assessDtlDataReceiptReadiness({asOf,evidence:{}});
 assert.ok(waiting.rows.every(row=>row.status.startsWith('waiting-')));
 assert.equal(waiting.conditionCount,41);
 // Idempotent repeat, identity stable.
 assert.equal(assessDtlDataReceiptReadiness({asOf,evidence:[]}).fingerprint,
  assessDtlDataReceiptReadiness({asOf,evidence:'x'}).fingerprint);
 assert.throws(()=>assessDtlDataReceiptReadiness({asOf:0,evidence:{}}));
});

test('buildSystemReadiness: formal caller shapes waiting/invalid/loaded, status allowlisted',()=>{
 const typo=buildSystemReadiness({now:asOf,dtlEvidence:{'/private/path':{}}});
 assert.equal(typo.dtlDataReceiptReadiness.unknownEvidenceKeyCount,1);
 assert.ok(!JSON.stringify(typo).includes('/private/path'));
 const waiting=buildSystemReadiness({now:asOf,dtlEvidence:{},
  dtlEvidenceStatus:'evidence-unconfigured'});
 assert.equal(waiting.dtlEvidenceStatus,'evidence-unconfigured');
 assert.ok(waiting.dtlDataReceiptReadiness.rows
  .every(row=>row.status.startsWith('waiting-')));
 const invalid=buildSystemReadiness({now:asOf,dtlEvidence:[],
  dtlEvidenceStatus:'evidence-invalid'});
 assert.equal(invalid.dtlEvidenceStatus,'evidence-invalid');
 assert.ok(invalid.dtlDataReceiptReadiness.rows
  .every(row=>row.status==='invalid-receipt'));
 // Free-text/path smuggling through the status field is dropped.
 assert.equal(buildSystemReadiness({now:asOf,dtlEvidence:{},
  dtlEvidenceStatus:'/private/path'}).dtlEvidenceStatus,null);
 // Legacy direct-library shape unchanged.
 assert.equal(buildSystemReadiness({now:asOf}).dtlDataReceiptReadiness,null);
 assert.equal(buildSystemReadiness({now:asOf}).dtlEvidenceStatus,null);
});

test('dtlEvidenceForReadiness: section contract, missing waiting, corrupt invalid, loaded passthrough',t=>{
 const dir=tmp(t),evidenceFile=path.join(dir,'evidence.json');
 assert.deepEqual(dtlEvidenceForReadiness(null),
  {status:'evidence-unconfigured',dtlEvidence:{}});
 assert.deepEqual(dtlEvidenceForReadiness(undefined),
  {status:'evidence-unconfigured',dtlEvidence:{}});
 for(const bad of [{},'x',[],{...section(dir,evidenceFile),extra:1},
   {...section(dir,evidenceFile),mode:'other'},
   {...section(dir,evidenceFile),
    admission:{authorized:true,researchOnly:true,canTrade:true}},
   {...section(dir,evidenceFile),evidenceFile:''}]){
  const r=dtlEvidenceForReadiness(bad);
  assert.equal(r.status,'evidence-invalid');
  assert.ok(!r.dtlEvidence||typeof r.dtlEvidence!=='object'
   ||Array.isArray(r.dtlEvidence));
 }
 // Missing owner original: waiting, not invalid.
 assert.deepEqual(dtlEvidenceForReadiness(section(dir,evidenceFile)),
  {status:'evidence-missing',dtlEvidence:{}});
 // Corrupt envelope: invalid, fail-closed.
 fs.writeFileSync(evidenceFile,'{"schemaVersion":1,"mode":"nope","evidence":{}}');
 assert.equal(dtlEvidenceForReadiness(section(dir,evidenceFile)).status,
  'evidence-invalid');
 fs.writeFileSync(evidenceFile,'not json');
 assert.equal(dtlEvidenceForReadiness(section(dir,evidenceFile)).status,
  'evidence-invalid');
 // Loaded original passes through verbatim for assessor validation.
 const evidence={'fund-flow-receipt':{unit:'cny'}};
 fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,
  mode:'v6-dtl-rerun-evidence',evidence}));
 const loaded=dtlEvidenceForReadiness(section(dir,evidenceFile));
 assert.equal(loaded.status,'evidence-loaded');
 assert.deepEqual(loaded.dtlEvidence,evidence);
 const ready=buildSystemReadiness({now:asOf,dtlEvidence:loaded.dtlEvidence,
  dtlEvidenceStatus:loaded.status});
 assert.equal(ready.dtlDataReceiptReadiness.rows
  .find(row=>row.key==='fund-flow-receipt').status,'invalid-receipt');
});

test('readDtlEvidenceForReadiness: config file reuse, never throws',t=>{
 const dir=tmp(t),configFile=path.join(dir,'agent.json');
 assert.deepEqual(readDtlEvidenceForReadiness(null),
  {status:'evidence-unconfigured',dtlEvidence:{}});
 assert.deepEqual(readDtlEvidenceForReadiness(''),
  {status:'evidence-unconfigured',dtlEvidence:{}});
 assert.equal(readDtlEvidenceForReadiness(42).status,'evidence-invalid');
 assert.deepEqual(readDtlEvidenceForReadiness(configFile),
  {status:'evidence-missing',dtlEvidence:{}});
 fs.writeFileSync(configFile,'{broken');
 assert.equal(readDtlEvidenceForReadiness(configFile).status,'evidence-invalid');
 fs.writeFileSync(configFile,JSON.stringify({schemaVersion:1}));
 assert.deepEqual(readDtlEvidenceForReadiness(configFile),
  {status:'evidence-unconfigured',dtlEvidence:{}});
 const evidenceFile=path.join(dir,'evidence.json');
 fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,
  mode:'v6-dtl-rerun-evidence',evidence:{}}));
 fs.writeFileSync(configFile,JSON.stringify(
  {dtlRerun:section(dir,evidenceFile)}));
 assert.deepEqual(readDtlEvidenceForReadiness(configFile),
  {status:'evidence-loaded',dtlEvidence:{}});
});

const failureCase={code:'600000',freezeHash:'a'.repeat(64),role:'selected',
 type:'failure',learningEligible:true,changePct:-3,target:'2026-12-11',
 horizonDays:5,thresholds:{successPct:0,missedPct:5},inScanScope:false,
 missedReason:null,exclusionKind:null,exclusionKindStatus:'missing',
 reason:null};

test('workspaceView consumes detection projection: absent/supplied/invalid/future, export, no writes',t=>{
 const dir=tmp(t),root=path.join(dir,'ws');
 const absent=W.workspaceView(root,{},{now:asOf});
 assert.equal(absent.detectionSignalIntake.status,'no-eligible-signal');
 assert.equal(absent.detectionSignalIntake.sourceStatus,'not-supplied');
 assert.equal(absent.detectionSignalIntake.writesPerformed,false);
 const supplied=W.workspaceView(root,{},{now:asOf,
  detection:{cases:[failureCase],asOf}});
 assert.equal(supplied.detectionSignalIntake.status,'pending-owner-ruling');
 assert.equal(supplied.detectionSignalIntake.sourceStatus,'supplied');
 assert.equal(supplied.detectionSignalIntake.signals.length,1);
 assert.equal(supplied.detectionSignalIntake.signals[0].submittable,false);
 assert.equal(supplied.detectionSignalIntake.autoPromotion,false);
 assert.equal(W.exportResearch(supplied).detectionSignalIntake.status,
  'pending-owner-ruling');
 // Repeat execution idempotent.
 assert.deepEqual(W.workspaceView(root,{},{now:asOf,
   detection:{cases:[failureCase],asOf}}).detectionSignalIntake,
  supplied.detectionSignalIntake);
 // Malformed / unknown-key / future-dated input fails closed, not empty.
 for(const bad of [[],'x',{cases:[],bogus:1},{cases:[failureCase],asOf:asOf+1}]){
  const v=W.workspaceView(root,{},{now:asOf,detection:bad});
  assert.equal(v.detectionSignalIntake.status,
   'invalid-detection-input-fail-closed',JSON.stringify(bad));
  assert.equal(v.detectionSignalIntake.signals.length,0);
 }
 // Unknown case type is rejected by re-verification, never learned.
 const unknown=W.workspaceView(root,{},{now:asOf,detection:{cases:[
  {...failureCase,type:'unknown',learningEligible:false}]}});
 assert.equal(unknown.detectionSignalIntake.signals.length,0);
 assert.ok(unknown.detectionSignalIntake.rejected.length>0);
 assert.equal(fs.existsSync(root),false); // view wrote nothing
});

test('workspace job view: detectionSource producer wired, absent archive disclosed',async t=>{
 const dir=tmp(t);
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const r=await runWorkspaceJob({action:'view',root:path.join(dir,'ws'),
  query:{},now:Date.now(),
  detectionSource:{root:path.join(dir,'daily-pick'),
   workspaceRoot:path.join(dir,'ws')}});
 assert.equal(r.ok,true,r.error||'');
 assert.equal(r.result.detectionSignalIntake.sourceStatus,'supplied');
 assert.equal(r.result.detectionSignalIntake.status,'no-eligible-signal');
 assert.equal(r.result.detectionSignalIntake.writesPerformed,false);
});

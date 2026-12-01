'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),{projectWorkspaceEvidence,reviewRun}=require('../src/core/evidence-workspace-review');
const at=Date.now()-100000,raw='a'.repeat(64),bundle='b'.repeat(64),obs='c'.repeat(64);
function run({time=at,missing=false,version='v1',tradeDate='2026-11-25',conditionStatus='pass',patch={}}={}){
 const n={symbol:'600000',field:'close',value:missing?null:10,source:'eastmoney',sourceTimestamp:time-20,periodEnd:null,availableAt:time-10,receivedAt:time-10,evidenceRef:raw,bundleHash:bundle,status:missing?'unknown':'observed-unverified',missingReason:missing?'missing':null,...patch};
 const node={id:S.digest(n),...n};
 return {asOf:time,symbol:'600000',provider:'eastmoney',priceBasis:'unadjusted',tradeDate,bundleHash:bundle,observationHash:obs,
  sourceRefs:[{hash:raw,source:'eastmoney',receivedAt:time-10}],evidence:[node],conditions:[{id:'fourteen:1',system:'fourteen',version,status:missing?'unknown':conditionStatus,value:n.value,evidenceIds:[node.id]}]};
}
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'e1-value-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
const append=(root,id,data,time=data.asOf)=>S.appendEvent(root,'analysis',data,{requestId:'review_e1_'+id,now:time});
test('original durable workspace supplies exact links, support and opposition without live certification',t=>{
 const root=setup(t),a=append(root,'a',run()),b=append(root,'b',run({time:at+1000,conditionStatus:'fail'}));
 const result=projectWorkspaceEvidence(S.readEvents(root),b,{asOf:at+1000});assert.equal(result.selected.counts.opposition,1);
 assert.equal(result.selected.rows[0].refs[0].binding,'sealed-source-reference');assert.equal(result.selected.rows[0].refs[0].ref,raw);
 assert.equal(result.canTrade,false);assert.equal(result.canTrain,false);assert.equal(result.coverageCertified,false);
 assert.equal(projectWorkspaceEvidence(S.readEvents(root,{asOf:at}),a,{asOf:at}).selected.counts.support,1);
});
test('modified node, duplicate condition, invalid time and unbound reference remain explicit gaps',t=>{
 const root=setup(t);let data=run();data.evidence[0].value=11;
 const a=append(root,'bad',data);assert.ok(reviewRun(a,{asOf:at}).rows[0].gapReasons.includes('EVIDENCE_NODE_DIGEST_MISMATCH'));
 data=run({time:at+100,patch:{sourceTimestamp:at+95,availableAt:at+50}});let b=append(root,'time',data);assert.ok(reviewRun(b,{asOf:at+100}).rows[0].gapReasons.includes('EVIDENCE_TIME_INVALID'));
 data=run({time:at+200,patch:{evidenceRef:'d'.repeat(64)}});data.conditions.push({...data.conditions[0]});b=append(root,'dup',data);
 assert.ok(reviewRun(b,{asOf:at+200}).rows.every(r=>r.status==='missing'&&r.gapReasons.includes('CONDITION_ID_INVALID_OR_DUPLICATE')&&r.gapReasons.includes('ORIGINAL_REFERENCE_UNRESOLVED')));
});
test('gap value statistics use same-day same-rule transitions, not cross-day or new-version replacement',t=>{
 const root=setup(t);append(root,'missing',run({missing:true}));append(root,'resolved',run({time:at+1000}));append(root,'again',run({time:at+2000,missing:true}));
 append(root,'new-day',run({time:at+3000,tradeDate:'2026-11-26'}));const selected=append(root,'new-version',run({time:at+4000,version:'v2'}));
 const result=projectWorkspaceEvidence(S.readEvents(root),selected,{asOf:at+4000}),p=result.history.priorities.find(x=>x.version==='v1');
 assert.equal(p.resolutions,1);assert.equal(p.regressions,1);assert.equal(p.distinctDays,2);assert.equal(p.distinctMissingDays,1);assert.equal(result.history.inspectedRuns,5);assert.equal(result.history.predictionValueCertified,false);
 assert.equal(result.history.priorities.find(x=>x.version==='v2').resolutions,0);
});
test('current correction uses exact selected run and cutoff, never overwrites sealed conclusion',t=>{
 const root=setup(t),selected=append(root,'corr',run()),cutoff=at+500;
 const news={runId:selected.hash,asOf:cutoff,status:'review-required',affectedConditionIds:['fourteen:1'],rows:[]};
 const r=projectWorkspaceEvidence(S.readEvents(root),selected,{asOf:cutoff,newsReview:news});
 assert.equal(r.selected.rows[0].archivedStatus,'pass');assert.equal(r.selected.rows[0].currentStatus,'review-required');assert.deepEqual(r.selected.affectedSystems,['fourteen']);
 assert.equal(r.actualReanalysisPerformed,false);assert.equal(S.readEvents(root)[0].data.conditions[0].status,'pass');
 assert.equal(projectWorkspaceEvidence(S.readEvents(root),selected,{asOf:cutoff,newsReview:{...news,runId:bundle}}).selected.correctionRequired,false);
});

'use strict';
// Adverse provenance on the carried candidateScanReceipt.scanEvidence must not
// be turned into a "legitimate zero" by the opportunity radar valid-empty gate.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');
const now=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const quote=()=>({code:'600001',name:'合成条件',price:10,quoteAt:now-500,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,canTrade:true});
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-adverse-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,clock:()=>now,canWrite:()=>true};}
function cleanEvidence(){
 const stages=new Map(),coverage=scanCoverage({universe:[{code:'600001',price:10}],prescreened:['600001'],scored:[{code:'600001'}]},stages);
 reconcileScanCoverage(coverage,stages,{published:[]});
 return buildScanEvidence({coverage,prescreened:1,published:0,day});
}
function observeAndView(r,scanEvidence,publicOnly=true){
 r.observe({publicOnly,quotes:[quote()],scanEvidence});
 return r.view(publicOnly?{day}:{day,publicOnly:false,actor:'edit'});
}
test('clean reconciled zero-published funnel still earns valid-empty',t=>{
 const r=createOpportunityRadar(setup(t)),e=cleanEvidence(),v=observeAndView(r,e);
 assert.equal(v.status,'valid-empty');
 assert.deepEqual(v.statusEvidenceMissing,[]);
 assert.equal(v.scanReceipt.qualified,1);
 assert.equal(v.scanReceipt.scanEvidence.published,0);
 assert.equal(v.scanReceipt.scanEvidence.funnelReconciled,true);
});
// Every case keeps the exact same legal funnel; only an explicit adverse
// declaration is added. The radar must name the reason, never claim zero.
const cases=[
 ['retracted flag',{retracted:true},'scan-evidence-adverse'],
 ['retractedAt withdrawal clock',{retractedAt:now},'scan-evidence-adverse'],
 ['evidenceStatus retracted',{evidenceStatus:'retracted'},'scan-evidence-adverse'],
 ['withdrawn flag',{withdrawn:true},'scan-evidence-adverse'],
 ['withdrawnAt clock',{withdrawnAt:now},'scan-evidence-adverse'],
 ['evidenceStatus withdrawn',{evidenceStatus:'withdrawn'},'scan-evidence-adverse'],
 ['evidenceStatus conflict',{evidenceStatus:'conflict'},'scan-evidence-adverse'],
 ['conflict flag',{conflict:true},'scan-evidence-adverse'],
 ['sourceConflict flag',{sourceConflict:true},'scan-evidence-adverse'],
 ['simulated flag',{simulated:true},'scan-evidence-adverse'],
 ['evidenceStatus simulated',{evidenceStatus:'simulated'},'scan-evidence-adverse'],
 ['synthetic flag',{synthetic:true},'scan-evidence-adverse'],
 ['expiredAt clock',{expiredAt:now},'scan-evidence-adverse'],
 ['expired flag',{expired:true},'scan-evidence-adverse'],
 ['quoteRetractedAt clock',{quoteRetractedAt:now},'scan-evidence-adverse'],
 ['quoteStatus expired',{quoteStatus:'expired'},'scan-evidence-adverse'],
 ['revokedAt clock',{revokedAt:now},'scan-evidence-adverse'],
 ['ok false',{ok:false},'scan-evidence-not-ok'],
 ['error declaration',{error:'scan-failed'},'scan-evidence-error'],
 ['pending declaration',{pending:true},'scan-evidence-pending']
];
for(const [name,patch,reason] of cases){
 test('adverse scan evidence '+name+' cannot attest a legitimate zero',t=>{
  const r=createOpportunityRadar(setup(t)),v=observeAndView(r,{...cleanEvidence(),...patch});
  assert.equal(v.status,'data-unavailable');
  assert.ok(v.statusEvidenceMissing.includes(reason),JSON.stringify(v.statusEvidenceMissing));
  assert.equal(v.scanReceipt.scanEvidence.published,0,'legal funnel is still carried verbatim');
 });
}
test('adverse evidence is also rejected on the non-public editor receipt path',t=>{
 const r=createOpportunityRadar(setup(t)),v=observeAndView(r,{...cleanEvidence(),retractedAt:now,evidenceStatus:'retracted'},false);
 assert.equal(v.status,'data-unavailable');
 assert.ok(v.statusEvidenceMissing.includes('scan-evidence-adverse'));
});
test('a clean funnel is not poisoned by a previous adverse receipt',t=>{
 const r=createOpportunityRadar(setup(t));
 assert.equal(observeAndView(r,{...cleanEvidence(),evidenceStatus:'conflict'}).status,'data-unavailable');
 const again=observeAndView(r,cleanEvidence());
 assert.equal(again.status,'valid-empty');
 assert.deepEqual(again.statusEvidenceMissing,[]);
});

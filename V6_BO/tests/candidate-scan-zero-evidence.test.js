'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence}=require('../src/core/candidate-scan-coverage');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {captureProducerPublication,freezeProducerPublication}=require('../src/core/pick-producer-freeze');
const day='2026-12-02',now=Date.parse(day+'T10:30:00+08:00');
// Universe: 4 unique rows, one duplicate, one non-positive price; prescreen
// keeps 2, scoring reaches 1, zero published.
function zeroEvidence({listing=null}={}){
 const universe=[{code:'600001',price:10},{code:'600002',price:11},{code:'600003',price:0},
  {code:'600004',price:12},{code:'600004',price:12}];
 const stages=new Map();
 const coverage=scanCoverage({universe,prescreened:['600001','600002'],scored:[{code:'600001'}]},stages);
 reconcileScanCoverage(coverage,stages,{listing,published:[]});
 return buildScanEvidence({coverage,prescreened:2,published:0,day});
}
test('zero-selection evidence carries the denominator and reconciles without a roster',()=>{
 const evidence=zeroEvidence();
 assert.equal(evidence.expectedListed,null);
 assert.equal(evidence.scope,'source-rows-only');
 assert.equal(evidence.fullMarketCertified,false);
 assert.equal(evidence.uniqueReceived,4);
 assert.equal(evidence.positivePrices,2);
 assert.equal(evidence.prescreened,2);
 assert.equal(evidence.scored,1);
 assert.equal(evidence.published,0);
 assert.equal(evidence.exclusions['ambiguous-source-security'],1);
 assert.equal(evidence.exclusions['price-unavailable'],1);
 assert.equal(evidence.exclusions['not-scored'],1);
 assert.equal(evidence.stageTotal,4);
 assert.equal(evidence.funnelReconciled,true);
 assert.deepEqual(evidence.missing,[]);
 assert.deepEqual(validateScanEvidence(evidence,{day,requireZero:true}),{valid:true,missing:[]});
});
test('dated listing roster fills expectedListed and still reconciles',()=>{
 const evidence=zeroEvidence({listing:{listed:5,missing:['600005','600006'],outside:['600004']}});
 assert.equal(evidence.expectedListed,5);
 assert.equal(evidence.scope,'dated-listing-plus-source-rows');
 assert.equal(evidence.fullMarketCertified,false);
 assert.equal(evidence.exclusions['listed-without-source-row'],2);
 assert.equal(evidence.exclusions['outside-dated-listing'],1);
 assert.equal(evidence.stageTotal,6);
 assert.deepEqual(validateScanEvidence(evidence,{day,requireZero:true}),{valid:true,missing:[]});
});
test('tampered or incomplete funnel evidence fails closed with named missing items',()=>{
 const evidence=zeroEvidence();
 const tampered={...evidence,exclusions:{...evidence.exclusions,'not-scored':0}};
 assert.ok(validateScanEvidence(tampered,{day,requireZero:true}).missing.includes('funnel-reconciliation'));
 assert.deepEqual(validateScanEvidence(null,{day,requireZero:true}).missing,['scan-evidence']);
 assert.ok(validateScanEvidence({...evidence,day:'2026-12-01'},{day,requireZero:true}).missing.includes('evidence-day'));
 assert.ok(validateScanEvidence({...evidence,published:1},{day,requireZero:true}).missing.includes('published-not-zero'));
 const unreconciled=buildScanEvidence({coverage:{expectedListed:null,uniqueReceived:4,positivePrices:2,funnel:{scored:1,exclusions:{}}},prescreened:2,published:0,day});
 assert.equal(unreconciled.funnelReconciled,false);
 assert.ok(unreconciled.missing.length>0);
});
const quote=patch=>({code:'600001',name:'合成条件',price:10,quoteAt:now-500,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,canTrade:true,...patch});
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'zero-evidence-radar-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,clock:()=>now,canWrite:()=>true};}
test('radar valid-empty requires receipt, qualified quotes and reconciled zero funnel',t=>{
 const r=createOpportunityRadar(setup(t));
 assert.equal(r.view({day}).status,'not-yet-observed');
 // Qualified quotes alone no longer certify a legitimate zero.
 r.observe({quotes:[quote()],publicOnly:true});
 let view=r.view({day});
 assert.equal(view.status,'data-unavailable');
 assert.deepEqual(view.statusEvidenceMissing,['scan-evidence']);
 // Full denominator evidence: legitimate zero.
 r.observe({quotes:[quote()],publicOnly:true,scanEvidence:zeroEvidence()});
 view=r.view({day});
 assert.equal(view.status,'valid-empty');
 assert.deepEqual(view.statusEvidenceMissing,[]);
 assert.equal(view.scanReceipt.scanEvidence.uniqueReceived,4);
 assert.equal(view.scanReceipt.fullMarketCertified,false);
 // Stale quotes: qualified=0 downgrades even with evidence.
 r.observe({quotes:[quote({quoteAt:now-16000})],publicOnly:true,scanEvidence:zeroEvidence()});
 view=r.view({day});
 assert.equal(view.status,'data-unavailable');
 assert.ok(view.statusEvidenceMissing.includes('qualified-quotes'));
 // A non-zero scan cannot certify an empty radar.
 r.observe({quotes:[quote()],publicOnly:true,scanEvidence:{...zeroEvidence(),published:1}});
 view=r.view({day});
 assert.equal(view.status,'data-unavailable');
 assert.ok(view.statusEvidenceMissing.includes('published-not-zero'));
});
test('radar with selected items stays observed regardless of zero evidence',t=>{
 const r=createOpportunityRadar(setup(t));
 const signal={...quote(),ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),
  evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原规则',invalidWhen:'原条件失效'};
 r.observe({signals:[signal],quotes:[quote()],scanEvidence:zeroEvidence()});
 const view=r.view({day,quotes:[quote()]});
 assert.equal(view.items.length,1);
 assert.equal(view.status,'observed');
 assert.deepEqual(view.statusEvidenceMissing,[]);
});
test('zero-result candidate receipt is frozen, not skipped, with its evidence',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'zero-evidence-freeze-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const evidence=zeroEvidence();
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[],
  sourceContext:{day,scanEvidence:evidence},strategyVersion:'original-native-rule',ruleFingerprint:'a'.repeat(64)},{capturedAt:now});
 const frozen=freezeProducerPublication(path.join(root,'picks'),publication,{now,authorize:()=>true});
 assert.equal(frozen.data.publicationStatus,'published-empty-unconfirmed');
 assert.equal(frozen.data.sourceRowCount,0);
 assert.deepEqual(frozen.data.sourceContext.scanEvidence,evidence);
 // A different zero funnel is a different receipt, not deduplicated away.
 const other=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[],
  sourceContext:{day,scanEvidence:{...evidence,uniqueReceived:5}},strategyVersion:'original-native-rule',ruleFingerprint:'a'.repeat(64)},{capturedAt:now+1000});
 assert.notEqual(other.key,publication.key);
 const refrozen=freezeProducerPublication(path.join(root,'picks'),other,{now:now+1000,authorize:()=>true});
 assert.notEqual(refrozen.hash,frozen.hash);
});

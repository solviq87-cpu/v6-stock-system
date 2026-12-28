'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {archiveReceipt}=require('../src/core/research-workspace');
test('archive card binds a readable run, symbol, chronological prices, permissions and version',async()=>{
 const {verifyArchiveReceipt}=await import('../public/nova/review-card-facts.mjs');
 const {cardReadIssue}=await import('../public/nova/card-read-integrity.mjs');
 const date='2026-12-18',symbol='002077',at=Date.parse(date+'T16:00:00+08:00');
 const flags={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
 const origin={provider:'tencent',priceBasis:'unadjusted'};
 const run={...flags,...origin,id:'a'.repeat(64),observationHash:'b'.repeat(64),symbol,tradeDate:date,
  codeVersion:{fingerprint:'c'.repeat(64)},recordedAt:at,asOf:at-1,bars:[{...origin,knownAt:at-2,date,close:10}]};
 const view={...flags,asOf:at,selectedRun:run,storageReview:{availability:'verified'},
  runs:{rows:[{...run,readCompatibility:{numericalEvaluation:'available'}}],total:1},
  dailyResearchNotice:{delivery:{status:'awaiting-original-admission',gatewayAccepted:false,receiverConfirmed:false}}};
 const raw={ok:true,result:archiveReceipt(view)};
 assert.equal(verifyArchiveReceipt(raw,symbol).runId,run.id);
 assert.throws(()=>verifyArchiveReceipt(raw,'600519'));
 for(const patch of [{runId:''},{tradeDate:'2026-12-17'},{canTrade:true},{receiverConfirmed:true},{asOf:at-3}])
  assert.throws(()=>verifyArchiveReceipt({ok:true,result:{...raw.result,...patch}},symbol));
 for(const change of [x=>x.selectedRun=null,x=>x.storageReview.availability='not-present',
  x=>x.runs.rows[0].readCompatibility.numericalEvaluation='unavailable',x=>x.selectedRun.id='d'.repeat(64),
  x=>x.selectedRun.bars[0].knownAt=at,x=>x.selectedRun.bars[0].provider='eastmoney',x=>x.selectedRun.bars[0].close=0]){
  const copy=structuredClone(view);change(copy);assert.throws(()=>archiveReceipt(copy));
 }
 for(const marker of [{mock:true},{locked:true},{ok:false}])
  assert.ok(cardReadIssue('/api/research/workspace',{ok:true,result:{...raw.result,...marker}}));
});

test('a never-used book returns no fabricated run and corrupt or cross-stock receipts remain rejected',async()=>{
 const {verifyArchiveReceipt}=await import('../public/nova/review-card-facts.mjs');
 const view={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false,
  selectedRun:null,runs:{rows:[],total:0},storageReview:{availability:'not-present'},asOf:Date.now()};
 const result=archiveReceipt(view,'002077');
 assert.equal(verifyArchiveReceipt({ok:true,result},'002077').status,'empty');
 assert.equal(result.total,0);
 assert.throws(()=>verifyArchiveReceipt({ok:true,result},'600519'));
 for(const key of ['lastBar','observationHash','runId','tradeDate']) {
  assert.ok(!Object.hasOwn(result,key));
  assert.throws(()=>verifyArchiveReceipt({ok:true,result:{...result,[key]:'unexpected'}},'002077'));
 }
 for(const patch of [{selectedRun:{}},{runs:{rows:[],total:1}},{storageReview:{availability:'corrupt'}},{canTrade:true}])
  assert.throws(()=>archiveReceipt({...view,...patch},'002077'));
});

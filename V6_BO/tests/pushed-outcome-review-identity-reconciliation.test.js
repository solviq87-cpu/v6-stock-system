'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createPushedOutcomeReviewTask}=require('../scripts/pushed-outcome-review');
const {summarizeOutcomes,validateStoredReview}=require('../src/core/pushed-outcome-review');
const core=require('../src/core/notification-identity-reconciliation');

const ds='20261215';
const at=h=>Date.parse(`${ds.slice(0,4)}-${ds.slice(4,6)}-${ds.slice(6,8)}T${h}:00+08:00`);
const now=at('16:00');
const accepted=code=>({ts:at('10:00'),status:'✅ 已送达(私密)',title:'机会',codes:[code]});
const bars=[{date:ds,pct:2,close:10,receivedAt:at('15:05')}];

// The Windows fsync EPERM environment gate is neutralized the same way as the
// rest of the suite: an unconditional mock, never a conditional skip.
function rootFor(t,receipts,observed=['600000']){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-identity-review-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'.kline_cache'));
 fs.writeFileSync(path.join(root,'pushlog.json'),JSON.stringify(receipts));
 for(const code of observed)fs.writeFileSync(path.join(root,'.kline_cache',code+'.json'),JSON.stringify({rows:bars}));
 t.mock.method(fs,'fsyncSync',()=>{});
 return root;
}
const run=root=>createPushedOutcomeReviewTask()({date:ds,now,root});
const fileOf=root=>path.join(root,'learn_pushed_outcomes_review.json');
const stored=root=>JSON.parse(fs.readFileSync(fileOf(root),'utf8'));

test('scheduled pushed-outcome review persists a diagnostic-only identity reconciliation over the same batch',t=>{
 const receipts=[accepted('600000')],root=rootFor(t,receipts);
 const result=run(root),file=stored(root),r=file.identityReconciliation;
 assert.ok(r,'the scheduled writer must project the identity reconciliation');
 assert.deepEqual(r,core.reconcileNotificationIdentities({date:ds,receipts,reviewSamples:file.samples,now}));
 assert.equal(r.schemaVersion,1);
 assert.equal(r.kind,'notification-identity-reconciliation');
 assert.equal(r.diagnosticOnly,true);
 assert.equal(r.canTrade,false);
 assert.equal(r.canNotify,false);
 assert.equal(r.receiverConfirmed,false);
 assert.equal(r.archiveVerified,false);
 assert.equal(r.date,ds);
 assert.equal(r.generatedAt,now);
 assert.deepEqual(r.inputCounts,{receipts:1,archive:null,opportunityPool:null,reviewSamples:1});
 assert.deepEqual(r.summary,{identities:1,matched:0,partial:1,mismatch:0,issues:{}});
 assert.equal(r.rows.length,1);
 assert.equal(r.rows[0].id,ds+':600000');
 assert.equal(r.rows[0].status,'partial','no archive/pool was read, so no identity can be matched');
 assert.deepEqual(r.rows[0].issues,[]);
 assert.equal(r.rows[0].sources.archive,null);
 assert.equal(r.rows[0].sources.opportunityPool,null);
 assert.equal(r.rows[0].sources.review.records,1);
 assert.deepEqual(r.rows[0].sources.receipt.deliveryStates,['gateway-accepted']);
 assert.equal(r.rows[0].receiverConfirmed,false);
 assert.equal(result.identityReconciliation.schemaVersion,1);
 // The original stored samples/summary contract is untouched by the new field.
 assert.equal(file.schemaVersion,2);
 assert.equal(file.mode,'pushed-close-outcome-review');
 assert.equal(file.trainEligible,false);
 assert.equal(file.canTrade,false);
 assert.equal(file.samples.length,1);
 assert.deepEqual(file.summary,summarizeOutcomes(file.samples,{now}));
 assert.ok(validateStoredReview(file,now));
 assert.equal(fs.existsSync(fileOf(root)+'.lock'),false);
});

test('a contradictory original receipt is a named mismatch, never a match or an archive verdict',t=>{
 const receipts=[accepted('600000'),{ts:at('10:05'),status:'⚠️ 送达结果未知(私密)',title:'机会',codes:['600000']}];
 const root=rootFor(t,receipts),result=run(root),r=result.identityReconciliation;
 assert.ok(r);
 assert.deepEqual(r,core.reconcileNotificationIdentities({date:ds,receipts,reviewSamples:result.samples,now}));
 assert.equal(r.summary.identities,1);
 assert.equal(r.summary.matched,0);
 assert.equal(r.summary.partial,0);
 assert.equal(r.summary.mismatch,1);
 assert.deepEqual(r.summary.issues,{'receipt-states-conflict':1});
 assert.equal(r.rows[0].status,'mismatch');
 assert.deepEqual(r.rows[0].issues,['receipt-states-conflict']);
 assert.deepEqual(r.rows[0].sources.receipt.deliveryStates,['gateway-accepted','unconfirmed']);
 assert.ok(!JSON.stringify(r).includes('accepted-not-archived'));
 assert.equal(r.inputCounts.archive,null);
 assert.equal(r.inputCounts.opportunityPool,null);
 assert.equal(r.rows[0].sources.archive,null);
 assert.equal(r.rows[0].sources.opportunityPool,null);
 assert.equal(r.rows[0].receiverConfirmed,false);
 assert.equal(r.diagnosticOnly,true);
 assert.equal(r.canTrade,false);
 assert.equal(r.canNotify,false);
 assert.equal(stored(root).identityReconciliation.summary.mismatch,1);
});

test('an identity without review/pool/archive evidence stays unknown, not matched or confirmed',t=>{
 const receipts=[accepted('600000'),accepted('600001')],root=rootFor(t,receipts,['600000']);
 const result=run(root),r=result.identityReconciliation;
 assert.ok(r);
 assert.deepEqual(r,core.reconcileNotificationIdentities({date:ds,receipts,reviewSamples:result.samples,now}));
 assert.equal(r.summary.identities,2);
 assert.equal(r.summary.matched,0);
 assert.equal(r.summary.partial,2);
 assert.equal(r.summary.mismatch,0);
 assert.deepEqual(r.summary.issues,{});
 assert.deepEqual(r.rows.map(x=>x.status),['partial','partial']);
 const by=Object.fromEntries(r.rows.map(x=>[x.code,x]));
 assert.equal(by['600001'].sources.review,null);
 assert.equal(by['600001'].sources.archive,null);
 assert.equal(by['600001'].sources.opportunityPool,null);
 assert.equal(by['600001'].receiverConfirmed,false);
 assert.equal(result.samples.length,1,'no review sample is invented for an unobserved identity');
 assert.equal(result.cacheReadErrors.missing,1);
 assert.equal(r.canNotify,false);
 assert.equal(r.canTrade,false);
});

test('re-running the scheduled task does not rewrite the frozen report or its diagnostic reconciliation',t=>{
 const root=rootFor(t,[accepted('600000')]),task=createPushedOutcomeReviewTask(),options={date:ds,now,root};
 const first=task(options),before=fs.readFileSync(fileOf(root),'utf8');
 assert.equal(first.identityReconciliation.schemaVersion,1);
 const second=task(options);
 assert.equal(fs.readFileSync(fileOf(root),'utf8'),before);
 assert.deepEqual(second.identityReconciliation,first.identityReconciliation);
 assert.deepEqual(JSON.parse(before).identityReconciliation,first.identityReconciliation);
 assert.deepEqual(JSON.parse(before).samples,first.samples);
 assert.equal(fs.existsSync(fileOf(root)+'.lock'),false);
});

test('a reconciliation breaking the diagnostic contract stays unknown and never becomes delivery or trade evidence',t=>{
 const root=rootFor(t,[accepted('600000')]),original=core.reconcileNotificationIdentities;
 let tamper=r=>({...r,canNotify:true});
 t.mock.method(core,'reconcileNotificationIdentities',(...args)=>tamper(original(...args)));
 for(const patch of [{canNotify:true},{canTrade:true},{diagnosticOnly:false},{receiverConfirmed:true},
  {schemaVersion:2},{kind:'delivery-confirmation'}]){
  tamper=r=>({...r,...patch});
  const result=run(root);
  assert.equal(result.identityReconciliation,null,JSON.stringify(patch));
  assert.equal(stored(root).identityReconciliation,null,JSON.stringify(patch));
  assert.equal(result.canTrade,false);
  assert.equal(result.trainEligible,false);
  assert.equal(result.deliveryEvidence.deviceConfirmedSymbols,null);
  assert.equal(result.samples.length,1);
 }
 tamper=r=>r;
 assert.equal(run(root).identityReconciliation.schemaVersion,1,'a conforming diagnostic is attached again');
});

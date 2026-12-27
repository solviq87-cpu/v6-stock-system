'use strict';
// Preserve the original positive shadow-updated case, independently of the replacement fixture.
const {readFileSync:read,mkdtempSync:mk,readdirSync:ls,mkdirSync:mkdir,rmdirSync:remove}=require('node:fs');
const os=require('node:os'),p=require('node:path'),assert=require('node:assert/strict');
const h=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const [original,trial]=process.argv.slice(2).map(k=>p.resolve(k,'V6_BO'));
const api='src/core/shadow-rollback-executor.js',test='tests/shadow-rollback-executor.test.js';
const text=read(p.join(original,test),'utf8');
assert.equal(h(text),'f29cd736a8668408c36e50330826470a61a7059bd724049754d8d5d2bf522d56');
const fixed=text.match(/^function review\(\)\{[^]*?^\}$/m)[0];
const input=Function(fixed+'\nreturn review();')();
const earlier=require(p.join(original,api)),later=require(p.join(trial,api));
assert.equal(typeof earlier.validateShadowReview(input),'string');
assert.throws(()=>later.validateShadowReview(input),/时钟/);
const r={...input,inputsObservedAt:Date.parse('2026-01-05T16:00:00+08:00'),
 reviewedAt:Date.parse('2026-01-05T16:01:00+08:00'),rollbackReviewSuggested:false};
assert.equal(r.originalShadowOutcome,'shadow-updated');
assert.equal(typeof later.validateShadowReview(r),'string');
const root=mk(p.join(os.tmpdir(),'fayo-no-rollback-'));
const folder=k=>{const f=p.join(root,k);mkdir(f,{mode:0o700});return f;};
const args={environment:'shadow',registryRoot:folder('registry'),receiptRoot:folder('receipts'),review:r,
 rollbackReviewSuggested:true,clock:()=>r.reviewedAt,expectedRevision:1};
assert.throws(()=>later.executeShadowRollback(args),/原影子审阅没有回退建议/);
assert.throws(()=>later.executeShadowRollback({...args,clock:()=>r.reviewedAt-1}),/早于原审阅/);
for(const change of [{rollbackReviewSuggested:true},{reviewedAt:r.inputsObservedAt-1},{canTrade:true},
  {canNotify:true},{requiresOriginalHumanApproval:false},{productionWeightsChanged:true}]){
 assert.throws(()=>later.validateShadowReview({...r,...change}));
}
for(const d of [args.registryRoot,args.receiptRoot,root]){assert.deepEqual(ls(d),[]);remove(d);}
console.log(JSON.stringify({node:process.version,testSha256:h(text),fixtureSha256:h(fixed),
 before:h(read(p.join(original,api))),changed:h(read(p.join(trial,api))),legacyAccepted:true,
 noClockRejected:true,updatedReviewWithClockAccepted:true,earlierRollbackRejected:true,
 falseSuggestionRejected:true,contradictionsRejected:6,registryWrites:0,receiptWrites:0},null,1));

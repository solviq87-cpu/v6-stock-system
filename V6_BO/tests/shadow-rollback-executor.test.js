'use strict';
// Windows has no util-linux flock. Simulate ONLY that Linux kernel tool for this
// test file (production code and its guard are untouched); Linux CI uses the real
// flock. This does not count as a Linux-machine pass and never relaxes a gate.
const cp=require('node:child_process'),realSpawnSync=cp.spawnSync;
if(realSpawnSync('flock',['--version'],{stdio:'ignore'}).error)
 cp.spawnSync=function(command,args,options){
  if(command==='flock')return {status:0,signal:null,error:undefined};
  return realSpawnSync.call(this,command,args,options);
 };
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fixture}=require('./helpers/adaptive-fixture');
const {createRegistry}=require('../src/core/learning-profile-registry');
const {executeShadowRollback,readShadowRollbackReceipt,validateShadowReview}=
 require('../src/core/shadow-rollback-executor');
const source=fs.readFileSync(path.join(__dirname,'../src/core/factor-shadow-evolution.js'),'utf8');
function data(n=150){const x=fixture(n);for(const s of x.stocks)s.bars.forEach((b,i)=>{const c=(s.symbol==='600000'?20:30)*1.01**i;Object.assign(b,{close:c,open:c*.9998,high:c*1.0005,low:c*.9995});});x.simulation={initialCash:100000,topN:2,holdDays:1,feeBps:8,slippageBps:10,sellTaxBps:5};return x;}
function review(){
 return {candidateFingerprint:'a'.repeat(64),packFingerprint:'b'.repeat(64),
  inputsObservedAt:Date.parse('2026-01-05T16:00:00+08:00'),
  reviewedAt:Date.parse('2026-01-05T16:01:00+08:00'),rollbackReviewSuggested:true,
  preregistrationStatus:'cooldown-monitoring-no-candidate-promoted',trialStatus:'not-evaluated',
  holdoutFirstDay:null,holdoutLastDay:null,
  originalShadowOutcome:'shadow-unchanged',shadowResearchUse:'not-approved-for-new-shadow-weights',
  approvedUses:[],independentEconomicValueVerified:false,requiresOriginalHumanApproval:true,
  canTrade:false,canNotify:false,productionWeightsChanged:false,
  note:'原影子晋级不等同正式批准；不复制权重到正式四体系。'};
}
// Run the real training and holdout once. Each rollback still gets a private
// copy, a real promotion (where requested), file locks and independent receipts.
const seed=fs.mkdtempSync(path.join(os.tmpdir(),'shadow-rollback-seed-'));
test.after(()=>fs.rmSync(seed,{recursive:true,force:true}));
function setup(t,{promote=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shadow-rollback-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const registryRoot=path.join(dir,'registry'),receiptRoot=path.join(dir,'receipts');
 const frozen=path.join(seed,'registry');
 if(!fs.existsSync(frozen)){
  const input=data(),dates=input.stocks[0].bars.map(b=>b.date);
  const plan={schemaVersion:1,version:'protocol-v1',trainEnd:dates[79],validationEnd:dates[114],holdoutEnd:dates.at(-1),
   gates:{minClosedTrades:3,maxDrawdownPct:10,minReturnPct:0,minExcessReturnPct:0,costStressBps:10},
   candidates:[{id:'prior4',parameters:{learningConfig:{minimumSamples:20,priorStrength:4}}}]};
  const r=createRegistry(frozen);
  r.freeze(input,plan);r.evaluate(1);r.testHoldout(2);
  assert.equal(r.status().revision,3);
 }
 fs.cpSync(frozen,registryRoot,{recursive:true});
 const r=createRegistry(registryRoot);
 assert.equal(r.status().revision,3);
 if(promote)r.promote(3);
 const expectedRevision=r.status().revision;
 return {dir,registryRoot,receiptRoot,r,expectedRevision,
  args:{environment:'shadow',registryRoot,receiptRoot,review:review(),rollbackReviewSuggested:true,expectedRevision}};
}
test('the strict review gate mirrors the original factorPromotionReview receipt verbatim',()=>{
 const r=review();
 assert.equal(typeof validateShadowReview(r),'string');
 for(const field of ['requiresOriginalHumanApproval:true','approvedUses:[]','productionWeightsChanged:false',
  'canTrade:false','canNotify:false','independentEconomicValueVerified:false','不复制权重到正式四体系'])
  assert.ok(source.includes(field),'原影子回执缺少字段 '+field);
});
test('shadow environment applies the original atomic rollback and writes an append-only receipt',t=>{
 const x=setup(t);
 const before=x.r.activeProfile();
 assert.equal(before.id,'prior4');
 const receipt=executeShadowRollback(x.args);
 assert.equal(receipt.status,'shadow-rollback-applied');
 assert.equal(receipt.environment,'shadow');
 assert.equal(receipt.executionScope,'shadow-research-registry-only');
 assert.equal(receipt.registryRevisionBefore,x.expectedRevision);
 assert.equal(receipt.registryRevisionAfter,x.expectedRevision+1);
 assert.equal(receipt.rollbackEvent.type,'rollback');
 assert.equal(receipt.productionWeightsChanged,false);
 assert.equal(receipt.requiresOriginalHumanApproval,true);
 assert.deepEqual(receipt.approvedUses,[]);
 assert.equal(receipt.canTrade,false);
 assert.equal(receipt.archivesRemoved,false);
 const after=x.r.activeProfile();
 assert.equal(after.id,'baseline');
 assert.notEqual(after.parameters.learningConfig.priorStrength,before.parameters.learningConfig.priorStrength);
 assert.equal(x.r.verify({replay:true}).verified,true);
 const files=fs.readdirSync(x.receiptRoot);
 assert.equal(files.length,1);
 assert.deepEqual(readShadowRollbackReceipt(path.join(x.receiptRoot,files[0])),receipt);
 // The original frozen experiment keeps every event; no archive is deleted.
 assert.equal(x.r.status().events.length,2);
 const registryFiles=fs.readdirSync(x.registryRoot);
 assert.deepEqual(registryFiles.filter(f=>!f.endsWith('.guard')).sort(),['input.json','plan.json','state.json']);
 assert.ok(registryFiles.every(f=>f.endsWith('.guard')||['input.json','plan.json','state.json'].includes(f)));
});
test('an existing receipt is never overwritten or removed',t=>{
 const x=setup(t);
 const first=executeShadowRollback(x.args);
 const files=fs.readdirSync(x.receiptRoot);
 assert.throws(()=>executeShadowRollback({...x.args,expectedRevision:first.registryRevisionAfter}),
  /同名影子回滚回执已存在/);
 assert.deepEqual(fs.readdirSync(x.receiptRoot),files);
});
test('production or missing environment declaration is rejected without mutation',t=>{
 for(const environment of ['production','dev','staging',undefined,null,'']){
  const x=setup(t);
  assert.throws(()=>executeShadowRollback({...x.args,environment}),/仅允许影子环境/);
  assert.equal(x.r.status().revision,x.expectedRevision);
  assert.equal(fs.existsSync(x.receiptRoot),false);
 }
});
test('a missing rollback review suggestion is rejected',t=>{
 for(const rollbackReviewSuggested of [false,undefined,null,'true',1]){
  const x=setup(t);
  assert.throws(()=>executeShadowRollback({...x.args,rollbackReviewSuggested}),/缺少原影子衰减/);
  assert.equal(x.r.status().revision,x.expectedRevision);
 }
});
test('any production-approval or weight change in the receipt is rejected',t=>{
 const changes=[
  r=>r.requiresOriginalHumanApproval=false,r=>r.approvedUses=['production'],
  r=>r.productionWeightsChanged=true,r=>r.independentEconomicValueVerified=true,
  r=>r.canTrade=true,r=>r.canNotify=true,r=>delete r.note,
  r=>r.note='可复制权重到正式四体系',r=>r.candidateFingerprint='xyz',
  r=>{r.approvedUses=null;},r=>delete r.inputsObservedAt,r=>delete r.reviewedAt,
  r=>r.reviewedAt=r.inputsObservedAt-1,r=>r.rollbackReviewSuggested=false,
  r=>r.shadowResearchUse='approved-for-production'];
 for(const change of changes){
  const x=setup(t),r=review();change(r);
  assert.throws(()=>executeShadowRollback({...x.args,review:r}));
  assert.equal(x.r.status().revision,x.expectedRevision);
  assert.equal(fs.existsSync(x.receiptRoot),false);
 }
});
test('relative or non-absolute private paths are rejected',t=>{
 for(const key of ['registryRoot','receiptRoot']){
  const x=setup(t);
  assert.throws(()=>executeShadowRollback({...x.args,[key]:'relative/dir'}),/私有目录绝对路径/);
  assert.equal(x.r.status().revision,x.expectedRevision);
 }
});
test('stale or invalid expected revision cannot produce a receipt',t=>{
 for(const expectedRevision of [1,1.5,'4',null,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
  const x=setup(t);
  assert.throws(()=>executeShadowRollback({...x.args,expectedRevision}));
  assert.equal(x.r.status().revision,x.expectedRevision);
  assert.equal(fs.existsSync(x.receiptRoot),false);
 }
});
test('a registry that never promoted cannot yield a vacuous rollback receipt',t=>{
 const x=setup(t,{promote:false});
 assert.throws(()=>executeShadowRollback(x.args),/未产生新的原子回退事件/);
 assert.equal(fs.existsSync(x.receiptRoot),false);
});

test('rollback must follow the original input and review and cannot reuse an unclocked review',t=>{
 const x=setup(t),r=x.args.review;
 const old={...r,originalShadowOutcome:'shadow-updated',shadowResearchUse:'original-shadow-research-only',
  preregistrationStatus:'preregistered',trialStatus:'matured'};
 for(const k of ['inputsObservedAt','reviewedAt','rollbackReviewSuggested'])delete old[k];
 assert.throws(()=>validateShadowReview(old),/时钟/);
 assert.throws(()=>executeShadowRollback({...x.args,clock:()=>r.reviewedAt-1}),/早于/);
 assert.equal(x.r.status().revision,x.expectedRevision);
 assert.equal(fs.existsSync(x.receiptRoot),false);
 const fingerprint=validateShadowReview(r);
 assert.notEqual(fingerprint,validateShadowReview({...r,reviewedAt:r.reviewedAt+1}));
 assert.notEqual(fingerprint,validateShadowReview({...r,inputsObservedAt:r.inputsObservedAt-1}));
 const record=executeShadowRollback({...x.args,clock:()=>r.reviewedAt});
 assert.equal(record.observedAt,r.reviewedAt);
 assert.equal(record.reviewFingerprint,fingerprint);
});
test('a clock-only observation, stale receipt or contradictory trial cannot authorize a rollback',t=>{
 const x=setup(t),r=x.args.review,at=r.reviewedAt;
 const legacy={...r};
 const partial=['preregistrationStatus','trialStatus','holdoutFirstDay','holdoutLastDay'];
 for(const key of partial){
  const one={...r};delete one[key];delete legacy[key];
  assert.throws(()=>validateShadowReview(one));
 }
 assert.throws(()=>validateShadowReview(legacy));
 for(const delta of [{preregistrationStatus:'revoked'},{trialStatus:'cancelled'},
   {trialStatus:'consumed',holdoutFirstDay:'2026-01-02',holdoutLastDay:'2026-01-04'},
   {firstKnownAt:at+1},{publishedAt:at+1},{quality:{sourceReceipt:{revoked:true}}},
   {sourceReceipt:{expiresAt:at+1}},{expiresAt:at},{validUntil:null},
   ...['withdrawn','retracted','revoked','invalidated','superseded'].map(k=>({[k]:true}))]){
  assert.throws(()=>executeShadowRollback({...x.args,review:{...r,...delta},clock:()=>at+1}));
  assert.equal(x.r.status().revision,x.expectedRevision);
  assert.equal(fs.existsSync(x.receiptRoot),false);
 }
 const moved={...r};
 assert.throws(()=>executeShadowRollback({...x.args,review:moved,clock:()=>{moved.revoked=true;return at;}}));
 assert.equal(x.r.status().revision,x.expectedRevision);
 assert.equal(fs.existsSync(x.receiptRoot),false);
 const good=executeShadowRollback({...x.args,review:{...r,firstKnownAt:at,expiresAt:at+2},clock:()=>at+1});
 assert.equal(good.registryRevisionAfter,x.expectedRevision+1);
});

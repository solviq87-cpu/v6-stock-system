'use strict';
// #168 STR13, only the pre-existing synthetic research registry in a fresh private directory.
// Node 22 from V6_BO. Linux flock is required for the applied case. No service or notification.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const fixture=path.resolve('tests/shadow-rollback-executor.test.js');
const read=require('node:module').createRequire(fixture);
const src=fs.readFileSync(fixture,'utf8');
const first=src.indexOf('const test=require('), end=src.indexOf("test('the strict review");
assert.ok(first>0 && end>first);
const cleanup=[],t={after:fn=>cleanup.push(fn)};
const {setup,review}=Function('require','__dirname',src.slice(first,end)+'\nreturn {setup,review}')(
  id=>id==='node:test'?t:read(id),path.dirname(fixture));
const R=read('../src/core/shadow-rollback-executor');
const sample=review();
const invalid=[
  ['withdrawn',{withdrawn:true}],['revoked',{revoked:true}],['invalidated',{invalidated:true}],
  ['retracted',{retracted:true}],['superseded',{superseded:true}],
  ['firstKnownAfterReview',{firstKnownAt:sample.reviewedAt+1}],
  ['publishedAfterReview',{publishedAt:sample.reviewedAt+1}],
  ['expiredAtReview',{expiresAt:sample.reviewedAt}],
  ['preregistrationRevoked',{preregistrationStatus:'revoked'}],
  ['invalidTrial',{trialStatus:'cancelled'}],
  ['consumedWithoutDates',{trialStatus:'consumed'}],
  ['holdoutDespiteNoTrial',{holdoutFirstDay:'2026-01-04',holdoutLastDay:'2026-01-05'}],
  ['reversedHoldout',{trialStatus:'consumed',holdoutFirstDay:'2026-01-05',holdoutLastDay:'2026-01-02'}],
  ['futureHoldout',{trialStatus:'consumed',holdoutFirstDay:'2026-02-02',holdoutLastDay:'2026-02-03'}],
  ['canTrade',{canTrade:true}],['canNotify',{canNotify:true}],
  ['productionWeightsChanged',{productionWeightsChanged:true}],
  ['approvedUses',{approvedUses:['approved']}],['requiresOriginalHumanApproval',{requiresOriginalHumanApproval:false}],
  ['lateInputs',{inputsObservedAt:sample.reviewedAt+1}]
];
const report={controlled:true,dispatch:false,controls:0,denials:invalid.length,
  acceptedByValidator:[],applied:[],missed:[]};
try{
  const fl=require('node:child_process').spawnSync('flock',['--version'],{stdio:'ignore'});
  assert.equal(fl.status,0,'Linux flock required');
  for(const [name,patch,allowed=false] of [['original',{},true],...invalid,['originalAfter',{},true]]){
    const x=setup(t);
    const before=x.r.status(), args={...x.args,review:{...sample,...patch},clock:()=>sample.reviewedAt};
    assert.equal(before.active,'prior4');
    assert.equal(before.canTrade,false);
    let approved=false,record;
    try{approved=!!R.validateShadowReview(args.review);}catch{}
    try{record=R.executeShadowRollback(args);}catch{}
    const after=x.r.status();
    assert.equal(after.canTrade,false);
    if(record){
      assert.equal(after.active,'baseline');
      assert.equal(after.revision,before.revision+1);
      assert.equal(after.events.at(-1).type,'rollback');
      const names=fs.readdirSync(x.receiptRoot);
      assert.equal(names.length,1);
      const persisted=R.readShadowRollbackReceipt(path.join(x.receiptRoot,names[0]));
      assert.deepEqual(persisted,record);
      for(const key of ['canTrade','canNotify','productionWeightsChanged','independentEconomicValueVerified']){
        assert.equal(record[key],false);
      }
    }else{
      assert.deepEqual(after,before);
      assert.equal(fs.existsSync(x.receiptRoot),false);
    }
    if(allowed){
      report.controls++;
      if(!record||!approved)report.missed.push(name);
    }else{
      if(approved)report.acceptedByValidator.push(name);
      if(record)report.applied.push(name);
    }
  }
  console.log(JSON.stringify(report));
  if(report.missed.length||report.acceptedByValidator.length||report.applied.length)process.exitCode=1;
}finally{
  for(const fn of cleanup.reverse())fn();
}

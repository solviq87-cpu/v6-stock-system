'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {reviewPushedOutcomes:review}=require('../src/core/pushed-outcome-review');
const ts=Date.parse('2026-11-12T10:00:00+08:00'),now=Date.parse('2026-11-13T16:00:00+08:00');
const log=(status='✅ 已送达(私密)',extra={})=>({ts,status,title:'趋势样本',extra:{codes:['600000']},...extra});
const input=()=>({date:'20261112',now,pushlog:[log()],histories:{'600000':[{date:'2026-11-12',close:10,pct:-2,receivedAt:now},{date:'2026-11-13',close:11,pct:10}]}});
test('review uses exact historical day, never latest price or same-day close features for training',()=>{
 const r=review(input()),s=r.samples[0];assert.equal(s.pct,-2);assert.equal(s.close,10);assert.equal(s.outcome,'down');assert.equal(s.feat,null);assert.equal(s.zt,null);assert.equal(s.trainEligible,false);
 assert.equal(r.summary.titleStats[0].closeUpRate,0);assert.equal(r.summary.titleStats[0].closeLimitUpRate,null);
});
test('unknown, queued, failed and replica logs do not count as accepted notifications',()=>{
 for(const status of ['⚠️ 送达结果未知(私密)','发送中','❌ 发送失败','副本拦截(不外发)',''])assert.throws(()=>review({...input(),pushlog:[log(status)]}),/没有可核对/);
 const r=review({...input(),pushlog:[log(),log('⚠️ 送达结果未知(私密)')]});assert.equal(r.samples.length,1);assert.equal(r.skipped.unconfirmed,1);
});
test('current public and private accepted-gateway log labels reach the original close review',()=>{
 for(const status of ['✅ 网关已受理','✅ 网关已受理(私密)','网关已受理(私密)']){
  const r=review({...input(),pushlog:[log(status,{detail:'accepted',codes:['600000']})]});
  assert.equal(r.samples.length,1,status);assert.equal(r.samples[0].code,'600000');
  assert.equal(r.samples[0].deliveryBasis,'recorded-gateway-acceptance-not-device-confirmed');
  assert.equal(r.samples[0].trainEligible,false);assert.equal(r.summary.strategyReturnVerified,false);
 }
});
test('current gateway wording still requires an accepted receipt and cannot turn security notices into stock outcomes',()=>{
 for(const extra of [{},{detail:'rejected'},{detail:'accepted',gatewayAccepted:false},{detail:'accepted',error:'timeout'}])
  assert.throws(()=>review({...input(),pushlog:[log('✅ 网关已受理(私密)',extra)]}),/没有可核对/);
 assert.throws(()=>review({...input(),pushlog:[log('验证码(安全通道)',{detail:'accepted'})]}),/没有可核对/);
});
test('the original persisted outcome task consumes current producer labels without erasing legacy results or creating training data',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-current-outcome-'));
 try{
  fs.mkdirSync(path.join(root,'.kline_cache'));
  fs.writeFileSync(path.join(root,'pushlog.json'),JSON.stringify([log('✅ 网关已受理(私密)',{detail:'accepted',codes:['600000']})]));
  fs.writeFileSync(path.join(root,'.kline_cache','600000.json'),JSON.stringify({rows:input().histories['600000']}));
  const {createPushedOutcomeReviewTask}=require('../scripts/pushed-outcome-review');
  const task=createPushedOutcomeReviewTask(),r=task({date:'20261112',now,root});
  assert.equal(r.samples.length,1);assert.equal(r.samples[0].trainEligible,false);
  const file=path.join(root,'learn_pushed_outcomes_review.json'),before=fs.readFileSync(file,'utf8');
  assert.equal(task({date:'20261112',now,root}).samples.length,1);
  assert.equal(fs.readFileSync(file,'utf8'),before,'same source does not duplicate or rewrite a frozen outcome');
  assert.equal(fs.existsSync(file+'.lock'),false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('same-day post-close messages cannot claim earlier close as a later outcome',()=>{
 assert.throws(()=>review({...input(),pushlog:[log(undefined,{ts:ts+5*3600000})]}),/没有可核对/);assert.throws(()=>review({...input(),now:ts}),/尚未收盘/);assert.throws(()=>review({...input(),date:'20260230'}),/日期无效/);
});
test('missing or duplicate target bars cannot overwrite valid results with empty success',()=>{
 for(const rows of [[],[{date:'2026-11-13',close:11,pct:10}],[{date:'2026-11-12',close:10,pct:null}],[{date:'2026-11-12',close:10,pct:0,receivedAt:now},{date:'2026-11-12',close:10,pct:0,receivedAt:now}]])assert.throws(()=>review({...input(),histories:{'600000':rows}}),/没有完整/);
});
test('receipt deduplication and explicit close-limit observations have separate denominators',()=>{
 const r=review({...input(),pushlog:[log(),log(undefined,{extra:"{'codes': ['600000', '600001']}"})],histories:{'600000':[{date:'20261112',close:10,pct:0,receivedAt:now}],'600001':[{date:'20261112',close:11,pct:10,isLimitUp:true,receivedAt:now}]}});
 assert.equal(r.samples.length,2);assert.equal(r.summary.titleStats[0].n,2);assert.equal(r.summary.titleStats[0].ztKnown,1);assert.equal(r.summary.titleStats[0].closeLimitUpRate,100);assert.equal(r.summary.titleStats[0].closeUpRate,50);
});
test('legacy CLI preserves v1 and prior v2 on missing data, is idempotent, rejects revisions',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-outcome-test-'));try{
  fs.mkdirSync(path.join(root,'.kline_cache'));fs.writeFileSync(path.join(root,'learn_pushed_outcomes.json'),'legacy untouched');fs.writeFileSync(path.join(root,'pushlog.json'),JSON.stringify([log()]));
  const kfile=path.join(root,'.kline_cache/600000.json');fs.writeFileSync(kfile,JSON.stringify({rows:input().histories['600000']}));
  const run=()=>spawnSync(process.execPath,[path.join(__dirname,'../_learn_pushed_outcomes.js'),'20261112'],{env:{PATH:process.env.PATH,V6_PUSH_OUTCOME_ROOT:root},encoding:'utf8'});
  const a=run();assert.equal(a.status,0,a.stderr);assert.equal(run().status,0);
  const out=path.join(root,'learn_pushed_outcomes_review.json'),before=fs.readFileSync(out,'utf8');fs.writeFileSync(kfile,JSON.stringify({rows:[{date:'20261112',close:20,pct:20,receivedAt:now}]}));assert.equal(run().status,1);assert.equal(fs.readFileSync(out,'utf8'),before);
  fs.writeFileSync(path.join(root,'pushlog.json'),'[]');assert.equal(run().status,1);assert.equal(fs.readFileSync(out,'utf8'),before);assert.equal(fs.readFileSync(path.join(root,'learn_pushed_outcomes.json'),'utf8'),'legacy untouched');assert.equal(fs.existsSync(out+'.lock'),false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('intraday cache cannot become a final close just because the clock moved past close',()=>{
 for(const receivedAt of [undefined,ts,now+1]){
  const x=input();x.histories['600000'][0].receivedAt=receivedAt;
  assert.throws(()=>review(x),/没有完整/);
 }
});

test('partial close review preserves explicit failed evidence and never claims device receipt or latency',()=>{
 const x=input();x.pushlog=[log(undefined,{codes:['600000','600001','600002']})];
 x.histories['600001']=[{date:'2026-11-12',close:11,pct:10,receivedAt:now,sourceConflict:true}];
 const report=review(x);assert.equal(report.samples.length,1);assert.equal(report.outcomeGaps.total,2);
 assert.deepEqual(report.outcomeGaps.rows,[{code:'600001',reason:'invalid-or-contradictory-history'},{code:'600002',reason:'missing-history'}]);
 assert.equal(report.deliveryEvidence.deviceConfirmedSymbols,null);assert.equal(report.deliveryEvidence.pushLatencyMs,null);
 assert.equal(report.deliveryEvidence.missedEventRate,null);assert.equal(report.trainEligible,false);
});
test('entirely unobserved push coverage fails without an empty success overwrite and exposes gap details',()=>{
 const x=input();x.histories={};assert.throws(()=>review(x),error=>error.reviewCoverage?.acceptedSymbols===1&&error.reviewCoverage?.outcomeGaps.total===1);
});
test('explicit simulated or withdrawn source cannot be passed off as an accepted gateway observation',()=>{
 for(const patch of [{simulated:true},{retracted:true},{sourceConflict:true}])assert.throws(()=>review({...input(),pushlog:[log(undefined,patch)]}),/没有可核对/);
});

test('explicit additional original outcome clocks cannot be hidden by a valid receipt',()=>{
 for(const patch of [{knownAt:ts},{availableAt:now+1},{recordedAt:null}]){
  const x=input();Object.assign(x.histories['600000'][0],patch);
  assert.throws(()=>review(x),e=>e.reviewCoverage?.outcomeGaps.rows[0]?.reason==='invalid-or-unclosed-receipt');
 }
 const x=input();x.histories['600000']={rows:x.histories['600000'],receivedAt:now,recordedAt:now+1};
 assert.throws(()=>review(x),e=>e.reviewCoverage?.outcomeGaps.rows[0]?.reason==='invalid-or-unclosed-receipt');
 const valid=input();Object.assign(valid.histories['600000'][0],{knownAt:now,availableAt:now,recordedAt:now});
 assert.equal(review(valid).samples.length,1);
});
test('legacy nested vetoes and explicit invalid archived samples fail closed',()=>{
 const x=input();x.pushlog=[log(undefined,{extra:{codes:['600000'],sourceConflict:true}})];
 assert.throws(()=>review(x),/没有可核对/);
 const {summarizeOutcomes,validateStoredReview}=require('../src/core/pushed-outcome-review');
 const archived=review(input());archived.samples[0].retracted=true;
 const before=JSON.stringify(archived);
 assert.throws(()=>summarizeOutcomes(archived.samples,{now}),/既有复盘记录损坏/);
 assert.throws(()=>validateStoredReview(archived,now),/既有复盘记录损坏/);
 assert.equal(JSON.stringify(archived),before);
});
test('scheduled close review rechecks original future outcome clocks without replacing their value',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-outcome-clock-'));try{
  fs.mkdirSync(path.join(root,'.kline_cache'));fs.writeFileSync(path.join(root,'pushlog.json'),JSON.stringify([log()]));
  const x=input();x.histories['600000'][0].recordedAt=now+1000;
  fs.writeFileSync(path.join(root,'.kline_cache','600000.json'),JSON.stringify({rows:x.histories['600000']}));
  const task=require('../scripts/pushed-outcome-review').createPushedOutcomeReviewTask(),options={date:'20261112',root,now};
  assert.throws(()=>task(options),e=>e.reviewRetryAt===now+1000);
  assert.equal(task({...options,now:now+500}),null);
  const after=task({...options,now:now+1000});
  assert.equal(after.samples.length,1);assert.equal(after.samples[0].outcomeReceivedAt,now);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {fixture}=require('./helpers/account-equity-fixture');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {createRiskWorkbenchRuntime}=require('../src/server/risk-workbench-runtime');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
const {createQueue}=require('../feishuq');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');
function setup(t,readDeliveryIdentity=require('./helpers/risk-notice-identity')){
 const f=fixture(t);f.buy('600000');f.buy('600001');
 f.service.configure({expectedRevision:f.service.read().revision,riskPolicy:{version:'f493-gross-budget',maxGrossExposurePct:1}});
 const pre=createPaperApplicationService({file:path.join(f.root,'pre.json'),clock:()=>f.now,calendar:{isOpen:()=>true}});pre.initialize(200000);
 let primary=true;const queued=[];
 const runtime=createRiskWorkbenchRuntime({root:path.join(f.root,'risk'),clock:()=>f.now,isPrimary:()=>primary,
  readBook:id=>id==='pool'?f.service.read():pre.read(),readQuotes:()=>({600000:f.quote('600000'),600001:f.quote('600001')}),
  readResearch:()=>({}),readPlans:async()=>({ok:true,state:{plans:[]}}),readObservations:()=>({records:[],alerts:[]}),
  readAutomaticPolicy:()=>null,readOriginalExitChecks:()=>({}),calendar:{isOpen:()=>true},
  session:()=>({continuous:true,day:aShareCalendarDate(f.now)}),privateReady:()=>true,readDeliveryIdentity,planEnabled:()=>false,
  sendPrivate:(message,options)=>{queued.push({message,options});return true;}});
 return {f,runtime,queued,primary:v=>{primary=v;},pre};
}
test('F49.3 actual single-account gross-risk event groups two holdings and remains in the original private notice lifecycle',async t=>{
 const x=setup(t),before=fs.readFileSync(path.join(x.f.root,'authority.json'));await x.runtime.tick();
 const gross=x.queued.filter(r=>r.message.includes('总仓位')||r.message.includes('总敞口'));
 assert.equal(gross.length,1);assert.match(gross[0].message,/A·跟单盘/);assert.doesNotMatch(gross[0].message,/B·预选盘/);
 assert.equal(gross[0].options.private,true);assert.equal(gross[0].options.beforeSend().ok,true);
 const report=await x.runtime.read({accountId:'pool'});
 const group=report.alerts.groups.find(g=>g.rootCauseId==='rule/maxGrossExposurePct');assert.ok(group);
 assert.equal(group.notification.status,'queued');assert.equal(group.notification.receiverConfirmed,false);
 await x.runtime.tick();assert.equal(x.queued.filter(r=>r.message.includes('总仓位')||r.message.includes('总敞口')).length,1);
 let sends=0;const turns=[],q=createQueue((_message,callback)=>{sends++;callback(true,'accepted');},{sleep:(_ms,fn)=>turns.push(fn),minGap:0});
 q.send(gross[0].message,(ok,msg)=>gross[0].options.onReceipt({ok,msg}),gross[0].options);while(turns.length)turns.shift()();
 assert.equal(sends,1);
 const confirmed=await x.runtime.read({accountId:'pool'}),receipt=confirmed.alerts.groups.find(g=>g.rootCauseId==='rule/maxGrossExposurePct').notification;
 assert.equal(receipt.status,'gateway-accepted');assert.equal(receipt.receiverConfirmed,false);
 assert.deepEqual(fs.readFileSync(path.join(x.f.root,'authority.json')),before);
});
test('F49.3 original holding notice cannot revive across primary replica primary ABA before real queue dispatch',async t=>{
 const x=setup(t);await x.runtime.tick();const job=x.queued.find(r=>r.options.beforeSend().ok);assert.ok(job);
 x.primary(false);revokeNoticeAuthority();x.primary(true);
 assert.equal(job.options.beforeSend().ok,false,'original role revocation permanently invalidates the queued account notification');
 let sends=0;const turns=[],q=createQueue((_message,callback)=>{sends++;callback(true,'accepted');},{sleep:(_ms,fn)=>turns.push(fn),minGap:0});
 let receipt;q.send(job.message,(ok,msg)=>{receipt={ok,msg};},job.options);while(turns.length)turns.shift()();
 assert.equal(sends,0);assert.equal(receipt.ok,false);assert.equal(q.stats().retried,0);
});

test('an account alert cannot cross an asynchronous recipient change, revocation or missing binding',async t=>{
 const original=require('./helpers/risk-notice-identity');
 for(const change of ['revision','revocation','missing','malformed','unbound']){
  let revision=1;
  const reader=change==='missing'?null:change==='malformed'?()=>true:change==='unbound'?()=>null:
    ()=>({...original(),channelRevision:revision});
  const x=setup(t,reader),pending=x.runtime.tick();
  if(change==='revision')revision++;
  if(change==='revocation')revokeNoticeAuthority();
  await pending;
  assert.equal(x.queued.length,0,change);
 }
});

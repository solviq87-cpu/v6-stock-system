'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {defensiveStatus}=require('../src/core/account-safety-state');
const {buildAccountSafetyRiskEvidence}=require('../src/core/account-safety-risk-evidence');
const {inspectPaperPlanEntry}=require('../src/core/paper-plan-entry-check');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-a11-defense-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'account.json');let now=Date.parse('2026-11-05T02:00:00Z');
 const make=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:()=>true}}),app=make();
 app.initialize(100000);
 const day=()=>new Date(now+8*3600000).toISOString().slice(0,10);
 const order=(orderId,side='buy')=>({orderId,symbol:'600000',side,quantity:100,limitPrice:10,tradeDate:day()});
 const quote=()=>({symbol:'600000',price:10,timestamp:now,tradeDate:day(),source:'simulated',suspended:false,
  tradable:true,volumeUnit:'shares',volume:1000000,upperLimit:11,lowerLimit:9});
 // A valid retained version-1 history written by the old implementation. Its
 // exact bytes and hashes must remain recoverable, even when its final slot
 // was used by an approved release. No source flags or limits are overridden.
 function history(count){
  const book=app.read(),events=[];let previousHash=null;
  for(let i=0;i<count;i++){
   const state=i%2===0?'restricted':'open';
   const row={state,reason:'原审批历史',reasonCodes:[state==='open'?'APPROVED_DEFENSIVE_RELEASE':'MANUAL_DEFENSIVE_RESTRICTION'],
    at:now-count+i,actor:'authorized-editor',approved:true,accountRevision:book.revision,previousHash};
   const event={...row,hash:hash(row)};events.push(event);previousHash=event.hash;
  }
  book.defensiveControl={version:1,state:events.at(-1).state,events};
  delete book.fingerprint;book.fingerprint=hash(book);fs.writeFileSync(file,JSON.stringify(book)+'\n');
  return app.read();
 }
 return {file,app,make,day,order,quote,history,now:()=>now,advance:()=>{now+=86400000;}};
}

test('A11 exhausted original defense history rejects new buys and pending fills without changing retained account bytes',t=>{
 const x=fixture(t);x.app.submit(x.order('pending'));x.history(1000);
 const before=fs.readFileSync(x.file),restored=x.make();
 assert.equal(restored.read().defensiveControl.state,'open','preserve the historical approved state');
 assert.equal(restored.read().defensiveControl.events.length,1000);
 assert.throws(()=>restored.setDefensiveControl({expectedRevision:restored.read().revision,state:'restricted',reason:'紧急停止'}),/预算/);
 assert.throws(()=>restored.submit(x.order('new-risk')),/防御.*审计|防御.*预算|DEFENSIVE_HISTORY/);
 assert.throws(()=>restored.fill('pending','new-fill',x.quote()),/防御.*审计|防御.*预算|DEFENSIVE_HISTORY/);
 assert.deepEqual(fs.readFileSync(x.file),before);
 assert.equal(restored.reconcile().newExposureAllowed,false);
 assert.ok(restored.reconcile().reasonCodes.includes('DEFENSIVE_HISTORY_EXHAUSTED'));
 assert.equal(restored.audit().total,2,'the original rejection audit records both refused commands');
});

test('A11 an approved release must leave the original final emergency stop slot available',t=>{
 const x=fixture(t);x.history(999);const before=fs.readFileSync(x.file);
 assert.throws(()=>x.app.setDefensiveControl({expectedRevision:x.app.read().revision,state:'open',reason:'复核申请解除',
  acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'}),/紧急停止|保留.*槽|审计.*预算/);
 assert.deepEqual(fs.readFileSync(x.file),before);
 assert.equal(x.make().reconcile().defensive.state,'restricted');
 // A legacy open history with exactly one slot left can still stop now.
 const book=x.history(998);x.app.setDefensiveControl({expectedRevision:book.revision,state:'open',reason:'核对解除',
  acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'});
 assert.equal(x.app.read().defensiveControl.events.length,999);
 x.app.setDefensiveControl({expectedRevision:x.app.read().revision,state:'restricted',reason:'紧急停止'});
 assert.equal(x.make().read().defensiveControl.events.length,1000);
 assert.equal(x.make().reconcile().defensive.state,'restricted');
});

test('A11 full original defense history retains exact retries, cancellation and original T plus one risk reducing exits',t=>{
 const x=fixture(t),quote=x.quote();x.app.submit(x.order('held'));x.app.fill('held','original-fill',quote);
 x.app.submit(x.order('pending'));x.history(1000);
 const before=fs.readFileSync(x.file);x.app.fill('held','original-fill',quote);
 assert.deepEqual(fs.readFileSync(x.file),before,'identical historical retry remains read only');
 x.app.cancel('pending','cancel-pending');assert.equal(x.app.read().orders.pending.state.status,'canceled');
 assert.throws(()=>x.app.submit(x.order('same-day-sell','sell')),/T\+1/);
 x.advance();x.app.submit(x.order('mature-sell','sell'));x.app.fill('mature-sell','sell-fill',x.quote());
 assert.equal(x.app.read().account.positions['600000'].quantity,0);
 assert.equal(x.app.read().defensiveControl.events.length,1000);
 assert.equal(x.app.reconcile().newExposureAllowed,false,'risk reduction does not silently reopen admission');
 assert.equal(x.app.reconcile().internallyConsistent,true);
});

test('A11 current account risk and original plan observer cannot reuse a full historical release as permission',t=>{
 const x=fixture(t),book=x.history(1000),before=fs.readFileSync(x.file);
 assert.equal(defensiveStatus(book).state,'open','persisted state is a historical fact');
 const report=buildAccountSafetyRiskEvidence({book,accountId:'pool',now:x.now()});
 const risks=report.risks??report;
 assert.ok(Array.isArray(risks));
 assert.equal(risks.find(row=>row.rootCauseId==='account/reconciliation').status,'active');
 assert.notEqual(risks.find(row=>row.rootCauseId==='account/defensive-control').status,'resolved');
 const view=inspectPaperPlanEntry({book,now:x.now()},{feeFor:()=>0});
 assert.equal(view.allowed,false);assert.match(view.reason,/审计|预算/);
 assert.deepEqual(fs.readFileSync(x.file),before);
});

test('A11 exhausted defense history blocks new subscription cash but preserves passive cash receipts and their exact retry',t=>{
 const x=fixture(t);x.history(1000);const before=fs.readFileSync(x.file),revision=x.app.read().revision;
 const base={eventId:'rights',actionId:'corporate',sourceRecordId:'source-record',symbol:'600000',source:'imported',
  provider:'isolated-original-statement',effectiveDate:x.day(),publishedAt:x.day()+'T09:00:00+08:00',
  expectedQuantity:0,expectedCostBasis:0};
 assert.throws(()=>x.app.settle({...base,kind:'rights-subscription',shareDelta:100,cashDelta:-1000,basisDelta:1000},revision),/防御.*预算/);
 assert.deepEqual(fs.readFileSync(x.file),before);
 const dividend={...base,eventId:'dividend',kind:'cash-dividend',shareDelta:0,cashDelta:10,basisDelta:0};
 x.app.settle(dividend,revision);const settled=fs.readFileSync(x.file);
 assert.equal(x.make().read().account.cash,100010);
 x.app.settle(dividend,revision);assert.deepEqual(fs.readFileSync(x.file),settled);
 assert.equal(x.make().read().defensiveControl.events.length,1000);
 assert.equal(x.make().reconcile().newExposureAllowed,false);
});

test('A11 the last original emergency slot remains available to the actual loss gate under the account lock',t=>{
 const x=fixture(t);
 x.history(998);x.app.setDefensiveControl({expectedRevision:x.app.read().revision,state:'open',reason:'原审批恢复',
  acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'});
 x.app.configure({expectedRevision:x.app.read().revision,riskPolicy:{version:'original-loss',maxDailyLossPausePct:5}});
 const before=x.app.read();assert.equal(before.defensiveControl.events.length,999);
 const previousClose={observedThrough:'2026-11-04',priorEquity:90000,priorPeak:100000,previousEquity:100000};
 assert.throws(()=>x.app.submit(x.order('loss-blocked'),{riskContext:{observedAt:x.now(),previousClose}}),/PREVIOUS_CLOSE_LOSS_LIMIT/);
 const after=x.make().read();assert.equal(after.defensiveControl.events.length,1000);assert.equal(after.defensiveControl.state,'restricted');
 assert.equal(after.defensiveControl.events.at(-1).approved,false,'a risk stop does not manufacture operator approval');
 assert.deepEqual(after.defensiveControl.events.slice(0,999),before.defensiveControl.events);
 assert.deepEqual(after.account,before.account);assert.deepEqual(after.orders,before.orders);
 assert.equal(x.app.audit().total,1);assert.equal(x.app.reconcile().newExposureAllowed,false);
});

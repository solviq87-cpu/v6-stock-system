'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {validateSettlement,validateSettlementTable,applyResearchSettlements,
 inspectSettlementAmounts}=require('../src/core/corporate-settlements');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {day,next,at,route,input,temporary}=require('./helpers/settlement-source-fixture.cjs');
const later=at+86400000,originAt=Date.parse(day+'T09:00:00+08:00');
const independent=input({eventId:'payment-b',sourceRecordId:'receipt-b',cashDelta:1.02});
const shares=input({eventId:'shares-a',kind:'share-distribution',shareDelta:7,cashDelta:0});
const duplicate=[
 input({eventId:'renamed'}),
 input({eventId:'changed-action',actionId:'replacement'}),
 input({eventId:'changed-amount',actionId:'replacement',cashDelta:90}),
 input({eventId:'changed-date',effectiveDate:next}),
 input({eventId:'changed-both',actionId:'replacement',effectiveDate:next})
];

test('same source row and dividend component cannot be rebooked by renaming an action or moving its payment date',t=>{
 const temp=temporary();t.after(temp.close);
 const file=temp.file('a');let clock=at;
 const create=()=>createPaperApplicationService({file,clock:()=>clock,calendar:{isOpen:()=>true}});
 const app=create(),before=app.initialize(10000),paid=app.settle(input(),before.revision);
 const original=fs.readFileSync(file);
 for(const req of duplicate){
  clock=req.effectiveDate===day?at:later;
  assert.throws(()=>create().settle(req,paid.revision),/重复|已记账/,req.eventId);
  assert.deepEqual(fs.readFileSync(file),original);
  assert.deepEqual(create().read(),paid);
 }
 assert.deepEqual(create().settle(input(),before.revision),paid);
 const other=createPaperApplicationService({file:temp.file('b'),clock:()=>at,calendar:{isOpen:()=>true}});
 const b=other.initialize(20000);assert.equal(other.settle(input(),b.revision).account.cash,20010.03);
 const extra=create().settle({...independent,effectiveDate:next},paid.revision);
 const granted=create().settle({...shares,effectiveDate:next},extra.revision);
 assert.equal(granted.account.cash,10011.05);assert.equal(granted.account.positions['600000'].quantity,7);
 assert.equal(granted.corporateEvents.length,3);
 assert.equal(inspectSettlementAmounts(granted.corporateEvents).requiresProtection,false);
 assert.deepEqual(create().read(),granted);
});

test('immutable legacy amounts remain readable but a repeated source component requires protection',()=>{
 const records=[input(),duplicate[1]],saved=structuredClone(records);
 const evidence=inspectSettlementAmounts(records);
 assert.equal(evidence.requiresProtection,true);assert.equal(evidence.contradictions,1);
 assert.equal(evidence.externalVerified,false);assert.equal(evidence.diagnostics[0].reason,'DUPLICATE_SOURCE_ENTITLEMENT');
 assert.deepEqual(records,saved);
 assert.equal(inspectSettlementAmounts([input(),independent,shares]).requiresProtection,false);
});

test('a settlement table has one role per source row and a rejected day preserves the exact opening positions',()=>{
 const positions=new Map();
 const apply=(events,date=day)=>applyResearchSettlements({cash:10000,positions,events,day:1,date});
 for(const repeated of duplicate){
  const events=[input(),repeated];
  assert.throws(()=>validateSettlementTable(events,{now:later}),/重复/,repeated.eventId);
  assert.throws(()=>apply(events,repeated.effectiveDate),/重复/,repeated.eventId);
 }
 // A future row must not alter an earlier historical day.
 assert.equal(apply([input(),duplicate[3]]).cash,10010.03);
 for(const second of [
  {...independent,expectedQuantity:8},{...independent,expectedQuantity:7,sourceReceipt:{cashDelta:1000}},
  {...independent,expectedQuantity:7,firstKnownAt:Date.parse(day+'T09:30:00.001+08:00')},
  {...independent,expectedQuantity:7,eventId:shares.eventId}
 ]){
  assert.throws(()=>apply([shares,second]));assert.deepEqual([...positions],[]);
 }
 const accepted=apply([input(),independent,shares]);
 assert.equal(accepted.cash,10011.05);assert.equal(positions.get('600000').shares,7);
 assert.equal(accepted.flows.length,3);
});

test('current source rows must agree with the amount, security, rights type, authority and visibility of the application',()=>{
 const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality','evidence','evidence.quality'];
 function add(path,patch){
  const e=input();
  const target=path?path.split('.').reduce((v,k)=>v[k]??={},e):e;
  Object.assign(target,patch);return e;
 }
 for(const layer of layers){
  const pos=add(layer,{ok:true,valid:true,confirmed:true,sourceObservedAt:originAt,firstKnownAt:at,knownAt:at,
   cashDelta:10.03,basisDelta:0,shareDelta:0,expectedQuantity:0,expectedCostBasis:0,kind:'cash-dividend'});
  assert.equal(validateSettlement(pos,{now:at}).cashDelta,10.03,layer);
  const bad=[{ok:false},{pending:true},{error:'unavailable'},{ready:false},{failed:true},{rejected:true},
   {confirmed:false},{status:'rejected'},{state:'unknown'},{sourceObservedAt:at+1},{sourceObservedAt:'bad'},
   {feedStatus:'unconfirmed'},{evidenceStatus:'blocked'},{success:false}];
  if(layer)bad.push({cashDelta:10.02},{shareDelta:1},{expectedCostBasis:9},{expectedQuantity:2},
   {basisDelta:1},{kind:'fractional-cash'},{sourceRecordId:'other'},{provider:'other'},{symbol:'600001'});
  for(const patch of bad)assert.throws(()=>validateSettlement(add(layer,patch),{now:at}),/已知证据/,layer+' '+JSON.stringify(patch));
 }
 for(const patch of [
  {knownAt:at-1,sourceReceipt:{firstKnownAt:at}},
  {firstKnownAt:at,evidence:{quality:{knownAt:at-1}}},
  {quality:{firstKnownAt:at},feed:{knownAt:at-1}}
 ])assert.throws(()=>validateSettlement(input(patch),{now:at}),/已知证据/);
 assert.equal(validateSettlement(input({firstKnownAt:at,sourceReceipt:{knownAt:new Date(at).toISOString()}}),{now:at}).cashDelta,10.03);
});

test('original HTTP import, readback, rejected mismatches and independent restart keep one posting per source item',async t=>{
 const temp=temporary();let host;
 t.after(async()=>{await host?.close();temp.close();});
 const id='isolated_rights',file=temp.file(id);
 const call=(action,params={},token=host.token)=>host.request(route,'POST',{accountId:id,action,...params},token);
 host=await temp.open();
 const opened=await call('initialize',{initialCash:10000});assert.equal(opened.status,200);
 const initial=opened.body.result;
 const req=input({sourceReceipt:{cashDelta:10.03,firstKnownAt:originAt,quality:{confirmed:true}},note:'本地权益样本'});
 const params={settlement:req,expectedRevision:initial.revision};
 assert.equal((await call('settle',params,host.viewerToken)).status,403);
 const posted=await call('settle',params);
 assert.equal(posted.status,200);assert.equal(posted.body.paperOnly,true);assert.equal(posted.body.brokerConnected,false);
 const book=posted.body.result,saved=fs.readFileSync(file);
 assert.equal(book.account.cash,10010.03);assert.equal(book.corporateEvents.length,1);
 const {checkedSettlement}=await import('../public/nova/account-readout.mjs');
 const original=checkedSettlement(book,req);
 for(const edit of [r=>r.requestHash='c'.repeat(64),r=>r.realizedPnl=0,r=>r.sourceReceipt.cashDelta=0,
  r=>r.sourceReceipt.quality.revoked=true,r=>r.note='changed',r=>delete r.sourceReceipt]){
  const damaged=structuredClone(book);edit(damaged.corporateEvents[0]);
  for(const prior of [undefined,original])assert.throws(()=>checkedSettlement(damaged,req,prior),/结算回执未匹配/,String(edit));
 }
 for(const bad of [...duplicate.slice(0,3),{...independent,sourceReceipt:{cashDelta:200}},{...independent,feed:{error:'invalid'}}]){
  const result=await call('settle',{settlement:bad,expectedRevision:book.revision});
  assert.equal(result.status,400,bad.eventId);assert.equal(result.body.ok,false);
  assert.deepEqual(fs.readFileSync(file),saved);
 }
 await host.close();host=undefined;
 fs.writeFileSync(temp.clockFile,String(later));host=await temp.open();
 const retry=await call('settle',params);assert.equal(retry.status,200);assert.deepEqual(retry.body.result,book);
 assert.deepEqual(checkedSettlement(retry.body.result,req,original),original);
 assert.equal((await call('settle',{settlement:duplicate[3],expectedRevision:book.revision})).status,400);
 assert.deepEqual(fs.readFileSync(file),saved);
 const nextBook=await call('settle',{settlement:{...independent,effectiveDate:next},expectedRevision:book.revision});
 assert.equal(nextBook.status,200);assert.equal(nextBook.body.result.account.cash,10011.05);
 assert.equal((await call('reconcile')).body.result.internallyConsistent,true);
});

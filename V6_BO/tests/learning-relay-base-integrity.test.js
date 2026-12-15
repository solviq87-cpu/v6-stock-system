'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../src/core/learning-outcome-integrity');
const at=clock=>Date.parse('2026-12-07T'+clock+':00+08:00');
function record(type){
 return {type,code:'000001',ts:at('15:30'),date:'20261207',
  resolved:{date:'2026-12-07',mode:'当日',limitUp:false,maxGain:1,hit:false,nextPct:-3},
  nd:{date:'20261208',limitUp:false,openGap:0,closeGain:-3,maxGain:0,hit:false,nextPct:-3,
   integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-12-08'}}};
}
test('post-close relay conflict is visible without rewriting or hiding the failed next outcome',()=>{
 const signals=['yier','lianban'].map(record),old=structuredClone(signals);
 const report=I.status(signals,{},due);
 assert.equal(report.counts.total,2);assert.equal(report.counts.matured,2);
 for(const s of signals){
  assert(I.validSameDay(s)&&I.temporalNext(s)&&I.validNext(s)&&I.hasOutcome(s));
  assert.equal(s.nd.hit,false);assert.equal(s.nd.limitUp,false);
 }
 assert.deepEqual(report.evidenceReview.relayBase,{postClose:2,sealed:0,notSealed:2,unknown:0,
  notSealedWithNext:2,otherOrUnknownClock:0});
 assert.deepEqual(signals,old);
});
test('intraday breaks, uncertain dates and unrelated producers are not post-close contradictions',()=>{
 const signals=[record('trend'),{...record('yier'),ts:at('10:30')},{...record('yier'),ts:null},
  {...record('lianban'),ts:at('15:30')-86400000}];
 for(const patch of [{date:'20261208'},{sourceConflict:true},{limitUp:null},{limitUp:true,maxGain:0}]){
  const s=record('yier');Object.assign(s.resolved,patch);signals.push(s);
 }
 signals.push({...record('yier'),void:true},{...record('lianban'),resolved:{mode:'历史回测'}});
 const report=I.status(signals,{},due);
 assert.deepEqual(report.evidenceReview.relayBase,{postClose:4,sealed:1,notSealed:0,unknown:3,
  notSealedWithNext:0,otherOrUnknownClock:3});
 assert.equal(report.counts.total,10);assert.equal(report.counts.posthoc,0);
 assert.equal(report.counts.pending,3);assert.equal(report.counts.matured,5);
});
test('derived close must keep its own original snapshot and cannot inherit an EM batch',()=>{
 const d='2026-12-07',now=at('16:00'),receivedAt=at('15:15'),quoteAt=at('15:00');
 const researchEvidence={tradeDate:d,receivedAt,source:'tencent'};
 const card={code:'000001',price:11,level:1,researchEvidence};
 const z={code:card.code,src:'derive',limitUpCount:1,tradeDate:d,price:11,
  quoteSource:'tencent',receivedAt,quoteAt,researchEvidence};
 const state={ztDay:'20261207',yierAsOf:'20261207',ztPool:[z],ztPoolFetchOk:false};
 const run=(s=state,t=now)=>I.currentRelayRows('yier',[card],s,'20261207',t);
 assert.deepEqual(run(),[card]);
 for(const patch of [{quoteAt:at('14:59')},{quoteSource:'other'},{src:null},{receivedAt:null},{quoteAt:null}]){
  assert.deepEqual(run({...state,ztPool:[{...z,...patch}]}),[]);
 }
 assert.deepEqual(run(state,now+86400000),[]);
});
function sealed(type){
 const s=record(type); Object.assign(s.resolved,{limitUp:true,maxGain:0,nextPct:10});return s;
}
const due=Date.parse('2026-12-08T15:10:00+08:00');
test('relay status checks the next seal, retaining both misses and gains that did not seal',()=>{
 const a=sealed('yier'),b=sealed('lianban');
 Object.assign(a.nd,{maxGain:6,hit:true});
 Object.assign(b.nd,{limitUp:true,hit:true,maxGain:10,nextPct:10,closeGain:10});
 const rows=[a,b],old=structuredClone(rows),r=I.status(rows,{},due);
 assert.equal(r.counts.matured,2);assert.equal(r.counts.posthoc,0);
 assert.equal(r.byType.yier.matured,1);assert.equal(r.byType.lianban.matured,1);
 assert.equal(I.status(rows,{},due-1).counts.pending,2);
 assert.deepEqual(rows,old);
});
test('relay status does not infer the original clock, finality or event from a generic hit',()=>{
 const s=sealed('yier'),check=(row,key)=>assert.equal(I.status([row],{},due).counts[key],1,key);
 for(const ts of [null,at('14:00'),at('15:30')-1])check({...s,ts},'pending');
 check({...s,ts:due+100},'pending');
 check({...s,ts:due-100},'posthoc');
 check({...s,nd:undefined},'pending');
 for(const patch of [{sourceConflict:true},{eventTarget:'up3Next'},{_fz:{target:'ztToday'}},
  {nd:{...s.nd,limitUp:null}},{nd:{...s.nd,date:'20261209'}},{nd:{...s.nd,sourceConflict:true}},
  {nd:{...s.nd,integrity:{...s.nd.integrity,withdrawn:true}}}])check({...s,...patch},'invalid');
 check({...s,void:true},'void');
 for(const patch of [{hist:true},{resolved:{mode:'历史回测'}},{nd:{...s.nd,mode:'历史回测'}}])check({...s,...patch},'backtest');
 for(const type of ['zt','ztsent','review'])check(record(type),'posthoc');
 for(const type of ['trend','auczt','aucres'])check(sealed(type),'posthoc');
});
test('malformed relay event targets invalidate only their own record',()=>{
 const regular={...sealed('yier'),eventTarget:null,_fz:{target:null}};
 for(const [patch,invalid] of [
  [{eventTarget:{toString:'ztToday'}},1],[{_fz:{target:{toString:'up3Next'}}},1],
  [{eventTarget:[{toString:0}]},1],[{eventTarget:'ztNext'},0],[{_fz:{target:'zt'}},0],[{},0]
 ]){
  const rows=[regular,{...sealed('lianban'),code:'000002',...patch}],saved=structuredClone(rows);
  const {counts,byType}=I.status(rows,{},due);
  assert.equal(counts.total,2);assert.equal(counts.matured,2-invalid);assert.equal(counts.invalid,invalid);
  assert.equal(byType.yier.matured,1);assert.equal(byType.lianban.invalid,invalid);
  assert.deepEqual(rows,saved);
 }
});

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
 const report=I.status(signals,{});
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
 const report=I.status(signals,{});
 assert.deepEqual(report.evidenceReview.relayBase,{postClose:4,sealed:1,notSealed:0,unknown:3,
  notSealedWithNext:0,otherOrUnknownClock:3});
 assert.equal(report.counts.total,10);assert.equal(report.counts.posthoc,1);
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

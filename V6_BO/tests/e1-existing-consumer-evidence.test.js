'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {liquidityEvidence,riskEvidence}=require('../src/core/decision-evidence');
const {reviewSealedNewsReferences}=require('../src/core/evidence-reference-review');
const day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00'),symbol='600000';
const quote=patch=>({code:symbol,poolDay:day,price:10,amount:1e8,quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',quoteMode:'public-live-unverified',levels:{stop:9.5},levelsEvidence:{source:'tencent-qfq',sourceAt:now-60000,quoteAt:now-1000},...patch});
const inputs={day,now,account:{equity:100000,cash:100000,executionPolicy:{allocationPct:19.6}},accountEvidence:{kind:'server-account-snapshot',source:'原账户',sourceAt:now}};
test('original quote conflicts and invalid source modes cannot enter existing liquidity or risk evidence',()=>{
 for(const patch of [{quoteSourceConflict:true},{sourceConflict:true},{quoteProvider:'eastmoney'},{mode:'fixture'},{quoteStatus:'conflict'},{withdrawn:true}]){
  assert.equal(liquidityEvidence(quote(patch),inputs).value,null);
  assert.equal(riskEvidence(quote(patch),inputs).value,null);
 }
 assert.equal(liquidityEvidence(quote({amountUnit:'CNY',quoteUnits:{amount:'USD'}}),inputs).value,null);
 assert.equal(liquidityEvidence(quote({amount:0}),inputs).value,0);
 assert.equal(riskEvidence(quote(),inputs).value,75.5);
});
test('same-day old turnover remains dated evidence but cannot describe current account risk',()=>{
 const q=age=>quote({quoteAt:now-age,receivedAt:now-10,levelsEvidence:{source:'tencent-qfq',sourceAt:now-60000,quoteAt:now-age}});
 assert.equal(riskEvidence(q(15000),inputs).value,75.5);
 assert.equal(riskEvidence(q(15001),inputs).value,null);
 assert.ok(liquidityEvidence(q(15001),inputs).value>0);
 assert.equal(riskEvidence(quote({levelsEvidence:{...quote().levelsEvidence,retracted:true}}),inputs).value,null);
});
const a='a'.repeat(64),b='b'.repeat(64),r='d'.repeat(64);
const orig={eventHash:a,recordedAt:now-3000,evidence:{source:'cninfo',eventId:'evt1',kind:'original',securities:[symbol]}};
const revised={eventHash:b,recordedAt:now-1000,evidence:{source:'cninfo',eventId:'evt1',kind:'revised',securities:[]}};
const selected={hash:r,recordedAt:now-2000,data:{symbol,asOf:now-2000,evidence:[{id:'e1',source:'cninfo',symbol,evidenceRef:a,availableAt:now-3000,receivedAt:now-3000}],conditions:[{id:'rule-1',evidenceIds:['e1']}]}};
test('original reference review changes only the matching cited rule after a real archived revision',()=>{
 const x=reviewSealedNewsReferences(selected,[orig,revised],{symbol,asOf:now,expectedHead:b});
 assert.equal(x.status,'review-required');assert.equal(x.rows[0].status,'security-removed');assert.equal(x.rows[0].currentRef,b);
 assert.equal(x.affectedConditionIds[0],'rule-1');assert.equal(x.correctionRequired,true);assert.equal(x.reanalysisExecuted,false);assert.equal(x.canNotify,false);
 const y=reviewSealedNewsReferences(selected,[orig,revised],{symbol,asOf:now-2000,expectedHead:a});
 assert.equal(y.status,'linked-current-unverified');assert.equal(y.correctionRequired,false);
});
test('withdrawal, supersession, wrong symbol/source, stale archive head and future evidence stay distinct',()=>{
 for(const [patch,status] of [[{kind:'retracted',securities:[symbol]},'retracted'],[{kind:'revised',securities:[symbol]},'superseded']]){
  const x=reviewSealedNewsReferences(selected,[orig,{...revised,evidence:{...revised.evidence,...patch}}],{symbol,asOf:now,expectedHead:b});
  assert.equal(x.rows[0].status,status);
 }
 const bad={...selected,data:{...selected.data,evidence:[{...selected.data.evidence[0],source:'tencent'}]}};
 const x=reviewSealedNewsReferences(bad,[orig,revised],{symbol,asOf:now,expectedHead:b});
 assert.equal(x.linkedCount,0);assert.equal(x.unresolvedCount,1);assert.equal(x.correctionRequired,false);
 assert.equal(reviewSealedNewsReferences(selected,[orig,revised],{symbol,asOf:now,expectedHead:a}).status,'archive-changed-during-review');
 assert.equal(reviewSealedNewsReferences(selected,null,{symbol,asOf:now,expectedHead:a}).status,'archive-unavailable');
});

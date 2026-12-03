'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {comparablePair,deriveSingleQuarter}=require('../src/core/research-statement-comparability');
const {checkNestedPredictions}=require('../src/core/research-crosswindow-consistency');
const asOf='2026-12-03';
const rec=(o={})=>({scope:'consolidated',entityId:'issuer:600000',consolidationScopeId:'group:v1',basisVersion:'as-filed:v1',
 periodType:'quarter-cumulative',periodStart:'2026-01-01',periodEnd:'2026-06-30',disclosedAt:'2026-08-20',
 restated:false,currency:'CNY',unit:'元',value:100,fiscalYear:'2026',...o});
const prediction=(o={})=>({eventId:'rise2',symbol:'600000',signalDay:'2026-11-02',inputKnownAt:Date.parse('2026-11-02T09:30:00+08:00'),
 eventSemantics:'cumulative-touch',observationStartDay:'2026-11-02',labelEndDay:'2026-11-03',definition:'ever return >= threshold',threshold:.02,probability:.6,...o});
test('S4-C08-001 same currency does not certify missing or different amount units',()=>{
 const missing=rec();delete missing.unit;assert.equal(comparablePair(missing,rec(),{asOf}).status,'unknown');
 assert.equal(comparablePair(rec(),rec({unit:'万元'}),{asOf}).status,'not-comparable');
 assert.equal(comparablePair(rec({unit:'invented'}),rec({unit:'invented'}),{asOf}).status,'unknown');
});
test('S4-C08-001 reporting entity, consolidation membership and restatement basis must be explicit and agree',()=>{
 for(const patch of [{entityId:'issuer:600001'},{consolidationScopeId:'group:v2'},{basisVersion:'restated:v2'},{restated:true,restatementVersion:'r2'}])
  assert.equal(comparablePair(rec(),rec(patch),{asOf}).status,'not-comparable',JSON.stringify(patch));
 for(const field of ['entityId','consolidationScopeId','basisVersion']){const row=rec();delete row[field];assert.equal(comparablePair(row,rec(),{asOf}).status,'unknown',field);}
 assert.equal(comparablePair(rec({restated:true}),rec({restated:true}),{asOf}).status,'unknown');
});
test('S4-C08-001 quarterly subtraction rejects nonadjacent quarters and differing cumulative starts',()=>{
 const q1=rec({periodEnd:'2026-03-31',value:20});
 assert.equal(deriveSingleQuarter(rec({periodEnd:'2026-09-30',value:150,disclosedAt:'2026-10-20'}),q1,{asOf}).status,'unknown');
 assert.equal(deriveSingleQuarter(rec({periodStart:'2026-04-01'}),q1,{asOf}).status,'unknown');
 const good=deriveSingleQuarter(rec(),q1,{asOf});assert.equal(good.singleQuarterValue,80);
 assert.deepEqual(good.period,{kind:'quarter-single',start:'2026-04-01',end:'2026-06-30'});
});
test('S4-C08-001 fiscal year, valid full periods and disclosure chronology are required',()=>{
 for(const patch of [{fiscalYear:undefined},{disclosedAt:'2026-05-01'},{periodEnd:'2026-06-29'},{periodStart:'2025-01-01'}])
  assert.equal(comparablePair(rec(patch),rec(),{asOf}).status,'unknown',JSON.stringify(patch));
 assert.equal(comparablePair(rec(),rec({periodEnd:'2026-03-31'}),{asOf}).status,'not-comparable','different cumulative duration is not like-for-like growth');
});
test('S4-C08-001 only matching restated versions can produce a single quarter, without upgrading authority',()=>{
 const a=rec({restated:true,restatementVersion:'2026-restatement-2'}),b=rec({periodEnd:'2026-03-31',value:20,restated:true,restatementVersion:'2026-restatement-2'});
 const result=deriveSingleQuarter(a,b,{asOf});assert.equal(result.singleQuarterValue,80);assert.equal(result.derivedFromRestated,true);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.equal(deriveSingleQuarter(a,{...b,restatementVersion:'2026-restatement-1'},{asOf}).status,'not-comparable');
});
test('S4-E06-001 terminal returns at different horizons are not nested cumulative events',()=>{
 const result=checkNestedPredictions([prediction({eventSemantics:'terminal-return'}),prediction({eventSemantics:'terminal-return',labelEndDay:'2026-11-05',probability:.3})]);
 assert.equal(result.checkedPairs,0);assert.equal(result.violations.length,0);
});
test('S4-E06-001 legacy records without event semantics do not silently gain a monotonic constraint',()=>{
 const a=prediction(),b=prediction({labelEndDay:'2026-11-05',probability:.3});delete a.eventSemantics;delete b.eventSemantics;
 const result=checkNestedPredictions([a,b]);assert.equal(result.checkedPairs,0);assert.equal(result.violations.length,0);assert.ok(result.unassessed.length);
});
test('S4-E06-001 symbol, input generation, start and threshold identities partition cumulative comparisons',()=>{
 for(const patch of [{symbol:'600001'},{signalDay:'2026-11-03',observationStartDay:'2026-11-03',inputKnownAt:Date.parse('2026-11-03T09:30:00+08:00')},
  {inputKnownAt:Date.parse('2026-11-02T10:00:00+08:00')},{observationStartDay:'2026-11-03'},{threshold:.03}]){
  const result=checkNestedPredictions([prediction(),prediction({labelEndDay:'2026-11-05',probability:.3,...patch})]);
  assert.equal(result.checkedPairs,0,JSON.stringify(patch));assert.equal(result.violations.length,0);
 }
});
test('S4-E06-001 identical cumulative context still detects inversion; duplicate end conflicts are distinct',()=>{
 let result=checkNestedPredictions([prediction(),prediction({labelEndDay:'2026-11-05',probability:.3})]);
 assert.equal(result.checkedPairs,1);assert.equal(result.violations[0].kind,'nested-monotonicity');
 result=checkNestedPredictions([prediction(),prediction({probability:.4})]);assert.equal(result.checkedPairs,0);
 assert.equal(result.violations[0].kind,'duplicate-horizon-conflict');
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
});
test('S4-E06-001 same-day target is allowed, impossible dates and future inputs are not certified',()=>{
 let result=checkNestedPredictions([prediction({labelEndDay:'2026-11-02',probability:.1}),prediction()]);assert.equal(result.status,'ok');assert.equal(result.checkedPairs,1);
 result=checkNestedPredictions([prediction({inputKnownAt:Date.parse('2026-11-03T10:00:00+08:00')}),prediction()]);assert.equal(result.status,'unknown');
 assert.equal(checkNestedPredictions(Array(10001).fill(prediction())).status,'unknown');
 assert.equal(checkNestedPredictions([prediction({signalDay:'2026-02-30'}),prediction()]).status,'unknown');
});

test('S4-C08-001 malformed legacy context returns unknown rather than guessing or throwing',()=>{
 const legacy={scope:'consolidated',periodType:'quarter-cumulative',periodEnd:'2026-06-30',disclosedAt:'2026-08-20',restated:false,currency:'CNY',value:100,fiscalYear:'2026'};
 assert.equal(comparablePair(legacy,legacy,{asOf}).status,'unknown');
 assert.equal(comparablePair(rec(),rec(),null).status,'unknown');
 assert.equal(deriveSingleQuarter(rec(),rec({periodEnd:'2026-03-31'}),null).status,'unknown');
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildObservationExecutionRecord}=require('../src/core/research-observation-reconciliation');
const {simulateMissingFeatures}=require('../src/core/research-missing-features');
const T=h=>Date.parse('2026-12-03T09:30:00+08:00')+h*3600000;
test('G07 三栏分存互不替代；成交与不可成交原因互斥；时点因果校验',()=>{
 const r=buildObservationExecutionRecord({
  code:'600000',discoveredPrice:10.5,discoveredAt:T(0),
  availablePrice:10.6,availableAt:T(0)+15000,
  researchTarget:{kind:'shortline-observe'},
  simulatedFill:{price:10.6,at:T(0)+20000,quantity:1000},
  nextDayReturnPct:3.2,
  maxFavorableExcursionPct:9.8,maxFavorableExcursionWindow:{from:T(0),to:T(30)},
  ledgerNetReturnPct:1.1
 });
 assert.equal(r.status,'ok');
 assert.equal(r.record.nextDayReturnPct,3.2);
 assert.equal(r.record.maxFavorableExcursionPct,9.8);
 assert.equal(r.record.ledgerNetReturnPct,1.1,'ledger column separate from MFE');
 assert.ok(r.record.separationNote.includes('禁止互相替代'));
 // 互斥
 const both=buildObservationExecutionRecord({code:'600000',discoveredPrice:1,discoveredAt:T(0),availablePrice:null,simulatedFill:{price:1,at:T(0)+1,quantity:100},unfillableReason:'涨停不可买'});
 assert.equal(both.reason,'fill-and-reason-must-be-exclusive');
 const neither=buildObservationExecutionRecord({code:'600000',discoveredPrice:1,discoveredAt:T(0),availablePrice:null});
 assert.equal(neither.reason,'fill-and-reason-must-be-exclusive','无成交必须给出不可成交原因');
 // 成交早于发现
 assert.equal(buildObservationExecutionRecord({code:'600000',discoveredPrice:1,discoveredAt:T(1),availablePrice:null,simulatedFill:{price:1,at:T(0),quantity:100}}).reason,'fill-before-discovery');
 // 不可用价格缺失时点
 assert.equal(buildObservationExecutionRecord({code:'600000',discoveredPrice:1,discoveredAt:T(0),availablePrice:1.01,simulatedFill:{price:1,at:T(0)+1,quantity:100}}).reason,'available-price-invalid');
});
test('E04 缺失特征仿真：静默当0与无降级两种失败模式都被检出',()=>{
 const honest=s=>s.turnover===undefined?{confidence:'low',degraded:true,score:null}:{confidence:'high',score:s.turnover*2};
 const blind=s=>({confidence:'high',score:(s.turnover||0)*2}); // 缺失当0
 const overconfident=s=>({confidence:'high',score:s.turnover===undefined?50:s.turnover*2}); // 缺失反而给默认高分且不标降级
 const sample={turnover:5,sector:'电子'};
 const scenarios=[{name:'缺盘口',drop:['turnover']},{name:'缺板块(评估器未消费)',drop:['sector'],relevant:false}];
 const h=simulateMissingFeatures(honest,sample,scenarios);
 assert.equal(h.status,'ok');assert.equal(h.allHonest,true);
 assert.equal(h.results[0].verdict,'degraded-honestly');
 assert.equal(h.results[1].verdict,'unused-feature','未被消费的特征缺席不算静默忽略');
 const b=simulateMissingFeatures(blind,sample,scenarios);
 assert.equal(b.allHonest,false);
 assert.equal(b.results[0].verdict,'missing-silently-ignored','缺turnover输出与基线一致被检出');
 const o=simulateMissingFeatures(overconfident,sample,scenarios);
 assert.equal(o.results[0].verdict,'no-degradation-signalled');
 assert.equal(simulateMissingFeatures(null,sample,scenarios).reason,'invalid-evaluator');
});

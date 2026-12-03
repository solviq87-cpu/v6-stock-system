'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {checkNestedPredictions}=require('../src/core/research-crosswindow-consistency');
const {comparablePair,deriveSingleQuarter}=require('../src/core/research-statement-comparability');
const rec=o=>({scope:'consolidated',periodType:'quarter-cumulative',periodEnd:'2026-06-30',disclosedAt:'2026-08-20',restated:false,currency:'CNY',value:100,fiscalYear:'2026',...o});
test('E06 同一事件嵌套窗口概率倒挂被识别；不同事件不强约束',()=>{
 const bad=checkNestedPredictions([
  {eventId:'e1',signalDay:'2026-11-02',labelEndDay:'2026-11-03',probability:0.6,definition:'up>2%'},
  {eventId:'e1',signalDay:'2026-11-02',labelEndDay:'2026-11-05',probability:0.4,definition:'up>2%'}
 ]);
 assert.equal(bad.status,'ok');
 assert.equal(bad.violations.length,1);assert.equal(bad.violations[0].kind,'nested-monotonicity');
 const good=checkNestedPredictions([
  {eventId:'e1',signalDay:'2026-11-02',labelEndDay:'2026-11-03',probability:0.4,definition:'up>2%'},
  {eventId:'e1',signalDay:'2026-11-02',labelEndDay:'2026-11-05',probability:0.6,definition:'up>2%'},
  {eventId:'e2',signalDay:'2026-11-02',labelEndDay:'2026-11-03',probability:0.9,definition:'limit-up'},
  {eventId:'e3',signalDay:'2026-11-02',labelEndDay:'2026-11-05',probability:0.1,definition:'down>5%'}
 ]);
 assert.equal(good.violations.length,0,'different events/definitions unconstrained');
 const drift=checkNestedPredictions([
  {eventId:'e1',signalDay:'2026-11-02',labelEndDay:'2026-11-03',probability:0.4,definition:'up>2%'},
  {eventId:'e1',signalDay:'2026-11-02',labelEndDay:'2026-11-05',probability:0.3,definition:'up>3%'}
 ]);
 assert.equal(drift.violations[0].kind,'definition-drift','口径漂移单独标记而非误判倒挂');
 assert.equal(checkNestedPredictions([{eventId:'x',signalDay:'2026-11-05',labelEndDay:'2026-11-03',probability:.5,definition:'d'}]).reason,'invalid-predictions','标签终点早于信号日拒绝');
});
test('C08 口径不齐不可比；未披露不可见；差分单季口径完整才有效',()=>{
 const asOf='2026-09-01';
 assert.equal(comparablePair(rec(),rec({periodEnd:'2026-03-31',value:40}),{asOf}).status,'ok');
 const scopeMix=comparablePair(rec(),rec({scope:'parent'}),{asOf});
 assert.equal(scopeMix.status,'not-comparable');assert.deepEqual(scopeMix.mismatches,['scope']);
 const cur=comparablePair(rec(),rec({currency:'HKD'}),{asOf});
 assert.equal(cur.status,'not-comparable');assert.deepEqual(cur.mismatches,['currency']);
 const future=comparablePair(rec(),rec({periodEnd:'2026-03-31',disclosedAt:'2026-10-15'}),{asOf});
 assert.equal(future.reason,'not-yet-disclosed','asOf 后披露的记录对研究不可见');
 const q2=deriveSingleQuarter(rec({value:100,periodEnd:'2026-06-30'}),rec({value:40,periodEnd:'2026-03-31'}),{asOf});
 assert.equal(q2.status,'ok');assert.equal(q2.singleQuarterValue,60);
 assert.equal(deriveSingleQuarter(rec({value:100}),rec({value:40,periodEnd:'2026-03-31',currency:'HKD'}),{asOf}).status,'not-comparable');
 assert.equal(deriveSingleQuarter(rec({value:100,periodType:'quarter-single'}),rec({value:40,periodEnd:'2026-03-31'}),{asOf}).status,'not-comparable','单季与累计不可直接差分');
 const restated=deriveSingleQuarter(rec({value:100,restated:true}),rec({value:40,periodEnd:'2026-03-31'}),{asOf});
 assert.equal(restated.derivedFromRestated,true,'重述版本差分显式标记');
});

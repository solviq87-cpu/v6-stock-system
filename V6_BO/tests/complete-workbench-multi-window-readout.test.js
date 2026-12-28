'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {evaluateResearchSuite}=require('../src/core/research-validation-suite');
// Same in-memory fixture contract as tests/research-validation-suite.test.js:4.
const make=(n=110)=>({source:'simulated',asOf:'2026-11-05',stocks:['600001','000001'].map((symbol,j)=>({symbol,bars:Array.from({length:n},(_,i)=>{const close=10+j+i*.02;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:close,high:close*1.01,low:close*.99,close,volume:100000};})}))});
const run=(payload)=>runCompleteWorkbench({history:make(),...payload});

test('opt-in readout is the untouched original suite result over the same history',()=>{
 const history=make(),direct=evaluateResearchSuite(history);
 const result=runCompleteWorkbench({history,includeMultiWindowValidation:true});
 const readout=result.multiWindowValidation;
 assert.ok(readout);
 assert.equal(readout.mode,'offline-research-only');
 assert.equal(readout.canTrade,false);
 assert.equal(readout.productionEligible,false);
 assert.equal(readout.dataset.sha256,direct.dataset.sha256);
 assert.equal(readout.dataset.sha256.length,64);
 assert.deepEqual(readout.dataset,direct.dataset);
 assert.deepEqual(readout.configuration,direct.configuration);
 assert.deepEqual(readout.folds,direct.folds);
 assert.deepEqual(readout.summary,direct.summary);
 assert.deepEqual(readout.limitations,direct.limitations);
 assert.equal(readout.folds.length,direct.configuration.windows);
 for(const fold of readout.folds)assert.equal(fold.embargoDays,direct.configuration.gapDays);
});

test('declared options are forwarded without inventing defaults',()=>{
 const history=make(),options={windows:2,testDays:12,gapDays:2,topN:2,holdDays:3};
 const direct=evaluateResearchSuite(history,options);
 const readout=runCompleteWorkbench({history,includeMultiWindowValidation:true,multiWindowOptions:options}).multiWindowValidation;
 assert.deepEqual(readout.configuration,direct.configuration);
 assert.deepEqual(readout.folds,direct.folds);
 assert.deepEqual(readout.summary,direct.summary);
 assert.equal(readout.configuration.windows,2);
 assert.equal(readout.configuration.testDays,12);
 assert.equal(readout.configuration.gapDays,2);
 assert.equal(readout.configuration.topN,2);
 assert.equal(readout.configuration.holdDays,3);
 assert.equal(readout.configuration.feeBps,8);
 assert.equal(readout.configuration.slippageBps,10);
 assert.equal(readout.configuration.sellTaxBps,5);
 assert.equal(readout.configuration.stress.commissionMultiplier,2);
 assert.equal(readout.configuration.stress.slippageMultiplier,2);
});

test('switch off leaves the readout absent and all original fields unchanged',()=>{
 const off=run({});
 assert.equal(Object.hasOwn(off,'multiWindowValidation'),false);
 const on=run({includeMultiWindowValidation:true});
 const original=Object.keys(off).filter(key=>key!=='multiWindowValidation');
 assert.deepEqual(Object.keys(on).filter(key=>key!=='multiWindowValidation'),original);
 for(const key of original)assert.deepEqual(on[key],off[key],'既有字段 '+key+' 不应改变');
 for(const key of ['backtest','paper','reconciliation','strategies','selectionEvidence',
  'eightPointFlow','finalEvaluation80','dataset','calendar','externalAcceptance'])
  assert.ok(Object.hasOwn(off,key),'原工作台字段 '+key+' 缺失');
 assert.equal(off.canTrade,false);assert.equal(on.canTrade,false);
 assert.equal(on.verifiedLive,false);
 assert.equal(Object.hasOwn(on,'strategyComparison'),false);
 assert.equal(Object.hasOwn(on,'publicRuleForwardAudit'),false);
});

test('non-boolean switch is refused rather than silently enabling the suite',()=>{
 assert.throws(()=>run({includeMultiWindowValidation:'true'}),/多窗口样本外评估开关/);
});

const badOptions=[
 ['not-an-object',42],['array',[1]],['null',null],
 ['unknown-key',{evil:true}],['string-value',{windows:'3'}],['NaN',{testDays:NaN}],
 ['infinite',{feeBps:Infinity}],['negative',{gapDays:-1}],['fractional',{windows:2.5}],
 ['windows-over-budget',{windows:7}],['testDays-over-budget',{testDays:61}],
 ['gapDays-over-budget',{gapDays:21}],['topN-over-budget',{topN:11}],
 ['fee-over-budget',{feeBps:101}],['cash-over-budget',{initialCash:1e10}],
 ['position-over-budget',{maxPositionPct:101}],['holdDays-over-budget',{holdDays:61}],
 ['combined-over-budget',{windows:6,testDays:60}]
];
for(const [name,options] of badOptions){
 test('invalid option '+name+' degrades to honest unavailable',()=>{
  const readout=run({includeMultiWindowValidation:true,multiWindowOptions:options}).multiWindowValidation;
  assert.equal(readout.mode,'offline-multi-window-validation');
  assert.equal(readout.status,'unavailable');
  assert.equal(readout.canTrade,false);
  assert.equal(readout.verifiedLive,false);
  assert.equal(readout.weightsChanged,false);
  assert.ok(readout.reason&&readout.reason.length<=180);
  assert.equal(Object.hasOwn(readout,'folds'),false);
  assert.equal(Object.hasOwn(readout,'summary'),false);
 });
}

test('suite exception degrades to unavailable without touching original results',()=>{
 // Legal interactive options, but this fixture cannot hold all the requested
 // out-of-sample windows; the real suite throws its own sample-size gate.
 const result=run({includeMultiWindowValidation:true,multiWindowOptions:{windows:6,testDays:15}});
 const readout=result.multiWindowValidation;
 assert.equal(readout.status,'unavailable');
 assert.match(readout.reason,/样本不足/);
 assert.equal(readout.canTrade,false);
 assert.equal(readout.verifiedLive,false);
 assert.equal(readout.weightsChanged,false);
 assert.equal(Object.hasOwn(readout,'folds'),false);
 const clean=runCompleteWorkbench({history:make(),includeMultiWindowValidation:true});
 for(const key of ['backtest','paper','reconciliation','eightPointFlow','finalEvaluation80'])
  assert.deepEqual(result[key],clean[key],'降级不得改动 '+key);
});

test('unavailable reason stays bounded and never fabricates zero folds',()=>{
 const readout=run({includeMultiWindowValidation:true,multiWindowOptions:{windows:99,extra:1}}).multiWindowValidation;
 assert.equal(readout.status,'unavailable');
 assert.ok(readout.reason.length<=180);
 assert.equal(readout.folds,undefined);
 assert.equal(readout.summary,undefined);
 assert.equal(readout.configuration,undefined);
});

import test from 'node:test';
import {run, stubEngine, unavailable, assert, costStress} from './workbench-cost-stress-fixture.mjs';

test('unavailable 不补零、不列虚假场景、不改变既有结果',()=>{
 const clean=run({includeCostStress:true,costStressOptions:{splitDay:27}});
 for(const [label,message] of [['引擎抛错','成本压力引擎不可用'],['空消息',''],['非 Error',null]]){
  const restore=stubEngine(()=>{if(message===null)throw {message:'结构化异常'};throw Error(message);});
  try{
   const result=run({includeCostStress:true,costStressOptions:{splitDay:27}});
   unavailable(result.costStress,label);
   if(label==='引擎抛错')assert.match(result.costStress.reason,/成本压力引擎不可用/);
   if(label==='空消息')assert.match(result.costStress.reason,/无法完成成本压力回测/);
   for(const key of ['backtest','paper','reconciliation','strategies','selectionEvidence',
    'eightPointFlow','finalEvaluation80','dataset','calendar','externalAcceptance'])
    assert.deepEqual(result[key],clean[key],label+' 降级不得改动 '+key);
  }finally{restore();}
 }
 unavailable(run({includeCostStress:true,costStressOptions:{evil:1}}).costStress,'配置非法');
 unavailable(run({includeCostStress:true,costStressOptions:{splitDay:26}}).costStress,'区间非法');
});

const badOptions=[
 ['not-an-object',42],['array',[1]],['null',null],
 ['unknown-key',{evil:true}],['unknown-strategyId',{strategyId:'platform_breakout'}],
 ['unknown-windows',{windows:2}],['string-value',{feeBps:'8'}],['NaN',{slippageBps:NaN}],
 ['infinite',{sellTaxBps:Infinity}],['negative',{feeBps:-1}],['boolean-value',{feeBps:true}],
 ['fee-over-budget',{feeBps:101}],['slippage-over-budget',{slippageBps:101}],
];
for(const [name,options] of badOptions){
 test('配置白名单/边界/未知键拒绝 '+name+' 降级为 unavailable',()=>{
  const result=run({includeCostStress:true,costStressOptions:options});
  unavailable(result.costStress,name);
  assert.equal(result.costStress.costStressPassed,undefined);
  assert.equal(result.costStress.scenarios,undefined);
 });
}

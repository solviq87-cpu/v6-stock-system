import test from 'node:test';
import {run, unavailable, assert, costStress} from './workbench-cost-stress-fixture.mjs';

const badOptions=[
 ['sellTax-over-budget',{sellTaxBps:101}],['splitDay-under',{splitDay:26}],
 ['splitDay-over',{splitDay:1001}],['splitDay-fractional',{splitDay:27.5}],
 ['end-under',{end:28}],['end-over',{end:1001}],['end-fractional',{end:39.5}],
 ['initialCash-under',{initialCash:0}],['initialCash-over',{initialCash:1e10}],
 ['initialCash-fractional',{initialCash:100000.5}],['end-beyond-sample',{splitDay:27,end:110}],
 ['splitDay-beyond-sample',{splitDay:999}],['end-before-holdout',{splitDay:40,end:41}]
];
for(const [name,options] of badOptions){
 test('配置白名单/边界/未知键拒绝 '+name+' 降级为 unavailable',()=>{
  const result=run({includeCostStress:true,costStressOptions:options});
  unavailable(result.costStress,name);
  assert.equal(result.costStress.costStressPassed,undefined);
  assert.equal(result.costStress.scenarios,undefined);
 });
}

test('非布尔 opt-in 开关直接拒绝，非布尔选项与非法开关都不改既有结果',()=>{
 const plain=run({});
 for(const value of ['true',1,0,null,{},[]])
  assert.throws(()=>run({includeCostStress:value}),/成本压力回测开关必须是布尔值|布尔值/);
 assert.deepEqual(run({}),plain);
});

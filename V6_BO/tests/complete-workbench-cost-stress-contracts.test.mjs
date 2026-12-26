import test from 'node:test';
import {read, make, factorHistory, run, stubEngine, unavailable, assert, runCompleteWorkbench, costStress} from './workbench-cost-stress-fixture.mjs';

test('严格映射：同一份已验证 history，splitDay 优先、end 由样本推出、交易日期来自 bars',()=>{
 const cases=[
  ['history.splitDay 优先且 end 由 bars 长度推出',factorHistory(.4),{},29,39,true],
  ['配置 end 覆盖推导',factorHistory(.4),{end:36},29,36,true],
  ['配置 splitDay 生效',make(),{splitDay:30},30,109,true],
  ['非法 source 不传，交引擎默认 imported',{...make(),source:'fixture'},{splitDay:27},27,109,false]
 ];
 for(const [label,history,options,splitDay,end,expectSource] of cases){
  let captured=null;
  const restore=stubEngine(o=>{captured=o;return costStress(o);});
  try{
   const before=JSON.stringify(history);
   const result=runCompleteWorkbench({history,includeCostStress:true,costStressOptions:options});
   assert.equal(result.costStress.status,'observed',label);
   assert.ok(captured,label);
   assert.equal(captured.stocks,history.stocks,label+' 必须是同一份股票池');
   assert.equal(captured.splitDay,splitDay,label);
   assert.equal(captured.end,end,label);
   assert.deepEqual(captured.tradingDates,history.stocks[0].bars.map(b=>b.date),label);
   assert.ok(captured.end<Math.min(...history.stocks.map(s=>s.bars.length)),label);
   assert.equal(captured.end>=captured.splitDay+2,true,label);
   assert.equal(Object.hasOwn(captured,'source'),expectSource,label);
   assert.equal(Object.hasOwn(captured,'strategyId'),false,label);
   assert.equal(Object.hasOwn(captured,'start'),false,label);
   for(const key of ['feeBps','slippageBps','sellTaxBps','initialCash'])
    assert.equal(captured[key],options[key],label+' 仅转发已声明数值参数 '+key);
   assert.equal(JSON.stringify(history),before,label+' 不得修改 history');
   assert.equal(result.costStress.source,expectSource?history.source:'imported',label);
  }finally{restore();}
 }
});

test('已验证 history 的时点证据只在声明时复用，且不修改既有回测/纸面/策略',()=>{
 const history=make();history.provider='declared-source';history.priceBasis='unadjusted';
 let captured=null;
 const restore=stubEngine(o=>{captured=o;return costStress(o);});
 try{
  const plain=runCompleteWorkbench({history});
  const result=runCompleteWorkbench({history,includeCostStress:true,costStressOptions:{splitDay:27}});
  assert.equal(result.costStress.status,'observed');
  assert.ok(captured);
  for(const key of ['provider','priceBasis'])
   assert.deepEqual(captured[key],history[key],'时点证据 '+key);
  for(const key of ['riskPolicy','universeHistory','settlements','feeSchedules'])
   assert.equal(Object.hasOwn(captured,key),false,'未声明的时点证据不得编造 '+key);
  for(const key of ['backtest','paper','reconciliation','strategies','selectionEvidence','eightPointFlow'])
   assert.deepEqual(result[key],plain[key],'既有 '+key+' 不得改动');
 }finally{restore();}
});

test('引擎畸形回执与非法来源门诚实降级，不补零不列场景',()=>{
 const shapes=[
  ['null',null],['array',[]],['string','x'],['no-scenarios',{source:'simulated'}],
  ['scenarios-not-array',{scenarios:{}}],['three-scenarios',{scenarios:[{},{},{}]}],
  ['five-scenarios',{scenarios:[{},{},{},{},{}]}]
 ];
 for(const [label,value] of shapes){
  const restore=stubEngine(()=>value);
  try{unavailable(run({includeCostStress:true,costStressOptions:{splitDay:27}}).costStress,label);}
  finally{restore();}
 }
 // costStress's own source enum is inherited, never widened here.
 const engine=read('src/strategy/cost-stress.js');
 assert.match(engine,/!\['imported','simulated'\]\.includes\(source\)/);
 assert.equal(engine.includes('costStressPassed'),false);
 const observed=run({includeCostStress:true,costStressOptions:{splitDay:27}}).costStress;
 assert.ok(['imported','simulated'].includes(observed.source));
});

// SYS08 / MD16 / MD30。只使用虚拟时钟和进程内队列。
import test from 'node:test';
import assert from 'node:assert/strict';
import {MarketScheduler,decisionGate} from '../public/nova/muse-market-scheduling.mjs';
import {classifyFreshness} from '../public/nova/muse-source-supply.mjs';
const code='600000', now=Date.parse('2026-12-18T10:00:00+08:00');
const row={code,price:10,quoteAt:now-60000};
test('即时确认不得继承全市窗口、未来报价或无身份记录',()=>{
  assert.equal(decisionGate(row,now,600000).canSignal,false);
  for(const q of [{code,quoteAt:now+1},{quoteAt:now},{code,quoteAt:now,at:now-60000},
    {code,quoteAt:now,price:0},{code,quoteAt:now,simulated:true}])
    assert.equal(decisionGate(q,now).state,'undetermined');
  assert.equal(decisionGate({...row,quoteAt:now-15000},now).canSignal,true);
});
test('假新鲜不能来自未来，基础层仍按十分钟计算',()=>{
  assert.equal(classifyFreshness(now+1,now).freshness,'future');
  assert.equal(classifyFreshness(now-600000,now,'full-market-10m').freshness,'fresh');
});
test('全市分片20秒返回和60秒报价均不触发即时决策熔断',()=>{
  const s=new MarketScheduler();
  s.enqueueFullMarket([code],now-20000);
  const out=s.reportOutcome(s.nextTask(now-20000).task.id,{ok:true,rows:[row],latencyMs:20000},now);
  assert.equal(out.coverage,1);
  assert.equal(out.staleRows,0);
  assert.equal(out.degraded,false);
  assert.equal(decisionGate(row,now).state,'undetermined');
});
test('错误行不算覆盖，异股行不能替目标刷新',()=>{
  const s=new MarketScheduler();
  const invalid={...row,ok:false};
  assert.equal(s.verifyCoverage([code],[invalid],now).complete,false);
  s.enqueueFocus([code],now);
  const result=s.reportOutcome(s.nextTask(now).task.id,{ok:true,rows:[row,{code:'000001',quoteAt:now}]},now);
  assert.equal(result.failKind,'stale-rows');
});
test('分片与覆盖报告都不把拒绝或模拟行计作实收',()=>{
  for (const bad of [{ok:false},{simulated:true},{price:-2}]) {
    const s=new MarketScheduler();
    s.enqueueFullMarket([code],now);
    const rows=[{...row,...bad}];
    const out=s.reportOutcome(s.nextTask(now).task.id,{ok:true,rows},now);
    assert.equal(out.coverage,0);
    assert.equal(s.verifyCoverage([code],rows,now).complete,false);
  }
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {factorHistory, costStress, runCompleteWorkbench} =
  require(process.cwd() + '/V6_BO/tests/workbench-cost-stress-fixture.mjs');
const {ledgerBacktest} = require(process.cwd() + '/V6_BO/src/strategy/research-v2-position-ledger-backtest');
function history() {
  const h = factorHistory();
  const policy = {version:'v1',effectiveFrom:'2025-01-01',feeBps:3,minFee:5,sellTaxBps:4,transferBps:1};
  h.feeSchedules = [policy, {...policy,version:'v2',effectiveFrom:h.stocks[0].bars[34].date,
    feeBps:1,minFee:20,sellTaxBps:5}];
  return h;
}
test('STR06 / FN096 dated commissions and minima reach each ledger, even with flat overrides', () => {
  const h = history(), copy = structuredClone(h);
  const r = runCompleteWorkbench({history:h,includeCostStress:true,
    costStressOptions:{feeBps:0,sellTaxBps:0}}).costStress;
  assert.equal(r.status,'observed');
  assert.deepEqual(h,copy);
  const expected = {baseline:[1,10],doubleFee:[2,10],doubleSlip:[1,20],combined:[2,20]};
  for (const s of r.scenarios) {
    const [x,slippageBps] = expected[s.name];
    const feeSchedules = h.feeSchedules.map(f=>({...f,feeBps:f.feeBps*x,minFee:f.minFee*x}));
    const ref = ledgerBacktest({...h,start:h.splitDay,feeSchedules,slippageBps});
    assert.ok(ref.trades.length>0);
    assert.deepEqual([...new Set(ref.orders.map(o=>o.feeEvidence?.version))],['v1','v2']);
    assert.ok(ref.orders.some(o=>o.feeEvidence.commission===20*x));
    assert.deepEqual(s.metrics,ref.metrics);
    assert.equal(s.feeBps,3*x);
    assert.equal(s.sellTaxBps,4);
    assert.equal(s.realizedNetPnl,+ref.trades.reduce((sum,t)=>sum+t.netPnl,0).toFixed(2));
  }
  assert.match(r.method,/首个可执行日/);
  assert.ok(r.scenarios[1].metrics.finalEquity<r.scenarios[0].metrics.finalEquity);
});
test('STR06 out-of-range double commission fails closed, future schedule outside replay ignored',()=>{
  const h=history(), baseline=costStress(h);
  h.feeSchedules.push({...h.feeSchedules[0],version:'later',effectiveFrom:'2027-01-01',feeBps:60});
  assert.deepEqual(costStress(h),baseline);
  h.feeSchedules[0].feeBps=51;
  assert.throws(()=>costStress(h),/两倍佣金/);
  const result=runCompleteWorkbench({history:h,includeCostStress:true}).costStress;
  assert.equal(result.status,'unavailable');
  assert.equal(result.scenarios,undefined);
});
test('STR08 late fee cannot affect orders or labels',()=>{
  const h=history();
  h.feeSchedules[1].knownAt=h.feeSchedules[1].effectiveFrom+'T09:30:00.001+08:00';
  assert.throws(()=>costStress(h),/尚未可知/);
  const truncated=costStress({...h,end:33});
  h.feeSchedules.pop();
  assert.deepEqual(costStress({...h,end:33}),truncated);
});

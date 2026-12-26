'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulatePaperIntents } = require('../src/core/paper-intent-simulator');
const fp = 'a'.repeat(64);
function fixture() {
  return {
    plan: { mode: 'paper-order-intent-plan', canTrade: false, executed: false, datasetFingerprint: fp,
      intents: [{ system: 'fourteen', symbol: '600000', executionDate: '2026-11-05', side: 'buy',
        status: 'proposal-only', referencePrice: 10, quantity: 100 }] },
    snapshot: { datasetFingerprint: fp, asOf: '2026-11-05', symbols: [{ symbol: '600000', price: 10,
      open: 10, volume: 100000, complete: true, stale: false, tradable: true }] },
    account: { cash: 100000, positions: {}, ledger: [] }
  };
}
test('valid proposal becomes offline simulated fill with fees and T+1 label', () => {
  const f = fixture(), before = JSON.stringify(f);
  const r = simulatePaperIntents(f.plan, f.snapshot, f.account);
  assert.equal(r.fills.length, 1); assert.equal(r.fills[0].status, 'simulated-filled');
  assert.match(r.fills[0].sellableDate, /T\+1/); assert.ok(r.cash < 100000);
  assert.equal(r.canTrade, false); assert.equal(r.brokerConnected, false); assert.equal(r.accountMutated, false);
  assert.equal(JSON.stringify(f), before);
});
test('duplicate intent is idempotently blocked when already in ledger', () => {
  const f = fixture();
  const first = simulatePaperIntents(f.plan, f.snapshot, f.account);
  f.account.ledger = first.ledger;
  const second = simulatePaperIntents(f.plan, f.snapshot, f.account);
  assert.equal(second.fills.length, 0); assert.match(second.blocked[0].reason, /重复意图/);
});
test('missing volume and participation limit block fills', () => {
  let f = fixture(); delete f.snapshot.symbols[0].volume;
  assert.equal(simulatePaperIntents(f.plan, f.snapshot, f.account).blocked.length, 1);
  f = fixture(); f.snapshot.symbols[0].volume = 500;
  assert.equal(simulatePaperIntents(f.plan, f.snapshot, f.account).blocked.length, 1);
});
test('cash after actual simulated fees cannot go negative', () => {
  const f = fixture(); f.account.cash = 1000;
  const r = simulatePaperIntents(f.plan, f.snapshot, f.account);
  assert.equal(r.fills.length, 0); assert.ok(r.cash >= 0);
});
test('invalid simulation costs are rejected', () => {
  const f = fixture(); assert.throws(() => simulatePaperIntents(f.plan, f.snapshot, f.account, { slippageBps: -1 }), /参数无效/);
});

test('同标的多策略共享当日参与量，续跑沿用原流水，下一交易日重新计算',()=>{
  const f=fixture();
  f.snapshot.symbols[0].volume=2000;
  const intent=f.plan.intents[0];
  f.plan.intents=['fourteen','bazi','gpt'].map(system=>({...intent,system}));
  const first=simulatePaperIntents(f.plan,f.snapshot,f.account);
  assert.deepEqual(first.fills.map(x=>x.system),['fourteen','bazi']);
  assert.match(first.blocked[0].reason,/参与率/);
  const carried={cash:first.cash,positions:first.positions,ledger:first.ledger};
  const nextPlan={...f.plan,intents:[{...intent,system:'python'}]};
  const retry=simulatePaperIntents(nextPlan,f.snapshot,carried);
  assert.equal(retry.fills.length,0);
  assert.deepEqual(retry.ledger,carried.ledger);
  const day='2026-11-06';
  const next=simulatePaperIntents({...nextPlan,intents:[{...intent,executionDate:day}]},{...f.snapshot,asOf:day},carried);
  assert.equal(next.fills.length,1);
});

test('explicit exchange bounds override an absent or false flag at quote, open and modeled fill',()=>{
  for(const patch of [
    {price:10.2,upperLimit:10.2,atUpperLimit:false},
    {price:9.8,lowerLimit:9.8,atLowerLimit:false},
    {open:10.2,upperLimit:10.2},
    {open:9.8,lowerLimit:9.8},
    {upperLimit:10.01}, // 10.00 plus 10 bps
    {upperLimit:10.005},{lowerLimit:10.2,upperLimit:9.8},
  ]){
    const f=fixture();
    Object.assign(f.snapshot.symbols[0],patch);
    const r=simulatePaperIntents(f.plan,f.snapshot,f.account);
    assert.equal(r.fills.length,0,JSON.stringify(patch));
    assert.match(r.blocked[0].reason,/涨停|跌停/);
    assert.equal(r.cash,f.account.cash);
    assert.deepEqual(r.positions,{});
  }
});

test('a thousand limit opens and one volume shortfall leave the next valid paper order isolated',()=>{
  const f=fixture(),intent=f.plan.intents[0],quote=f.snapshot.symbols[0];
  f.account.cash=1006;
  f.plan.intents=[];f.snapshot.symbols=[];
  for(let i=0;i<1002;i++){
    const symbol=String(600000+i);
    f.plan.intents.push({...intent,symbol});
    f.snapshot.symbols.push({...quote,symbol,open:i<1000?10.2:10,volume:i===1000?999:100000,
      upperLimit:i===1001?10.02:10.2,lowerLimit:9.8});
  }
  const before=JSON.stringify(f);
  const r=simulatePaperIntents(f.plan,f.snapshot,f.account);
  assert.equal(r.blocked.filter(d=>/涨停/.test(d.reason)).length,1000);
  assert.equal(r.blocked.filter(d=>/参与率/.test(d.reason)).length,1);
  assert.deepEqual(Object.keys(r.positions),['601001']);
  assert.equal(r.fills.length,1);
  assert.equal(r.cash,0);
  assert.equal(JSON.stringify(f),before);
});

test('participation uses shares across explicit units; ambiguous or conflicting volume never passes',()=>{
  for(const [patch,expected] of [
    [{volume:10,volumeUnit:'lots'},1],[{volume:1000,volumeUnit:'shares'},1],
    [{volume:9,volumeUnit:'手'},0],[{volume:1000,volumeUnit:'USD'},0],
    [{volumeUnitConflict:true},0],[{volumeUnit:'lots',sharesPerLot:10},0],
    [{volumeUnit:'shares',volumeShares:900},0],
  ]){
    const f=fixture();
    Object.assign(f.snapshot.symbols[0],patch);
    const r=simulatePaperIntents(f.plan,f.snapshot,f.account);
    assert.equal(r.fills.length,expected,JSON.stringify(patch));
  }
});
test('historical exchange limit names cannot bypass a guard or override conflicting limits',()=>{
  for(const patch of [{limitUpPrice:10.01},{limitDownPrice:10},{limitUpPrice:11,upperLimit:11.01}]){
    const f=fixture();
    Object.assign(f.snapshot.symbols[0],patch);
    const r=simulatePaperIntents(f.plan,f.snapshot,f.account);
    assert.equal(r.fills.length,0,JSON.stringify(patch));
    assert.match(r.blocked[0].reason,/涨停|跌停/);
  }
});

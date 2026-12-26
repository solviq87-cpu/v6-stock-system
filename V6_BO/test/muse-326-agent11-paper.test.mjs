import test from 'node:test';
import assert from 'node:assert/strict';
import {derivePaperOrder} from '../public/nova/muse-core-order.mjs';

// 11号模拟双账: 双账一致也不能洗白不可能持仓账。
const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai'})
  .format(new Date());
const fp = 'a'.repeat(64);
const checkedAt = Date.now();
const acct = positions => {
  const ce = {status: 'reconciled', accountId: 'paper-pool-1', day: today,
    checkedAt, revision: 3, fingerprint: fp, canTrade: false};
  return {name: 'pool', accountId: 'paper-pool-1', equity: 100000,
    marketValue: 50000, initial: 100000, totalPnl: 0, totalPct: 0,
    trades: [],
    accounting: {status: 'reconciled', availableCash: 50000, reservedCash: 0,
      cash: 50000, positions, cashEvidence: ce}};
};
const run = (pos, intent) => derivePaperOrder({code: '600000',
  targetDay: today, intent,
  paperPayload: {paper: {pool: acct(pos)}},
  ledgerPayload: {paper: {pool: acct(pos)}}});
const P = over => [{code: '600000', shares: 1000, cost: 9, ...over}];

test('agent11: 可卖>持仓双账一致仍conflict不产单', () => {
  const r = run(P({available: 10000}), {side: 'sell', qty: 5000, price: 10});
  assert.equal(r.status, 'conflict');
  assert.equal(r.order, null);
});

test('agent11: shares/quantity别名冲突不静默取一', () => {
  const r = run([{code: '600000', shares: 1000, quantity: 10, cost: 9,
    available: 600}], {side: 'sell', qty: 600, price: 10});
  assert.equal(r.status, 'conflict');
  assert.equal(r.order, null);
});

test('agent11: 意图金额亚分不四舍五入洗白', () => {
  const r = run(P({available: 600}),
    {side: 'buy', qty: 100, price: 10, amount: 1000.004});
  assert.equal(r.status, 'conflict');
  assert.equal(r.order, null);
});

test('agent11: 正常双账卖单不回归', () => {
  const r = run(P({available: 600}), {side: 'sell', qty: 600, price: 10});
  assert.equal(r.status, 'ok');
  assert.equal(r.order.sellableQty, 600);
  assert.deepEqual(r.findings, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {derivePaperOrder} from '../public/nova/muse-core-order.mjs';
import {payloadRejection, simulatedMarker} from '../public/nova/muse-wiring-state.mjs';

const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai'})
  .format(new Date());
const fp = 'a'.repeat(64);
// 双账 checkedAt 须精确相等（不同快照 fail-closed）；夹具共用
// 同一时点，避免两次 Date.now() 跨毫秒的 flaky。
const checkedAt = Date.now();
const acct = (over = {}) => {
  const ce = {status: 'reconciled', accountId: 'paper-pool-1', day: today,
    checkedAt, revision: 3, fingerprint: fp, canTrade: false};
  return {name: 'pool', accountId: 'paper-pool-1', equity: 100000,
    marketValue: 50000, initial: 100000, totalPnl: 0, totalPct: 0,
    trades: [{id: 't-old', code: '600000', shares: 100, amount: 900}],
    accounting: {status: 'reconciled', availableCash: 50000, reservedCash: 0,
      cash: 50000,
      positions: [{code: '600000', shares: 1000, cost: 9, available: 600}],
      cashEvidence: ce},
    ...over};
};
const payloads = (a = acct(), b = acct()) =>
  ({paperPayload: {paper: {pool: a}}, ledgerPayload: {paper: {pool: b}}});
const run = (intent, extra = {}) => derivePaperOrder(
  {code: '600000', intent, targetDay: today, ...payloads(), ...extra});

test('core-order: 双账ready+显式意图组装buy订单,金额限价精确', () => {
  const r = run({side: 'buy', qty: 1000, price: 10.25});
  assert.equal(r.status, 'ok');
  assert.deepEqual(
    {code: r.order.code, side: r.order.side, qty: r.order.qty,
     price: r.order.price, amount: r.order.amount,
     accountId: r.order.accountId, sellableQty: r.order.sellableQty},
    {code: '600000', side: 'buy', qty: 1000, price: 10.25, amount: 10250,
     accountId: 'paper-pool-1', sellableQty: 600});
  assert.equal(r.order.execution, 'none-evidence-only');
  assert.ok(!payloadRejection(r.order));
  assert.ok(!simulatedMarker(r.order));
  assert.deepEqual(r.findings, []);
});

test('core-order: sell奇股可组装,超可卖/现金不足进findings不吞单', () => {
  const s = run({side: 'sell', qty: 150, price: 10});
  assert.equal(s.status, 'ok'); assert.deepEqual(s.findings, []);
  const over = run({side: 'sell', qty: 700, price: 10});
  assert.equal(over.status, 'ok'); assert.ok(over.order);
  assert.match(over.findings[0], /t1-sellable-exceeded/);
  const poor = run({side: 'buy', qty: 10000, price: 10});
  assert.equal(poor.status, 'ok');
  assert.match(poor.findings[0], /insufficient-cash/);
});

test('core-order: 无意图missing不拿历史成交冒充,真实交易意图拒绝', () => {
  assert.equal(run(null).status, 'missing');
  assert.equal(run(null).order, null);
  assert.equal(run({side: 'buy', qty: 100, price: 10, mode: 'live'}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 100, price: 10, broker: 'x'}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 100, price: 10, simulated: true}).status, 'invalid');
});

test('core-order: 意图域校验(整手/分位价/金额/串股/数量)', () => {
  assert.equal(run({side: 'buy', qty: 150, price: 10}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 100, price: 10.005}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 100, price: '10'}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 0, price: 10}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 100.5, price: 10}).status, 'invalid');
  assert.equal(run({side: 'buy', qty: 100, price: 10, amount: 999}).status, 'conflict');
  assert.equal(run({side: 'buy', qty: 100, price: 10, code: '000001'}).status, 'conflict');
  assert.equal(run({side: 'hold', qty: 100, price: 10}).status, 'invalid');
});

test('core-order: 双账未ready/旧账日/串户不产单', () => {
  const bad = acct(); bad.accounting = {...bad.accounting, availableCash: 49999,
    cash: 49999};
  const conflict = derivePaperOrder({code: '600000', targetDay: today,
    intent: {side: 'buy', qty: 100, price: 10}, ...payloads(acct(), bad)});
  assert.equal(conflict.status, 'missing'); assert.equal(conflict.order, null);
  const stale = run({side: 'buy', qty: 100, price: 10}, {targetDay: '2020-01-02'});
  assert.equal(stale.status, 'stale');
  const cross = run({side: 'buy', qty: 100, price: 10, accountId: 'other'});
  assert.equal(cross.status, 'missing');
  assert.equal(derivePaperOrder({code: '600000', targetDay: today,
    intent: {side: 'buy', qty: 100, price: 10}}).status, 'missing');
});

test('core-order: sell可卖量缺失/双侧冲突不以持仓冒充', () => {
  const noAvail = () => { const a = acct();
    a.accounting = {...a.accounting,
      positions: [{code: '600000', shares: 1000, cost: 9}]}; return a; };
  const r = derivePaperOrder({code: '600000', targetDay: today,
    intent: {side: 'sell', qty: 100, price: 10},
    ...payloads(noAvail(), noAvail())});
  assert.equal(r.status, 'missing'); assert.equal(r.order, null);
  // buy 不依赖可卖量, 仍可组装且 sellableQty 如实 null
  const b = derivePaperOrder({code: '600000', targetDay: today,
    intent: {side: 'buy', qty: 100, price: 10},
    ...payloads(noAvail(), noAvail())});
  assert.equal(b.status, 'ok'); assert.equal(b.order.sellableQty, null);
  const diff = acct(); diff.accounting = {...diff.accounting,
    positions: [{code: '600000', shares: 1000, cost: 9, available: 500}]};
  const c = derivePaperOrder({code: '600000', targetDay: today,
    intent: {side: 'sell', qty: 100, price: 10}, ...payloads(acct(), diff)});
  // paperView positions norm 含 available, 双侧不一致先判未ready
  assert.equal(c.order, null);
  assert.ok(['missing', 'conflict'].includes(c.status));
});

test('core-order: 坏入参不抛错', () => {
  for (const args of [undefined, {}, {code: 'ABC'},
    {code: '600000', intent: 'buy', targetDay: today},
    {code: '600000', intent: {side: 'buy', qty: 100, price: 10},
     targetDay: 'bad', ...payloads()}])
    assert.ok(derivePaperOrder(args).order === null);
});

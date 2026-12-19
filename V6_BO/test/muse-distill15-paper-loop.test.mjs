import test from 'node:test';
import assert from 'node:assert/strict';
import { simulatePaperOrderLoop } from '../public/nova/muse-distill15-backtest-risk.mjs';

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
  .format(new Date());
const fp = 'a'.repeat(64);
const checkedAt = Date.now();
const acct = () => ({
  name: 'pool', accountId: 'paper-pool-1', equity: 100000,
  marketValue: 50000, initial: 100000, totalPnl: 0, totalPct: 0,
  trades: [],
  accounting: { status: 'reconciled', availableCash: 50000, reservedCash: 0,
    cash: 50000,
    positions: [{ code: '600000', shares: 1000, cost: 9, available: 600 }],
    cashEvidence: { status: 'reconciled', accountId: 'paper-pool-1',
      day: today, checkedAt, revision: 3, fingerprint: fp, canTrade: false } },
});
const base = (intent, extra = {}) => ({
  code: '600000', intent, targetDay: today,
  paperPayload: { paper: { pool: acct() } },
  ledgerPayload: { paper: { pool: acct() } },
  confirmedAt: 150,
  bars: [{ startAt: 100, open: 9.5, completed: true },
         { startAt: 200, open: 10, completed: true }],
  ...extra,
});

test('闭环买入：双账→风控→次根撮合→费用→投影，T+1可卖不变', () => {
  const r = simulatePaperOrderLoop(base({ side: 'buy', qty: 1000, price: 10.25 }));
  assert.equal(r.ok, true); assert.equal(r.stage, 'filled-projection');
  assert.equal(r.fill.fillAt, 200); // 确认后次根，非确认前K
  assert.equal(r.fill.amount, 10000);
  assert.ok(r.fill.fee > 0);
  assert.equal(r.projection.cashAfter, 50000 - 10000 - r.fill.fee);
  assert.equal(r.projection.sellableAfter, 600); // 新股当日不可卖
  assert.equal(r.projection.persisted, false);
  assert.equal(r.execution, 'none-evidence-only');
  assert.equal(r.countsAsReal, false);
});

test('闭环卖出：扣可卖量、现金加回扣费；超可卖风控阻断不撮合', () => {
  const r = simulatePaperOrderLoop(base({ side: 'sell', qty: 600, price: 9.9 }));
  assert.equal(r.ok, true);
  assert.equal(r.projection.sellableAfter, 0);
  assert.equal(r.projection.cashAfter, 50000 + 6000 - r.fill.fee);
  const over = simulatePaperOrderLoop(base({ side: 'sell', qty: 700, price: 9.9 }));
  assert.equal(over.ok, false); assert.equal(over.stage, 'pre-trade-risk');
  assert.equal(over.fill, null);
});

test('闭环阻断：现金不足/限价未达/涨停/串股K/真实意图均不成交', () => {
  const poor = simulatePaperOrderLoop(base({ side: 'buy', qty: 10000, price: 10 }));
  assert.equal(poor.stage, 'pre-trade-risk'); assert.equal(poor.fill, null);
  // 次根开盘10 > 限价9.9：限价保护不成交
  const limit = simulatePaperOrderLoop(base({ side: 'buy', qty: 100, price: 9.9 }));
  assert.equal(limit.ok, false); assert.match(limit.reasons[0], /limit-not-met/);
  const up = simulatePaperOrderLoop(base({ side: 'buy', qty: 100, price: 11 },
    { bars: [{ startAt: 200, open: 11, completed: true, limitUp: true }] }));
  assert.equal(up.reasons[0], 'limit-up-no-fill');
  const cross = simulatePaperOrderLoop(base({ side: 'buy', qty: 100, price: 11 },
    { bars: [{ startAt: 200, open: 10, completed: true, code: '000001' }] }));
  assert.equal(cross.reasons[0], 'bar-cross-stock');
  const real = simulatePaperOrderLoop(base(
    { side: 'buy', qty: 100, price: 10, mode: 'live' }));
  assert.equal(real.stage, 'dual-ledger'); assert.equal(real.order, null);
  const forming = simulatePaperOrderLoop(base({ side: 'buy', qty: 100, price: 11 },
    { bars: [{ startAt: 200, open: 10, completed: false }] }));
  assert.equal(forming.verdict, 'undetermined'); assert.equal(forming.fill, null);
});

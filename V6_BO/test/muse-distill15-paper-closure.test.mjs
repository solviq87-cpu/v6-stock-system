import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPaperClosure15, PAPER_CLOSURE15_IDS }
  from '../public/nova/muse-distill15-paper-closure.mjs';

// 七编号逐号闭环：真实60根K回放 + 隔离双账样本（真实双账缺列
// 外部，dualLedgerSource 如实标注 isolated-sample 不升级）。
const sample = JSON.parse(readFileSync(new URL(
  '../../docs/validation/fayo-distill15-sina-daily60-sample-20261219.json',
  import.meta.url), 'utf8'));
const bars = sample.bars;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
  .format(new Date());
const fp = 'a'.repeat(64);
const acct = () => ({
  name: 'pool', accountId: 'paper-pool-1', equity: 100000,
  marketValue: 50000, initial: 100000, totalPnl: 0, totalPct: 0,
  trades: [],
  accounting: { status: 'reconciled', availableCash: 50000, reservedCash: 0,
    cash: 50000,
    positions: [{ code: '600000', shares: 1000, cost: 9, available: 600 }],
    cashEvidence: { status: 'reconciled', accountId: 'paper-pool-1',
      day: today, checkedAt: Date.now(), revision: 3, fingerprint: fp,
      canTrade: false } },
});
const cent = (v) => Math.round(v * 100) / 100;
const idx = (day) => bars.findIndex((b) => b.day === day);
const intentAt = (day, side, qty) => ({ confirmedDay: day, side, qty,
  limitPrice: cent(bars[idx(day)].close * (side === 'buy' ? 1.1 : 0.9)) });
const memStorage = () => { const m = new Map(); return {
  getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const baseInput = (extra = {}) => ({
  code: '600000', targetDay: today,
  intent: { side: 'buy', qty: 1000, price: 10.25 },
  paperPayload: { paper: { pool: acct() } },
  ledgerPayload: { paper: { pool: acct() } },
  dualLedgerSource: 'isolated-sample',
  intents: [intentAt('2026-09-30', 'buy', 1000),
    intentAt('2026-10-23', 'sell', 1000)],
  initialCash: 100000,
  backtestPlan: { strategyId: 'isolated-closure15',
    fromDay: bars[0].day, toDay: bars[bars.length - 1].day,
    confirmed: true, idempotencyKey: 'closure15-20261219' },
  storage: memStorage(),
  ...extra,
});
test('七编号逐号闭环：本地链与外部最后一步逐号登记', () => {
  const r = runPaperClosure15(baseInput({ bars }));
  assert.deepEqual(r.ids, [...PAPER_CLOSURE15_IDS]);
  assert.equal(r.rows.length, 7);
  for (const row of r.rows) {
    assert.equal(row.countsAsReal, false, row.id);
    assert.equal(row.signoffDelta, 0, row.id);
    assert.ok(row.lastStep.length > 0, row.id);
  }
  const byId = Object.fromEntries(r.rows.map((x) => [x.id, x]));
  assert.equal(byId.FN019.localClosed, true);
  assert.equal(byId.FN106.localClosed, true);
  assert.equal(byId.FN109.localClosed, true);
  assert.equal(byId.SYS28.localClosed, true);
  assert.equal(byId.SYS29.localClosed, true);
  assert.equal(byId.C10.localClosed, true);
  assert.equal(byId.C27.localClosed, true);
  assert.equal(r.localClosedCount, 7);
  assert.match(byId.C10.lastStep, /真实/);
  // 弱 ok 整改：本地全通但外部未清，顶层 ok 恒 false。
  assert.equal(r.ok, false);
  assert.equal(r.localOk, true);
  assert.equal(r.verdict, 'local-closed-external-remaining');
  assert.deepEqual(r.externalRemaining, [...PAPER_CLOSURE15_IDS]);
});

test('弱判定反例：空 intents 不冒充 FN106 勾稽、拒绝信封整单未判定', () => {
  const empty = runPaperClosure15(baseInput({ bars, intents: [] }));
  const byId = Object.fromEntries(empty.rows.map((x) => [x.id, x]));
  assert.equal(byId.FN106.localClosed, false);
  assert.equal(byId.FN109.localClosed, false);
  assert.equal(byId.SYS29.localClosed, false);
  assert.equal(empty.ok, false);
  assert.equal(empty.localOk, false);
  const rejected = runPaperClosure15({ ok: false, error: 'denied' });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.localClosedCount, 0);
  assert.ok(rejected.rows.every((x) => x.localClosed === false));
});

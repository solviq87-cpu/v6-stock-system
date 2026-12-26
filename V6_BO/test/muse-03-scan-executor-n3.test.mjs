// 03下一波:17红队N3 ScanExecutor假完整回归。
// 同批重复异价后行覆盖、2.7小时陈旧报价计scanned/complete。
import test from 'node:test';
import assert from 'node:assert/strict';
import { ScanExecutor } from '../public/nova/muse-market-scheduling.mjs';

const T = Date.parse('2026-12-18T10:00:00+08:00');
const mk = fetchBatch => {
  let t = T;
  return new ScanExecutor({ nowFn: () => t,
    sleepFn: async ms => { t += ms; }, fetchBatch });
};

test('N3原反例:同批重复600000价10与99隔离,不覆盖不complete', async () => {
  const ex = mk(async () => [
    { code: '600000', price: 10, quoteAt: T },
    { code: '600000', price: 99, quoteAt: T },
    { code: '000001', price: 10, quoteAt: T }]);
  const r = await ex.runFullRound(['600000', '000001']);
  assert.equal(r.scanned, 1);
  assert.equal(r.complete, false);
  assert.deepEqual(r.rows.map(x => x.code), ['000001']);
  assert.deepEqual(r.conflictCodes, ['600000']);
  assert.equal(r.missing[0].code, '600000');
  assert.equal(r.missing[0].reason, 'duplicate-conflict');
  assert.deepEqual(r.missing[0].prices, [10, 99]);
  assert.equal(r.ages.find(a => a.code === '600000').state,
    'duplicate-conflict');
});

test('N3原反例:quoteAt早2.7小时不计scanned/complete,逐码登记年龄', async () => {
  const ex = mk(async ({ codes }) => codes.map(code =>
    ({ code, price: 10, quoteAt: T - 2.7 * 3600e3 })));
  const r = await ex.runFullRound(['600000']);
  assert.equal(r.scanned, 0);
  assert.equal(r.complete, false);
  assert.deepEqual(r.rows, []);
  assert.deepEqual(r.staleCodes, ['600000']);
  assert.equal(r.missing[0].reason, 'stale-quote');
  assert.ok(r.missing[0].ageMs >= 2.7 * 3600e3);
  assert.equal(r.ages[0].state, 'stale-quote');
  assert.ok(r.ages[0].ageMs >= 2.7 * 3600e3);
});

test('时效边界:全市场年龄600秒合格、600秒+1毫秒陈旧', async () => {
  const ok = await mk(async () =>
    [{ code: '600000', price: 10, quoteAt: T - 600000 }])
    .runFullRound(['600000']);
  assert.equal(ok.complete, true); assert.equal(ok.scanned, 1);
  assert.equal(ok.rows[0].ageMs, 600000);
  const stale = await mk(async () =>
    [{ code: '600000', price: 10, quoteAt: T - 600001 }])
    .runFullRound(['600000']);
  assert.equal(stale.complete, false); assert.equal(stale.scanned, 0);
  assert.equal(stale.missing[0].reason, 'stale-quote');
});

test('同价重复只留一行,新时点行supersede旧行,额外码/负价不计实收', async () => {
  const ex = mk(async () => [
    { code: '600000', price: 10, quoteAt: T },
    { code: '600000', price: 10, quoteAt: T },
    { code: '000001', price: 10, quoteAt: T - 5000 },
    { code: '000001', price: 11, quoteAt: T },
    { code: '999999', price: 1, quoteAt: T },
    { code: '600001', price: -1, quoteAt: T }]);
  const r = await ex.runFullRound(['600000', '000001', '600001']);
  assert.equal(r.scanned, 2); assert.equal(r.complete, false);
  assert.equal(r.rows.find(x => x.code === '000001').price, 11);
  assert.deepEqual(r.missing.map(m => m.code), ['600001']);
});

test('无时点/时点冲突/未来/无价一律未判定不计完整', async () => {
  for (const [row, reason] of [
    [{ code: '600000', price: 10 }, 'no-timestamp'],
    [{ code: '600000', price: 10, quoteAt: T, at: T - 1000 },
      'conflicting-timestamps'],
    [{ code: '600000', price: 10, quoteAt: T + 60000 },
      'future-timestamp'],
    [{ code: '600000', quoteAt: T }, 'price-missing-or-invalid'],
  ]) {
    const r = await mk(async () => [row]).runFullRound(['600000']);
    assert.equal(r.scanned, 0, reason);
    assert.equal(r.complete, false, reason);
    assert.equal(r.missing[0].reason, reason);
  }
});

test('主源陈旧切备源补缺:备源新鲜行才转完整', async () => {
  const ex = mk(async ({ source, codes }) => codes.map(code =>
    ({ code, price: 10, quoteAt: source === 'sina' ? T : T - 9720000 })));
  const r = await ex.runFullRound(['600000']);
  assert.equal(r.scanned, 1); assert.equal(r.complete, true);
  assert.equal(r.rows[0].source, 'sina');
});

test('跨轮同时点异价隔离,不覆盖已接受价', async () => {
  const ex = mk(async ({ codes }) => codes.map(code =>
    ({ code, price: 10, quoteAt: T })));
  assert.equal((await ex.runFullRound(['600000'])).complete, true);
  ex.fetchBatch = async () => [{ code: '600000', price: 99, quoteAt: T }];
  const r = await ex.runFullRound(['600000']);
  assert.equal(r.scanned, 0); assert.equal(r.complete, false);
  assert.equal(r.missing[0].reason, 'duplicate-conflict');
  assert.deepEqual(r.missing[0].prices, [10, 99]);
});

test('重点/异动陈旧行隔离:重点10秒、异动15秒口径', async () => {
  const focus = await mk(async ({ codes }) => codes.map(code =>
    ({ code, price: 10, quoteAt: T - 30000 }))).runFocusRound(['600000']);
  assert.deepEqual(focus.rows, []);
  assert.ok(focus.rejectedRows.every(x => x.reason === 'stale-quote'));
  const anomaly = await mk(async ({ codes }) => codes.map(code =>
    ({ code, price: 10, quoteAt: T - 12000 })))
    .runFocusRound(['600000'], { anomalyReason: 'speed-anomaly' });
  assert.equal(anomaly.rows.length, 1); // 12秒在异动15秒口径内
});

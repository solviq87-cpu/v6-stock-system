// 03 闭环机制：扫描/名册/异动绑定 51 逐号组装（2026-12-19）。
// 夹具为 2026-12-18 真实录制值子集（上证3619.74、600000收10.41
// 量49,476,486额516,867,852、涨停池行002045），扫描轮次经
// ScanExecutor 实跑（注入取数，时点为收盘后历史口径，不冒充盘中）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCAN_CLOSURE_IDS, SCAN_POOL35_IDS,
  scanRoundDenominator, runScanClosure }
  from '../public/nova/muse-03-scan-closure.mjs';
import { ScanExecutor }
  from '../public/nova/muse-market-scheduling.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

const HISTORY = {
  tradeDay: '2026-12-18', fetchedAt: '2026-12-19T14:16:00.623Z',
  indices: [{ symbol: 'sh000001', code: '000001', name: '上证指数',
    price: 3619.74, prevClose: 3616.0424, date: '2026-12-18',
    time: '15:43:57' }],
  stocks: [{ symbol: 'sh600000', code: '600000', name: '浦发银行',
    price: 10.41, prevClose: 10.51, volume: 49476486,
    amount: 516867852, date: '2026-12-18', time: '15:34:58' }],
  ztPool: [{ c: '002045', n: '国光电器', p: 13460,
    zdp: 9.967320442199707, amount: 916563536, lbc: 3, fbt: 92500,
    zbc: 0, hybk: '消费电子' }],
  zbPool: [],
  klineCode: '600000',
  dayK: [{ day: '2026-12-18', open: '10.500', high: '10.570',
    low: '10.360', close: '10.410', volume: '49476486' }],
  roster: { '002045': '国光电器' },
};

test('绑定集 51 = B4行情16 + 四池35，唯一且全在326口径', () => {
  assert.equal(SCAN_CLOSURE_IDS.length, 51);
  assert.equal(new Set(SCAN_CLOSURE_IDS).size, 51);
  assert.equal(SCAN_POOL35_IDS.length, 35);
  for (const id of ['FD173', 'FD141', 'FD116', 'FD187', 'FD258'])
    assert.ok(SCAN_CLOSURE_IDS.includes(id), id);
});

test('分母只认真实覆盖：畸形/自报矛盾不供，缺码如实不完整', () => {
  assert.equal(scanRoundDenominator(null).supplied, false);
  assert.equal(scanRoundDenominator(
    { expected: 10, scanned: 11 }).supplied, false);
  assert.equal(scanRoundDenominator(
    { expected: 10, scanned: 9, complete: true }).supplied, false);
  const d = scanRoundDenominator(
    { expected: 4605, scanned: 4605, complete: true,
      rosterScope: 'tencent-aStock-board-not-full-market' });
  assert.deepEqual([d.supplied, d.completeForScope, d.coveragePct],
    [true, true, 100]);
  const p = scanRoundDenominator({ expected: 10, scanned: 9,
    missing: [{ code: '600000' }] });
  assert.deepEqual([p.supplied, p.completeForScope, p.missingCount],
    [true, false, 1]);
});

test('组装闭环：扫描实跑覆盖补FD173分母，入口派发逐号分类', async () => {
  let now = Date.parse('2026-12-18T15:35:00+08:00');
  const exec = new ScanExecutor({
    nowFn: () => now, sleepFn: async ms => { now += ms; },
    fetchBatch: async ({ codes }) => codes.map(code => ({
      code, price: 10.41, quoteAt: now - 1000,
      source: 'sina-free' })),
  });
  const round = await exec.runFullRound(['600000', '002045']);
  assert.equal(round.complete, true);
  const mount = createLiveEntryMount(
    { getSessionRole: () => 'view', getCtx: () => ({}) });
  const r = runScanClosure({ history: HISTORY,
    scanRound: { ...round,
      rosterScope: 'fixture-roster-2-not-full-market' },
    mount });
  assert.equal(r.boundTotal, 51);
  assert.equal(r.denominator.supplied, true);
  assert.equal(r.denominator.totalStocks, 2);
  const fd173 = r.rows.find(x => x.id === 'FD173');
  assert.notEqual(fd173.state, 'missing',
    '分母组装后 FD173 不再因 coverage 缺失 missing');
  assert.ok(r.lastStepReady.includes('FD173'));
  assert.ok(r.lastStepReady.includes('FD138'));
  // 四池35逐号外部阻断，不冒充完成
  const pool = r.rows.filter(x => x.group === 'C5a-pool35');
  assert.equal(pool.length, 35);
  assert.ok(pool.every(x => !x.complete
    && x.external === 'backend-post-edit-session'));
  assert.deepEqual(r.trulyComplete, []);
  assert.equal(r.remaining326, 326);
  assert.equal(r.converted, 0);
  assert.equal(r.success, false);
  assert.ok(r.summary, '正式入口批量派发汇总已跑');
  assert.equal(r.summary.total, 51);
});

test('无扫描轮次：FD173 分母不臆造，差最后一步如实', () => {
  const r = runScanClosure({ history: HISTORY });
  assert.equal(r.denominator.supplied, false);
  assert.ok(!r.lastStepReady.includes('FD173')
    || r.rows.find(x => x.id === 'FD173').state !== 'consumed');
  assert.deepEqual(r.trulyComplete, []);
  assert.equal(r.remaining326, 326);
});

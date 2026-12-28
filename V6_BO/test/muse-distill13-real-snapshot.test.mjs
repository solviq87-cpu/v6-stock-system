// 13号下一波:腾讯 2026-12-18 真实批量行注入筛选漏斗回归。
// 行值为 2026-12-19 周六晚 quoteBatch 实测录制(12-18 收盘快照,
// 含北交所 920002 15:31 时点),非合成演示数据;测试不联网。
// 历史回放口径 nowMs=12-18 盘后,不冒充当前新鲜;当前时点旧价
// 必须 stale 未判定、不跑漏斗。profile 为验证专用机械口径,
// 非正式策略阈值(正式阈值归六形态/十四/36/22池)。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSupplySnapshot, runSupplyScan }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { consensusByFamily, createRunLedgerEntry }
  from '../public/nova/muse-distill13-screening.mjs';
import { createMarketSupply }
  from '../public/nova/muse-source-supply.mjs';

const at = (t) => Date.parse(`2026-12-18T${t}+08:00`);
const ROWS = [
  ['600000', '浦发银行', 10.41, -0.95, 6.7, 0.81, 51687, '16:14:49'],
  ['000001', '平安银行', 11.7, -0.68, 5.22, 1, 169461, '16:15:00'],
  ['600519', 'XD贵州茅', 1516.44, 2.02, 23.07, 1.01, 504443, '16:14:53'],
  ['300750', '宁德时代', 205.3, -0.69, 10.83, 0.91, 697440, '16:14:36'],
  ['601318', '中国平安', 53.69, 0.43, 9.86, 0.87, 239013, '16:14:47'],
  ['002594', '比亚迪', 74.45, -0.19, 21.46, 0.47, 131967, '16:14:54'],
  ['600036', '招商银行', 42.78, 1.28, 7.06, 0.94, 322453, '16:14:44'],
  ['000858', '五 粮 液', 76.15, 0.22, 24.25, 0.57, 117284, '16:14:45'],
  ['688981', '中芯国际', 120.15, 0.75, 120.51, 0.77, 372056, '16:14:56'],
  ['920002', '万达轴承', 44.18, -3.85, 39.8, 0.93, 4542.04, '15:31:30'],
  ['601899', '紫金矿业', 25.04, -0.83, 9.32, 0.82, 301643, '16:14:51'],
  ['002415', '海康威视', 35.75, 0.65, 18.42, 0.69, 102503, '16:14:45'],
].map(([code, name, price, changePct, pe, volumeRatio, amountWan, t]) =>
  ({ code, name, price, changePct, pe, volumeRatio, amountWan,
     date: '2026-12-18', at: at(t), source: 'tencent', kind: 'native' }));

const profile = { id: 'verify-only-20261218', family: 'verify',
  hardFilters: [{ field: 'amountWan', op: '>=', value: 10000 }],
  factors: [
    { field: 'volumeRatio', weight: 1, curve: [[0, 0], [1, 50], [2, 100]] },
    { field: 'changePct', weight: 1, curve: [[-5, 0], [0, 50], [5, 100]] },
  ], topN: 10 };
const HIST_NOW = at('16:16:00');

test('真实行历史回放:漏斗跑通、入选各层 signal:false、计数对账', () => {
  const r = runSupplyScan({ batch: { rows: ROWS, requested: 12 },
    profile, nowMs: HIST_NOW, scenario: 'full-market-10m' });
  assert.equal(r.ok, true);
  assert.equal(r.signal, false);
  assert.equal(r.funnel.signal, false);
  // 北交所行时点 15:31 距回放时点 >10 分钟,如实 stale 不进漏斗
  assert.equal(r.snapshot.freshCount, 11);
  assert.deepEqual(r.snapshot.undetermined.map(u => [u.code, u.state]),
    [['920002', 'stale']]);
  const f = r.funnel.funnel;
  assert.equal(f.universe, 11);
  assert.equal(f.hardPassed + f.hardFailed + f.hardUndecided, f.universe);
  assert.equal(f.ranked + f.scoreUndecided, f.hardPassed);
  assert.equal(r.funnel.selected.length, 10);
  for (const s of r.funnel.selected) {
    assert.equal(s.row.date, '2026-12-18');
    assert.equal(s.row.source, 'tencent');
    assert.ok(Number.isFinite(s.score));
    assert.equal(s.scoring.parts.length, 2);
  }
  const scores = r.funnel.selected.map(s => s.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.ok(consensusByFamily([r.funnel]).every(c => c.signal === false));
  const led = createRunLedgerEntry(r.funnel,
    { runId: 'verify-20261218', confirmedAt: '2026-12-18T16:16:00+08:00' });
  assert.equal(led.signal, false);
  assert.equal(led.picks.length, 10);
});

test('当前时点旧价:全 stale 未判定、不跑漏斗、不冒充新鲜', () => {
  const r = runSupplyScan({ batch: { rows: ROWS, requested: 12 },
    profile, nowMs: Date.parse('2026-12-19T22:40:00+08:00'),
    scenario: 'full-market-10m' });
  assert.equal(r.ok, false);
  assert.equal(r.state, 'undetermined');
  assert.equal(r.signal, false);
  assert.equal(r.funnel, null);
  assert.equal(r.snapshot.freshCount, 0);
});

test('快照版本戳含筛选字段:量比变而价不变版本必变', () => {
  const a = buildSupplySnapshot({ rows: ROWS, requested: 12 },
    { nowMs: HIST_NOW });
  const changed = ROWS.map(r => r.code === '600000'
    ? { ...r, volumeRatio: 9.99 } : r);
  const b = buildSupplySnapshot({ rows: changed, requested: 12 },
    { nowMs: HIST_NOW });
  assert.notEqual(b.version, a.version);
});

test('quoteBatch 保留腾讯原生筛选字段,不再只留 code/price', async () => {
  const f = Array(53).fill('0');
  f[1] = '贵州茅台'; f[2] = '600519'; f[3] = '1516.44'; f[4] = '1500';
  f[5] = '1501'; f[6] = '10000'; f[30] = '20261218161453';
  f[31] = '30.02'; f[32] = '2.02'; f[33] = '1520'; f[34] = '1490';
  f[37] = '504443'; f[38] = '0.27'; f[39] = '23.07'; f[46] = '7.92';
  f[49] = '1.01';
  const text = `v_sh600519="${f.join('~')}";`;
  const s = createMarketSupply({ now: () => HIST_NOW,
    sleep: async () => {},
    fetchImpl: async () => ({ ok: true, status: 200,
      headers: { get: () => null }, text: async () => text,
      arrayBuffer: async () => new TextEncoder().encode(text).buffer }) });
  const r = await s.quoteBatch(['sh600519'],
    { crosscheck: false, targetDay: '2026-12-18' });
  assert.equal(r.received, 1);
  const row = r.rows[0];
  assert.equal(row.pe, 23.07);
  assert.equal(row.pb, 7.92);
  assert.equal(row.volumeRatio, 1.01);
  assert.equal(row.changePct, 2.02);
  assert.equal(row.amountWan, 504443);
  assert.equal(row.date, '2026-12-18');
});

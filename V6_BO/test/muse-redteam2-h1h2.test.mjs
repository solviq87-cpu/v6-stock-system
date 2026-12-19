// 红队增量审查2 H1/H2 回归:原反例复跑(docs/validation/
// fayo-390-redteam2-20261219.md §2/§5)。
// H1 K线行级串股洗白;H2 十四异股仍整表展示计 14/14。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aggregateKline } from '../public/nova/muse-wiring-stock.mjs';
import { klineFieldView, fourteenEvidenceView }
  from '../public/nova/muse-wiring-module04.mjs';
import { deriveCoreInputs } from '../public/nova/muse-core-chain.mjs';
import { runMarketPoolStockFlow }
  from '../public/nova/muse-flow-market-pool-stock.mjs';

const row = (date, code) => ({ date, code, open: 10, high: 11, low: 9,
  close: 10, volume: 100, amount: 100000 });

test('H1 原反例:顶层600000、行内25行全000001,整包identity_mismatch不留存', () => {
  const rows = Array.from({ length: 25 }, (_, i) =>
    row(`2026-11-${String(i + 1).padStart(2, '0')}`, '000001'));
  const payload = { code: '600000', rows, hasMore: false,
    dataQuality: { amountMethod: 'reported', learningEligible: true } };
  const kv = klineFieldView(payload, { code: '600000' });
  assert.equal(kv.state, 'identity_mismatch');
  assert.deepEqual(kv.rows, []);
  const agg = aggregateKline(rows, 'day', { code: '600000' });
  assert.equal(agg.state, 'identity_mismatch');
  assert.equal(agg.identityMismatch, true);
  assert.deepEqual(agg.rows, []);
  assert.equal(agg.skipped, 25);
  assert.deepEqual(agg.mismatchedCodes, ['000001']);
  // 下游:候选页据此 lastKlineRows=[]/lastKlineCode=null,
  // 核心链 bars 与流程 patterns 均未判定,不洗白成目标股证据。
  const d = deriveCoreInputs({ code: '600000', klineRows: agg.rows,
    klineCode: null });
  assert.ok(!d.wired.some((w) => w.startsWith('bars:')));
  assert.ok(d.skipped.includes('bars:code-mismatch-or-unqueried'));
  const r = runMarketPoolStockFlow({ code: '600000', day: '2026-12-19',
    klineRows: agg.rows, klineCode: null });
  const patterns = r.steps.find((s) => s.step === 'patterns');
  assert.equal(patterns.state, 'undecided');
});

test('H1 混排[异,本,本]整包拒绝不挑行;symbol异股同样拒绝', () => {
  const mixed = aggregateKline([row('2026-12-17', '000001'),
    row('2026-12-18', '600000'), row('2026-12-19', '600000')],
    'day', { code: '600000' });
  assert.equal(mixed.state, 'identity_mismatch');
  assert.deepEqual(mixed.rows, []);
  assert.equal(aggregateKline(
    [{ ...row('2026-12-18', '600000'), symbol: '000001' }],
    'day', { code: '600000' }).state, 'identity_mismatch');
  assert.equal(klineFieldView({ code: '600000', hasMore: false,
    rows: [row('2026-12-18', '600000'), row('2026-12-19', '000001')] },
    { code: '600000' }).state, 'identity_mismatch');
});

test('H1 本股行/无代码行不误杀;无期望代码旧口径不变', () => {
  assert.equal(aggregateKline([row('2026-12-18', '600000')],
    'day', { code: '600000' }).rows.length, 1);
  const noCode = { date: '2026-12-18', open: 10, high: 11, low: 9,
    close: 10, volume: 100, amount: 100000 };
  assert.equal(aggregateKline([noCode], 'day',
    { code: '600000' }).rows.length, 1);
  assert.equal(klineFieldView({ code: '600000', rows: [noCode],
    hasMore: false, dataQuality: { amountMethod: 'reported',
      learningEligible: true } }, { code: '600000' }).state, 'ready');
  // 未传期望:batch78 混股跳过口径保持
  const legacy = aggregateKline([row('2026-08-03', '600000'),
    row('2026-08-04', '000001')], 'week');
  assert.equal(legacy.skipped, 1);
  assert.equal(legacy.rows.length, 1);
});

const fourteenItems = () => Array.from({ length: 14 }, (_, i) => ({
  i: i + 1, name: `c${i + 1}`, val: 2, threshold: 1, op: '>=',
  unknown: false }));

test('H2 原反例:fourteenReview.code异股,不展示判定行不计可判', () => {
  const ana = { code: '600000', fourteenReview: { code: '000001',
    status: 'available', tradeDate: '2026-12-19',
    items: fourteenItems() } };
  const f = fourteenEvidenceView(ana, { code: '600000' });
  assert.equal(f.state, 'identity_mismatch');
  assert.deepEqual(f.rows, []);
  assert.equal(f.judged, 0);
  assert.equal(f.total, 0);
});

test('H2 本股十四 ready 照常展示 14/14;partial 保留行', () => {
  const ok = fourteenEvidenceView({ code: '600000',
    fourteenReview: { code: '600000', status: 'available',
      tradeDate: '2026-12-19', items: fourteenItems() } },
    { code: '600000' });
  assert.equal(ok.state, 'ready');
  assert.equal(ok.judged, 14);
  assert.equal(ok.total, 14);
  assert.equal(ok.rows.length, 14);
  const partial = fourteenEvidenceView({ code: '600000',
    fourteenReview: { code: '600000', status: 'available',
      tradeDate: '2026-12-19',
      items: fourteenItems().slice(0, 3) } }, { code: '600000' });
  assert.equal(partial.state, 'partial');
  assert.equal(partial.rows.length, 3);
});

test('H2 残留绕过:顶层异/review.symbol异/条目行级异/无期望不一致均不展示不计可判', () => {
  const mk = (top, review) => ({ ...top, fourteenReview:
    { status: 'available', tradeDate: '2026-12-19',
      items: fourteenItems(), ...review } });
  const cases = [
    // 顶层异股、review 本股(fourteenView 此前只认 review.code)
    [mk({ code: '000001' }, { code: '600000' }), { code: '600000' }],
    [mk({ symbol: '000001' }, { code: '600000' }), { code: '600000' }],
    // review 只有 symbol 且异股
    [mk({ code: '600000' }, { symbol: '000001' }), { code: '600000' }],
    // 条目行级异股(与 H1 行级同口径)
    [mk({ code: '600000' }, { code: '600000',
      items: fourteenItems().map((x) => ({ ...x, code: '000001' })) }),
      { code: '600000' }],
    [mk({ code: '600000' }, { code: '600000',
      items: fourteenItems().map((x) => ({ ...x,
        evidence: { symbol: '000001' } })) }), { code: '600000' }],
    // 无期望代码时顶层与 review 互不一致
    [mk({ code: '600000' }, { code: '000001' }), {}],
    // 期望以 symbol 传、review 异股
    [mk({ code: '600000' }, { code: '000001' }), { symbol: '600000' }],
  ];
  for (const [ana, expect] of cases) {
    const f = fourteenEvidenceView(ana, expect);
    assert.equal(f.state, 'identity_mismatch');
    assert.deepEqual(f.rows, []);
    assert.equal(f.judged, 0);
    assert.equal(f.total, 0);
  }
  // 本股 symbol 口径不误杀;全缺失维持 partial 原口径
  assert.equal(fourteenEvidenceView(
    mk({ symbol: '600000' }, { symbol: '600000' }),
    { symbol: '600000' }).state, 'ready');
  assert.equal(fourteenEvidenceView(mk({}, {}), {}).state, 'ready');
});

test('H1 残留绕过:顶层 symbol 异股、expect.symbol 口径整包拒绝', () => {
  const okRow = row('2026-12-18', '600000');
  const meta = { hasMore: false, dataQuality:
    { amountMethod: 'reported', learningEligible: true } };
  assert.equal(klineFieldView({ code: '600000', symbol: '000001',
    rows: [okRow], ...meta }, { code: '600000' }).state,
    'identity_mismatch');
  assert.equal(klineFieldView({ code: '600000', symbol: '000001',
    rows: [okRow], ...meta }, {}).state, 'identity_mismatch');
  assert.equal(klineFieldView({ symbol: '600000', rows: [okRow],
    ...meta }, { symbol: '600000' }).state, 'ready');
  assert.equal(aggregateKline([row('2026-12-18', '000001')], 'day',
    { symbol: '600000' }).state, 'identity_mismatch');
  assert.deepEqual(aggregateKline([row('2026-12-18', '000001')], 'day',
    { symbol: '600000' }).rows, []);
});

test('H1/H2 候选页接线:聚合传期望代码、十四非可判不渲染不计可判', () => {
  const cand = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.match(cand,
    /aggregateKline\(kRes\.d\.rows \|\| \[\], period, \{ code \}\)/);
  assert.match(cand, /agg\.identityMismatch/);
  assert.match(cand,
    /fourteen\.state !== 'ready' && fourteen\.state !== 'partial'/);
  assert.match(cand, /不计可判/);
});

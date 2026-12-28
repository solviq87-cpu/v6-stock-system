// P2-A45：日期契约 FD173/161/126、可信 tradeDay、coverage/count
// 裁决（离线合成回包，非真实回包验收，不计签收）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeComplex52 } from '../public/nova/muse-p2a-complex52.mjs';
import { p2aTradeDay, p2aTradeDayIssue, p2aCountIssue,
  p2aCoverageIssue, consumeCandidateP2A }
  from '../public/nova/muse-p2a-card-candidate.mjs';
import { consumeRoute } from '../public/nova/muse-p2a-fdget158.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const CTX = { now: NOW, tradeDay: '2026-12-19',
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const byId = (p, ctx = CTX) =>
  new Map(consumeComplex52(p, ctx).rows.map(r => [r.id, r]));
const matches = (over = {}) => ({ '/api/v6/matches': {
  snapshotId: 's1', totalScanned: 5582, totalStocks: 5582,
  totalSignals: 1, hasMore: false, nextCursor: null,
  completeForScope: true, liveCertified: false,
  items: [{ code: '600000', name: '浦发银行',
    hit: [{ id: 'h1', text: 'x' }] }], ...over } });

test('可信 tradeDay：合法近窗可信，畸形/未来/过旧不可信', () => {
  assert.equal(p2aTradeDay(CTX), '2026-12-19');
  assert.equal(p2aTradeDay({ now: NOW, tradeDay: '20261218' }),
    '2026-12-18'); // 上一交易日（周末/长假锚点）
  assert.equal(p2aTradeDay({ now: NOW, tradeDay: '2026-12-08' }),
    '2026-12-08'); // 11 天边界
  for (const [day, issue] of [['2026-12-07', 'too-old'],
    ['2020-01-01', 'too-old'], ['2026-12-20', 'future'],
    ['2999-01-01', 'future'], ['2026-02-30', 'malformed'],
    ['garbage', 'malformed'], [null, 'missing']]) {
    assert.equal(p2aTradeDay({ now: NOW, tradeDay: day }), null, day);
    assert.equal(p2aTradeDayIssue({ now: NOW, tradeDay: day }), issue, day);
  }
  // 畸形 tradeDay 不回落 ctx.day 自证
  assert.equal(p2aTradeDay({ now: NOW, tradeDay: 'garbage',
    day: '2026-12-19' }), null);
});

test('FD173 日期契约：无日期 dated=false 不自证，自带畸形/旧/未来裁决', () => {
  const ok = byId(matches()).get('FD173');
  assert.equal(ok.state, 'consumed');
  assert.equal(ok.evidence.dated, false);
  assert.equal(ok.evidence.tradeDay, '2026-12-19');
  assert.equal(ok.evidence.coverage.coveragePct, 100);
  assert.match(ok.issues.join(' '), /dated=false/);
  const dated = byId(matches({ tradeDate: '2026-12-19' })).get('FD173');
  assert.equal(dated.state, 'consumed');
  assert.equal(dated.evidence.dated, true);
  for (const [over, state] of [
    [{ tradeDate: '2026-99-99' }, 'invalid'],
    [{ tradeDate: '2026-12-18' }, 'stale'],
    [{ tradeDate: '2026-12-20' }, 'invalid'],
    [{ generatedAt: 'garbage' }, 'invalid'],
    [{ snapshotDay: 'garbage' }, 'invalid'],
  ]) assert.equal(byId(matches(over)).get('FD173').state, state,
    JSON.stringify(over));
  const rowBad = matches();
  rowBad['/api/v6/matches'].items[0].tradeDay = '2026-13-01';
  assert.equal(byId(rowBad).get('FD173').state, 'invalid');
  const rowOld = matches();
  rowOld['/api/v6/matches'].items[0].at = NOW - 86400000;
  assert.equal(byId(rowOld).get('FD173').state, 'stale');
  // 无可信 tradeDay：undated 字段不 consumed（fail-closed）
  for (const ctx of [{ now: NOW }, { now: NOW, tradeDay: '2020-01-01' },
    { now: NOW, tradeDay: '2999-01-01' }])
    assert.equal(byId(matches(), ctx).get('FD173').state,
      'undetermined', JSON.stringify(ctx));
});

test('FD173 coverage/count 裁决：缺失未判定、矛盾 invalid、分页自洽', () => {
  for (const over of [{ totalScanned: undefined, totalStocks: undefined,
      completeForScope: undefined },
    { completeForScope: false },
    { completeForScope: undefined, totalScanned: 10 },
    { totalSignals: undefined }])
    assert.equal(byId(matches(over)).get('FD173').state,
      'undetermined', JSON.stringify(over));
  for (const over of [
    { totalScanned: 10 }, // complete=true 但 scanned<stocks
    { totalScanned: 0 }, // signals>scanned
    { totalScanned: 6000 }, // scanned>stocks
    { liveCertified: true },
    { totalSignals: 1, hasMore: true, nextCursor: 'c' }, // 等行数却 hasMore
    { totalSignals: 5, hasMore: false, nextCursor: 'c' }, // 分页矛盾
    { totalSignals: 5, hasMore: true, nextCursor: null },
    { totalSignals: 5, hasMore: 'yes' },
    { totalSignals: 5 }, // 大于行数无分页证据
  ]) assert.equal(byId(matches(over)).get('FD173').state, 'invalid',
    JSON.stringify(over));
  // 分页自洽 + coverage 齐备才 consumed
  assert.equal(byId(matches({ totalSignals: 5, hasMore: true,
    nextCursor: 'c' })).get('FD173').state, 'consumed');
  // 零行 coverage 矛盾 invalid、缺 coverage 仍 ok-empty（gate 不开）
  assert.equal(byId(matches({ items: [], totalSignals: 0,
    totalScanned: 10 })).get('FD173').state, 'invalid');
  assert.equal(byId({ '/api/v6/matches': { items: [], totalSignals: 0 } })
    .get('FD173').state, 'ok-empty');
  // 共享裁决函数与 fdget158 中等字段同口径
  assert.equal(p2aCoverageIssue({ totalScanned: 1, totalStocks: 2,
    totalSignals: 1, completeForScope: true }, 1).state, 'invalid');
  assert.match(p2aCountIssue(1, 1, { hasMore: true, nextCursor: 'c' }),
    /hasMore/);
  const route = consumeRoute({ snapshotId: 's', totalScanned: 10,
    totalStocks: 5582, totalSignals: 1, hasMore: false, nextCursor: null,
    items: [{}], completeForScope: true, liveCertified: false },
    '/api/v6/matches', CTX);
  assert.equal(route.find(r => r.id === 'FD176').state, 'invalid');
  // 候选 meta gate：coverage 未齐不开；不可信 tradeDay 不开
  const pool = { items: [{ code: '600000', name: '浦发银行', price: 10 }],
    count: 1, boardFallback: false, marketFrozen: false,
    freezeUnavailable: false, snapshotRetained: false, snapshotDay: null };
  const all = { '/api/shortline': { candidates: [{ code: '600000',
      name: '浦发银行', score: 1 }], generatedAt: NOW, timing: {},
      cycle: {}, marketFrozen: false, freezeUnavailable: false,
      snapshotRetained: false, snapshotDay: null },
    ...matches(), '/api/quant-picks': pool,
    '/api/auction-resonance': pool, '/api/intraday-strong': pool,
    '/api/wash-trend': { ...pool, note: 'x' },
    '/api/preseal': { day: '20261219', sealedN: 1, preN: 1, preRate: 100,
      items: [{ code: '600000', via: 'x', result: 'y' }],
      marketFrozen: false, freezeUnavailable: false,
      snapshotRetained: false, snapshotDay: null },
    '/api/fast-stock-moves/watch': { limit: 20,
      items: [{ code: '600000', name: '浦发银行' }] } };
  assert.equal(consumeCandidateP2A(all, CTX).gate.metaUsable, true);
  const covBad = { ...all, ...matches({ completeForScope: false }) };
  const g1 = consumeCandidateP2A(covBad, CTX).gate;
  assert.equal(g1.metaUsable, false);
  assert.ok(g1.reasons.some(r => r.includes('coverage')));
  const g2 = consumeCandidateP2A(all,
    { ...CTX, tradeDay: '2020-01-01' }).gate;
  assert.equal(g2.metaUsable, false);
  assert.ok(g2.reasons.some(r => r.includes('tradeDay 不可信')));
});

test('FD161 日期契约与 count/limit 裁决', () => {
  const watch = (over = {}, item = {}) => ({
    '/api/fast-stock-moves/watch': { limit: 20, items: [
      { code: '600000', name: '浦发银行',
        condition: { price: 10.5 }, ...item }], ...over } });
  const ok = byId(watch()).get('FD161');
  assert.equal(ok.state, 'consumed');
  assert.equal(ok.evidence.dated, false);
  assert.equal(byId(watch({}, { condition: { price: 10,
    tradeDay: '2026-12-19' } })).get('FD161').evidence.dated, true);
  for (const [p, state] of [
    [watch({}, { condition: { price: 10, tradeDay: '2020-01-01' } }),
      'stale'],
    [watch({}, { condition: { price: 10, tradeDay: 'bad' } }), 'invalid'],
    [watch({}, { tradeDay: '2026-12-20' }), 'invalid'],
    [watch({ limit: 0 }), 'invalid'],
    [watch({ limit: 1, items: [{ code: '600000', name: '浦发银行' },
      { code: '000001', name: '平安银行' }] }), 'invalid'],
    [watch({ count: 99 }), 'invalid'],
    [watch({ count: 1, hasMore: true, nextCursor: 'c' }), 'invalid'],
  ]) assert.equal(byId(p).get('FD161').state, state);
  // condition 设置时刻旧不误杀（createdAt 只判畸形/未来）
  assert.equal(byId(watch({}, { condition: { price: 10,
    createdAt: NOW - 30 * 86400000 } })).get('FD161').state, 'consumed');
  assert.equal(byId(watch(), { now: NOW }).get('FD161').state,
    'undetermined');
});

test('FD126 日期契约与 focus count 裁决', () => {
  const recv = (over = {}) => ({ '/api/opportunity-radar/receiver': {
    result: { receiver: { status: 'available', revision: 1,
      focus: ['600000'], ...over } } } });
  const ok = byId(recv()).get('FD126');
  assert.equal(ok.state, 'consumed');
  assert.equal(ok.evidence.dated, false);
  assert.equal(ok.evidence.rowCount, 1);
  assert.equal(byId(recv({ tradeDay: '2026-12-19' })).get('FD126')
    .evidence.dated, true);
  for (const [p, state] of [
    [recv({ tradeDay: '2020-01-01' }), 'stale'],
    [recv({ tradeDay: '2026-02-30' }), 'invalid'],
    [recv({ at: NOW + 3600000 }), 'invalid'],
    [recv({ focusCount: 5 }), 'invalid'],
    [recv({ count: 0 }), 'invalid'],
  ]) assert.equal(byId(p).get('FD126').state, state);
  assert.equal(byId(recv({ focusCount: 1 })).get('FD126').state,
    'consumed');
  assert.equal(byId(recv(), { now: NOW, tradeDay: '2999-01-01' })
    .get('FD126').state, 'undetermined');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewSession, safeDisplay, classifyRequestError } from '../public/nova/muse-wiring-batch12.mjs';
import { strategyStatsView, strategyDashboardView, competitionView, ruleEvidenceView, fourteenEvidenceView, klineFieldView, routeErrorView } from '../public/nova/muse-wiring-module04.mjs';

test('C06/C29/EV07/ACT13 会话代次：A慢B快旧响应失效', () => {
  const s = createPreviewSession();
  const genA = s.begin({ code: '600000', date: '2026-12-18' });
  const genB = s.begin({ code: '000586', date: '2026-12-18' });
  assert.equal(s.isCurrent(genA, { code: '600000', date: '2026-12-18' }), false);
  assert.equal(s.isCurrent(genB, { code: '000586', date: '2026-12-18' }), true);
  assert.equal(s.isCurrent(genB, { code: '600000', date: '2026-12-18' }), false);
});

test('切日/退出 invalidate 后旧代次不落屏；角色绑定后角色变化失效', () => {
  const s = createPreviewSession();
  const g = s.begin({ code: '300470', date: '2026-12-18' });
  assert.equal(s.bindRole(g, 'edit'), true);
  assert.equal(s.isCurrent(g, { code: '300470', date: '2026-12-18', role: 'edit' }), true);
  assert.equal(s.isCurrent(g, { code: '300470', date: '2026-12-18', role: 'view' }), false);
  assert.equal(s.isCurrent(g, { code: '300470', date: '2026-12-17', role: 'edit' }), false);
  s.invalidate('logout');
  assert.equal(s.isCurrent(g, { code: '300470', date: '2026-12-18', role: 'edit' }), false);
  assert.equal(s.current(), null);
  const g2 = s.begin({ code: '300470', date: '2026-12-18' }); // 失败恢复：新查询可用
  assert.equal(s.isCurrent(g2, { code: '300470', date: '2026-12-18' }), true);
});

test('safeDisplay 不显 undefined/[object Object]/仅条数', () => {
  assert.equal(safeDisplay(undefined), '—');
  assert.equal(safeDisplay(null), '—');
  assert.equal(safeDisplay({ a: 1, b: null, c: { d: 2 } }), 'a=1');
  assert.match(safeDisplay([{ code: '600000', price: 10 }]), /code=600000/);
  assert.equal(safeDisplay([]), '0 行（真实空）');
  assert.equal(safeDisplay(0), '0');
});

test('classifyRequestError 身份/网络/服务分开', () => {
  assert.equal(classifyRequestError({ status: 401, message: 'x' }).kind, 'identity');
  assert.equal(classifyRequestError(new TypeError('fetch failed')).kind, 'network');
  assert.equal(classifyRequestError({ status: 503, message: 'x' }).retryable, true);
});

test('FN011/C20 未校准分值不称胜率，样本量展示', () => {
  const v = strategyStatsView({ ok: true, day: '2026-12-18', version: 'v1',
    items: { rule14: { name: '十四条件', count: 3, sampleSize: 20, score: 80, winRate: 0.8 } } }, { role: 'view' });
  assert.equal(v.rows[0].winRate, null);
  assert.match(v.rows[0].scoreLabel, /非胜率/);
  assert.equal(v.rows[0].sampleSize, 20);
  assert.equal(strategyStatsView({ ok: false, error: 'no' }).state, 'error');
  assert.equal(strategyStatsView({}).state, 'missing');
});

test('FN018/RT101 无 strategyCounts 不猜；RT052 错误无副作用', () => {
  const d = strategyDashboardView({ ok: true, marketScore: 55, candidates: [1, 2], day: '2026-12-18' });
  assert.equal(d.candidateCount, 2);
  assert.equal(d.strategyCounts, null);
  assert.match(d.note, /不猜测/);
  const e = routeErrorView({ status: 403, message: 'denied' }, '/api/reference-strategy-stats');
  assert.equal(e.kind, 'identity'); assert.equal(e.sideEffect, false); assert.equal(e.rows, null);
});

test('C20 同日/同版本才合并，冲突停合并', () => {
  const stats = strategyStatsView({ day: '2026-12-18', version: 'v1', items: { gpt: { count: 1, sampleSize: 5, score: 1 } } }, { role: 'view' });
  const dash = strategyDashboardView({ day: '2026-12-17', version: 'v1', strategyCounts: { gpt: 9 } });
  assert.equal(competitionView(stats, dash).state, 'conflict');
  const dash2 = strategyDashboardView({ day: '2026-12-18', version: 'v1', strategyCounts: { gpt: 9 } });
  assert.equal(competitionView(stats, dash2).rows[0].count, 9);
});

test('EV03 research_candidate 与 not_matched/证据不足分列，未运行与零命中分列', () => {
  const mk = status => ({ id: status, name: status, status, invalidation: '跌破失效',
    checks: [{ field: 'turnoverPct', value: 5, threshold: 3, unit: 'percent', pass: status === 'research_candidate',
      evidence: { source: 'tencent', observedAt: 123 } }] });
  const v = ruleEvidenceView({ catalog: { strategies: [{ id: 'a' }] },
    result: { code: '300470', tradeDate: '2026-12-18',
      evaluations: [mk('research_candidate'), mk('not_matched'), mk('insufficient_data')] } },
    { code: '300470', date: '2026-12-18' });
  assert.deepEqual([v.counts.researchCandidate, v.counts.notMatched, v.counts.insufficient], [1, 1, 1]);
  assert.equal(v.rows[0].checks[0].observed, 5);
  assert.equal(v.rows[0].checks[0].source, 'tencent');
  assert.equal(ruleEvidenceView({ catalog: { strategies: [{ id: 'a' }] }, result: { code: '300470', evaluations: [] } }, { code: '300470' }).state, 'not_run');
  assert.equal(ruleEvidenceView({ result: { code: '300470', evaluations: [mk('not_matched')] } }, { code: '300470' }).state, 'zero_hit');
  assert.equal(ruleEvidenceView({ result: { code: '600000', evaluations: [mk('not_matched')] } }, { code: '300470' }).state, 'identity_mismatch');
});

test('EV02 十四条件逐项证据字段透传', () => {
  const v = fourteenEvidenceView({ fourteenReview: { status: 'available', tradeDate: '2026-12-18',
    items: [{ i: 1, name: 'a', val: 2, ok: true, threshold: 1, op: '>=', unit: '%', source: 'tencent', at: 't', invalidation: 'x' }] } });
  assert.equal(v.rows[0].observed, 2);
  assert.equal(v.rows[0].threshold, 1);
  assert.equal(v.rows[0].invalidation, 'x');
});

test('模块05 FD K线字段：缺失 null、估算标注、身份不一致', () => {
  const v = klineFieldView({ code: '600000', rows: [{ date: '2026-12-18', volume: 100, amount: null }],
    hasMore: true, nextEnd: '2026-12-01', dataQuality: { learningEligible: false, amountMethod: 'close-times-volume-estimate' } },
    { code: '600000' });
  assert.equal(v.rows[0].amount, null);
  assert.equal(v.hasMore, true); assert.equal(v.learningEligible, false);
  assert.match(v.amountLabel, /估算/);
  assert.equal(klineFieldView({ code: '000586', rows: [] }, { code: '600000' }).state, 'identity_mismatch');
  assert.equal(klineFieldView({}, {}).rows, null);
});

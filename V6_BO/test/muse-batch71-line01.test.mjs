// batch71 线1：classify10 原反例复跑（旧 dispatchBinding 假通过 -> 新严格校验拒绝）
// + 合法样本仍 partial（不冒充 executed/签收）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchBinding } from '../public/nova/muse-wiring-runtime.mjs';
import { auditClassify10, CLASSIFY10_IDS } from '../public/nova/muse-batch71-line01-classify.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const base = { denominator: 200, numerator: 180, source: 'tencent-roster',
  firstKnownAt: NOW - 86400000, decisionAt: NOW - 3600000 };
const audit = (id, p) => auditClassify10(id, structuredClone(p), { now: NOW });

test('classify10 编号齐全且永不 executed/ok', () => {
  assert.deepEqual([...CLASSIFY10_IDS],
    ['04.a', '04.b', 'FN110', 'MD11', 'MD17', 'MD18', 'MD27', 'SYS03', 'SYS04', 'SYS13']);
  assert.equal(auditClassify10('MD26', {}).state, 'unbound');
});

test('04.a 分子>名册/未来交易日/子集分母：旧 partial -> 新 rejected；合法 partial', () => {
  const bad1 = { sample: { ...base, tradeDay: '2026-12-18', rosterCount: 10 } };
  assert.equal(dispatchBinding('04.a', structuredClone(bad1)).state, 'partial');
  assert.equal(audit('04.a', bad1).state, 'rejected');
  assert.equal(audit('04.a', { sample: { ...base, tradeDay: '2099-01-01', rosterCount: 200 } }).state, 'rejected');
  const ok = audit('04.a', { sample: { ...base, denominator: 5582, numerator: 5500,
    tradeDay: '2026-12-18', rosterCount: 5582 } });
  assert.equal(ok.state, 'partial'); assert.equal(ok.ok, false);
});

test('04.b 空/未知/重复 categories：旧 partial -> 新 rejected；五类齐 partial', () => {
  for (const categories of [[], 'x', ['foo', 'foo'], ['new', 'delisted']]) {
    const p = { sample: { ...base, categories } };
    assert.equal(dispatchBinding('04.b', structuredClone(p)).state, 'partial', JSON.stringify(categories));
    // 非数组记 missing、数组内容不合规记 rejected，均不通过
    assert.equal(audit('04.b', p).state, categories === 'x' ? 'missing' : 'rejected',
      JSON.stringify(categories));
  }
  const ok = audit('04.b', { sample: { ...base,
    categories: ['regular', '新股', '退市股', '停牌股', 'ST'] } });
  assert.equal(ok.state, 'partial');
});

test('FN110 未来区间/无关 readback：旧 partial/executed -> 新 rejected；回读区间 partial', () => {
  const future = { action: 'historyRefresh', role: 'edit', from: '2099-01-01', to: '2099-12-31' };
  assert.equal(dispatchBinding('FN110', structuredClone(future)).state, 'partial');
  assert.equal(audit('FN110', future).state, 'rejected');
  const fakeRb = { action: 'historyRefresh', role: 'edit', from: '2026-01-01', to: '2026-01-01',
    code: '600000', readback: { code: '600000' } };
  assert.equal(dispatchBinding('FN110', structuredClone(fakeRb)).state, 'executed');
  assert.equal(audit('FN110', fakeRb).state, 'rejected');
  const ok = audit('FN110', { action: 'historyRefresh', role: 'edit', method: 'POST',
    route: '/api/research/history-refresh', from: '2026-01-01', to: '2026-12-18',
    readback: { from: '2026-01-01', to: '2026-12-18', refreshedCount: 5582 } });
  assert.equal(ok.state, 'partial'); assert.equal(ok.computed.readbackVerified, true);
});

test('MD11 异价/缺时点/字符串时点：旧 executed -> 新 rejected；同价多消费者 partial', () => {
  const snap = (over) => ({ code: '600000', day: '2026-12-18', quoteAt: NOW - 1000,
    price: 10, consumer: 'board', ...over });
  const badPrice = { snapshots: [snap({}), snap({ price: 99, consumer: 'card' })] };
  assert.equal(dispatchBinding('MD11', structuredClone(badPrice)).state, 'executed');
  assert.equal(audit('MD11', badPrice).state, 'rejected');
  assert.equal(audit('MD11', { snapshots: [
    { code: '600000', day: '2026-12-18', consumer: 'a' },
    { code: '600000', day: '2026-12-18', consumer: 'b' }] }).state, 'rejected');
  assert.equal(audit('MD11', { snapshots: [snap({ quoteAt: String(NOW) }), snap({ consumer: 'card' })] }).state, 'rejected');
  // 日期两种格式同日归一后可共享（旧口径误拒）
  const ok = audit('MD11', { snapshots: [snap({}), snap({ day: '20261218', consumer: 'card' })] });
  assert.equal(ok.state, 'partial');
});

test('MD17 非URL/javascript/未来核查：旧 executed -> 新 rejected/missing；合法 partial', () => {
  const src = (over) => ({ sources: [{ id: 'x', docUrl: 'https://example.com/doc',
    license: 'explicit', cost: 'free', sampleSize: 10, checkedAt: '2026-12-18', ...over }] });
  assert.equal(dispatchBinding('MD17', src({ docUrl: 'not-a-url' })).state, 'executed');
  assert.equal(audit('MD17', src({ docUrl: 'not-a-url' })).state, 'rejected');
  assert.equal(audit('MD17', src({ docUrl: 'javascript:alert(1)' })).state, 'rejected');
  assert.equal(audit('MD17', src({ checkedAt: '2099-01-01' })).state, 'rejected');
  assert.equal(audit('MD17', src({ checkedAt: undefined })).state, 'missing');
  assert.equal(audit('MD17', src({})).state, 'partial');
});

test('MD18 重复日/非交易日bar/声称率不符：旧 executed -> 新 rejected；缺口如实 partial', () => {
  const dup = { tradingDays: ['2026-12-18', '2026-12-18'], barDays: [] };
  assert.equal(dispatchBinding('MD18', structuredClone(dup)).state, 'executed');
  assert.equal(audit('MD18', dup).state, 'rejected');
  assert.equal(audit('MD18', { tradingDays: ['2026-12-18'],
    barDays: ['2026-12-18', '2026-12-19'] }).state, 'rejected');
  assert.equal(audit('MD18', { tradingDays: ['2026-12-18'], barDays: [],
    claimedContinuityPct: 100 }).state, 'rejected');
  const gap = audit('MD18', { tradingDays: ['2026-12-17', '2026-12-18'], barDays: ['2026-12-17'] });
  assert.equal(gap.state, 'partial'); assert.deepEqual(gap.computed.gaps, ['2026-12-18']);
});

test('MD27 自环/环路/重名/非字符串字段：旧 executed -> 新 rejected；合法 partial', () => {
  const ind = (id, deps, over = {}) => ({ id, deps, interface: 'x', calc: 'y', impact: 'z', ...over });
  for (const indicators of [
    [ind('a', ['a'])],
    [ind('a', ['b']), ind('b', ['a'])],
    [ind('a', []), ind('a', [])],
    [ind('a', ['ext:'], { interface: 1, calc: {}, impact: true })],
  ]) {
    assert.equal(dispatchBinding('MD27', { indicators: structuredClone(indicators) }).state, 'executed');
    assert.equal(audit('MD27', { indicators }).state, 'rejected');
  }
  assert.equal(audit('MD27', { indicators: [ind('ma5', ['ext:bars']), ind('signal', ['ma5'])] }).state, 'partial');
});

test('SYS03 非法市场/缺归属/空白名：旧 executed -> 新 rejected；合法 partial', () => {
  const sec = (over) => ({ securities: [{ code: '600000', name: '浦发银行', market: 'SH',
    board: '主板', industry: '银行', validFrom: '2020-01-01', ...over }] });
  assert.equal(dispatchBinding('SYS03', sec({ market: 'XX' })).state, 'executed');
  assert.equal(audit('SYS03', sec({ market: 'XX' })).state, 'rejected');
  assert.equal(audit('SYS03', { securities: [{ code: '600000', name: 'A', market: 'SH' }] }).state, 'rejected');
  assert.equal(audit('SYS03', sec({ name: '  ' })).state, 'rejected');
  assert.equal(audit('SYS03', sec({})).state, 'partial');
});

test('SYS04 全过期/同股重叠/退市无日期：旧 executed -> 新 rejected；合法 partial', () => {
  const expired = { day: '2026-12-18', roster: [
    { code: '600000', validFrom: '2020-01-01', validTo: '2020-12-31', status: 'listed' }] };
  assert.equal(dispatchBinding('SYS04', structuredClone(expired)).state, 'executed');
  assert.equal(audit('SYS04', expired).state, 'rejected');
  assert.equal(audit('SYS04', { day: '2026-12-18', roster: [
    { code: '600000', validFrom: '2020-01-01', status: 'listed' },
    { code: '600000', validFrom: '2021-01-01', status: 'ST' }] }).state, 'rejected');
  assert.equal(audit('SYS04', { day: '2026-12-18', roster: [
    { code: '600000', validFrom: '2020-01-01', status: 'listed' },
    { code: '000001', validFrom: '2020-01-01', status: 'delisted' }] }).state, 'rejected');
  const ok = audit('SYS04', { day: '20261218', roster: [
    { code: '600000', validFrom: '2020-01-01', status: 'listed' },
    { code: '000001', validFrom: '2020-01-01', validTo: '2026-12-18', status: 'delisted' }] });
  assert.equal(ok.state, 'partial');
  assert.equal(ok.computed.activeOnDay, 1); assert.equal(ok.computed.delistedOnDay, 1);
});

test('SYS13 空原因/无来源时点代码：旧 executed -> 新 rejected；合法 partial 报缺类', () => {
  const anom = (over) => ({ anomalies: [{ kind: 'quote', isolated: true, reason: '价格跳变',
    source: 'tencent', code: '600000', detectedAt: NOW - 1000, ...over }] });
  assert.equal(dispatchBinding('SYS13', anom({ reason: '  ' })).state, 'executed');
  assert.equal(audit('SYS13', anom({ reason: '  ' })).state, 'rejected');
  assert.equal(audit('SYS13', { anomalies: [{ kind: 'quote', isolated: true, reason: 'x' }] }).state, 'rejected');
  assert.equal(audit('SYS13', anom({ detectedAt: NOW + 1000 })).state, 'rejected');
  const ok = audit('SYS13', anom({}));
  assert.equal(ok.state, 'partial');
  assert.deepEqual(ok.computed.kindsAbsent, ['interface', 'indicator', 'strategy']);
});

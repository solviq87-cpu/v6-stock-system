// marketEvidence 16 项证据生产者：离线组装，缺数据未判定不造数，
// 值不合格如实转发由 batch82 复核拒绝。夹具构造，不冒充真实回包验收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketEvidence, auditAssembledMarketEvidence,
  MARKET_EVIDENCE_IDS } from '../public/nova/muse-market-evidence.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const quote = { status: 'ok', code: '600000', price: 10.10,
  date: '2026-12-19', time: '09:59:55', source: 'sina-free' };
const backup = { status: 'ok', code: '600000', price: 10.10,
  date: '2026-12-19', time: '09:59:55', source: 'tencent-free' };
const sector = { status: 'ok', boardCount: 49, up: 30, down: 19, flat: 0,
  source: 'sina-industry', date: null };
const index = { status: 'ok', source: 'sina-index', date: '2026-12-19',
  indexes: [{ key: 'sh000001', price: 3400, date: '2026-12-19',
    time: '09:59:55' }] };
const base = { code: '600000', now: NOW, targetDay: '2026-12-19',
  isTradingDay: true };
const byId = r => Object.fromEntries(r.results.map(x => [x.id, x]));

test('空输入: 16项全未判定,组装0,复核missing16不冒充', () => {
  const r = auditAssembledMarketEvidence({});
  assert.equal(MARKET_EVIDENCE_IDS.length, 16);
  assert.equal(r.assembledIds.length, 0);
  assert.equal(r.undecided.length, 16);
  assert.equal(r.counts.missing, 16);
  assert.equal(r.gate, 'not-blocked');
  assert.equal(r.acceptance, 'not-formally-accepted');
});

test('仅行情/板块/指数: 只组装可推导项,治理/覆盖/日线不冒充', () => {
  const r = auditAssembledMarketEvidence(
    { ...base, quote, backup, sector, index });
  assert.deepEqual(r.assembledIds, ['MD07', 'MD12', 'SYS01', 'SYS02']);
  const m = byId(r);
  for (const id of ['MD07', 'MD12', 'SYS01', 'SYS02'])
    assert.equal(m[id].state, 'pass', id);
  assert.equal(m.SYS01.computed.phase, 'morning'); // minutes 由 now 推导
  assert.equal(r.provenance.SYS02, 'quote.date');
  // 板块49个/指数3个不得冒充名册覆盖、逐源覆盖、日线连续
  for (const id of ['MD01', 'MD02', 'MD13', 'MD18', 'MD11', 'MD14'])
    assert.equal(m[id].state, 'missing', id);
  assert.match(r.undecided.find(u => u.id === 'MD13').reasons[0], /板块数/);
  assert.equal(r.assembledIds.length + r.undecided.length, 16);
});

test('全量真实形态输入: 16项全组装且复核全pass', () => {
  const at = Date.parse('2026-12-19T09:59:55+08:00');
  const r = auditAssembledMarketEvidence({ ...base, quote, backup, sector,
    index,
    sources: [{ id: 'sina-free', cost: 'free', license: 'explicit',
      quotaUsed: 10, quotaLimit: 1000, markets: ['A股'],
      exchanges: ['SSE', 'SZSE'], fields: ['price'], symbols: ['600000'],
      freqMs: 3000, successRate: 0.99, samples: 100,
      consecutiveFailures: 0, staleRate: 0.01, conflictRate: 0,
      sampleSize: 100, docUrl: 'https://example.com/doc' }],
    timing: { t0: NOW - 3000, t1: NOW - 2900, t2: NOW - 500, t3: NOW },
    rateLimit: { used: 10, limit: 1000, attempt: 0 },
    snapshots: [{ code: '600000', day: '2026-12-19', quoteAt: at, price: 10.1 },
      { code: '600000', day: '2026-12-19', quoteAt: at, price: 10.1 }],
    roster: { lastAt: NOW - 60000, rosterCount: 5582, coveredCount: 5582 },
    paging: { pages: [1, 2, 3], expectedTotal: 3 },
    bars: [{ date: '2026-12-18', close: 10 }, { date: '2026-12-19', close: 10.1 }],
    tradingDays: ['2026-12-18', '2026-12-19'],
    indicators: [{ id: 'ma', deps: ['ext:bars'], interface: 'bars',
      calc: 'mean', impact: 'trend' }] });
  assert.equal(r.assembledIds.length, 16);
  assert.equal(r.undecided.length, 0);
  assert.equal(r.counts.pass, 16);
  assert.equal(r.gate, 'not-blocked');
});

test('stale备份不作MD07证据; stale报价日SYS02转发判跨日拒绝', () => {
  const r = auditAssembledMarketEvidence({ ...base,
    quote: { ...quote, status: 'stale', date: '2026-12-18' },
    backup: { ...backup, status: 'stale', date: '2026-12-18' } });
  const m = byId(r);
  assert.equal(m.MD07.state, 'missing');
  assert.equal(m.SYS02.state, 'rejected');
  assert.equal(r.gate, 'blocked');
});

test('主备串股/同键异价如实转发拒绝,不静默吞掉', () => {
  const cross = auditAssembledMarketEvidence({ ...base, quote,
    backup: { ...backup, code: '000001' } });
  assert.equal(byId(cross).MD07.state, 'rejected');
  assert.match(byId(cross).MD07.reasons[0], /串股/);
  const diff = auditAssembledMarketEvidence({ ...base, quote,
    backup: { ...backup, price: 10.30 } });
  assert.equal(byId(diff).MD07.state, 'rejected'); // 同时点冲突>0.5%
  assert.equal(byId(diff).MD12.state, 'rejected'); // 同键异值
});

test('逐源字段缺失未判定,字段在场值不合格转发拒绝', () => {
  const noLicense = auditAssembledMarketEvidence({ ...base,
    sources: [{ id: 'sina-free', cost: 'free', quotaUsed: 1, quotaLimit: 10,
      markets: ['A股'], exchanges: ['SSE'], fields: ['price'],
      symbols: ['600000'] }] });
  assert.equal(byId(noLicense).MD01.state, 'missing');
  assert.match(noLicense.undecided.find(u => u.id === 'MD01').reasons[0],
    /license/);
  assert.equal(byId(noLicense).MD02.state, 'pass');
  const overQuota = auditAssembledMarketEvidence({ ...base,
    sources: [{ id: 'sina-free', cost: 'free', license: 'explicit',
      quotaUsed: 1001, quotaLimit: 1000 }] });
  assert.equal(byId(overQuota).MD01.state, 'rejected');
  assert.equal(overQuota.gate, 'blocked');
});

test('模拟载荷不组装; 板块无时点不作SYS02,指数日可兜底', () => {
  const sim = buildMarketEvidence({ ...base,
    quote: { ...quote, simulated: true }, backup });
  assert.ok(!sim.assembledIds.includes('MD07'));
  assert.ok(!sim.assembledIds.includes('SYS02'));
  const sectorOnly = buildMarketEvidence({ ...base, sector });
  assert.ok(!sectorOnly.assembledIds.includes('SYS02'));
  const indexOnly = auditAssembledMarketEvidence({ ...base, sector, index });
  assert.equal(byId(indexOnly).SYS02.state, 'pass');
  assert.equal(indexOnly.provenance.SYS02, 'index.date');
});

test('日线无交易日历未判定; 有缺口组装后复核incomplete', () => {
  const noCal = buildMarketEvidence({ ...base,
    bars: [{ date: '2026-12-19', close: 10.1 }] });
  assert.ok(!noCal.assembledIds.includes('MD18'));
  assert.match(noCal.undecided.find(u => u.id === 'MD18').reasons[0],
    /交易日历/);
  const gap = auditAssembledMarketEvidence({ ...base,
    bars: [{ date: '2026-12-19', close: 10.1 }],
    tradingDays: ['2026-12-18', '2026-12-19'] });
  assert.equal(byId(gap).MD18.state, 'incomplete');
  assert.deepEqual(byId(gap).MD18.computed.gaps, ['2026-12-18']);
});

test('isTradingDay缺失不推断; 休市SYS01组装,SYS02同日转发拒绝', () => {
  const unknown = buildMarketEvidence(
    { code: '600000', now: NOW, targetDay: '2026-12-19', quote, backup });
  assert.ok(!unknown.assembledIds.includes('SYS01'));
  assert.ok(!unknown.assembledIds.includes('SYS02'));
  const closed = auditAssembledMarketEvidence(
    { ...base, isTradingDay: false, quote });
  assert.equal(byId(closed).SYS01.computed.phase, 'closed-day');
  assert.equal(byId(closed).SYS02.state, 'rejected');
});

test('组装结果不别名输入,改证据不污染源对象', () => {
  const sources = [{ id: 'sina-free', cost: 'free', license: 'explicit',
    quotaUsed: 1, quotaLimit: 10, markets: ['A股'], exchanges: ['SSE'],
    fields: ['price'], symbols: ['600000'] }];
  const r = buildMarketEvidence({ ...base, sources });
  r.marketEvidence.MD02.sources[0].markets.push('港股');
  r.marketEvidence.MD01.sources[0].quotaUsed = 999;
  assert.deepEqual(sources[0].markets, ['A股']);
  assert.equal(sources[0].quotaUsed, 1);
});

// 智兔/必盈主力排名：同上游去重一票、口径未公开不进主力、
// 榜单不在榜不填零、额/率/净流入榜不混。夹具构造，非真实接通证据。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dedupeZhituBiyingCandidates, lookupZhituBiyingRank,
  mergeZhituBiyingRankEvidence, normalizeZhituBiyingRank,
  planZhituBiyingRankRequest, zhituBiyingMainForceCapability,
  ZHITU_BIYING_UPSTREAM_FAMILY}
  from '../public/nova/muse-source-zhitu-biying-rank.mjs';
import {mainForceGate} from '../public/nova/muse-source-field-router.mjs';

const rows = () => ([
  {dm: '600519', mc: '贵州茅台', zljlr: 900_000_000},
  {dm: '000001', mc: '平安银行', zljlr: 300_000_000},
  {dm: '300750', mc: '宁德时代', zljlr: -50_000_000},
]);
const norm = (vendor, extra = {}) => normalizeZhituBiyingRank(rows(), {
  vendor, endpointKind: 'main-amount', date: '2026-12-18',
  valueKey: 'zljlr', ...extra});

test('同上游去重:智兔+必盈只留一家只计一票,异族源另计', () => {
  const r = dedupeZhituBiyingCandidates(['zhitu', 'biying', 'eastmoney']);
  assert.deepEqual(r.kept, ['zhitu', 'eastmoney']);
  assert.equal(r.dropped[0].id, 'biying');
  assert.equal(r.dropped[0].reason, 'same-upstream-channel-not-parallel');
  assert.equal(r.dropped[0].independent, false);
  assert.equal(r.independentVotes, 2);
  const pref = dedupeZhituBiyingCandidates(['zhitu', 'biying'], {preferred: 'biying'});
  assert.deepEqual(pref.kept, ['biying']);
  assert.equal(pref.independentVotes, 1);
});

test('口径未对账:能力描述被字段路由主力门禁拒绝', () => {
  const cap = zhituBiyingMainForceCapability();
  assert.equal(cap.role, 'candidate-pending-caliber');
  assert.equal(cap.caliberExplicit, false);
  assert.equal(cap.upstreamFamily, ZHITU_BIYING_UPSTREAM_FAMILY);
  assert.equal(mainForceGate(cap).accepted, false);
  // 对账证据缺任一项仍不翻转
  const partial = zhituBiyingMainForceCapability({
    definition: '主力=超大+大', unit: 'yuan', granularity: 'daily'});
  assert.equal(mainForceGate(partial).accepted, false);
  const full = zhituBiyingMainForceCapability({
    definition: '主力=超大+大(对账确认)', unit: 'yuan',
    ratioDenominator: 'turnover', granularity: 'daily',
    reconciledAgainst: 'eastmoney', reconciledOn: '2026-12-18'});
  assert.equal(full.caliberExplicit, true);
  assert.equal(mainForceGate(full).accepted, true);
  assert.equal(full.independent, false); // 对账后仍同上游一票
});

test('请求计划:演示凭据拒绝,真实凭据脱敏且两家鉴权位置不同', () => {
  assert.equal(planZhituBiyingRankRequest(
    'zhitu', 'main-amount', 'ZHITU_TOKEN_LIMIT_TEST').status, 'invalid');
  assert.equal(planZhituBiyingRankRequest(
    'biying', 'main-amount', 'biyinglicence').status, 'invalid');
  const z = planZhituBiyingRankRequest('zhitu', 'main-amount', 'owner-secret-x');
  assert.equal(z.authPlacement, 'query-token');
  assert.ok(z.urlTemplate.includes('higg/zljlr?token=<redacted>'));
  assert.ok(!JSON.stringify(z).includes('owner-secret-x'));
  const b = planZhituBiyingRankRequest('biying', 'main-ratio', 'owner-secret-y');
  assert.equal(b.authPlacement, 'path-licence');
  assert.ok(b.urlTemplate.includes('higg/zljlrl/<redacted>'));
  assert.ok(!JSON.stringify(b).includes('owner-secret-y'));
  assert.equal(planZhituBiyingRankRequest('zhitu', 'main-amount', '').status,
    'undetermined');
});

test('净流入榜冒充主力榜一律拒绝(计划与归一)', () => {
  assert.equal(planZhituBiyingRankRequest('zhitu', 'net-amount', 'k').status,
    'invalid');
  const r = normalizeZhituBiyingRank(rows(), {vendor: 'biying',
    endpointKind: 'net-ratio', date: '2026-12-18', valueKey: 'zljlr'});
  assert.equal(r.status, 'invalid');
  assert.equal(r.usable, false);
});

test('榜单归一:单位未声明只留raw不换算,口径未对账不可用', () => {
  const r = norm('zhitu');
  assert.equal(r.status, 'ok');
  assert.equal(r.usable, false);
  assert.equal(r.verdict, 'undecided');
  assert.equal(r.independent, false);
  assert.deepEqual(r.rows.map(x => x.rank), [1, 2, 3]);
  assert.equal(r.rows[0].rawValue, 900_000_000);
  assert.equal(r.rows[0].netYuan, null); // 元/万元未明,不猜
});

test('单位声明后换算:万元x10000,率百分值/100,超域标issue', () => {
  const wan = norm('biying', {unitDeclared: 'wan-yuan'});
  assert.equal(wan.rows[0].netYuan, 900_000_000 * 10000);
  assert.equal(wan.usable, false); // 单位明了但定义仍未对账
  const ratio = normalizeZhituBiyingRank(
    [{dm: '600519', mc: 'x', zljlrl: 12.5}, {dm: '000001', mc: 'y', zljlrl: -3}],
    {vendor: 'zhitu', endpointKind: 'main-ratio', date: '2026-12-18',
     valueKey: 'zljlrl', ratioUnitDeclared: 'percent'});
  assert.equal(ratio.rows[0].ratio, 0.125);
  assert.equal(ratio.rows[1].ratio, -0.03);
  const bad = normalizeZhituBiyingRank(
    [{dm: '600519', mc: 'x', zljlrl: 12.5}],
    {vendor: 'zhitu', endpointKind: 'main-ratio', date: '2026-12-18',
     valueKey: 'zljlrl', ratioUnitDeclared: 'fraction'});
  assert.equal(bad.rows[0].ratio, null);
  assert.ok(bad.issues.some(i => i.includes('ratio-out-of-declared-range')));
});

test('对账齐全+单位声明才可用,且仍只是排名证据', () => {
  const r = norm('zhitu', {unitDeclared: 'yuan', reconciliation: {
    definition: '主力=超大+大(对账确认)', unit: 'yuan',
    ratioDenominator: 'turnover', granularity: 'daily',
    reconciledAgainst: 'eastmoney', reconciledOn: '2026-12-18'}});
  assert.equal(r.usable, true);
  assert.equal(r.verdict, 'usable-rank-evidence');
  assert.equal(r.kind, 'vendor-calculated-rank');
});

test('无日期/无字段键/空榜/重复代码/非单调一律不冒充可用', () => {
  assert.equal(norm('zhitu', {date: null}).status, 'undetermined');
  assert.equal(norm('zhitu', {date: '2026-02-30'}).status, 'undetermined');
  assert.equal(norm('zhitu', {valueKey: null}).status, 'undetermined');
  assert.equal(normalizeZhituBiyingRank([], {vendor: 'zhitu',
    endpointKind: 'main-amount', date: '2026-12-18',
    valueKey: 'zljlr'}).status, 'missing');
  const dup = normalizeZhituBiyingRank(
    [{dm: '600519', zljlr: 2}, {dm: '600519', zljlr: 1}],
    {vendor: 'zhitu', endpointKind: 'main-amount', date: '2026-12-18',
     valueKey: 'zljlr'});
  assert.ok(dup.issues.some(i => i.startsWith('duplicate-code')));
  assert.equal(dup.usable, false);
  const shuffled = normalizeZhituBiyingRank(
    [{dm: '600519', zljlr: 1}, {dm: '000001', zljlr: 9}],
    {vendor: 'zhitu', endpointKind: 'main-amount', date: '2026-12-18',
     valueKey: 'zljlr'});
  assert.ok(shuffled.issues.includes('rank-not-monotonic-descending'));
  const strVal = normalizeZhituBiyingRank([{dm: '600519', zljlr: '900'}],
    {vendor: 'zhitu', endpointKind: 'main-amount', date: '2026-12-18',
     valueKey: 'zljlr'});
  assert.equal(strVal.status, 'invalid'); // 字符串数值不静默采信不填零
});

test('两家一致只计一票不构成双源印证;不一致整组未判定', () => {
  const ok = mergeZhituBiyingRankEvidence(norm('zhitu'), norm('biying'));
  assert.equal(ok.status, 'ok');
  assert.equal(ok.independentVotes, 1);
  assert.equal(ok.sameUpstreamAgreement, true);
  const diverged = normalizeZhituBiyingRank(
    [{dm: '600519', mc: '贵州茅台', zljlr: 100_000_000}],
    {vendor: 'biying', endpointKind: 'main-amount', date: '2026-12-18',
     valueKey: 'zljlr'});
  const bad = mergeZhituBiyingRankEvidence(norm('zhitu'), diverged);
  assert.equal(bad.status, 'undecided');
  assert.equal(bad.usable, false);
  assert.equal(bad.conflicts[0].code, '600519');
});

test('额榜与率榜/异日榜禁止合并', () => {
  const ratio = normalizeZhituBiyingRank([{dm: '600519', zljlrl: 0.1}],
    {vendor: 'biying', endpointKind: 'main-ratio', date: '2026-12-18',
     valueKey: 'zljlrl'});
  assert.equal(mergeZhituBiyingRankEvidence(norm('zhitu'), ratio).status,
    'undecided');
  assert.equal(mergeZhituBiyingRankEvidence(
    norm('zhitu'), norm('biying', {date: '2026-12-17'})).status, 'undecided');
});

test('查榜:不在榜为null未知,不是零不是净流出', () => {
  const r = norm('zhitu');
  const hit = lookupZhituBiyingRank(r, '000001');
  assert.equal(hit.status, 'in-rank');
  assert.equal(hit.rank, 2);
  const miss = lookupZhituBiyingRank(r, '601398');
  assert.equal(miss.status, 'not-in-rank');
  assert.equal(miss.netYuan, null);
  assert.equal(miss.rawValue, null);
  assert.equal(lookupZhituBiyingRank(null, '601398').status, 'undetermined');
});

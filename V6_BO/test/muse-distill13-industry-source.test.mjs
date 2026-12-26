// 13号再下一波:个股行业真源核查回归(2026-12-19)。
// 核查结论:无「公开免费+授权明确」成分映射可直接接;本层只认
// 带明确授权依据注入的映射,缺失/冲突/过期/无授权一律未判定。
import test from 'node:test';
import assert from 'node:assert/strict';
import { INDUSTRY_SOURCE_CANDIDATES, buildIndustryMapping,
  enrichRowsWithIndustry }
  from '../public/nova/muse-distill13-industry-source.mjs';
import { applySectorCap }
  from '../public/nova/muse-distill13-screening.mjs';
import { runSupplyScan }
  from '../public/nova/muse-distill13-supply-scan.mjs';

const NOW = Date.parse('2026-12-19T22:50:00+08:00');
const ownerMapping = (rows, extra = {}) => buildIndustryMapping({
  sourceId: 'owner-provided', taxonomy: 'csrc', asOf: '2026-09-30',
  maxAgeDays: 400, nowMs: NOW,
  license: { basis: 'owner-provided',
    evidence: '所有者自备文件,权利来源已确认(测试夹具)' },
  rows, ...extra });

test('候选裁决:无一源可无条件直连,被拒源须书面授权', () => {
  assert.ok(INDUSTRY_SOURCE_CANDIDATES.length >= 8);
  for (const c of INDUSTRY_SOURCE_CANDIDATES)
    assert.notEqual(c.verdict, 'connectable', c.id);
  const rows = [{ code: '600000', industry: '货币金融服务' }];
  // 新浪成分:自报开放许可证不采信
  assert.equal(buildIndustryMapping({ sourceId:
    'sina-industry-constituents', taxonomy: 'sina', asOf: '2026-12-01',
    maxAgeDays: 400, nowMs: NOW,
    license: { basis: 'open-license', evidence: '自报' }, rows }).status,
    'undetermined');
  // 中上协:无授权依据不接(公开可看!=授权)
  assert.equal(buildIndustryMapping({ sourceId: 'capco-csrc',
    taxonomy: 'csrc', asOf: '2026-09-30', maxAgeDays: 400,
    nowMs: NOW, rows }).reason, 'license-absent');
  // 体系冒充:capco 数据标申万体系拒绝
  assert.match(ownerMapping(rows, { sourceId: 'capco-csrc',
    taxonomy: 'shenwan' }).reason, /taxonomy-mismatch/);
});

test('授权映射成立:代码归一/冲突整股未判定/坏行登记', () => {
  const m = ownerMapping([
    { code: '600000', industry: '货币金融服务' },
    { code: 'sz000001', industry: '货币金融服务' },
    { code: '600519', industry: '酒、饮料和精制茶制造业' },
    { code: '600519', industry: '食品制造业' }, // 同股冲突
    { code: '999999', industry: '未知段' },
    { code: '300750', industry: '' },
  ]);
  assert.equal(m.status, 'ok');
  assert.equal(m.byKey.sh600000, '货币金融服务');
  assert.equal(m.byKey.sz000001, '货币金融服务');
  assert.equal(m.byKey.sh600519, undefined);
  assert.deepEqual(m.conflicts, ['sh600519']);
  assert.equal(m.rejectedRows, 2);
  assert.equal(m.signal, false);
});

test('过期/未来/非法日/未声明保鲜期一律未判定', () => {
  const rows = [{ code: '600000', industry: '货币金融服务' }];
  assert.equal(ownerMapping(rows, { asOf: '2024-01-01' }).reason,
    'mapping-stale');
  assert.equal(ownerMapping(rows, { asOf: '2027-01-01' }).reason,
    'asof-future');
  assert.equal(ownerMapping(rows, { asOf: '2026-02-30' }).reason,
    'asof-invalid');
  assert.equal(ownerMapping(rows, { maxAgeDays: undefined }).reason,
    'max-age-undeclared');
});

test('注入行:命中带出处,未命中/自报行业不冒充真源', () => {
  const m = ownerMapping([{ code: '600000', industry: '货币金融服务' }]);
  const r = enrichRowsWithIndustry([
    { code: '600000', price: 10.41 },
    { code: '000001', price: 11.7, industry: '自报银行' },
  ], m);
  assert.equal(r.rows[0].industry, '货币金融服务');
  assert.equal(r.rows[0].industrySource, 'owner-provided');
  assert.equal(r.rows[0].industryTaxonomy, 'csrc');
  assert.equal(r.rows[1].industry, null);
  assert.equal(r.rows[1].industryState, 'undetermined');
  assert.equal(r.rows[1].discardedSelfReportedIndustry, '自报银行');
  assert.equal(r.coverage, 0.5);
  // 无映射:全未判定
  const none = enrichRowsWithIndustry([{ code: '600000' }], null);
  assert.equal(none.rows[0].industry, null);
  assert.equal(none.mappingStatus, 'undetermined');
});

test('行业桶:空串/空白/非字符串行业不再绕过未判定', () => {
  const r = applySectorCap([
    { code: '600000', row: { industry: '' } },
    { code: '000001', row: { industry: '  ' } },
    { code: '600519', row: { industry: 123 } },
    { code: '601318', row: { industry: '保险业' } },
  ], { field: 'industry', maxPerBucket: 1 });
  assert.deepEqual(r.selected.map(x => x.code), ['601318']);
  assert.equal(r.overflow.length, 3);
  assert.ok(r.overflow.every(
    x => x.overflowReason === 'sector-missing-undecided'));
});

test('扫描链:授权映射进漏斗行业桶,无映射恒未判定', () => {
  const at = Date.parse('2026-12-18T16:15:00+08:00');
  const rows = [
    { code: '600000', name: '浦发银行', price: 10.41, amountWan: 51687,
      date: '2026-12-18', at, source: 'tencent' },
    { code: '000001', name: '平安银行', price: 11.7, amountWan: 169461,
      date: '2026-12-18', at, source: 'tencent' },
    { code: '600519', name: '贵州茅台', price: 1516.44,
      amountWan: 504443, date: '2026-12-18', at, source: 'tencent' },
  ];
  const profile = { id: 'verify-industry', family: 'verify',
    hardFilters: [{ field: 'amountWan', op: '>=', value: 10000 }],
    factors: [{ field: 'amountWan', weight: 1,
      curve: [[0, 0], [600000, 100]] }],
    sectorBucket: { field: 'industry', maxPerBucket: 1 }, topN: 10 };
  const base = { batch: { rows, requested: 3 }, profile,
    nowMs: at + 60000, scenario: 'full-market-10m' };
  const noMap = runSupplyScan(base);
  assert.equal(noMap.industryAudit.mappingStatus, 'not-injected');
  assert.equal(noMap.funnel.selected.length, 0);
  assert.equal(noMap.funnel.overflow.length, 3);
  const mapping = ownerMapping([
    { code: '600000', industry: '货币金融服务' },
    { code: '000001', industry: '货币金融服务' },
    { code: '600519', industry: '酒、饮料和精制茶制造业' }]);
  const withMap = runSupplyScan({ ...base, industryMapping: mapping });
  assert.equal(withMap.industryAudit.mappingStatus, 'ok');
  assert.equal(withMap.industryAudit.mappedCount, 3);
  // 同行业只留1 + 酒类1 = 入选2,另一银行进 overflow
  assert.equal(withMap.funnel.selected.length, 2);
  assert.equal(withMap.funnel.overflow.length, 1);
  assert.equal(withMap.signal, false);
  assert.equal(withMap.watchPool.candidates.length, 2);
  assert.ok(withMap.watchPool.candidates.every(c => c.sector));
});

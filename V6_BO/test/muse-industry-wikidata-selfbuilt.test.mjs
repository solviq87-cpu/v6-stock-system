import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWikidataP452, buildWikidataMapping,
  classifySelfBuilt, buildSelfBuiltMapping, resolveIndustry }
  from '../public/nova/muse-industry-wikidata-selfbuilt.mjs';

const B = (ticker, industryLabel) =>
  ({ ticker: { value: ticker }, industryLabel: { value: industryLabel } });
const nowMs = Date.UTC(2026, 11, 19);

test('wikidata清洗:后缀代码提取/无代码丢弃/多行业冲突不取任一', () => {
  const p = parseWikidataP452([B('600881.SS', '零售'), B('SZ.002240', '制造业'),
    B('SHA', '金融'), B('000065', '建筑'), B('000065', '房地产')]);
  assert.equal(p.rows.length, 2);
  assert.equal(p.dropped, 1);
  assert.deepEqual(p.conflicts.map(c => c.code), ['000065']);
});

test('wikidata映射过CC0门控,冲突股未判定', () => {
  const { mapping } = buildWikidataMapping(
    [B('000001', '金融服務'), B('000065', '建筑'), B('000065', '房地产')],
    { asOf: '2026-12-19', nowMs });
  assert.equal(mapping.status, 'ok');
  assert.equal(mapping.taxonomy, 'wikidata-p452');
  assert.equal(mapping.mappedCount, 1);
});

test('真实快照:260单行业行可建映射,35冲突登记', () => {
  const snap = JSON.parse(readFileSync(new URL(
    '../../docs/validation/fayo-wikidata-p452-snapshot-20261219.json',
    import.meta.url), 'utf8'));
  assert.equal(snap.rows.length, 260);
  assert.equal(snap.conflicts.length, 35);
  const { mapping } = buildWikidataMapping(
    snap.rows.map(r => B(r.code, r.industry)),
    { asOf: '2026-12-19', nowMs });
  assert.equal(mapping.status, 'ok');
  assert.ok(mapping.mappedCount >= 250);
});

test('自建分类:主业突出定类,无主业/无证据/份额超限未判定', () => {
  const c = classifySelfBuilt([
    { code: '600519', sourceDoc: '2025年报分部收入', asOf: '2026-04-01',
      segments: [{ name: '白酒', revenueShare: 0.92 },
        { name: '其他', revenueShare: 0.08 }] },
    { code: '000001', sourceDoc: '2025年报', asOf: '2026-04-01',
      segments: [{ name: '利息', revenueShare: 0.3 },
        { name: '手续费', revenueShare: 0.25 }] },
    { code: '300750', segments: [{ name: '电池', revenueShare: 0.8 }] },
    { code: '002594', sourceDoc: '年报', asOf: '2026-04-01',
      segments: [{ name: '汽车', revenueShare: 0.9 },
        { name: '电池', revenueShare: 0.5 }] }]);
  assert.deepEqual(c.rows.map(r => r.industry), ['白酒']);
  assert.equal(c.undetermined.length, 3);
});

test('自建优先于wikidata且体系标注不混桶,都无未判定', () => {
  const sb = buildSelfBuiltMapping([
    { code: '000001', sourceDoc: '年报', asOf: '2026-04-01',
      segments: [{ name: '银行业务', revenueShare: 0.85 }] }],
    { asOf: '2026-12-19', nowMs }).mapping;
  const wd = buildWikidataMapping([B('000001', '金融服務')],
    { asOf: '2026-12-19', nowMs }).mapping;
  const r = resolveIndustry('000001', { selfBuilt: sb, wikidata: wd });
  assert.equal(r.industry, '银行业务');
  assert.equal(r.taxonomy, 'self-built');
  assert.equal(resolveIndustry('999999',
    { selfBuilt: sb, wikidata: wd }).state, 'undetermined');
});

test('行业判定真源门：拒绝/模拟输入不产映射', async () => {
  const { parseWikidataP452, classifySelfBuilt } =
    await import('../public/nova/muse-industry-wikidata-selfbuilt.mjs');
  const b = [{ ticker:{value:'600000.SS'}, industryLabel:{value:'银行'} }];
  assert.equal(parseWikidataP452(b).rows.length, 1);
  assert.equal(parseWikidataP452({ ok:false, bindings:b }).rows.length, 0);
  const ev = [{ code:'600000', sourceDoc:'年报', asOf:'2026-12-19',
    segments:[{ name:'银行', revenueShare:0.9 }] }];
  assert.equal(classifySelfBuilt(ev).rows.length, 1);
  assert.equal(classifySelfBuilt({ simulated:true, rows:ev }).rows.length, 0);
});

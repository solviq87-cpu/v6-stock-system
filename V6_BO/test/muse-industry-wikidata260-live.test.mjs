// 行业组:Wikidata260映射正式入口默认注入+观察池行业桶实测。
// CC0部分覆盖有效255/5582,未覆盖/多行业冲突恒未判定不猜桶;
// 宿主授权映射优先,宿主校验不过不回退内置冒充。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WIKIDATA260_ROWS, WIKIDATA260_MAPPING_INPUT }
  from '../public/nova/muse-industry-wikidata260-data.mjs';
import { buildIndustryMapping, enrichRowsWithIndustry }
  from '../public/nova/muse-distill13-industry-source.mjs';
import { runSupplyScan }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const NOW = Date.parse('2026-12-19T23:20:00+08:00');
const row = (code, volumeRatio) => ({ code, name: '股' + code,
  price: 10, changePct: 2, volumeRatio, amountWan: 50000,
  pe: 10, date: '2026-12-18', at: NOW - 60000, source: 'tencent' });
const profile = { id: 'verify-only', family: 'verify',
  hardFilters: [{ field: 'amountWan', op: '>=', value: 1000 }],
  factors: [{ field: 'volumeRatio', weight: 1,
    curve: [[0, 0], [3, 100]] }],
  sectorBucket: { field: 'industry', maxPerBucket: 1 }, topN: 10 };

test('内置260映射:门控成立/冲突剔除/覆盖如实', () => {
  assert.equal(WIKIDATA260_ROWS.length, 255);
  assert.equal(new Set(WIKIDATA260_ROWS.map(r => r.code)).size, 255);
  const m = buildIndustryMapping(
    { ...WIKIDATA260_MAPPING_INPUT, nowMs: NOW });
  assert.equal(m.status, 'ok');
  assert.equal(m.mappedCount, 255);
  assert.equal(m.taxonomy, 'wikidata-p452');
  // 多行业冲突股(000065/000100/000333)不在映射,恒未判定
  const enr = enrichRowsWithIndustry(
    [{ code: '000065' }, { code: '000100' }, { code: '600000' },
     { code: '688981' }], m);
  assert.equal(enr.mappedCount, 1);
  assert.equal(enr.rows.find(r => r.code === '600000').industry, '銀行');
  for (const c of ['000065', '000100', '688981'])
    assert.equal(enr.rows.find(r => r.code === c).industry ?? null,
      null, c);
});

test('观察池行业桶实测:同桶只留1,未覆盖不入选不猜桶', () => {
  // 000001/002142同属金融服務,600000銀行,000065冲突未判定,
  // 688981未覆盖未判定
  const batch = { rows: [row('000001', 3), row('002142', 2.5),
    row('600000', 2), row('000065', 2.9), row('688981', 2.8)],
    requested: 5 };
  const scan = runSupplyScan({ batch, profile, nowMs: NOW,
    industryMapping: buildIndustryMapping(
      { ...WIKIDATA260_MAPPING_INPUT, nowMs: NOW }) });
  assert.equal(scan.industryAudit.mappingStatus, 'ok');
  assert.equal(scan.industryAudit.mappedCount, 3);
  const cands = scan.watchPool.candidates;
  assert.deepEqual(cands.map(c => c.code).sort(),
    ['000001', '600000']);
  assert.ok(cands.every(c => c.sector && c.signal === false));
  assert.equal(new Set(cands.map(c => c.sector)).size, 2);
});

test('正式入口:宿主优先/无宿主默认Wikidata260/状态面在位', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /wikidata260MappingInput/);
  assert.match(html, /wikidata260-cc0-default/);
  assert.match(html, /__FAYO_INDUSTRY_MAPPING_STATUS__/);
  assert.match(html, /partial-255-of-5582-uncovered-undetermined/);
  // 桥面实测:默认输入注入成立,快照只报255只不回显byKey
  const bridge = createScanCoreBridge({
    supply: { quoteBatch: async () => ({ rows: [] }) },
    fetchImpl: async () => { throw new Error('unused'); },
    targetDayFn: () => '2026-12-18', nowFn: () => NOW });
  const r = bridge.setIndustryMapping(WIKIDATA260_MAPPING_INPUT);
  assert.equal(r.ok, true);
  assert.equal(r.mappedCount, 255);
  const snap = bridge.snapshot().industryMapping;
  assert.equal(snap.sourceId, 'wikidata-cc0');
  assert.equal(snap.byKey, undefined);
  assert.match(bridge.wiredLine(), /wikidata-cc0\/wikidata-p452/);
});

// 13闭环:行业映射正式入口注入面+观察池逐号证据
// (POOL14/MD13/MD20/C26/FN084)。授权映射为外部条件,未注入
// 行业恒未判定;逐号证据不自报转完整。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runSupplyScan, watchPoolEvidence,
  WATCHPOOL_CLOSURE_IDS }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { buildIndustryMapping }
  from '../public/nova/muse-distill13-industry-source.mjs';
import { ScanExecutor }
  from '../public/nova/muse-market-scheduling.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const NOW = Date.parse('2026-12-18T15:05:00+08:00');
const row = (code, extra = {}) => ({ code, name: '股' + code,
  price: 10, changePct: 2, volumeRatio: 2, amountWan: 50000,
  pe: 10, date: '2026-12-18', at: NOW - 60000,
  source: 'tencent', ...extra });
const profile = { id: 'verify-only', family: 'verify',
  hardFilters: [{ field: 'amountWan', op: '>=', value: 1000 }],
  factors: [{ field: 'volumeRatio', weight: 1,
    curve: [[0, 0], [3, 100]] }],
  sectorBucket: { field: 'industry', maxPerBucket: 1 }, topN: 10 };
const mappingInput = { sourceId: 'owner-provided', taxonomy: 'csrc',
  asOf: '2026-09-30', maxAgeDays: 400, nowMs: NOW,
  license: { basis: 'owner-provided',
    evidence: '所有者自备文件,权利来源已确认(测试夹具)' },
  rows: [{ code: '600000', industry: '货币金融服务' },
    { code: '000001', industry: '货币金融服务' },
    { code: '300750', industry: '电气机械' }] };

test('桥注入面:无授权拒绝不覆盖,授权映射注入后快照/wired如实', () => {
  const bridge = createScanCoreBridge({
    supply: { quoteBatch: async () => ({ rows: [] }) },
    fetchImpl: async () => { throw new Error('unused'); },
    targetDayFn: () => '2026-12-18', nowFn: () => NOW });
  assert.equal(bridge.snapshot().industryMapping.injected, false);
  const bad = bridge.setIndustryMapping(
    { ...mappingInput, license: undefined });
  assert.equal(bad.ok, false);
  assert.equal(bad.injected, false);
  const ok = bridge.setIndustryMapping(mappingInput);
  assert.equal(ok.ok, true);
  assert.equal(ok.mappedCount, 3);
  const snap = bridge.snapshot();
  assert.equal(snap.industryMapping.sourceId, 'owner-provided');
  assert.equal(snap.industryMapping.byKey, undefined);
  assert.match(bridge.wiredLine(), /行业映射=owner-provided\/csrc/);
  // 未判定新输入不覆盖旧映射
  assert.equal(bridge.setIndustryMapping(
    { ...mappingInput, asOf: '2020-01-01' }).ok, false);
  assert.equal(bridge.snapshot().industryMapping.mappedCount, 3);
  assert.deepEqual(bridge.setIndustryMapping(null),
    { ok: true, injected: false });
  assert.match(bridge.wiredLine(), /行业映射=未注入/);
});

test('逐号证据:五号全集/证据与最后一步/不自报完整', () => {
  const scan = runSupplyScan({ batch: { rows: [
      row('600000'), row('000001'), row('300750')],
      requested: 3 }, profile, nowMs: NOW,
    industryMapping: undefined });
  const ev = scan.watchPoolEvidence;
  assert.deepEqual(ev.map(x => x.id), [...WATCHPOOL_CLOSURE_IDS]);
  for (const x of ev) {
    assert.equal(x.trulyComplete, false, x.id);
    assert.equal(x.countsAsReal, false, x.id);
    assert.equal(x.signoffDelta, 0, x.id);
    assert.ok(x.lastStep.length > 4, x.id);
  }
  assert.equal(ev.find(x => x.id === 'POOL14').external, true);
  assert.equal(ev.find(x => x.id === 'C26').external, true);
  assert.equal(ev.find(x => x.id === 'FN084').external, true);
  // 无扫描时逐号无证据,不冒充
  assert.ok(watchPoolEvidence(null)
    .every(x => x.state === 'no-evidence-yet'));
});

test('正式页宿主注入面在位', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /__FAYO_INDUSTRY_MAPPING__/);
  assert.match(html, /setIndustryMapping\(window\.__FAYO_INDUSTRY_MAPPING__\)/);
});

test('执行器透传:注入映射后全市场轮行业桶生效同行业只留1', async () => {
  const rows = [row('600000', { volumeRatio: 3 }),
    row('000001', { volumeRatio: 2 }),
    row('300750', { volumeRatio: 1 })];
  const ex = new ScanExecutor({
    fetchBatch: async ({ codes }) =>
      rows.filter(r => codes.includes(r.code)),
    nowFn: () => NOW, sleepFn: async () => {},
    screenProfile: profile,
    industryMapping: buildIndustryMapping(mappingInput) });
  const round = await ex.runFullRound(['600000', '000001', '300750']);
  assert.equal(round.scan.industryAudit.mappingStatus, 'ok');
  assert.equal(round.scan.industryAudit.mappedCount, 3);
  assert.equal(round.scan.watchPool.candidates.length, 2);
  assert.ok(round.scan.watchPool.candidates
    .every(c => c.sector && c.signal === false));
  assert.equal(round.scan.watchPoolEvidence.length, 5);
});

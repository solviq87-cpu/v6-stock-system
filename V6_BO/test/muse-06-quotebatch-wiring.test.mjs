// 06下一波:quoteBatch 生产调用链接通(假回包,不联网)。
// 此前 quoteBatch 无生产调用者、正式入口 quote 页面直连绕健康
// 记账、路由未传 dispatchableSourceIds。现:fetchersByField.batch
// 真取数器 + ScanExecutor scanFetchBatch 适配 + 双入口走供数单例
// 并传可分发源 + 本地自算不受供数健康清单误杀。
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMarketSupply } from '../public/nova/muse-source-supply.mjs';
import { planParallelDispatch, dispatchFieldParallel }
  from '../public/nova/muse-source-core-bridge.mjs';
import { ScanExecutor } from '../public/nova/muse-market-scheduling.mjs';
import { runMarketSupplyCoreChain }
  from '../public/nova/muse-integration-hub.mjs';

const NOW = Date.parse('2026-12-18T10:00:10+08:00');
const textRes = text => ({ ok: true, status: 200,
  headers: { get: () => null }, text: async () => text,
  arrayBuffer: async () => new TextEncoder().encode(text).buffer });
const codesIn = u => [...u.matchAll(/(?:sh|sz|bj)(\d{6})/g)].map(m => m[1]);
function fakeFetch(calls = [], { tencentDown = false } = {}) {
  return async url => {
    const u = String(url); calls.push(u);
    if (u.includes('web.sqt.gtimg.cn')) {
      if (tencentDown) throw new Error('tencent-down');
      return textRes([...new Set(codesIn(u))].map(code => {
        const f = Array(53).fill('0');
        f[1] = '股' + code; f[2] = code; f[3] = '10.5'; f[4] = '10';
        f[5] = '10.1'; f[6] = '10000'; f[30] = '20261218100005';
        f[33] = '10.6'; f[34] = '9.9'; f[37] = '1050';
        return `v_${/^[69]/.test(code) ? 'sh' : 'sz'}${code}="${f.join('~')}";`;
      }).join('\n'));
    }
    if (u.includes('hq.sinajs.cn'))
      return textRes([...new Set(codesIn(u))].map(code => {
        const f = Array(33).fill('0');
        f[0] = '股' + code; f[1] = '10.1'; f[2] = '10'; f[3] = '10.5';
        f[4] = '10.6'; f[5] = '9.9'; f[8] = '1000000'; f[9] = '10500000';
        f[30] = '2026-12-18'; f[31] = '10:00:08'; f[32] = '00';
        return `var hq_str_${/^[69]/.test(code) ? 'sh' : 'sz'}${code}="${f.join(',')}";`;
      }).join('\n'));
    throw new Error(`unexpected-url:${u}`);
  };
}
const supply = (calls, opts) => createMarketSupply({
  fetchImpl: fakeFetch(calls, opts), now: () => NOW,
  sleep: async () => {} });

test('batch字段经桥真分发:quoteBatch有生产调用者,健康记账', async () => {
  const calls = []; const s = supply(calls);
  const codes = ['sh600519', 'sz000001', 'sh600000'];
  const plan = planParallelDispatch({ scenario: 'full-market-10m',
    symbolCount: codes.length, fields: ['batch'],
    healthySourceIds: s.dispatchableSourceIds() });
  const rs = await dispatchFieldParallel('batch', plan.dispatch.batch,
    s.fetchersByField({ codes, targetDay: '2026-12-18' }).batch,
    { codes, targetDay: '2026-12-18', timeoutMs: 5000 });
  const ok = rs.find(r => r.status === 'ok');
  assert.ok(ok, JSON.stringify(rs.map(r => [r.sourceId, r.status, r.reason])));
  assert.equal(ok.record.received, 3);
  assert.equal(ok.record.coverageRatio, 1);
  assert.ok(ok.record.rows.every(r => r.source === 'tencent'));
  assert.ok(s.healthySourceIds().includes('tencent'));
});

test('ScanExecutor经scanFetchBatch真拉批:选备源不回头打腾讯', async () => {
  const calls = []; const s = supply(calls);
  let t = NOW;
  const ex = new ScanExecutor({ nowFn: () => t,
    sleepFn: async ms => { t += ms; },
    fetchBatch: ({ source, codes }) =>
      s.scanFetchBatch({ source, codes, targetDay: '2026-12-18' }) });
  const round = await ex.runFullRound(['600519', '000001', '600000']);
  assert.equal(round.scanned, 3); assert.equal(round.complete, true);
  assert.ok(round.rows.every(r => r.source === 'tencent' && r.at > 0));
  // 调度选 sina 时整批新浪、零腾讯请求、行标 failover 不冒充
  const calls2 = []; const s2 = supply(calls2);
  const r = await s2.scanFetchBatch({ source: 'sina',
    codes: ['600519', '000001'], targetDay: '2026-12-18' });
  assert.equal(r.received, 2);
  assert.ok(r.rows.every(x => x.source === 'sina' && x.failover === true));
  assert.equal(r.failover.reason, 'scheduler-backup-sina');
  assert.ok(!calls2.some(u => u.includes('gtimg')));
});

test('熔断源路由跳过,本地自算不受供数清单误杀', async () => {
  const calls = []; const s = supply(calls, { tencentDown: true });
  for (let i = 0; i < 3; i++)
    await s.quoteBatch(['sh600519'], { targetDay: '2026-12-18' });
  assert.equal(s.circuitOpen('tencent'), true);
  assert.ok(!s.dispatchableSourceIds().includes('tencent'));
  const plan = planParallelDispatch({ scenario: 'focus-5-10s',
    symbolCount: 1, fields: ['quote', 'riseSpeed'],
    healthySourceIds: s.dispatchableSourceIds() });
  assert.ok(!plan.dispatch.quote.some(c => c.sourceId === 'tencent'));
  assert.ok(plan.notDispatched.quote.some(c =>
    c.sourceId === 'tencent' && c.reason === 'unhealthy-not-dispatched'));
  assert.ok(plan.dispatch.quote.some(c => c.sourceId === 'sina'));
  assert.ok(plan.dispatch.riseSpeed.some(c =>
    c.sourceId === 'self-calc-engine' && c.mode === 'local-compute'),
    '自算引擎被供数健康清单误杀');
});

test('hub默认传可分发源,batch字段进核心链证据', async () => {
  const calls = [];
  const r = await runMarketSupplyCoreChain({
    supplyOpts: { fetchImpl: fakeFetch(calls), now: () => NOW,
      sleep: async () => {} },
    code: '600519', codes: ['sh600519', 'sz000001'], market: 'sh',
    scenario: 'full-market-10m', symbolCount: 2,
    targetDay: '2026-12-18', now: NOW, timeoutMs: 5000,
    fields: ['batch'],
    runCoreChainImpl: async a => ({ status: 'partial',
      quote: { code: a.code, price: 10.5, date: '2026-12-18',
        time: '10:00:05', at: NOW - 5000 }, summary: 'core-stub' }) });
  assert.ok(r.fieldEvidence.batch.okSources.includes('tencent'));
  assert.ok(r.supplyDispatchableSourceIds.includes('tencent'));
});

test('正式入口与候选页:quote无直连覆盖,传dispatchableSourceIds', () => {
  for (const f of ['muse-live.html', 'muse-candidate.html']) {
    const html = readFileSync(
      new URL(`../public/nova/${f}`, import.meta.url), 'utf8');
    assert.ok(!html.includes('fetchTencentQuote'), f);
    assert.ok(!html.includes('fetchSinaQuotes'), f);
    assert.match(html,
      /healthySourceIds: coreMarketSupply\.dispatchableSourceIds\(\)/, f);
    assert.match(html,
      /fetchersByField: coreMarketSupply\.fetchersByField\(/, f);
  }
});

// 多源并行桥测试：分字段分场景并行分发接核心链/自算涨速异动
// calculated 标注/主力不冒充。夹具构造，非真实行情接通证据。
import test from 'node:test'; import assert from 'node:assert/strict';
import {planParallelDispatch, dispatchFieldParallel, mergeQuoteResults,
  gateMainForceResults, buildSpeedAnomalyEvidence, runRoutedCoreChain}
  from '../public/nova/muse-source-core-bridge.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const quoteRec = (price = 10.10, at = NOW - 5000) =>
  ({code: '600000', price, at});
const eastMain = {source: 'eastmoney', code: '600000',
  granularity: 'minute', date: '2026-12-19', time: '09:59', unit: 'yuan',
  mainNet: 3000000, tiers: {xlarge: {net: 2000000}, large: {net: 1000000},
    medium: {net: -1200000}, small: {net: -1800000}}};
// 09:54..10:00 分钟序列，末段急拉（自算涨速/异动发现）
const series = [10.00, 10.01, 10.02, 10.03, 10.04, 10.10, 10.16]
  .map((price, i) => ({code: '600000', price,
    at: NOW - (6 - i) * 60000, vol: 10000 + i * 5000,
    source: 'tencent', granularity: 'minute'}));

test('计划:分字段分场景,pending不分发,同上游不并行,日级保留', () => {
  const plan = planParallelDispatch({scenario: 'focus-5-10s',
    symbolCount: 30});
  // 东财报价只在全市场/交叉场景,重点场景腾讯+新浪并行
  assert.deepEqual(plan.dispatch.quote.map(x => x.sourceId),
    ['tencent', 'sina']);
  // 富途主力口径明确但 pending-owner：不分发不冒充接通
  assert.deepEqual(plan.dispatch.mainForce.map(x => x.sourceId),
    ['eastmoney']);
  assert.ok(plan.notDispatched.mainForce.some(x =>
    x.sourceId === 'futu-opend' && x.reason === 'pending-not-wired'));
  // 新浪日级主力在盘中场景保留登记（路由层），非淘汰
  assert.ok(plan.routes.mainForce.retainedNotForScenario
    .some(x => x.sourceId === 'sina'));
  // 全市场主力：东财主，AkShare 封装同上游不并行重复取数
  const fm = planParallelDispatch({scenario: 'full-market-10m',
    symbolCount: 5582, fields: ['mainForce', 'quote']});
  assert.ok(!fm.dispatch.mainForce.some(x =>
    x.sourceId === 'akshare-eastmoney-wrapper') ||
    fm.notDispatched.mainForce.some(x =>
      x.sourceId === 'akshare-eastmoney-wrapper'));
  const cross = planParallelDispatch({scenario: 'crosscheck',
    fields: ['mainForce']});
  assert.ok(cross.notDispatched.mainForce.some(x =>
    x.sourceId === 'akshare-eastmoney-wrapper' &&
    x.reason === 'same-upstream-channel-not-parallel'));
  // 涨速主源为自算引擎（本地计算，非取数）
  assert.equal(plan.dispatch.riseSpeed[0].sourceId, 'self-calc-engine');
  assert.equal(plan.dispatch.riseSpeed[0].mode, 'local-compute');
  assert.equal(plan.dispatch.riseSpeed[0].kind, 'calculated');
});

test('并行分发:全部取数器先启动,单源抛错/超时隔离不拖死整字段', async () => {
  const plan = planParallelDispatch({scenario: 'full-market-10m',
    symbolCount: 5582, fields: ['quote']});
  const started = [];
  let release;
  const barrier = new Promise(r => { release = r; });
  const mk = id => async () => { started.push(id); await barrier;
    return quoteRec(); };
  const pending = dispatchFieldParallel('quote', plan.dispatch.quote, {
    tencent: mk('tencent'), sina: mk('sina'),
    eastmoney: async () => { started.push('eastmoney');
      throw new Error('push2-502'); },
  }, {code: '600000', now: NOW});
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([...started].sort(), ['eastmoney', 'sina', 'tencent'],
    '三源须在任一返回前全部启动（并行非串行故障切换）');
  release();
  const results = await pending;
  assert.equal(results.find(x => x.sourceId === 'tencent').status, 'ok');
  assert.equal(results.find(x => x.sourceId === 'eastmoney').status, 'error');
  // 超时隔离 + 无取数器如实 missing
  const slow = await dispatchFieldParallel('quote', plan.dispatch.quote, {
    tencent: () => new Promise(r => setTimeout(() => r(quoteRec()), 200)),
    sina: async () => quoteRec(),
  }, {code: '600000', now: NOW, timeoutMs: 20});
  assert.equal(slow.find(x => x.sourceId === 'tencent').status, 'timeout');
  assert.equal(slow.find(x => x.sourceId === 'eastmoney').reason,
    'no-fetcher-wired');
  // 串股记录拒绝
  const crossStock = await dispatchFieldParallel('quote',
    plan.dispatch.quote,
    {tencent: async () => ({code: '000001', price: 1, at: NOW})},
    {code: '600000', now: NOW});
  assert.equal(crossStock[0].reason, 'cross-stock');
});

test('报价合并:独立源一致verified,主源挂failover单源,冲突不掩盖', async () => {
  const plan = planParallelDispatch({scenario: 'decision-15s',
    symbolCount: 1, fields: ['quote']});
  const run = fetchers => dispatchFieldParallel('quote',
    plan.dispatch.quote, fetchers, {code: '600000', now: NOW})
    .then(rs => mergeQuoteResults(rs, {code: '600000', now: NOW,
      maxAgeMs: 15000}));
  const ok = await run({tencent: async () => quoteRec(),
    sina: async () => quoteRec(10.11), eastmoney: async () => quoteRec()});
  assert.equal(ok.status, 'ok'); assert.equal(ok.verified, true);
  assert.equal(ok.chosenSourceId, 'tencent'); assert.equal(ok.failover, false);
  const fo = await run({tencent: async () => { throw new Error('down'); },
    sina: async () => quoteRec()});
  assert.equal(fo.chosenSourceId, 'sina'); assert.equal(fo.failover, true);
  assert.equal(fo.verified, false); assert.match(fo.label, /不冒充双源/);
  const conflict = await run({tencent: async () => quoteRec(10.10),
    sina: async () => quoteRec(10.30)});
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.verified, false);
  assert.equal(conflict.conflicts[0].sourceId, 'sina');
  // 过期报价在决策场景不进合并
  const stale = await run({tencent: async () => quoteRec(10.10, NOW - 60000),
    sina: async () => quoteRec()});
  assert.equal(stale.chosenSourceId, 'sina');
  assert.ok(stale.rejected.some(x => x.reason === 'quote-stale-for-scenario'));
});

test('主力不冒充:东财分钟接受,proxy/口径未公开/日级盘中拒绝保留', async () => {
  const plan = planParallelDispatch({scenario: 'focus-5-10s',
    symbolCount: 1, fields: ['mainForce']});
  const results = await dispatchFieldParallel('mainForce',
    plan.dispatch.mainForce,
    {eastmoney: async () => eastMain}, {code: '600000', now: NOW});
  const gated = gateMainForceResults(results,
    {scenario: 'focus-5-10s', code: '600000', date: '2026-12-19'});
  assert.equal(gated.verdict, 'usable');
  assert.equal(gated.kind, 'vendor-calculated');
  assert.match(gated.label, /非交易所原生/);
  assert.equal(gated.batch.groups.minute.records[0].main.netYuan, 3000000);
  // 伪造结果直测门禁：腾讯外盘 proxy、通达信口径未公开、新浪日级盘中
  const fake = (sourceId, kind, record, extra = {}) => ({sourceId, kind,
    status: 'ok', record, definition: '主力=超大+大', unit: 'yuan',
    granularity: 'minute', ...extra});
  const bad = gateMainForceResults([
    fake('tencent', 'proxy', {code: '600000', outerDiscNet: 999}),
    fake('tdx-tqcenter', 'vendor-calculated',
      {source: 'tdx', code: '600000', granularity: 'realtime',
       date: '2026-12-19', time: '09:59', unit: 'wan-yuan', mainNet: 100},
      {definition: null}),
    fake('sina', 'vendor-calculated',
      {source: 'sina', code: '600000', granularity: 'daily',
       date: '2026-12-19', time: null, unit: 'yuan', mainNet: 100,
       tiers: {xlarge: {net: 60}}}),
    fake('eastmoney', 'vendor-calculated',
      {code: '600000', heatScore: 88}),
  ], {scenario: 'decision-15s', code: '600000', date: '2026-12-19'});
  const reasons = Object.fromEntries(
    bad.rejected.map(x => [x.sourceId, x.reason]));
  assert.equal(reasons['tencent'], 'proxy-not-main-force');
  assert.equal(reasons['tdx-tqcenter'], 'main-force-caliber-not-explicit');
  assert.equal(reasons['eastmoney'], 'proxy-not-main-force');
  assert.ok(bad.retainedNotForScenario.some(x =>
    x.sourceId === 'sina' &&
    x.reason === 'daily-main-force-retained-not-intraday'));
  assert.notEqual(bad.verdict, 'usable');
});

test('自算涨速异动:calculated+实际窗口,发现未确认,厂商未标定排除决策', () => {
  const ev = buildSpeedAnomalyEvidence(series,
    {code: '600000', now: NOW,
     vendorResults: [{sourceId: 'eastmoney', status: 'ok',
       kind: 'vendor-calculated', window: 'f22窗口未标定',
       windowCalibrated: false, record: {speed: 9.9}}]});
  assert.equal(ev.kind, 'calculated'); assert.equal(ev.calculated, true);
  assert.equal(ev.confirmed, false);
  assert.match(ev.label, /calculated/);
  for (const w of Object.values(ev.windows)) {
    assert.ok(['calculated', 'missing'].includes(w.kind));
    if (w.kind === 'calculated') assert.ok(w.actualWindowMs > 0);
  }
  assert.equal(ev.windows['1m'].kind, 'calculated');
  assert.ok(ev.windows['1m'].value > 0.5);
  assert.equal(ev.vendorSupplement[0].excludedFromDecision, true);
  assert.match(ev.vendorSupplement[0].reason, /uncalibrated/);
  // 空序列如实 missing，不造涨速
  const empty = buildSpeedAnomalyEvidence([], {code: '600000', now: NOW});
  assert.equal(empty.status, 'missing');
  assert.equal(empty.windows['1m'].value, null);
});

const resp = text => { const b = new TextEncoder().encode(text);
  return {ok: true, status: 200, arrayBuffer: async () =>
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)}; };
const sinaLine = price => `var hq_str_sh600000="PF,10.00,9.90,${price},` +
  `10.20,9.80,10.09,10.10,123456,1234567.89,${'0,'.repeat(20)}` +
  `2026-12-19,09:59:55,00";`;
const tencentLine = price => { const p = Array(35).fill('0');
  p[0] = '1'; p[1] = 'PF'; p[2] = '600000'; p[3] = price; p[4] = '9.90';
  p[5] = '10.00'; p[30] = '20261219095955'; p[33] = '10.20'; p[34] = '9.80';
  return `v_sh600000="${p.join('~')}";`; };

test('接核心链:并行报价/主力+series实进pipeline,wired标注calculated', async () => {
  const r = await runRoutedCoreChain({code: '600000',
    scenario: 'focus-5-10s', symbolCount: 1, now: NOW,
    targetDay: '2026-12-19', seriesPoints: series,
    fetchersByField: {
      quote: {tencent: async () => quoteRec(10.10),
        sina: async () => quoteRec(10.10)},
      mainForce: {eastmoney: async () => eastMain},
    },
    coreArgs: {role: 'view', isTradingDay: true, minutes: 600,
      fetchImpl: async () => resp(sinaLine('10.10')),
      backupFetchImpl: async () => resp(tencentLine('10.10'))}});
  assert.equal(r.quote.status, 'ok'); assert.equal(r.quote.verified, true);
  assert.equal(r.mainForce.verdict, 'usable');
  assert.equal(r.speedAnomaly.kind, 'calculated');
  assert.equal(r.gate, 'not-blocked');
  assert.equal(r.acceptance, 'not-formally-accepted');
  // series 真进核心链（非仅标注），wired 带自算与主力口径
  assert.ok(Array.isArray(r.core.series) && r.core.series.length >= 7);
  assert.ok(r.core.wired.some(x => x.includes('自算calculated')));
  assert.ok(r.core.wired.some(x => x.includes('routedMainForce')));
  assert.ok(r.core.wired.some(x => x.includes('路由序列')));
  assert.ok(r.missing.some(x =>
    x.startsWith('routed-pending-not-wired:mainForce:futu-opend')));
  assert.match(r.summary, /多源并行/);
});

test('接核心链:路由报价与核心链冲突桥门禁blocked,不升级裁决', async () => {
  const r = await runRoutedCoreChain({code: '600000',
    scenario: 'decision-15s', symbolCount: 1, now: NOW,
    targetDay: '2026-12-19', seriesPoints: series,
    fetchersByField: {
      quote: {tencent: async () => quoteRec(11.00, NOW - 5000)},
      mainForce: {eastmoney: async () => eastMain},
    },
    coreArgs: {role: 'view', isTradingDay: true, minutes: 600,
      fetchImpl: async () => resp(sinaLine('10.10')),
      backupFetchImpl: async () => resp(tencentLine('10.10'))}});
  assert.ok(r.coreQuoteConflict);
  assert.equal(r.gate, 'blocked');
  assert.equal(r.usableForDecision, false);
  assert.ok(r.missing.includes('routed-quote-conflict-with-core'));
});

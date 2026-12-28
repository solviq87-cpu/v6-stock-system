// A股统一供数层测试：假回包注入，不联网。验六源复用形状、额度守卫、
// 时点/新鲜度、东财不可用不冒充、桥分发合并与主力门禁、连板署名。
import test from 'node:test'; import assert from 'node:assert/strict';
import { createMarketSupply, SUPPLY_SOURCES, SUPPLY_FIELD_MATRIX,
  classifyFreshness } from '../public/nova/muse-source-supply.mjs';
import { FIELD_SOURCE_REGISTRY, validateRegistry, routeField }
  from '../public/nova/muse-source-field-router.mjs';
import { planParallelDispatch, dispatchFieldParallel, mergeQuoteResults,
  gateMainForceResults } from '../public/nova/muse-source-core-bridge.mjs';

const NOW = Date.parse('2026-12-18T10:00:10+08:00');
const tencentText = () => {
  const f = Array(53).fill('0');
  f[1] = '贵州茅台'; f[2] = '600519'; f[3] = '1516.44'; f[4] = '1500';
  f[5] = '1501'; f[6] = '10000'; f[7] = '6000'; f[8] = '4000';
  for (let i = 0; i < 5; i++) {
    f[9 + i * 2] = String(1516 - i); f[10 + i * 2] = '10';
    f[19 + i * 2] = String(1517 + i); f[20 + i * 2] = '10'; }
  f[30] = '20261218100005'; f[33] = '1520'; f[34] = '1490';
  f[37] = '151644'; f[38] = '0.08'; f[47] = '1650'; f[48] = '1350';
  f[49] = '1.2'; f[50] = '100'; f[51] = '1510';
  return `v_sh600519="${f.join('~')}";`;
};
const sinaText = () => {
  const f = Array(33).fill('0');
  f[0] = '贵州茅台'; f[1] = '1501'; f[2] = '1500'; f[3] = '1516.44';
  f[4] = '1520'; f[5] = '1490'; f[6] = '1516'; f[7] = '1517';
  f[8] = '1000000'; f[9] = '1516440000';
  for (let i = 0; i < 5; i++) {
    f[10 + i * 2] = '1000'; f[11 + i * 2] = String(1516 - i);
    f[20 + i * 2] = '1000'; f[21 + i * 2] = String(1517 + i); }
  f[30] = '2026-12-18'; f[31] = '10:00:08'; f[32] = '00';
  return `var hq_str_sh600519="${f.join(',')}";`;
};
const jsonRes = body => ({ ok: true, status: 200,
  headers: { get: () => null }, json: async () => body,
  text: async () => JSON.stringify(body),
  arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer });
const textRes = text => ({ ok: true, status: 200,
  headers: { get: () => null }, text: async () => text,
  arrayBuffer: async () => new TextEncoder().encode(text).buffer });

function fakeFetch(calls = []) {
  return async url => {
    calls.push(String(url));
    const u = String(url);
    if (u.includes('web.sqt.gtimg.cn')) return textRes(tencentText());
    if (u.includes('hq.sinajs.cn')) return textRes(sinaText());
    if (u.includes('fflow/kline')) return jsonRes({ data: {
      code: '600519', name: '贵州茅台',
      klines: ['2026-12-18 10:00,1000,-200,-300,500,500'] } });
    if (u.includes('getAllStockChanges')) return jsonRes({ data: {
      dt: '20261218100000', tc: 1,
      allstock: [{ tm: 100000, c: '600519', m: 1, n: '贵州茅台', t: 8201,
        i: '0.01,1516.44,0.01' }] } });
    if (u.includes('getAllBKChanges')) return jsonRes({ data: {
      dt: '20261218100000', tc: 1,
      allbk: [{ c: 'BK0001', m: 90, n: '白酒', u: 1.5, zjl: 100, ct: 3 }] } });
    if (u.includes('api.ashareapi.com/v1/quote')) return jsonRes({ ok: true,
      source: 'multi', data: [{ date: '2026-12-18', open: 1501, last: 1516.44,
        high: 1520, low: 1490, volume: 10000, amount: 1516440000,
        turnover: 0.08 }] });
    if (u.includes('api.ashareapi.com/v1/changedist')) return jsonRes({
      ok: true, source: 'multi', structured: [{ '上涨': '1631', '下跌': '3726',
        '平盘': '226', '涨停': '57', '跌停': '22', '停牌': '5' }] });
    throw new Error(`unexpected-url:${u}`);
  };
}
const supply = (calls, extra = {}) => createMarketSupply({
  fetchImpl: fakeFetch(calls), now: () => NOW, sleep: async () => {}, ...extra });

test('六源总表与字段矩阵齐全且都在路由注册表', () => {
  assert.deepEqual(SUPPLY_SOURCES.map(s => s.id),
    ['tencent', 'sina', 'eastmoney', 'ashareapi-cloud-plugin',
     'easytick-nokey', 'lianban-ccby']);
  for (const s of SUPPLY_SOURCES) {
    assert.ok(FIELD_SOURCE_REGISTRY.some(x => x.id === s.id), s.id);
    for (const k of ['authorization', 'quota', 'timing', 'stability', 'adapter'])
      assert.ok(s[k]?.length > 4, `${s.id}.${k}`);
  }
  for (const [field, row] of Object.entries(SUPPLY_FIELD_MATRIX))
    assert.deepEqual(Object.keys(row).sort(),
      SUPPLY_SOURCES.map(s => s.id).sort(), field);
  assert.equal(SUPPLY_FIELD_MATRIX.mainForce.tencent, 'proxy-rejected');
  assert.equal(SUPPLY_FIELD_MATRIX.mainForce['ashareapi-cloud-plugin'], 'locked');
  assert.equal(validateRegistry().ok, true);
});

test('连板网进路由:盘后候选pending不分发,盘中不出现', () => {
  const daily = routeField('daily', { scenario: 'daily-postclose' });
  const lb = daily.candidates.find(x => x.sourceId === 'lianban-ccby');
  assert.ok(lb); assert.equal(lb.readyNow, false);
  assert.equal(lb.countsAsIndependentBackup, false);
  const plan = planParallelDispatch({ scenario: 'daily-postclose',
    fields: ['daily'] });
  assert.ok(plan.notDispatched.daily.some(x =>
    x.sourceId === 'lianban-ccby' && x.reason === 'pending-not-wired'));
  const intra = routeField('daily', { scenario: 'decision-15s' });
  assert.ok(!intra.candidates.some(x => x.sourceId === 'lianban-ccby'));
});

test('腾讯+新浪报价经桥并行合并:独立源同时点一致才verified', async () => {
  const s = supply([]);
  const ctx = { code: '600519', market: 'sh', targetDay: '2026-12-18',
    scenario: 'focus-5-10s' };
  const plan = planParallelDispatch({ scenario: 'focus-5-10s',
    symbolCount: 1, fields: ['quote'] });
  const results = await dispatchFieldParallel('quote', plan.dispatch.quote,
    s.fetchersByField(ctx).quote, { ...ctx, timeoutMs: 5000 });
  const merged = mergeQuoteResults(results, { code: '600519', now: NOW,
    maxAgeMs: 60_000 });
  assert.equal(merged.status, 'ok'); assert.equal(merged.verified, true);
  assert.deepEqual(merged.agreeingSources, ['sina']);
  const t = results.find(r => r.sourceId === 'tencent').record;
  assert.equal(t.supply.freshness, 'fresh');
  assert.equal(t.book.unit, 'lots'); assert.equal(t.proxy.kind,
    'proxy-not-main-force-net-inflow');
  assert.deepEqual(s.healthySourceIds(), ['sina', 'tencent']);
});

test('东财分钟主力过主力门禁;异动/板块异动带时点', async () => {
  const s = supply([]);
  const ctx = { code: '600519', market: 'sh', targetDay: '2026-12-18' };
  const plan = planParallelDispatch({ scenario: 'focus-5-10s',
    symbolCount: 1, fields: ['mainForce', 'stockAnomaly'] });
  const mf = await dispatchFieldParallel('mainForce',
    plan.dispatch.mainForce, s.fetchersByField(ctx).mainForce, ctx);
  const gate = gateMainForceResults(mf, { scenario: 'focus-5-10s',
    code: '600519', date: '2026-12-18' });
  assert.equal(gate.batch.status, 'ok');
  assert.equal(gate.acceptedMeta[0].source, 'eastmoney');
  const sa = await s.stockAnomalyEastmoney();
  assert.equal(sa.rows[0].typeLabel, '火箭发射');
  assert.equal(sa.supply.asOf, Date.parse('2026-12-18T10:00:00+08:00'));
  const ba = await s.boardAnomalyEastmoney();
  assert.equal(ba.rows[0].mainNetYuan, 100 * 10000);
});

test('东财502判不可用不返空冒充,健康降级且不换镜像', async () => {
  const calls = [];
  const s = createMarketSupply({ now: () => NOW, sleep: async () => {},
    fetchImpl: async u => { calls.push(String(u));
      return { ok: false, status: 502, headers: { get: () => null } }; } });
  await assert.rejects(() => s.mainForceEastmoney({ code: '600519' }),
    e => e.supplyUnavailable?.available === false
      && e.supplyUnavailable.data === null);
  assert.equal(s.healthSnapshot().eastmoney.state, 'degraded');
  assert.ok(calls.every(u => u.includes('push2.eastmoney.com')));
});

test('ashareapi日级+涨跌家数:无时刻不冒充实时,额度守卫封顶', async () => {
  const s = supply([]);
  const d = await s.dailyAshare({ code: '600519', market: 'sh' });
  assert.equal(d.granularity, 'daily'); assert.equal(d.at, null);
  assert.equal(d.supply.freshness, 'no-timestamp');
  const b = await s.breadthAshare();
  assert.equal(b.up, 1631); assert.equal(b.date, null);
  for (let i = 0; i < 3; i++) await s.breadthAshare();
  assert.equal(await s.breadthAshare(), null); // 5次/分封顶
  assert.equal(s.ashareQuota().usable, false);
});

test('EasyTick只收行:额度/过期/主力字段拒绝,无行不取数', async () => {
  const calls = []; const s = supply(calls);
  const ok = s.ingestEasyTick({ symbol: '600519.SH', last: 1516.44,
    volume: 100, amount: 1000, quoteTs: NOW - 60_000 });
  assert.equal(ok.price, 1516.44); assert.equal(calls.length, 0);
  assert.equal(s.ingestEasyTick({ symbol: '600519.SH', last: 1,
    quoteTs: NOW - 3600_000 }).usable, false);
  assert.equal(s.ingestEasyTick({ symbol: '600519.SH', last: 1,
    quoteTs: NOW, mainForceNet: 1 }).status, 'invalid');
  const full = supply([], { easytickCalls: {
    symbols: Array.from({ length: 60 }, () => NOW - 1000) } });
  assert.equal(full.ingestEasyTick({ symbol: '600519.SH', last: 1,
    quoteTs: NOW }).status, 'quota-exhausted');
  assert.equal(await s.fetchersByField({ code: '600519' })
    .quote['easytick-nokey'](), null);
});

test('连板网只收行且强制署名;畸形行拒绝', async () => {
  const s = supply([]);
  const r = s.ingestLianban({ code: '600519', date: '2026-12-18',
    ladder: 3, theme: '白酒' });
  assert.match(r.attribution, /连板网.*CC BY 4\.0/);
  assert.match(r.supply.attribution, /连板网/);
  assert.equal(s.ingestLianban(null).usable, false);
  assert.equal(await s.fetchersByField({ code: '600519' })
    .daily['lianban-ccby'](), null);
});

test('新鲜度分类:15秒决策档/无时点/未来时点', () => {
  assert.equal(classifyFreshness(NOW - 10_000, NOW, 'decision-15s').freshness,
    'fresh');
  assert.equal(classifyFreshness(NOW - 60_000, NOW, 'decision-15s').freshness,
    'stale');
  assert.equal(classifyFreshness(NOW - 60_000, NOW, 'full-market-10m').freshness,
    'fresh');
  assert.equal(classifyFreshness(NOW - 86400_000, NOW, 'crosscheck').freshness,
    'daily-or-crosscheck');
  assert.equal(classifyFreshness(NOW - 86400_000, NOW, 'daily-postclose').freshness,
    'daily-or-crosscheck');
  assert.equal(classifyFreshness(null, NOW).freshness, 'no-timestamp');
  assert.equal(classifyFreshness(NOW + 60_000, NOW).freshness, 'future');
});

test('批量报价:覆盖/缺失如实,新浪抽样校验计数', async () => {
  const s = supply([]);
  const r = await s.quoteBatch(['sh600519', 'bad']);
  assert.equal(r.status, 'ok'); assert.equal(r.requested, 1);
  assert.equal(r.received, 1); assert.deepEqual(r.missing, []);
  assert.equal(r.sinaCrosscheck.agree, 1);
  assert.equal((await s.quoteBatch([])).status, 'missing');
});

test('判定真源：拒绝信封行不入供数', () => {
  const s = createMarketSupply({ fetchImpl: async () => { throw 0; } });
  const r = s.ingestLianban({ code: '600000', date: '2026-12-18',
    ok: false });
  assert.equal(r.status, 'rejected'); assert.equal(r.usable, false);
});

test('02供数切换:腾讯批量抛错切新浪补缺,行标failover不冒充主源', async () => {
  const s = createMarketSupply({ now: () => NOW, sleep: async () => {},
    fetchImpl: async url => {
      if (String(url).includes('gtimg')) throw new Error('tencent-down');
      if (String(url).includes('hq.sinajs.cn')) return textRes(sinaText());
      throw new Error('unexpected'); } });
  const r = await s.quoteBatch(['sh600519'], { targetDay: '2026-12-18' });
  assert.equal(r.status, 'ok'); assert.equal(r.received, 1);
  assert.deepEqual(r.missing, []); assert.equal(r.rows[0].source, 'sina');
  assert.equal(r.rows[0].failover, true);
  assert.equal(r.failover.filled, 1);
  assert.equal(r.failover.reason, 'primary-empty');
  assert.equal(s.healthSnapshot().tencent.state, 'degraded');
});

test('02供数切换:双源全挂如实missing不填零', async () => {
  const s = createMarketSupply({ now: () => NOW, sleep: async () => {},
    fetchImpl: async () => { throw new Error('all-down'); } });
  const r = await s.quoteBatch(['sh600519'], { targetDay: '2026-12-18' });
  assert.equal(r.status, 'missing'); assert.equal(r.received, 0);
  assert.deepEqual(r.missing, ['600519']); assert.equal(r.failover.filled, 0);
});

test('02供数切换:连续3失败熔断跳过坏源,冷却后探活', async () => {
  let nowMs = NOW, calls = 0;
  const s = createMarketSupply({ now: () => nowMs, sleep: async () => {},
    fetchImpl: async url => { calls++;
      if (String(url).includes('gtimg')) throw new Error('down');
      return textRes(sinaText()); } });
  for (let i = 0; i < 3; i++)
    assert.equal(await s.quoteTencent({ code: '600519', market: 'sh' }), null);
  assert.equal(s.circuitOpen('tencent'), true);
  assert.ok(!s.dispatchableSourceIds().includes('tencent'));
  assert.ok(s.dispatchableSourceIds().includes('sina'));
  const before = calls;
  const f = s.fetchersByField({ code: '600519', market: 'sh',
    targetDay: '2026-12-18' });
  assert.equal(await f.quote.tencent(), null);
  assert.equal(calls, before); // 熔断期不打坏源
  const sinaRow = await f.quote.sina(); // 备源照常供数
  assert.equal(sinaRow.source, 'sina');
  nowMs += 31_000; // 冷却后放行探活(仍失败则续熔断)
  assert.equal(s.circuitOpen('tencent'), false);
  assert.equal(await s.fetchersByField({ code: '600519', market: 'sh' })
    .quote.tencent(), null);
  assert.ok(calls > before);
  assert.equal(s.circuitOpen('tencent'), true);
});

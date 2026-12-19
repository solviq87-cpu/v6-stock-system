// 326模块12(source供数):统一供数真驱动路由核心链。假回包注入不联网。
// 此前 hub 只转出口、页面只注入 quote 两源,mainForce/stockAnomaly/
// orderBook5/focus 无取数器;现经 runMarketSupplyCoreChain 一次打通,
// 且 quote/orderBook5/focus 同源只取一次、桥 ctx 不被旧 ctx 串股。
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runMarketSupplyCoreChain, MARKET_SUPPLY_WIRING }
  from '../public/nova/muse-integration-hub.mjs';
import { createMarketSupply } from '../public/nova/muse-source-supply.mjs';

const NOW = Date.parse('2026-12-18T10:00:10+08:00');
const tencentText = () => {
  const f = Array(53).fill('0');
  f[1] = '贵州茅台'; f[2] = '600519'; f[3] = '1516.44'; f[4] = '1500';
  f[5] = '1501'; f[6] = '10000';
  for (let i = 0; i < 5; i++) {
    f[9 + i * 2] = String(1516 - i); f[10 + i * 2] = '10';
    f[19 + i * 2] = String(1517 + i); f[20 + i * 2] = '10'; }
  f[30] = '20261218100005'; f[33] = '1520'; f[34] = '1490';
  f[37] = '151644'; f[47] = '1650'; f[48] = '1350'; f[49] = '1.2';
  return `v_sh600519="${f.join('~')}";`;
};
const sinaText = () => {
  const f = Array(33).fill('0');
  f[0] = '贵州茅台'; f[1] = '1501'; f[2] = '1500'; f[3] = '1516.44';
  f[4] = '1520'; f[5] = '1490'; f[8] = '1000000'; f[9] = '1516440000';
  for (let i = 0; i < 5; i++) {
    f[10 + i * 2] = '1000'; f[11 + i * 2] = String(1516 - i);
    f[20 + i * 2] = '1000'; f[21 + i * 2] = String(1517 + i); }
  f[30] = '2026-12-18'; f[31] = '10:00:08'; f[32] = '00';
  return `var hq_str_sh600519="${f.join(',')}";`;
};
const jsonRes = body => ({ ok: true, status: 200,
  headers: { get: () => null }, json: async () => body,
  text: async () => JSON.stringify(body),
  arrayBuffer: async () =>
    new TextEncoder().encode(JSON.stringify(body)).buffer });
const textRes = text => ({ ok: true, status: 200,
  headers: { get: () => null }, text: async () => text,
  arrayBuffer: async () => new TextEncoder().encode(text).buffer });

function fakeFetch(calls) {
  return async url => {
    const u = String(url); calls.push(u);
    if (u.includes('web.sqt.gtimg.cn')) return textRes(tencentText());
    if (u.includes('hq.sinajs.cn')) return textRes(sinaText());
    if (u.includes('fflow/kline')) return jsonRes({ data: {
      code: '600519', klines: ['2026-12-18 10:00,1000,-200,-300,500,500'] } });
    if (u.includes('getAllStockChanges')) return jsonRes({ data: {
      dt: '20261218100000', tc: 1,
      allstock: [{ tm: 100000, c: '600519', m: 1, n: '贵州茅台',
        t: 8201, i: '0.01,1516.44,0.01' }] } });
    throw new Error(`unexpected-url:${u}`);
  };
}

test('供数驱动核心链:五字段真分发,同源报价只取一次,pending不分发', async () => {
  const calls = [];
  const r = await runMarketSupplyCoreChain({
    supplyOpts: { fetchImpl: fakeFetch(calls), now: () => NOW,
      sleep: async () => {} },
    code: '600519', market: 'sh', scenario: 'focus-5-10s',
    targetDay: '2026-12-18', now: NOW, timeoutMs: 5000,
    fields: ['quote', 'orderBook5', 'mainForce', 'stockAnomaly', 'focus'],
    runCoreChainImpl: async args => ({ status: 'partial',
      quote: { code: args.code, price: 1516.44,
        date: '2026-12-18', time: '10:00:05',
        at: Date.parse('2026-12-18T10:00:05+08:00') },
      summary: 'core-stub' }),
  });
  for (const f of ['quote', 'orderBook5', 'mainForce', 'stockAnomaly', 'focus'])
    assert.ok(r.fieldEvidence[f].okSources.length >= 1, `${f} 无 ok 源`);
  assert.equal(r.quote.status, 'ok'); assert.equal(r.quote.verified, true);
  assert.equal(r.mainForce.verdict, 'usable');
  assert.equal(calls.filter(u => u.includes('web.sqt.gtimg.cn')).length, 1,
    '腾讯报价被 quote/orderBook5/focus 重复取数');
  assert.equal(calls.filter(u => u.includes('hq.sinajs.cn')).length, 1,
    '新浪报价被重复取数');
  assert.ok(r.missing.some(x => x.startsWith('routed-pending-not-wired:quote:')),
    'pending 源须如实登记不分发');
  assert.deepEqual(r.supplyHealthySourceIds,
    ['eastmoney', 'sina', 'tencent']);
  assert.equal(MARKET_SUPPLY_WIRING.routedCoreChainDriver, true);
  assert.equal(MARKET_SUPPLY_WIRING.signoffDelta, 0);
});

test('桥 ctx 覆盖建表旧 ctx:不串股', async () => {
  const calls = [];
  const s = createMarketSupply({ fetchImpl: fakeFetch(calls),
    now: () => NOW, sleep: async () => {} });
  const fetchers = s.fetchersByField({ code: '000001', market: 'sz',
    targetDay: '2026-12-17', scenario: 'focus-5-10s' });
  const rec = await fetchers.quote.tencent({ code: '600519', market: 'sh',
    targetDay: '2026-12-18', scenario: 'focus-5-10s' });
  assert.equal(rec.code, '600519');
  assert.ok(calls[0].includes('600519'));
});

test('正式入口与候选页均接统一供数取数面', () => {
  for (const f of ['muse-live.html', 'muse-candidate.html']) {
    const html = readFileSync(
      new URL(`../public/nova/${f}`, import.meta.url), 'utf8');
    assert.match(html, /createMarketSupply\(\{ fetchImpl:/, f);
    // 06接线:不再展开后 quote 直连覆盖,整表走供数单例+可分发源
    assert.match(html,
      /fetchersByField: coreMarketSupply\.fetchersByField\(/, f);
    assert.match(html, /dispatchableSourceIds\(\)/, f);
  }
});

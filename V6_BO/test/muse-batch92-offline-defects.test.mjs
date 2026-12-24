// batch92 原反例回归:接线/执行层红队探针实证缺陷整改。
// 对象为 batch88-91 未覆盖的派发缓存/入口挂载/执行层/生产者/
// 字段路由/账本供数/中央 hub/服务端入口;不扩 research/指标。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBatchDispatcherD }
  from '../public/nova/muse-dispatch-cache-d.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { createP1b82Execution }
  from '../public/nova/muse-p1b82-execution.mjs';
import { produceP3bc21Evidence }
  from '../public/nova/muse-p3bc21-producer.mjs';
import { routeField, healthySourceIdsFromProbes,
  evaluateSourceRetention, validateRegistry }
  from '../public/nova/muse-source-field-router.mjs';
import { ledger26Report }
  from '../public/nova/muse-p1a-p1b-ledger26-supply.mjs';
import { produceP2A52Payloads, feedP2A52FromProducers }
  from '../public/nova/muse-p2a-producer-feed.mjs';
import { cardGapCentral, createP1bBackend10HubBackend }
  from '../public/nova/muse-integration-hub.mjs';
import { createP2bServerEntry }
  from '../server/muse-server-p2b-entry.mjs';

test('1 批量缓存键:非字符串 id 不与字符串撞键串号', () => {
  const d = createBatchDispatcherD(
    (id) => ({ id, t: typeof id }));
  const r = d.dispatchBatch([1, '1', null, 'null', {}, 'x', 'x']);
  assert.deepEqual(r.results.map((x) => x.t),
    ['number', 'string', 'object', 'string', 'object',
      'string', 'string']);
  assert.equal(r.results[5], r.results[6]); // 字符串同号仍去重
  assert.equal(r.stats.unique, 6);
  assert.equal(r.stats.cacheHits, 1);
});

test('2 批量单项异常:不拖垮整批,yield 抛错不丢结果', async () => {
  const d = createBatchDispatcherD((id) => {
    if (id === 'b') throw new Error('boom');
    return { id, ok: true };
  });
  const r = d.dispatchBatch(['a', 'b', 'c']);
  assert.equal(r.results[0].ok, true);
  assert.equal(r.results[1].state, 'undecided');
  assert.equal(r.results[1].ok, false);
  assert.equal(r.results[2].ok, true);
  assert.equal(r.stats.errors, 1);
  const r2 = await d.dispatchBatchAsync(['a', 'c'], {
    chunkSize: 1, yieldFn: () => { throw new Error('y'); } });
  assert.deepEqual(r2.results.map((x) => x.id), ['a', 'c']);
  assert.equal(r2.stats.yieldFailures, 1);
});

test('3 入口挂载:null/非对象 opts 不抛错,fail-closed', () => {
  for (const opts of [null, 'x', 42, []]) {
    const m = createLiveEntryMount(opts);
    assert.equal(m.dispatchLive('NOPE999', {}).ok, false);
    assert.equal(m.realPayloadSnapshot().hasPayloads, false);
  }
});

test('4 p1b82 执行层:null opts 不抛,日志参数钳制', () => {
  const e = createP1b82Execution(null);
  assert.equal(e.status().state, 'ready');
  assert.equal(e.status().persistence, 'memory-only');
  const e2 = createP1b82Execution(
    { maxEntries: 1e15, storageKey: 'x'.repeat(100000) });
  assert.equal(e2.status().maxEntries, 50000);
  assert.ok(e2.status().storageKey.length <= 128);
});

test('5 p3bc21 生产者:null 入参/options 不抛,如实 missing', () => {
  for (const input of [null, 'x', { options: null },
    { archive: 'x', options: null }]) {
    const r = produceP3bc21Evidence(input);
    assert.equal(r.ok, false);
    assert.ok(r.counts.missing > 0);
  }
});

test('6 字段路由:options/registry/healthy 形态非法不抛不误判', () => {
  assert.equal(routeField('quote', null).status, 'ok');
  assert.equal(routeField('quote', { registry: null }).status, 'ok');
  // healthy 传字符串不得被拆字符集静默全不健康冒充 pending
  const r = routeField('quote', { healthySourceIds: 'eastmoney' });
  assert.equal(r.primary?.sourceId, 'tencent');
  const r2 = routeField('quote',
    { healthySourceIds: ['eastmoney', 42, null] });
  assert.equal(r2.primary?.sourceId, 'eastmoney');
});

test('7 探针健康:空体/ok字符串/模拟/未知源不计 healthy', () => {
  assert.deepEqual([...healthySourceIdsFromProbes({
    eastmoney: {}, tencent: { ok: true }, sina: { ok: 'true' },
    nosuch: { ok: true }, baostock: { ok: true, simulated: true },
    futu: { ok: false } })], ['tencent']);
});

test('8 源保留/注册表自检:畸形源不抛错判不可用', () => {
  assert.equal(evaluateSourceRetention(null).retained, false);
  assert.equal(evaluateSourceRetention('x').retained, false);
  assert.equal(validateRegistry(null).ok, false);
  assert.equal(validateRegistry('x').ok, false);
  const bad = [{ id: 'x', upstreamFamily: 'x',
    capabilities: { quote: { role: 'primary', kind: 'native' } } }];
  assert.equal(validateRegistry(bad).ok, false);
  assert.equal(evaluateSourceRetention(bad[0]).retained, false);
  assert.equal(routeField('quote', { registry: bad }).status,
    'missing');
});

test('9 ledger26 报告:null 入参/c1/b1 不抛,如实未供数', () => {
  for (const input of [null, 'x', { c1: null, b1: null },
    { c1: 'x', b1: [] }]) {
    const r = ledger26Report(input);
    assert.equal(r.total, 26);
    assert.ok(r.items.every((i) => i.supplied === false));
  }
});

test('10 p2a52 供数:ctx=null 不抛,如实不成功', () => {
  assert.equal(produceP2A52Payloads({}, null).success, false);
  assert.equal(feedP2A52FromProducers({}, null).success, false);
  assert.equal(feedP2A52FromProducers(null, null).success, false);
});

test('11 cardGapCentral:ctx=null 不抛,40 卡如实', () => {
  const r = cardGapCentral({}, null);
  assert.equal(r.cards, 40);
  assert.equal(r.signoffDelta, 0);
  assert.equal(cardGapCentral(null, null).cards, 40);
});

test('12 p2b 服务端入口:null opts 走明确 auth 必注入错误', () => {
  assert.throws(() => createP2bServerEntry(null),
    /必须注入 createServerAuth/);
  assert.throws(() => createP2bServerEntry('x'),
    /必须注入 createServerAuth/);
});

test('13 backend10 hub 后端:config=null 不抛', () => {
  const b = createP1bBackend10HubBackend(null);
  assert.equal(typeof b.dispatch, 'function');
});

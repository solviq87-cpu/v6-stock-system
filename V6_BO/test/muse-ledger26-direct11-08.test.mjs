// 08再下一波：11条未登记路由宿主直供形状预埋专项。
// 合成样本只证明形状/落账桥自洽，countsAsReal=false 不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DIRECT11_IDS, DIRECT11_SHAPES, direct11Shapes,
  validateDirect11, direct11FromHost, supplyDirect11 }
  from '../public/nova/muse-ledger26-direct11-08.mjs';
import { ledger26Handoff, createP1aSupplyLedger }
  from '../public/nova/muse-p1a-p1b-ledger26-supply.mjs';

const AT = Date.parse('2026-12-19T10:00:00Z');
const DAY = '2026-12-19';
const hostAll = () => ({
  EV09: { poolId: '13', day: DAY, modelVersion: 'v1',
    learningProfileDay: '2026-12-18' },
  EV10: { day: DAY, inputCodes: ['600000', '000001'],
    keptCodes: ['600000'], invalidatedCodes: ['000001'] },
  R14: { runId: 'r1', startedAt: AT,
    lines: [{ at: AT, level: 'info', text: 'start' }] },
  R15: { strategyId: 's1', params: { threshold: 0.5 },
    scanning: false, lastScanAt: AT, scannedCount: 8,
    denominator: 10 },
  R18: { day: DAY, signals: [{ id: 'a', code: '600000', hit: true }] },
  REVIEW09: { day: DAY, batchId: 'b1',
    rows: [{ code: '600000', selected: true, hit: true }] },
  REVIEW11: { day: DAY, strategyId: 's1',
    rows: [{ id: 'w1', returnPct: 2 }] },
  REVIEW13: { day: DAY, archiveDay: '2026-12-18', source: 'x',
    archiveId: 'a1', rows: [{ id: 'r1', code: '600000' }] },
  R20: { rows: [{ id: 'a1', strategyId: 'alpha', returnPct: 4,
    day: '2026-12-18' }] },
  REVIEW12: { day: DAY, planDay: '2026-12-22', planSource: 'p',
    rows: [{ code: '600000', watch: true, score: 9 }] },
  C26: { code: '600000', provider: 'x',
    rows: [{ id: 'r1', day: '2026-12-18', close: 10 }] },
});

test('形状注册表与交接清单未登记11条同源不漂移', () => {
  assert.deepEqual([...DIRECT11_IDS],
    ledger26Handoff().unregisteredRoutes);
  assert.equal(DIRECT11_SHAPES.length, 11);
  for (const s of DIRECT11_SHAPES) {
    assert.equal(s.route, null, s.id);
    assert.ok(s.method && s.entry && s.required.length >= 3, s.id);
    assert.ok(s.sampleExport.length >= 3, s.id);
    assert.equal(s.countsAsReal, false, s.id);
  }
  assert.equal(direct11Shapes().formallyAcceptedNew, 0);
});

test('缺供：空宿主11条全missing逐项列字段，supply不调用c1', () => {
  const r = direct11FromHost({}, { at: AT });
  assert.deepEqual(r.missingIds, [...DIRECT11_IDS]);
  assert.deepEqual(r.readyIds, []);
  for (const i of r.items) assert.ok(i.missing.length >= 3, i.id);
  let calls = 0;
  const spy = new Proxy({}, { get: () => () => { calls++; } });
  const s = supplyDirect11(spy, {}, { at: AT });
  assert.equal(calls, 0);
  assert.deepEqual(s.recordedIds, []);
  // 路由表不能冒充直供
  const rt = direct11FromHost({ '/api/state': { EV09: {} } });
  assert.deepEqual(rt.ignoredRouteKeys, ['/api/state']);
  assert.deepEqual(rt.missingIds, [...DIRECT11_IDS]);
});

test('直供齐备11条ready并经既有c1入口落账recorded', () => {
  const host = hostAll();
  const r = direct11FromHost(host, { at: AT });
  assert.deepEqual(r.readyIds, [...DIRECT11_IDS],
    JSON.stringify(r.items.filter(i => i.state !== 'ready')));
  const L = createP1aSupplyLedger();
  const s = supplyDirect11(L, host, { at: AT });
  assert.deepEqual(s.recordedIds, [...DIRECT11_IDS],
    JSON.stringify(s.results.filter(x => !x.recorded)));
  assert.equal(s.countsAsReal, false);
  // 落账后既有回读面可达（EV09 账本7派发 ready）
  assert.equal(L.dispatchLedger7('EV09',
    { poolId: '13', day: DAY }).state, 'ready');
  assert.equal(L.readReview09('b1').state, 'produced');
  assert.equal(L.readC26('600000').state, 'produced');
});

test('逐条形状反例：缺字段missing/错形状invalid不落账', () => {
  const cases = [
    ['EV09', { poolId: '99', day: DAY, modelVersion: 'v',
      learningProfileDay: '2026-12-20' }, 'invalid'],
    ['EV09', { poolId: '13', day: DAY }, 'missing'],
    ['EV10', { day: DAY, inputCodes: ['600000', '000001'],
      keptCodes: ['600000'], invalidatedCodes: [] }, 'invalid'],
    ['R14', { runId: 'r', startedAt: AT, source: 'push-log',
      lines: [{ at: AT, level: 'info', text: 'x' }] }, 'invalid'],
    ['R15', { strategyId: 's', params: {}, scanning: false,
      lastScanAt: AT, scannedCount: 11, denominator: 10 },
      'invalid'],
    ['R18', { day: DAY, signals: [{ id: 'a', code: '600000' }] },
      'missing'],
    ['REVIEW09', { day: DAY, rows: [{ code: '600000',
      selected: false, hit: true }] }, 'invalid'],
    ['REVIEW11', { day: DAY, strategyId: 's',
      rows: [{ id: 'w', win: true, returnPct: -1 }] }, 'invalid'],
    ['REVIEW13', { day: DAY, archiveDay: '2026-12-20', source: 'x',
      archiveId: 'a', rows: [{ id: 'r', code: '600000' }] },
      'invalid'],
    ['R20', { rows: [{ id: 'a', strategyId: 's', day: DAY }] },
      'missing'],
    ['REVIEW12', { day: DAY, planDay: DAY, planSource: 'p',
      rows: [{ code: '600000', watch: true }] }, 'invalid'],
    ['C26', { code: '600000', provider: 'x',
      rows: [{ id: 'r', code: '000001', day: DAY, close: 0 }] },
      'invalid'],
  ];
  for (const [id, payload, state] of cases) {
    const v = validateDirect11(id, payload, { at: AT });
    assert.equal(v.state, state, `${id}:${JSON.stringify(v)}`);
    assert.ok(v.missing.length + v.invalid.length > 0, id);
  }
  // 信封拒绝/模拟标记不 ready
  assert.equal(validateDirect11('EV09',
    { ...hostAll().EV09, ok: false }).state, 'invalid');
  assert.equal(validateDirect11('C26',
    { ...hostAll().C26, simulated: true }).state, 'invalid');
  // 未知编号 invalid；未来日有锚点才判
  assert.equal(validateDirect11('C03', {}).state, 'invalid');
  assert.equal(validateDirect11('EV10',
    { ...hostAll().EV10, day: '2026-12-25' },
    { at: AT }).state, 'invalid');
  assert.equal(validateDirect11('EV10',
    { ...hostAll().EV10, day: '2026-12-25' }).futureCheck,
    'skipped-no-at-anchor');
});

test('部分直供：ready落账、missing/invalid不连带造数', () => {
  const L = createP1aSupplyLedger();
  const host = { EV09: hostAll().EV09,
    C26: { code: '600000' }, '/api/state': {} };
  const s = supplyDirect11(L, host, { at: AT });
  assert.deepEqual(s.recordedIds, ['EV09']);
  assert.ok(s.missingIds.includes('C26'));
  assert.equal(s.missingIds.length, 10);
  assert.deepEqual(s.ignoredRouteKeys, ['/api/state']);
  // c1 未供给：ready 条目如实 missing 入口，不自建账本
  const noC1 = supplyDirect11(null, { EV09: hostAll().EV09 },
    { at: AT });
  assert.deepEqual(noC1.recordedIds, []);
  assert.match(noC1.results[0].missing[0], /入口未供给/);
});

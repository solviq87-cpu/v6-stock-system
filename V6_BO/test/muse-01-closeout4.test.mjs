import test from 'node:test';
import assert from 'node:assert/strict';
import { produceEV14, produceEV08, assessCloseout4,
  assessLoginTruth } from '../public/nova/muse-01-closeout4.mjs';
import { deriveP1aLiveSupply }
  from '../public/nova/muse-p1a-live-supply.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

test('EV14: fetched表缺登录路由→五要素生产;齐备不假造', () => {
  const p = produceEV14({ '/api/state': { day: '2026-12-18' } });
  assert.equal(p.missingItems.length, 1);
  assert.match(p.missingItems[0], /FN048/);
  assert.ok(p.errorText && p.cause && p.impact
    && p.recheckCondition);
  assert.equal(produceEV14({
    '/api/lock/pending-status': { pendingCount: 0 },
    '/api/devices': { count: 0, devices: [] } }), null);
});

test('EV08: not-run/unjudged/zero-hit/has-rows不混同', () => {
  assert.equal(produceEV08({}).poolState, 'not-run');
  assert.equal(produceEV08({ '/api/pool': { items: [1] } })
    .poolState, 'unjudged');
  assert.equal(produceEV08({ '/api/pool':
    { items: [], ran: true, judged: true } }).poolState,
    'zero-hit');
  const h = produceEV08({ '/api/pool':
    { items: [{ code: '600000' }], ran: true, judged: true } });
  assert.equal(h.poolState, 'has-rows'); assert.equal(h.rowCount, 1);
});

test('四号评估: EV14/EV08 fetched ready, FN外部最后一步', () => {
  const table = { '/api/state': { day: '2026-12-18' },
    '/api/pool': { items: [{ code: '600000' }],
      ran: true, judged: true } };
  const a = assessCloseout4(table, { sourceKind: 'fetched',
    fetchAttempts: ['/api/pool', '/api/lock/pending-status',
      '/api/devices'].map(route => ({ route,
        at: '2026-12-19T23:00:00+08:00', result: 'ok' })) });
  const by = Object.fromEntries(a.rows.map(r => [r.id, r]));
  assert.equal(by.EV14.state, 'ready');
  assert.equal(by.EV08.state, 'ready');
  assert.deepEqual([...a.trulyCompleteIds].sort(),
    ['EV08', 'EV14']);
  assert.equal(by.FN072.state, 'retired');
  assert.match(by.FN072.lastStep, /取消/);
  assert.match(by.FN048.lastStep, /本人登录/);
  // manual 不升级
  const m = assessLoginTruth('FN072',
    { '/api/lock/pending-status':
      { pendingCount: 0, nowAt: '2026-12-19T00:00:00Z' } },
    { sourceKind: 'manual' });
  assert.equal(m.state, 'retired');
  const f = assessLoginTruth('FN072',
    { '/api/lock/pending-status':
      { pendingCount: 0, nowAt: '2026-12-19T00:00:00Z' } },
    { sourceKind: 'fetched' });
  assert.equal(f.state, 'retired'); assert.equal(f.ok, false);
});

test('正式入口供数面: deriveP1aLiveSupply supplyById含EV14/EV08', () => {
  const s = deriveP1aLiveSupply(
    { '/api/state': { day: '2026-12-18' } },
    { tradeDay: '2026-12-18' });
  assert.ok(s.supplyById.EV14);
  assert.equal(s.supplyById.EV08.poolState, 'not-run');
});

// 01闭环续:正式入口 fetched 实跑(页面同路 executionSupply)。
// 影子补充证据与 owner 同供 supplyById 后 EV14/EV08 live.ok
// 真达;EV08 not-run 影子拒绝不计通过;FN072/FN048 missing
// 外部最后一步。pool 回包为隔离夹具,只验组装链,不冒充
// 真实池运行回包,不自报转完整(中央裁决)。
test('正式入口: EV14/EV08 live.ok, FN外部, not-run不通过', () => {
  const run = (fetched) => {
    const mount = createLiveEntryMount({
      getSessionRole: () => 'edit',
      getCtx: () => ({ tradeDay: '2026-12-18' }),
      executionSupply: (id, meta) =>
        meta?.sourceKind === 'fetched' && !meta.stale
          ? deriveP1aLiveSupply(fetched,
              { tradeDay: '2026-12-18' }) : {} });
    return Object.fromEntries(
      ['EV14', 'EV08', 'FN072', 'FN048'].map(id =>
        [id, mount.dispatchLive(id, { fetchedByRoute: fetched })]));
  };
  const ran = run({ '/api/state': { day: '2026-12-18' },
    '/api/pool': { items: [{ code: '600000' }],
      ran: true, judged: true } });
  assert.equal(ran.EV14.ok, true);
  assert.equal(ran.EV14.countingVerdict, 'ready');
  assert.equal(ran.EV08.ok, true);
  assert.equal(ran.EV08.countingVerdict, 'ready');
  assert.equal(ran.FN072.ok, false);
  assert.equal(ran.FN072.countingVerdict, 'rejected');
  assert.equal(ran.FN048.countingVerdict, 'missing');
  const notRun = run({ '/api/state': { day: '2026-12-18' } });
  assert.equal(notRun.EV14.ok, true); // 真实缺项上下文
  assert.equal(notRun.EV08.ok, false); // 没运行不计通过
});

test('17红队原反例:空表不自产完整,任意路由不冒充池', () => {
  assert.deepEqual(assessCloseout4({}).trulyCompleteIds, []);
  assert.equal(produceEV08({ '/api/anything':
    { items: [], ran: true, judged: true } }).poolState,
    'not-run');
  const ok = assessCloseout4(
    { '/api/pool': { items: [], ran: true, judged: true } },
    { sourceKind: 'fetched', fetchAttempts: [
      { route: '/api/pool', at: '2026-12-19T23:00:00+08:00',
        result: 'ok' },
      { route: '/api/lock/pending-status',
        at: '2026-12-19T23:00:00+08:00', result: '401' },
      { route: '/api/devices',
        at: '2026-12-19T23:00:00+08:00', result: '401' }] });
  assert.deepEqual([...ok.trulyCompleteIds].sort(),
    ['EV08', 'EV14']);
});

test('空表假绿: 无真实取数证据 EV14/EV08 不 ready 不完整', () => {
  assert.equal(produceEV14({}), null);
  const a = assessCloseout4({}, { sourceKind: 'fetched' });
  assert.deepEqual([...a.trulyCompleteIds], []);
  assert.equal(a.supplyById.EV14, undefined);
  assert.equal(a.supplyById.EV08, undefined);
  const s = deriveP1aLiveSupply({}, { tradeDay: '2026-12-18' });
  assert.equal(s.supplyById.EV14, undefined);
  assert.equal(s.supplyById.EV08, undefined);
  // 有真实取数尝试证据才生产缺项上下文
  const p = produceEV14({}, { fetchEvidence: {
    attemptedRoutes: ['/api/state'],
    fetchedAt: '2026-12-19T15:00:00Z' } });
  assert.ok(p && p.missingItems.length === 1);
});

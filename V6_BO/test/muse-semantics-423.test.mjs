// 第二批实质整改永久回归：423 generic148 + missing40 逐项语义。
// 红方反例：RT076 越权泄漏、RT095 过度拦截、池串项、连切串股、写无确认、
// count 与行数不符、率值造假、未知填零——整改后原反例必须被拒。
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECS_423, SEMANTICS_423_IDS, dispatch423, render423, distribution423 }
  from '../public/nova/muse-semantics-423.mjs';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { FOUR_STATE_ITEMS } from '../public/nova/muse-wiring-batch16.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import { audit1229 } from '../public/nova/muse-wiring-semantics.mjs';

test('188 条唯一且恰覆盖 generic148+missing40', () => {
  assert.equal(SEMANTICS_423_IDS.length, 188);
  assert.equal(new Set(SEMANTICS_423_IDS).size, 188);
  const expect = FOUR_STATE_ITEMS.filter(x => !x.id.startsWith('FD')).map(x => x.id).sort();
  assert.deepEqual([...SEMANTICS_423_IDS].sort(), expect);
  assert.deepEqual(distribution423(), { generic: 0, missing: 40, partial: 383, total: 423, specs: 188 });
});

test('原 188 条空载荷均不通过，其中 FN055 和 FN072 已取消；编号串项全拒', () => {
  for (const id of SEMANTICS_423_IDS) {
    const result=dispatch423(id, {});
    assert.equal(result.state, ['FN055','FN072'].includes(id) ? 'rejected':'missing', id);
    assert.equal(result.ok,false,id);
    assert.equal(dispatch423(id, { id: 'ZZZ99' }).state, 'rejected', id);
  }
  assert.equal(dispatch423('NOPE', {}).state, 'rejected');
});

test('RT32 权限矩阵与期望字母一致（RT076/RT095 已整改）', () => {
  // 保留原字母，原查看放行条件只作取消核对，不能作为签收。
  assert.equal(permissionFor('view', 'GET', '/api/research/news-evidence').allow, false);
  assert.equal(permissionFor('view', 'GET', '/api/shortline').allow, false);
  assert.match(dispatch423('RT095', { route: '/api/shortline', role: 'edit' }).reason, /原查看条件已取消/);
  for (const s of SPECS_423.filter(x => x.kind === 'route-permission')) {
    const r = dispatch423(s.id, { route: s.route, role: 'edit' });
    if (s.letter === 'V') {
      assert.equal(r.state,'rejected',s.id);
      assert.match(r.reason,/原查看条件已取消/,s.id);
      assert.equal(r.ok,false,s.id);
    } else assert.equal(r.state, 'partial', `${s.id} ${r.reason}`);
    assert.equal(dispatch423(s.id, { route: '/api/state', role: 'edit' }).state, 'rejected', s.id);
    assert.equal(dispatch423(s.id, { route: s.route, role: 'view' }).state, 'rejected', s.id);
  }
});

test('POOL22 池身份不可互换，计数/去重/状态复核', () => {
  const ok = { poolId: 'POOL01', poolName: '系统精选', day: '2026-12-18', denominator: 100,
    count: 2, items: [{ code: '600000', day: '2026-12-18' }, { code: '000001', day: '2026-12-18' }],
    poolState: 'has-rows' };
  assert.equal(dispatch423('POOL01', ok).state, 'partial');
  assert.equal(dispatch423('POOL02', ok).state, 'rejected'); // 兄弟池串项
  assert.equal(dispatch423('POOL01', { ...ok, count: 3 }).state, 'rejected');
  assert.equal(dispatch423('POOL01', { ...ok, items: [ok.items[0], ok.items[0]] }).state, 'rejected');
  assert.equal(dispatch423('POOL01', { ...ok, poolState: 'zero-hit' }).state, 'rejected');
  assert.equal(dispatch423('POOL01', { ...ok, count: 0, items: [], poolState: 'locked', claimedZeroHit: true }).state, 'rejected');
  for (const s of SPECS_423.filter(x => x.kind === 'pool')) {
    const r = dispatch423(s.id, { poolId: s.id, poolName: s.poolName, day: '2026-12-18',
      denominator: 10, count: 0, items: [], poolState: 'zero-hit' });
    assert.equal(r.state, 'partial', `${s.id} ${r.reason}`);
  }
});

test('业务复核反例：率值造假/未知填零/串股/串账/估计冒充成交', () => {
  assert.equal(dispatch423('FN011', { route: '/api/reference-strategy-stats', strategyVersion: 'v1',
    sampleSize: 100, winCount: 40, claimedWinRate: 90 }).state, 'rejected');
  assert.equal(dispatch423('FN011', { route: '/api/reference-strategy-stats', strategyVersion: 'v1',
    sampleSize: 100, winCount: 40, claimedWinRate: 40 }).state, 'partial');
  assert.equal(dispatch423('C06', { code: '600000', day: '2026-12-18', bars: [{ day: '2026-12-18' }],
    volumeKnown: false, volume: 0, fundFlowKnown: true }).state, 'rejected');
  assert.equal(dispatch423('ACT13', { sequence: ['医药', '科技', '半导体'],
    displayedCode: '600000', lastCode: '000001', staleShown: true }).state, 'rejected');
  assert.equal(dispatch423('ACT13', { sequence: ['医药', '科技', '半导体'],
    displayedCode: '000001', lastCode: '000001', staleShown: false }).state, 'partial');
  assert.equal(dispatch423('C10', { accountId: 'A', day: '2026-12-18', orders: [],
    displayedAccountId: 'B' }).state, 'rejected');
  assert.equal(dispatch423('C18', { amount: 1e8, unit: '元', source: '估算', clockAt: 1,
    isEstimate: true, claimedAsTrade: true }).state, 'rejected');
  assert.equal(dispatch423('C29', { day: '2026-12-18', rules: [], ranCount: 10,
    zeroHitCount: 10, noEvidenceCount: 10 }).state, 'rejected'); // 合计≠36
  assert.equal(dispatch423('EV02', { code: '600000', day: '2026-12-18',
    conditions: Array(13).fill({}) }).state, 'rejected'); // 十四条件缺一
});

test('missing40 补功能：写计划须确认+幂等，交互状态机可判', () => {
  const plan = { action: 'capture', route: '/api/research/observe-stock', code: '600000',
    confirmed: true, idempotencyKey: 'k1', readbackCode: '600000', role: 'edit' };
  assert.equal(dispatch423('FN078', plan).state, 'partial');
  assert.equal(dispatch423('FN078', { ...plan, confirmed: false }).state, 'rejected');
  assert.equal(dispatch423('FN078', { ...plan, idempotencyKey: '' }).state, 'missing');
  assert.equal(dispatch423('FN078', { ...plan, action: 'publicContext' }).state, 'rejected');
  assert.equal(dispatch423('FN055', { action: 'pendingList', route: '/api/lock/pending-list',
    role: 'view', confirmed: true, idempotencyKey: 'k' }).state, 'rejected');
  assert.equal(dispatch423('ACT16', { width: 375, failed: true, retryVisible: false,
    retryCount: 0, succeededAfterRetry: false }).state, 'rejected');
  assert.equal(dispatch423('UI05', { marketDay: '2026-12-18', poolDay: '2026-12-18',
    stockCode: '600000', klineCode: '000001', klineDay: '2026-12-18' }).state, 'rejected');
  assert.equal(dispatch423('REPORT11', { featuresBefore: 100, featuresAfter: 99, removed: ['x'] }).state, 'rejected');
});

test('render423 挂载渲染转义且状态如实', () => {
  const html = render423('POOL01', {});
  assert.match(html, /data-state="missing"/);
  assert.match(html, /缺数据/);
  assert.ok(!render423('C36', { theme: '<script>', density: 'x', cloudSyncClaimed: false }).includes('<script>'));
});

test('audit1229 新分布：423 generic/missing 清零转 partial，签收口径不变', () => {
  const a = audit1229({ fourStateItems: FOUR_STATE_ITEMS, bindings329: C329_BINDINGS });
  assert.deepEqual(a.byLedger['423'], { full: 0, partial: 423, generic: 0, missing: 0, total: 423 });
  assert.deepEqual(a.dist, { full: 37, partial: 715, generic: 0, missing: 477 });
  assert.equal(a.total, 1229);
});

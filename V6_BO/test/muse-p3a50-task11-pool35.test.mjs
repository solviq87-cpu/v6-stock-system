// P3-A 内部50/pool35 守卫隔离仓专项（任务11）：原反例复跑，
// 全内存，零真实 POST，只新增文件不改既有仓。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makePoolSnapshot } from '../public/nova/muse-p3a-pool-contract.mjs';
import { P3A50_POOL35_IDS, P3A50_INTERNAL50_IDS,
  p3a50Task11Reconcile, strictPoolSnapshotIssues, verifyPool35Strict,
  createPool35GuardedStore, runPool35Task11, runP3a50Pool35Task11 }
  from '../public/nova/muse-p3a50-task11-pool35.mjs';

const R = '/api/quant-picks';
const B = { tradeDay: '20261219' };

test('T11-1 对账:内部50=pool35+sensitive15,外部8零重叠,零真实POST', () => {
  const r = p3a50Task11Reconcile();
  assert.deepEqual([r.pool35, r.sensitive15, r.internal50,
    r.internalUnique, r.external8], [35, 15, 50, 50, 8]);
  assert.deepEqual(r.externalOverlap, []);
  assert.equal(r.disjoint, true);
  assert.equal(new Set(P3A50_INTERNAL50_IDS).size, 50);
  assert.equal(P3A50_POOL35_IDS.length, 35);
  const src = readFileSync(new URL(
    '../public/nova/muse-p3a50-task11-pool35.mjs', import.meta.url),
    'utf8');
  assert.equal(/fetch\(|XMLHttpRequest|client\.api/.test(src), false);
});

test('T11-2 全35守卫闭环:重放/回读严格绑定/永不done/不计签收', () => {
  const out = runP3a50Pool35Task11({ role: 'edit' });
  assert.equal(out.ok, true,
    JSON.stringify(out.results.filter((x) => !x.ok)));
  assert.equal(out.pool35Ok, 35);
  assert.equal(out.signoffDelta, 0);
  assert.equal(out.realPost, false);
  for (const r of out.results) {
    assert.equal(r.state, 'response-ok', r.id);
    assert.equal(r.applyCount, 1, r.id);
    assert.equal(r.replayed, true, r.id);
    assert.equal(r.writeState, 'pending-backend-contract', r.id);
    assert.equal(r.countsAsReal, false, r.id);
    assert.deepEqual(r.readbackBinding.strictIssues, [], r.id);
  }
  // role 门：缺失/view 零调用拒绝
  for (const opts of [undefined, { role: 'view' }]) {
    const r = runPool35Task11('FD187', opts);
    assert.equal(r.state, 'rejected');
    assert.equal(r.calls, 0);
  }
  assert.equal(runP3a50Pool35Task11().state, 'rejected');
});

test('T11-3 原反例A:回读未知异键回读不解除,换键零apply,原键解除', () => {
  const s = createPool35GuardedStore();
  assert.equal(s.post(R, B, 't11-key-a01', 'u1').ok, true);
  assert.equal(s.post(R, B, 't11-key-a02', 'u1').ok, true);
  s.failNextGet();
  assert.equal(s.get(R, '20261219', 'u1', 't11-key-a01').state,
    'readback-failed');
  assert.ok(s.get(R, '20261219', 'u1', 't11-key-a02'),
    '异键回读本身成功');
  const blocked = s.post(R, B, 't11-key-a03', 'u1');
  assert.equal(blocked.state, 'error-unknown');
  assert.equal(blocked.blockedByPendingUnknown, true);
  assert.equal(blocked.idempotencyKey, 't11-key-a01');
  assert.equal(s.stats().applyCount, 2, '换键重写零 apply');
  // 原键 post 重放不解除 readback-unknown
  assert.equal(s.post(R, B, 't11-key-a01', 'u1').replayed, true);
  assert.equal(s.post(R, B, 't11-key-a03', 'u1')
    .blockedByPendingUnknown, true);
  // 原键回读成功才解除
  assert.ok(s.get(R, '20261219', 'u1', 't11-key-a01'));
  assert.equal(s.pendingUnknown().length, 0);
  assert.equal(s.post(R, B, 't11-key-a03', 'u1').ok, true);
  assert.equal(s.stats().applyCount, 3);
});

test('T11-4 原反例O/N:混入口与重入统一在途,apply恒1', async () => {
  const s = createPool35GuardedStore();
  const p = s.postAsync(R, B, 't11-key-b01', 'u1');
  assert.equal(s.post(R, B, 't11-key-b02', 'u1').state,
    'duplicate-in-flight', 'async 在途时同步换键同载荷拦截');
  assert.equal(s.post(R, B, 't11-key-b01', 'u1').state,
    'duplicate-in-flight', 'async 在途时同步同键拦截');
  assert.equal((await p).ok, true);
  assert.equal(s.stats().applyCount, 1);
  // apply 回调重入：不递归、duplicate-in-flight、apply 恒 1
  let store, innerResult;
  store = createPool35GuardedStore((route, body) => {
    innerResult = store.post(route, body, 't11-key-b03', 'u1');
    const snap = makePoolSnapshot(route, body.tradeDay);
    return { ack: snap, readback: snap };
  });
  assert.equal(store.post(R, B, 't11-key-b03', 'u1').ok, true);
  assert.equal(innerResult.state, 'duplicate-in-flight');
  assert.equal(store.stats().applyCount, 1);
});

test('T11-5 原反例D/G/E/H/C:严格结构不合格不落仓不消耗键', () => {
  const cases = [
    ['codeless', (x) => x.items.forEach((i) => delete i.code)],
    ['quote-null', (x) => x.items.forEach(
      (i) => { i.currentCardObservation.quote = null; })],
    ['unreal-day', (x) => { x.snapshotDay = '20261299'; }],
    ['ran-false-items', (x) => { x.ran = false; x.judged = false; }],
    ['done-claim', (x) => { x.state = 'done'; x.countsAsReal = true;
      x.realPost = true; }],
    ['sensitive-key', (x) => { x.items[0].token = 'leak'; }],
  ];
  for (const [name, mut] of cases) {
    let bad = true;
    const s = createPool35GuardedStore((route, body) => {
      const snap = makePoolSnapshot(route, body.tradeDay);
      if (bad) mut(snap);
      return { ack: snap, readback: snap };
    });
    const r = s.post(R, B, 't11-key-c01', 'u1');
    assert.equal(r.state, 'invalid', name);
    assert.equal(s.stats().applyCount, 0, name);
    assert.equal(s.get(R, '20261219', 'u1', 't11-key-c01'), null, name);
    bad = false; // 键未消耗，修正后同键可重试
    assert.equal(s.post(R, B, 't11-key-c01', 'u1').ok, true, name);
    assert.equal(s.stats().applyCount, 1, name);
  }
  // 严格问题清单逐项可核
  const snap = makePoolSnapshot(R, '20261219');
  delete snap.items[0].code;
  assert.ok(strictPoolSnapshotIssues(R, snap, '20261219')
    .some((i) => i.includes('code:missing')));
  // wash 缺 quote 豁免保留；wash quote 在场为 null 不豁免
  const wash = createPool35GuardedStore();
  assert.equal(wash.post('/api/wash-trend', B, 't11-key-c02', 'u1').ok,
    true);
  const washBad = createPool35GuardedStore((route, body) => {
    const x = makePoolSnapshot(route, body.tradeDay);
    x.items[0].currentCardObservation.quote = null;
    return { ack: x, readback: x };
  });
  assert.equal(washBad.post('/api/wash-trend', B, 't11-key-c03', 'u1')
    .state, 'invalid');
});

test('T11-6 降级终态不误杀:旧日/冻结/零命中/未跑如实落仓不报ok终态',
  () => {
    const cases = [
      [{ snapshotDay: '20261218', snapshotRetained: true }, 'degraded'],
      [{ marketFrozen: true }, 'degraded'],
      [{ count: 0, items: [] }, 'zeroHit'],
      [{ count: 0, items: [], ran: false, judged: false }, 'not-run'],
    ];
    for (const [over, expect] of cases) {
      const s = createPool35GuardedStore((route, body) => {
        const snap = makePoolSnapshot(route, body.tradeDay, over);
        return { ack: snap, readback: snap };
      });
      const ack = s.post(R, B, 't11-key-d01', 'u1');
      assert.equal(ack.ok, true, expect);
      const bind = verifyPool35Strict('FD187', B, ack,
        s.get(R, '20261219', 'u1', 't11-key-d01'));
      assert.equal(bind.state, expect);
      assert.equal(bind.ok, false, expect + ' 不冒充 response-ok');
    }
  });

test('T11-7 原反例S:严格回读缺tradeDay判invalid,旧日同旧不冒充', () => {
  const old = makePoolSnapshot(R, '20260101');
  assert.equal(verifyPool35Strict('FD187', null, old, old).state,
    'invalid');
  assert.equal(verifyPool35Strict('FD187', {}, old, old).ok, false);
  const stale = verifyPool35Strict('FD187', B, old, old);
  assert.equal(stale.state, 'degraded');
  assert.equal(stale.ok, false);
  const good = makePoolSnapshot(R, '20261219');
  assert.equal(verifyPool35Strict('FD187', B, good, good).ok, true);
  assert.equal(verifyPool35Strict('FD187', B, good, null).state,
    'readback-missing');
  assert.equal(verifyPool35Strict('FD064', B, good, good).state,
    'not-pool');
});

test('T11-8 正文/ack单遍快照:getter翻转不分叉,访问器ack拒且键可重试',
  () => {
    const s = createPool35GuardedStore();
    let reads = 0;
    const flip = { get tradeDay() {
      return ++reads === 1 ? '20261219' : '20261218'; } };
    const ack = s.post(R, flip, 't11-key-e01', 'u1');
    assert.equal(ack.snapshotDay, '20261219');
    assert.equal(reads, 1, '正文只读一次');
    let bad = true;
    const s2 = createPool35GuardedStore((route, body) => {
      const snap = makePoolSnapshot(route, body.tradeDay);
      if (bad) Object.defineProperty(snap, 'count',
        { enumerable: true, get: () => 2 });
      return { ack: snap, readback: makePoolSnapshot(route,
        body.tradeDay) };
    });
    assert.equal(s2.post(R, B, 't11-key-e02', 'u1').state, 'invalid');
    assert.equal(s2.stats().applyCount, 0);
    bad = false;
    assert.equal(s2.post(R, B, 't11-key-e02', 'u1').ok, true);
  });

test('T11-9 post未知:换键拦截,回读成功不解除,原键重放解除', () => {
  for (const mode of ['after-apply', 'before-apply']) {
    const s = createPool35GuardedStore();
    assert.equal(s.failNextPost('bogus'), false, mode);
    assert.equal(s.failNextPost(mode), true, mode);
    assert.equal(s.post(R, B, 't11-key-f01', 'u1').state,
      'error-unknown', mode);
    const blocked = s.post(R, B, 't11-key-f02', 'u1');
    assert.equal(blocked.blockedByPendingUnknown, true, mode);
    assert.equal(s.stats().applyCount,
      mode === 'after-apply' ? 1 : 0, mode);
    if (mode === 'after-apply') {
      assert.ok(s.get(R, '20261219', 'u1', 't11-key-f01'));
      assert.equal(s.post(R, B, 't11-key-f02', 'u1')
        .blockedByPendingUnknown, true,
        '回读成功不解除 post-unknown，须原键重放核 ack');
    }
    const retry = s.post(R, B, 't11-key-f01', 'u1');
    assert.equal(retry.ok, true, mode);
    if (mode === 'after-apply')
      assert.equal(retry.replayed, true, mode);
    assert.equal(s.stats().applyCount, 1, mode);
    assert.equal(s.pendingUnknown().length, 0, mode);
  }
});

test('T11-10 actor变体/stats篡改/非法get不消费故障', () => {
  const s = createPool35GuardedStore();
  for (const actor of [' u1', 'u1 ', 'u 1', 'u\t1', '', null, 42])
    assert.equal(s.post(R, B, 't11-key-g01', actor).state, 'invalid',
      String(actor));
  assert.equal(s.stats().applyCount, 0);
  assert.equal(s.post(R, B, 't11-key-g01', 'u1').ok, true);
  const stats = s.stats();
  assert.throws(() => { stats.applyCount = 0; }, TypeError);
  assert.equal(s.stats().applyCount, 1, '证据计数不可篡改');
  s.failNextGet();
  assert.equal(s.get(R, '20261219', ' u1 ', 't11-key-g01'), null);
  assert.equal(s.get(R, 'bad-day', 'u1', 't11-key-g01'), null);
  assert.equal(s.get(R, '20261219', 'u1', 't11-key-g01').state,
    'readback-failed', '非法 get 不消费故障注入');
});

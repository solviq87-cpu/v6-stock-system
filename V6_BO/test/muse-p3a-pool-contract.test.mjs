// P3-A pool35 POST 契约隔离仓专项：幂等/冲突/回读。全内存，零真实 POST。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POOL_CASES } from '../public/nova/muse-p3a-write-closeout.mjs';
import { POOL35_IDS, POOL35_ROUTES, POOL35_CONTRACT, isValidTradeDay,
  makePoolSnapshot, validatePoolForRoute, verifyPoolReadback,
  createPoolContractStore, runPoolContract, runPool35ContractAll,
  pool35Reconcile } from '../public/nova/muse-p3a-pool-contract.mjs';

test('POOL35-1 对账:35条=9+9+9+8,wash无quote字段,契约仅提议不计真实', () => {
  const r = pool35Reconcile();
  assert.equal(r.total, 35);
  assert.equal(r.unique, 35);
  assert.deepEqual(r.routes, { '/api/quant-picks': 9,
    '/api/auction-resonance': 9, '/api/intraday-strong': 9,
    '/api/wash-trend': 8 });
  assert.equal(r.washHasQuoteField, false);
  assert.equal(r.matchesGroup, true);
  assert.equal(POOL35_CONTRACT.status, 'proposed-isolated');
  assert.equal(POOL35_CONTRACT.countsAsReal, false);
  assert.equal(isValidTradeDay('20261219'), true);
  assert.equal(isValidTradeDay('20260230'), false);
  assert.equal(isValidTradeDay('2026-12-19'), false);
  // 零真实 POST 证据：源码无 fetch/client 注入面
  const src = readFileSync(new URL(
    '../public/nova/muse-p3a-pool-contract.mjs', import.meta.url), 'utf8');
  assert.equal(/fetch\(|XMLHttpRequest|client\.api/.test(src), false);
});

test('POOL35-2 全35闭环:回读绑定字段存在/永不写done/不计真实', async () => {
  for (const id of POOL35_IDS) {
    const r = await runPoolContract(id, 'ok', undefined, { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'response-ok', id);
    assert.notEqual(r.state, 'done', id);
    assert.equal(r.writeState, 'pending-backend-contract', id);
    assert.equal(r.proof, 'isolated', id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.applyCount, 1, id);
    assert.equal(r.readbackBinding.present, true, id);
    assert.deepEqual(r.readbackBinding.mismatches, [], id);
    assert.equal(r.route, POOL_CASES[id].route, id);
    assert.equal(r.field, POOL_CASES[id].field, id);
  }
});

test('POOL35-3 幂等:同键重放原ack不重复apply/篡改出参不污染仓', async () => {
  for (const id of POOL35_IDS) {
    const replay = await runPoolContract(id, 'replay', undefined, { role: 'edit' });
    assert.equal(replay.ok, true, id + JSON.stringify(replay));
    assert.equal(replay.replayed, true, id);
    assert.equal(replay.applyCount, 1, id);
    const mut = await runPoolContract(id, 'mutation', undefined, { role: 'edit' });
    assert.equal(mut.ok, true, id + ' mutation ' + JSON.stringify(mut));
  }
  // 指纹键序无关 + 正文键与头键一致时重放；底层快照变化不影响原 ack
  let n = 0;
  const store = createPoolContractStore((route, body) => {
    n++;
    const snap = makePoolSnapshot(route, body.tradeDay,
      { note: `apply-${n}` });
    return { ack: snap, readback: snap };
  });
  const a = store.post('/api/quant-picks',
    { tradeDay: '20261219', idempotencyKey: 'pool-key-0001' },
    'pool-key-0001', 'u1');
  const b = store.post('/api/quant-picks',
    { idempotencyKey: 'pool-key-0001', tradeDay: '20261219' },
    'pool-key-0001', 'u1');
  assert.equal(a.note, 'apply-1');
  assert.equal(b.note, 'apply-1');
  assert.equal(b.replayed, true);
  assert.equal(store.stats.applyCount, 1);
});

test('POOL35-4 冲突:同键异载荷/跨路由均conflict且不覆盖回读', async () => {
  for (const id of POOL35_IDS) {
    for (const s of ['conflict', 'cross-route-conflict']) {
      const r = await runPoolContract(id, s, undefined, { role: 'edit' });
      assert.equal(r.ok, true, id + ' ' + s + JSON.stringify(r));
      assert.equal(r.state, 'conflict', id + ' ' + s);
      assert.equal(r.applyCount, 1, id + ' ' + s);
      assert.equal(r.readbackBinding.ok, true,
        id + ' ' + s + ' 冲突后原回读须完好');
    }
  }
});

test('POOL35-5 断链:apply前后故障同键重试apply恒1,回读失败只重试回读',
  async () => {
    for (const id of POOL35_IDS) {
      const unk = await runPoolContract(id, 'unknown-retry', undefined, { role: 'edit' });
      assert.equal(unk.ok, true, id + ' unknown ' + JSON.stringify(unk));
      assert.equal(unk.firstState, 'error-unknown', id);
      assert.equal(unk.replayed, true, id + ' 落库后断链重试须重放原ack');
      assert.equal(unk.applyCount, 1, id);
      const before = await runPoolContract(id, 'before-apply-retry', undefined, { role: 'edit' });
      assert.equal(before.ok, true, id + ' before ' + JSON.stringify(before));
      assert.equal(before.applyCount, 1, id);
      const rb = await runPoolContract(id, 'readback-retry', undefined, { role: 'edit' });
      assert.equal(rb.ok, true, id + ' readback ' + JSON.stringify(rb));
      assert.equal(rb.stats.postCount, 1, id + ' 回读重试禁止重发POST');
    }
  });

test('POOL35-6 回读终态:无回读/不一致/旧日/冻结/零命中/未跑/invalid不冒充',
  async () => {
    const expect = { 'missing-readback': 'readback-missing',
      mismatch: 'readback-mismatch', stale: 'degraded',
      frozen: 'degraded', 'zero-hit': 'zeroHit', 'not-run': 'not-run',
      'invalid-payload': 'invalid' };
    for (const id of POOL35_IDS)
      for (const [s, state] of Object.entries(expect)) {
        const r = await runPoolContract(id, s, undefined, { role: 'edit' });
        assert.equal(r.ok, true, id + ' ' + s + JSON.stringify(r));
        assert.equal(r.state, state, id + ' ' + s);
        assert.notEqual(r.state, 'response-ok', id + ' ' + s);
      }
    // 异池回读隔离 + ack 篡改绑定逐项检出
    const store = createPoolContractStore();
    const ack = store.post('/api/quant-picks',
      { tradeDay: '20261219' }, 'pool-key-0002', 'u1');
    assert.equal(store.get('/api/wash-trend', '20261219', 'u1', 'pool-key-0002'), null);
    const tampered = { ...ack, count: 1 };
    const bind = verifyPoolReadback('FD187', { tradeDay: '20261219' },
      tampered, store.get('/api/quant-picks', '20261219', 'u1', 'pool-key-0002'));
    assert.equal(bind.ok, false);
    assert.ok(bind.mismatches.some((m) => m.startsWith('count:')));
    assert.equal(verifyPoolReadback('FD187', { tradeDay: '20261219' },
      ack, null).state, 'readback-missing');
  });

test('POOL35-7 非法不消耗键:坏键/坏正文/非pool路由修正后同键可重试',
  async () => {
    for (const id of POOL35_IDS) {
      for (const s of ['bad-key', 'invalid-body']) {
        const r = await runPoolContract(id, s, undefined, { role: 'edit' });
        assert.equal(r.ok, true, id + ' ' + s + JSON.stringify(r));
        assert.equal(r.state, 'invalid', id + ' ' + s);
        assert.equal(r.applyCount, 1, id + ' ' + s + ' 修正后只apply一次');
      }
    }
    const store = createPoolContractStore();
    assert.equal(store.post('/api/holdings', { tradeDay: '20261219' },
      'pool-key-0003', 'u1').state, 'invalid');
    assert.equal(store.post('/api/quant-picks',
      { tradeDay: '20261219', idempotencyKey: 'other-key-01' },
      'pool-key-0003', 'u1').state, 'invalid');
    assert.equal(store.stats.applyCount, 0);
    assert.equal(store.post('/api/quant-picks',
      { tradeDay: '20261219' }, 'pool-key-0003', 'u1').ok, true);
    assert.equal(store.stats.applyCount, 1);
    assert.equal((await runPoolContract('FD064', 'ok', undefined, { role: 'edit' })).state, 'not-pool');
  });

test('POOL35-8 并发同键duplicate-in-flight只apply一次', async () => {
  for (const route of POOL35_ROUTES) {
    const id = POOL35_IDS.find((x) => POOL_CASES[x].route === route);
    const r = await runPoolContract(id, 'duplicate', undefined, { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.ok(r.state.includes('duplicate-in-flight'), id);
    assert.equal(r.applyCount, 1, id);
  }
  // 在途异载荷冲突
  const store = createPoolContractStore();
  const [a, b] = await Promise.all([
    store.postAsync('/api/quant-picks', { tradeDay: '20261219' },
      'pool-key-0004', 'u1'),
    store.postAsync('/api/quant-picks', { tradeDay: '20261218' },
      'pool-key-0004', 'u1')]);
  assert.equal([a, b].filter((x) => x.state === 'conflict').length, 1);
  assert.equal(store.stats.applyCount, 1);
});

test('POOL35-9 wash quote不对称:wash缺quote放行,其余三池缺quote invalid',
  () => {
    const wash = makePoolSnapshot('/api/wash-trend', '20261219');
    assert.equal('quote' in wash.items[0].currentCardObservation, false);
    assert.equal(validatePoolForRoute('/api/wash-trend', wash,
      '20261219').state, 'response-ok');
    for (const route of POOL35_ROUTES.filter(
        (r) => r !== '/api/wash-trend')) {
      const snap = makePoolSnapshot(route, '20261219');
      delete snap.items[0].currentCardObservation.quote;
      const v = validatePoolForRoute(route, snap, '20261219');
      assert.equal(v.state, 'invalid', route);
      assert.ok(v.issues.some((i) => i.endsWith('quote:missing')), route);
    }
    // wash 其它结构坏仍 invalid，豁免不扩大
    const badWash = { ...wash, count: 99 };
    assert.equal(validatePoolForRoute('/api/wash-trend', badWash,
      '20261219').state, 'invalid');
  });

test('POOL35-10 全35聚合隔离证据', async () => {
  const out = await runPool35ContractAll({ role: 'edit' });
  assert.equal(out.length, 35);
  assert.equal(new Set(out.map((r) => r.id)).size, 35);
  assert.ok(out.every((r) => r.ok && r.proof === 'isolated'
    && r.countsAsReal === false
    && r.writeState === 'pending-backend-contract'
    && r.replayApplyOnce && r.unknownRetryApplyOnce
    && r.conflictState === 'conflict'
    && r.missingState === 'readback-missing'),
    JSON.stringify(out.filter((r) => !r.ok)));
});

// 红队 P3-A H4/H5/H6 永久回归（原反例复跑，零真实 POST）。
test('POOL35-11 H4 直调未知场景unsupported零apply零post/get', async () => {
  for (const bogus of ['bogus', 'OK', ' ok', 'view', ['ok'], null, 0,
      Object.create(null), Symbol('x')]) {
    const r = await runPoolContract('FD187', bogus, undefined, { role: 'edit' });
    assert.equal(r.state, 'unsupported-scenario', String(typeof bogus));
    assert.equal(r.ok, false, String(typeof bogus));
    assert.equal(r.applyCount, 0, String(typeof bogus));
    assert.equal(r.stats.postCount, 0, String(typeof bogus));
    assert.equal(r.stats.getCount, 0, String(typeof bogus));
  }
});

test('POOL35-12 H5 仓actor作用域+回读按actor/key绑定不串项', async () => {
  let n = 0;
  const store = createPoolContractStore((route, body) => {
    n++;
    const snap = makePoolSnapshot(route, body.tradeDay,
      { note: `apply-${n}` });
    return { ack: snap, readback: snap };
  });
  const body = { tradeDay: '20261219' };
  const a = store.post('/api/quant-picks', body, 'pool-key-0011', 'actorA');
  // 异 actor 同键同载荷：各自 apply，不拿 A 的 ack 重放
  const b = store.post('/api/quant-picks', body, 'pool-key-0011', 'actorB');
  assert.equal(a.note, 'apply-1');
  assert.equal(b.note, 'apply-2');
  assert.notEqual(b.replayed, true);
  // 同路由同日 B 再落一笔后，A 回读仍是 A 的（按 actor+key 绑定）
  store.post('/api/quant-picks', body, 'pool-key-0012', 'actorB');
  assert.equal(store.get('/api/quant-picks', '20261219',
    'actorA', 'pool-key-0011').note, 'apply-1');
  assert.equal(store.get('/api/quant-picks', '20261219',
    'actorB', 'pool-key-0011').note, 'apply-2');
  // 串 actor/串键/无 actor/无键回读一律 null
  assert.equal(store.get('/api/quant-picks', '20261219',
    'actorC', 'pool-key-0011'), null);
  assert.equal(store.get('/api/quant-picks', '20261219',
    'actorA', 'pool-key-9999'), null);
  assert.equal(store.get('/api/quant-picks', '20261219'), null);
  // 同 actor 同键跨路由 conflict；异 actor 同键跨路由不冲突
  assert.equal(store.post('/api/wash-trend', body,
    'pool-key-0011', 'actorA').state, 'conflict');
  assert.equal(store.post('/api/wash-trend', body,
    'pool-key-0011', 'actorC').ok, true);
  // actor 缺失/空白/含 NUL：invalid 零 apply，不入共享匿名桶
  const before = store.stats.applyCount;
  for (const bad of [undefined, null, '', '  ', 'a\u0000b', 42])
    assert.equal(store.post('/api/quant-picks', body,
      'pool-key-0013', bad).state, 'invalid', String(bad));
  assert.equal(store.stats.applyCount, before);
  assert.equal(POOL35_CONTRACT.keyScope, 'actor+route+key');
});

test('POOL35-13 H6 指纹/正文异常fail-closed不抛错不消耗键', async () => {
  const store = createPoolContractStore();
  let deep = {}; let cur = deep;
  for (let i = 0; i < 200; i++) { cur.next = {}; cur = cur.next; }
  const bodies = [deep,
    { get tradeDay() { throw new Error('boom'); } },
    { tradeDay: '20261219', [Symbol('x')]: 1 },
    JSON.parse('{"tradeDay":"20261219","__proto__":{"x":1}}'),
    { tradeDay: 20261219 },
    Object.assign(new Date(0), { tradeDay: '20261219' })];
  for (const [i, body] of bodies.entries()) {
    const key = `pool-key-002${i}`;
    const r = await store.postAsync('/api/quant-picks', body, key, 'u1');
    assert.equal(r.state, 'invalid', 'case ' + i);
    assert.equal(r.ok, false, 'case ' + i);
    // 键未被消耗：修正后同键可重试且只 apply 一次
    assert.equal(store.post('/api/quant-picks',
      { tradeDay: '20261219' }, key, 'u1').ok, true, 'case ' + i);
  }
  assert.equal(store.stats.applyCount, bodies.length);
  // getter 翻转：校验读到的 tradeDay 即 apply 的 tradeDay，不分叉
  let reads = 0;
  const flip = { get tradeDay() {
    return ++reads === 1 ? '20261219' : '20261218'; } };
  const ack = store.post('/api/quant-picks', flip, 'pool-key-0030', 'u1');
  assert.equal(ack.snapshotDay, '20261219');
  assert.equal(store.get('/api/quant-picks', '20261219',
    'u1', 'pool-key-0030').snapshotDay, '20261219');
});

// 红队 P3-A 高：未知结果换键强制（原反例复跑）。此前 error-unknown
// 后换新键同载荷可再次 apply（applyCount 2），回读失败后同理，
// 并发换键同载荷亦可重复 apply。
test('POOL35-14 未知/回读失败/在途后换键拦截apply恒1,原键恢复',
  async () => {
    for (const mode of ['after-apply', 'before-apply']) {
      const store = createPoolContractStore();
      store.failNextPost(mode);
      const first = store.post('/api/quant-picks',
        { tradeDay: '20261219' }, 'pool-unk-key-01', 'u1');
      assert.equal(first.state, 'error-unknown', mode);
      const blocked = store.post('/api/quant-picks',
        { tradeDay: '20261219' }, 'pool-unk-key-02', 'u1');
      assert.equal(blocked.state, 'error-unknown', mode);
      assert.equal(blocked.blockedByPendingUnknown, true, mode);
      assert.equal(blocked.idempotencyKey, 'pool-unk-key-01', mode);
      assert.equal(store.stats.applyCount,
        mode === 'after-apply' ? 1 : 0, mode + ' 换键零apply');
      const retry = store.post('/api/quant-picks',
        { tradeDay: '20261219' }, 'pool-unk-key-01', 'u1');
      assert.equal(retry.ok, true, mode + ' 原键恢复');
      assert.equal(store.stats.applyCount, 1, mode);
      if (mode === 'after-apply')
        assert.equal(retry.replayed, true, mode);
    }
    // 回读失败后换键重写拦截；成功回读后解除
    {
      const store = createPoolContractStore();
      const ack = store.post('/api/quant-picks',
        { tradeDay: '20261219' }, 'pool-rb-key-001', 'u1');
      assert.equal(ack.ok, true);
      store.failNextGet();
      assert.equal(store.get('/api/quant-picks', '20261219', 'u1',
        'pool-rb-key-001').state, 'readback-failed');
      const blocked = store.post('/api/quant-picks',
        { tradeDay: '20261219' }, 'pool-rb-key-002', 'u1');
      assert.equal(blocked.blockedByPendingUnknown, true);
      assert.equal(store.stats.applyCount, 1);
      assert.ok(store.get('/api/quant-picks', '20261219', 'u1',
        'pool-rb-key-001'), '回读重试成功');
      const after = store.post('/api/quant-picks',
        { tradeDay: '20261219' }, 'pool-rb-key-002', 'u1');
      assert.equal(after.ok, true, '回读核对后解除拦截');
    }
    // 并发同载荷换键：在途结果未知，拦截零重复 apply
    {
      const store = createPoolContractStore();
      const [a, b] = await Promise.all([
        store.postAsync('/api/quant-picks', { tradeDay: '20261219' },
          'pool-fly-key-01', 'u1'),
        store.postAsync('/api/quant-picks', { tradeDay: '20261219' },
          'pool-fly-key-02', 'u1')]);
      assert.equal([a, b].filter((x) => x.ok).length, 1);
      assert.equal([a, b].filter(
        (x) => x.state === 'duplicate-in-flight').length, 1);
      assert.equal(store.stats.applyCount, 1);
    }
  });

// 模块16原反例：非空items但ran/judged非true不得response-ok，
// ack↔回读ran/judged不一致须mismatch，invalid ack不落仓不消耗键。
test('POOL35-15 未跑未判定带旧行假成功封死+ran/judged绑定', () => {
  for (const route of POOL35_ROUTES) {
    const ack = makePoolSnapshot(route, '20261219');
    for (const mut of [{ ran: false }, { judged: false },
        { ran: undefined }, { judged: 'true' }]) {
      const back = { ...structuredClone(ack), ...mut };
      assert.equal(validatePoolForRoute(route, back, '20261219').state,
        'invalid', route + JSON.stringify(mut));
      const id = POOL35_IDS.find((x) => POOL_CASES[x].route === route);
      const bind = verifyPoolReadback(id, { tradeDay: '20261219' },
        ack, back);
      assert.equal(bind.ok, false, route);
      assert.notEqual(bind.state, 'response-ok', route);
    }
  }
  const store = createPoolContractStore((route, body) => {
    const snap = makePoolSnapshot(route, body.tradeDay, { ran: false });
    return { ack: snap, readback: snap };
  });
  assert.equal(store.post('/api/quant-picks', { tradeDay: '20261219' },
    'pool-ran-key-01', 'u1').state, 'invalid');
  assert.equal(store.stats.applyCount, 0);
  assert.equal(store.get('/api/quant-picks', '20261219', 'u1',
    'pool-ran-key-01'), null);
});

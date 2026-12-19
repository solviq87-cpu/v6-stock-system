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
    const r = await runPoolContract(id, 'ok');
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
    const replay = await runPoolContract(id, 'replay');
    assert.equal(replay.ok, true, id + JSON.stringify(replay));
    assert.equal(replay.replayed, true, id);
    assert.equal(replay.applyCount, 1, id);
    const mut = await runPoolContract(id, 'mutation');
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
    'pool-key-0001');
  const b = store.post('/api/quant-picks',
    { idempotencyKey: 'pool-key-0001', tradeDay: '20261219' },
    'pool-key-0001');
  assert.equal(a.note, 'apply-1');
  assert.equal(b.note, 'apply-1');
  assert.equal(b.replayed, true);
  assert.equal(store.stats.applyCount, 1);
});

test('POOL35-4 冲突:同键异载荷/跨路由均conflict且不覆盖回读', async () => {
  for (const id of POOL35_IDS) {
    for (const s of ['conflict', 'cross-route-conflict']) {
      const r = await runPoolContract(id, s);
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
      const unk = await runPoolContract(id, 'unknown-retry');
      assert.equal(unk.ok, true, id + ' unknown ' + JSON.stringify(unk));
      assert.equal(unk.firstState, 'error-unknown', id);
      assert.equal(unk.replayed, true, id + ' 落库后断链重试须重放原ack');
      assert.equal(unk.applyCount, 1, id);
      const before = await runPoolContract(id, 'before-apply-retry');
      assert.equal(before.ok, true, id + ' before ' + JSON.stringify(before));
      assert.equal(before.applyCount, 1, id);
      const rb = await runPoolContract(id, 'readback-retry');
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
        const r = await runPoolContract(id, s);
        assert.equal(r.ok, true, id + ' ' + s + JSON.stringify(r));
        assert.equal(r.state, state, id + ' ' + s);
        assert.notEqual(r.state, 'response-ok', id + ' ' + s);
      }
    // 异池回读隔离 + ack 篡改绑定逐项检出
    const store = createPoolContractStore();
    const ack = store.post('/api/quant-picks',
      { tradeDay: '20261219' }, 'pool-key-0002');
    assert.equal(store.get('/api/wash-trend', '20261219'), null);
    const tampered = { ...ack, count: 1 };
    const bind = verifyPoolReadback('FD187', { tradeDay: '20261219' },
      tampered, store.get('/api/quant-picks', '20261219'));
    assert.equal(bind.ok, false);
    assert.ok(bind.mismatches.some((m) => m.startsWith('count:')));
    assert.equal(verifyPoolReadback('FD187', { tradeDay: '20261219' },
      ack, null).state, 'readback-missing');
  });

test('POOL35-7 非法不消耗键:坏键/坏正文/非pool路由修正后同键可重试',
  async () => {
    for (const id of POOL35_IDS) {
      for (const s of ['bad-key', 'invalid-body']) {
        const r = await runPoolContract(id, s);
        assert.equal(r.ok, true, id + ' ' + s + JSON.stringify(r));
        assert.equal(r.state, 'invalid', id + ' ' + s);
        assert.equal(r.applyCount, 1, id + ' ' + s + ' 修正后只apply一次');
      }
    }
    const store = createPoolContractStore();
    assert.equal(store.post('/api/holdings', { tradeDay: '20261219' },
      'pool-key-0003').state, 'invalid');
    assert.equal(store.post('/api/quant-picks',
      { tradeDay: '20261219', idempotencyKey: 'other-key-01' },
      'pool-key-0003').state, 'invalid');
    assert.equal(store.stats.applyCount, 0);
    assert.equal(store.post('/api/quant-picks',
      { tradeDay: '20261219' }, 'pool-key-0003').ok, true);
    assert.equal(store.stats.applyCount, 1);
    assert.equal((await runPoolContract('FD064', 'ok')).state, 'not-pool');
  });

test('POOL35-8 并发同键duplicate-in-flight只apply一次', async () => {
  for (const route of POOL35_ROUTES) {
    const id = POOL35_IDS.find((x) => POOL_CASES[x].route === route);
    const r = await runPoolContract(id, 'duplicate');
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.ok(r.state.includes('duplicate-in-flight'), id);
    assert.equal(r.applyCount, 1, id);
  }
  // 在途异载荷冲突
  const store = createPoolContractStore();
  const [a, b] = await Promise.all([
    store.postAsync('/api/quant-picks', { tradeDay: '20261219' },
      'pool-key-0004'),
    store.postAsync('/api/quant-picks', { tradeDay: '20261218' },
      'pool-key-0004')]);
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
  const out = await runPool35ContractAll();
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

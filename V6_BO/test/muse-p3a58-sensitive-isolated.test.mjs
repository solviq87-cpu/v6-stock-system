// P3-A58 待契约隔离补齐专项：pool35 复用 + sensitive15 隔离闭环
// + 外部8 pending。全内存，零真实 POST。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  P3A58_IDS, P3A58_SENSITIVE15_IDS, P3A58_EXTERNAL8_IDS,
  p3a58Reconcile, runSensitive15Isolated, runP3a58ExternalGate,
  runP3a58Isolated, createResearchCaptureStore,
  createLockChangeStore, createAuthCodeStore, createConfigStore,
} from '../public/nova/muse-p3a58-sensitive-isolated.mjs';

test('P3A58-1 对账 58=pool35+sensitive15+外部8 互斥', () => {
  assert.deepEqual(p3a58Reconcile(), { total: 58, unique: 58,
    pool: 35, sensitive15: 15, external8: 8, disjoint: true });
  assert.equal(new Set(P3A58_IDS).size, 58);
});

test('P3A58-2 sensitive15 逐条隔离 ok 且字段证据绑定', () => {
  for (const id of P3A58_SENSITIVE15_IDS) {
    const r = runSensitive15Isolated(id, 'ok', { role: 'edit' });
    assert.equal(r.ok, true, `${id} ${r.state}`);
    assert.equal(r.countsAsReal, false);
    assert.equal(r.realPost, false);
    assert.notEqual(r.fieldValue, null, `${id} fieldValue`);
    assert.equal(r.signoffDelta, 0);
  }
});

test('P3A58-3 research 封存不可改/串 actor/重放/冲突', () => {
  for (const id of ['FN078', 'FN082', 'FN083', 'FN077']) {
    assert.equal(runSensitive15Isolated(id, 'sealed-mutate',
      { role: 'edit' }).ok, true, id);
    assert.equal(runSensitive15Isolated(id, 'cross-actor',
      { role: 'edit' }).ok, true, id);
    assert.equal(runSensitive15Isolated(id, 'replay',
      { role: 'edit' }).ok, true, id);
  }
  const s = createResearchCaptureStore();
  assert.equal(s.capture('FN078', { code: '60000' },
    'k-12345678', 'u1').state, 'invalid'); // 非六位不落库
  assert.equal(s.capture('FN078', { code: '600000', evil: 1 },
    'k-12345678', 'u1').state, 'invalid'); // 未知字段
  assert.equal(s.capture('FN078', { code: '600000' },
    'k-12345678', '').state, 'invalid'); // 无 actor 不入共享桶
  assert.equal(s.stats.applyCount, 0);
});

test('P3A58-4 改锁：错主/明文不回显/unchanged/冲突', () => {
  for (const id of ['FD054', 'FD055', 'FD056', 'FD058']) {
    assert.equal(runSensitive15Isolated(id, 'wrong-owner',
      { role: 'edit' }).ok, true, id);
    assert.equal(runSensitive15Isolated(id, 'conflict',
      { role: 'edit' }).ok, true, id);
  }
  const s = createLockChangeStore('u1');
  const same = s.change({ currentLock: 'isolated-initial-lock',
    newLock: 'isolated-initial-lock', purpose: 'rotate' },
    'lock-key-01', 'u1');
  assert.equal(same.unchanged, true);
  assert.equal(same.revision, 0);
  assert.equal(s.change({ currentLock: 'wrong-lock-value',
    newLock: 'isolated-new-lock-1', purpose: 'rotate' },
    'lock-key-02', 'u1').state, 'forbidden');
  assert.equal(s.change({ currentLock: 'isolated-initial-lock',
    newLock: 'isolated-new-lock-1', purpose: 'whatever' },
    'lock-key-03', 'u1').state, 'invalid'); // purpose 枚举外
  assert.ok(!JSON.stringify(s.readback('u1'))
    .includes('isolated-initial-lock'));
  assert.equal(s.readback('u2'), null);
});

test('P3A58-5 授权码：过期/串 actor/重放核销/expMin 值域', () => {
  for (const id of ['FD088', 'FD089']) {
    assert.equal(runSensitive15Isolated(id, 'expired',
      { role: 'edit' }).ok, true, id);
    assert.equal(runSensitive15Isolated(id, 'cross-actor',
      { role: 'edit' }).ok, true, id);
  }
  const s = createAuthCodeStore(() => 1000);
  assert.equal(s.issue({ purpose: 'login', expMin: 0,
    role: 'edit' }, 'u1').state, 'invalid');
  assert.equal(s.issue({ purpose: 'login', expMin: 61,
    role: 'edit' }, 'u1').state, 'invalid');
  assert.equal(s.issue({ purpose: 'login', expMin: 5,
    role: 'view' }, 'u1').state, 'invalid');
});

test('P3A58-6 配置：CAS 冲突/越界/只读/范围倒置不落库', () => {
  for (const id of ['FD264', 'FD265', 'FD266', 'FD267', 'FD268']) {
    assert.equal(runSensitive15Isolated(id, 'stale-revision',
      { role: 'edit' }).ok, true, id);
    assert.equal(runSensitive15Isolated(id, 'out-of-range',
      { role: 'edit' }).ok, true, id);
    assert.equal(runSensitive15Isolated(id, 'readonly',
      { role: 'edit' }).ok, true, id);
  }
  const s = createConfigStore();
  const r = s.write({ revision: 0, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 30 },
    cfgRange: { maxPosPct: { min: 100, max: 0 } } }, 'u1');
  assert.equal(r.state, 'invalid');
  assert.equal(s.readback().revision, 0);
});

test('P3A58-7 外部8 恒 pending 零调用字段 null 不冒充', () => {
  for (const id of P3A58_EXTERNAL8_IDS) {
    const r = runP3a58ExternalGate(id, { role: 'edit' });
    assert.equal(r.ok, false, id);
    assert.equal(r.gateOk, true, id);
    assert.equal(r.state, 'pending-external-channel', id);
    assert.equal(r.calls, 0, id);
    assert.equal(r.fieldValue, null, id);
  }
});

test('P3A58-8 role 门/未知场景/串项零调用', () => {
  assert.equal(runSensitive15Isolated('FN077', 'ok', {}).state,
    'rejected');
  assert.equal(runSensitive15Isolated('FN077', 'ok',
    { role: 'view' }).state, 'rejected');
  assert.equal(runSensitive15Isolated('FN077', 'OK',
    { role: 'edit' }).state, 'unsupported-scenario');
  assert.equal(runSensitive15Isolated('FD074', 'ok',
    { role: 'edit' }).state, 'not-sensitive15');
  assert.equal(runP3a58ExternalGate('FD074',
    { role: 'edit', id: 'FD075' }).state, 'rejected');
});

test('P3A58-9 聚合 50 隔离 ok + 8 pending，零真实 POST', async () => {
  const r = await runP3a58Isolated({ role: 'edit' });
  assert.equal(r.ok, true);
  assert.equal(r.total, 58);
  assert.equal(r.poolOk, 35);
  assert.equal(r.sensitiveOk, 15);
  assert.equal(r.externalPending, 8);
  assert.equal(r.realPost, false);
  assert.equal(r.signoffDelta, 0);
  assert.equal((await runP3a58Isolated({})).state, 'rejected');
  const src = readFileSync(new URL(
    '../public/nova/muse-p3a58-sensitive-isolated.mjs',
    import.meta.url), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|\.api\(/.test(src),
    '模块不得含真实调用面');
});

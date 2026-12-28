// batch71 线09 独立守卫专项：键保留对齐 / 未知隔离 / proof 统一。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWriteIntentGuard, classifyWriteOutcome, alignRetention,
  retentionDeadline, normalizeWriteProof, WRITE_GUARD_RETENTION_MS }
  from '../public/nova/muse-batch71-line09-write-guard.mjs';

const H = 'a'.repeat(64);
const H2 = 'b'.repeat(64);
const memStorage = () => { let v = null; return {
  load: () => v, save: (s) => { v = s; }, dump: () => v }; };

test('L09-1 保留对齐：30分 vs 24h 不对齐，缺口 23.5h', () => {
  const r = alignRetention({ frontendMs: 30 * 60e3, serverTtlMs: 24 * 3600e3 });
  assert.equal(r.aligned, false);
  assert.equal(r.gapMs, 23.5 * 3600e3);
  assert.equal(alignRetention({ frontendMs: WRITE_GUARD_RETENTION_MS }).aligned, true);
});

test('L09-2 未知终态隔离：31分钟后仍同键，新显式键拒绝且不覆盖', () => {
  let t = 1_000_000;
  const g = createWriteIntentGuard({ now: () => t });
  const b1 = g.begin({ scopeHash: H, explicitKey: 'key-aaaa-1111' });
  assert.equal(b1.state, 'new');
  const s = g.settle({ scopeHash: H, outcome: { ok: false, state: 'error-unknown' } });
  assert.equal(s.quarantine, true); assert.equal(s.allowNewKey, false);
  t += 31 * 60e3; // 旧口径 30 分钟已释放、会生成新键重复落库
  const bad = g.begin({ scopeHash: H, explicitKey: 'key-bbbb-2222' });
  assert.equal(bad.ok, false); assert.equal(bad.state, 'unknown-quarantine');
  assert.equal(bad.idempotencyKey, 'key-aaaa-1111');
  const probe = g.begin({ scopeHash: H }); // 省略键=同键探查
  assert.equal(probe.ok, true); assert.equal(probe.state, 'same-key-probe');
  assert.equal(probe.idempotencyKey, 'key-aaaa-1111');
});

test('L09-3 inFlight 并发拒绝；成功终态释放后可有意再写同正文', () => {
  const g = createWriteIntentGuard({});
  g.begin({ scopeHash: H, explicitKey: 'key-aaaa-1111' });
  assert.equal(g.begin({ scopeHash: H }).state, 'duplicate-in-flight');
  g.settle({ scopeHash: H, outcome: { ok: true, state: 'done' } });
  const again = g.begin({ scopeHash: H, explicitKey: 'key-cccc-3333' });
  assert.equal(again.ok, true); assert.equal(again.state, 'new');
});

test('L09-4 已知未落库释放；无证据 rejected 按未知隔离', () => {
  const g = createWriteIntentGuard({});
  g.begin({ scopeHash: H, explicitKey: 'key-aaaa-1111' });
  const s1 = g.settle({ scopeHash: H, posted: false,
    outcome: { ok: false, state: 'needs-confirm' } });
  assert.equal(s1.kind, 'known-not-applied'); assert.equal(g.peek(H), null);
  g.begin({ scopeHash: H, explicitKey: 'key-bbbb-2222' });
  const s2 = g.settle({ scopeHash: H,
    outcome: { ok: false, state: 'rejected' } });
  assert.equal(s2.kind, 'unknown'); assert.equal(s2.quarantine, true);
  assert.equal(classifyWriteOutcome(
    { ok: false, state: 'rejected', notApplied: true }).kind,
    'known-not-applied');
});

test('L09-5 服务端 TTL 更长时跟随延长，超 7 天不缩短只标不对齐', () => {
  const start = 1_000_000;
  const d1 = retentionDeadline({ startedAt: start, serverTtlMs: 48 * 3600e3 });
  assert.ok(d1.deadline >= start + 48 * 3600e3); assert.equal(d1.aligned, true);
  const d2 = retentionDeadline({ startedAt: start,
    serverExpiresAt: start + 30 * 24 * 3600e3 });
  assert.equal(d2.aligned, false);
  assert.ok(d2.deadline >= start + 30 * 24 * 3600e3);
});

test('L09-6 跨刷新恢复：在途/隔离恢复为同键探查，持久化无明文作用域', () => {
  const storage = memStorage();
  const g1 = createWriteIntentGuard({ storage });
  g1.begin({ scopeHash: H, explicitKey: 'key-aaaa-1111' });
  // 未 settle 即刷新：结果未知
  const g2 = createWriteIntentGuard({ storage });
  assert.deepEqual(g2.restore(), { restored: 1, dropped: 0 });
  assert.equal(g2.begin({ scopeHash: H, explicitKey: 'key-bbbb-2222' }).ok, false);
  assert.equal(g2.begin({ scopeHash: H }).idempotencyKey, 'key-aaaa-1111');
  assert.ok(!storage.dump().includes('/api/'));
});

test('L09-7 conflict 隔离禁探查禁换键；容量满不淘汰隔离', () => {
  const g = createWriteIntentGuard({ maxEntries: 1 });
  g.begin({ scopeHash: H, explicitKey: 'key-aaaa-1111' });
  g.settle({ scopeHash: H, outcome: { ok: false, state: 'conflict' } });
  assert.equal(g.begin({ scopeHash: H }).ok, false);
  assert.equal(g.begin({ scopeHash: H2 }).state, 'guard-capacity');
  assert.equal(g.peek(H).key, 'key-aaaa-1111');
});

test('L09-8 proof 分级：仅服务端 store-confirmed verified 计真实', () => {
  assert.deepEqual(
    (({ proof, countsAsReal }) => ({ proof, countsAsReal }))(
      normalizeWriteProof({ channel: 'server', ok: true,
        state: 'verified', durability: 'store-confirmed' })),
    { proof: 'server-recorded', countsAsReal: true });
  for (const input of [
    { channel: 'server', ok: true, state: 'verified', durability: 'memory-only' },
    { channel: 'frontend', ok: true, state: 'verified' },
    { channel: 'frontend', ok: true, state: 'done' },
    { channel: 'isolated', ok: true, state: 'verified-isolated' },
    { channel: 'simulated', ok: true, state: 'done' },
    { channel: 'local', ok: true, state: 'verified' },
  ]) assert.equal(normalizeWriteProof(input).countsAsReal, false, JSON.stringify(input));
  const forged = normalizeWriteProof({ channel: 'frontend', ok: true,
    state: 'done', proof: 'server-recorded', countsAsReal: true });
  assert.equal(forged.proof, 'frontend-readback');
  assert.equal(forged.countsAsReal, false);
  assert.equal(forged.forgedProofIgnored, true);
  assert.equal(forged.trusted, false);
});

test('L09-9 非法 scopeHash/显式键 POST 前拒绝', () => {
  const g = createWriteIntentGuard({});
  assert.equal(g.begin({ scopeHash: '/api/paper|toggle' }).state, 'invalid-scope');
  assert.equal(g.begin({ scopeHash: H, explicitKey: 'x' }).state, 'invalid');
});

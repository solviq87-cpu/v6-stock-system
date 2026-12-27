// batch93 原反例回归:服务端层红队探针实证缺陷整改。
// 对象为 batch88-92 未覆盖的 auth/permission/preauth/write/
// recon/atomic-claim/handler 配置域与 null 入参;不扩
// research/指标。原反例:配置天文值使会话/票据近乎永不
// 过期、假 store 冒充持久化、null 入参 TypeError 掩盖
// fail-closed 明确错误。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createBackendPermission, createWhitelistTruth,
  createStepUpLedger, backendAcceptanceReport }
  from '../server/muse-server-permission.mjs';
import { createPreauthGate } from '../server/muse-server-preauth.mjs';
import { createWriteExecutor }
  from '../server/muse-server-write.mjs';
import { createReconReadHandlers }
  from '../server/muse-server-recon.mjs';
import { createAtomicClaimStore }
  from '../server/muse-atomic-claim.mjs';
import { createServerHandler }
  from '../server/muse-server-handler.mjs';

const SECRET = 'kX9$mQ2!vR7#zL4&pW8@nB5%tY3^hJ6*';
const mkAuth = (extra = {}) => createServerAuth({ ownerSubject: 'u1',
  secret: SECRET, sessionStore: createMemorySessionStore(), ...extra });

test('batch93-1 auth 配置域:maxTtlMs 1e15 此前会话 31688 年', () => {
  assert.throws(() => mkAuth({ maxTtlMs: 1e15 }), /12 小时硬上限/);
  assert.throws(() => mkAuth({ maxIssuedSids: 1e15 }), /maxIssuedSids/);
  assert.throws(() => mkAuth({ maxIssuedSessionsPerSid: 1e15 }),
    /maxIssuedSessionsPerSid/);
  assert.throws(() => mkAuth({ now: 'x' }), /now 必须为函数/);
  const s = mkAuth().createSession({ sub: 'u1', role: 'edit' });
  assert.ok(s.session.expiresAt - s.session.createdAt <= 43200000);
});

test('batch93-2 auth null 入参明确错误非 TypeError', () => {
  assert.throws(() => createServerAuth(null), /secret 必须由集成方注入/);
  assert.throws(() => mkAuth().createSession(null), /sub 必须为/);
});

test('batch93-3 permission null 入参明确错误/报告降级', () => {
  assert.throws(() => createBackendPermission(null),
    /必须注入 createServerAuth/);
  assert.throws(() => createWhitelistTruth(null), /version 须为/);
  const r = backendAcceptanceReport(null);
  assert.equal(r.structureReady, false);
  assert.ok(r.gaps.includes('backend-permission-not-configured'));
});

test('batch93-4 stepUp ttl/容量上限与 consume(null) 不抛', () => {
  assert.throws(() => createStepUpLedger(
    { defaultTtlMs: 1e15, maxTtlMs: 1e15 }), /ttl 配置无效/);
  assert.throws(() => createStepUpLedger({ maxEntries: 1e15 }),
    /maxEntries/);
  assert.throws(() => createStepUpLedger({ now: 'x' }), /now 必须为函数/);
  const led = createStepUpLedger(null);
  assert.deepEqual(led.consume(null),
    { ok: false, reason: 'step-up-denied' });
});

test('batch93-5 preauth null 降空配置/now 校验/票据 null 不抛', async () => {
  const g = createPreauthGate(null);
  assert.equal(g.describe().mode, 'memory-isolated');
  assert.throws(() => createPreauthGate({ now: 'x' }), /now 必须为函数/);
  assert.deepEqual(g.issueTicket(null),
    { ok: false, reason: 'invalid-binding' });
  const r = await g.attempt(null);
  assert.equal(r.ok, false);
  assert.equal(r.status, 403);
});

test('batch93-6 write 假 store 拒绝不冒充持久化', () => {
  assert.throws(() => createWriteExecutor({ store: {} }),
    /假 store 不冒充持久化/);
  assert.throws(() => createWriteExecutor({ store: 'x' }),
    /假 store 不冒充持久化/);
  assert.throws(() => createWriteExecutor({ now: 'x' }), /now 必须为函数/);
  assert.equal(createWriteExecutor(null).durability, 'memory-only');
});

test('batch93-7 write execute(null) 未认证不抛不执行', async () => {
  const r = await createWriteExecutor({ maxEntries: 1e15 }).execute(null);
  assert.equal(r.ok, false);
  assert.equal(r.status, 401);
});

test('batch93-8 recon null 明确错误/ledgerOpts 形状', () => {
  assert.throws(() => createReconReadHandlers(null),
    /必须至少注入 loadRows 或 loadLedger/);
  assert.throws(() => createReconReadHandlers(
    { loadLedger: async () => [], ledgerOpts: 'x' }),
    /ledgerOpts 须为对象/);
});

test('batch93-9 claim null 明确错误/prune null 与 retention 上限', async () => {
  assert.throws(() => createAtomicClaimStore(null), /dir 必填/);
  assert.throws(() => createAtomicClaimStore(
    { dir: '/tmp/claim93-t', now: 'x' }), /now 必须为函数/);
  const cs = createAtomicClaimStore({ dir: '/tmp/claim93-none' });
  assert.deepEqual(await cs.prune(null), { deleted: 0, tmpDeleted: 0 });
  await assert.rejects(() => cs.prune({ retentionMs: 1e15 }),
    /retentionMs 必须在/);
});

test('batch93-10 handler null/handlers/logger 形状构造期拒绝', () => {
  assert.throws(() => createServerHandler(null),
    /必须注入 createServerAuth/);
  const auth = mkAuth();
  const writeExecutor = createWriteExecutor({});
  assert.throws(() => createServerHandler(
    { auth, writeExecutor, readHandlers: 'x' }),
    /readHandlers 须为普通对象/);
  assert.throws(() => createServerHandler(
    { auth, writeExecutor, writeHandlers: 42 }),
    /writeHandlers 须为普通对象/);
  assert.throws(() => createServerHandler(
    { auth, writeExecutor, logger: 'x' }), /logger 须为函数/);
  assert.equal(typeof createServerHandler(
    { auth, writeExecutor }).handle, 'function');
});

test('batch93-11 backendPermission authorize/issueStepUp null 不抛', () => {
  const bp = createBackendPermission({ auth: mkAuth() });
  assert.equal(bp.authorize(null).allow, false);
  assert.equal(bp.issueStepUp(null).ok, false);
});

test('batch93-12 stepUp issue opts null 不抛', () => {
  const led = createStepUpLedger({});
  assert.equal(led.issue(null, null).ok, false);
});

import { ownerWriteSession } from './muse-owner-session.mjs';
// 架构收敛第二轮永久回归：信封schema/写后置条件/executor会话信任/
// 跨进程原子占键/semantics入口gate。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { validateEnvelope, writePostcondition, executorSessionGate, semanticsEntryGate, createSessionTrustAuthority }
  from '../public/nova/muse-wiring-envelope.mjs';
import { executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { dispatchBinding, C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';

test('信封schema：矛盾/畸形/串包不报正常', () => {
  assert.equal(validateEnvelope(null).state, 'missing');
  assert.equal(validateEnvelope([1]).state, 'invalid');
  assert.equal(validateEnvelope({ ok: true, error: 'boom' }).ok, false);
  assert.equal(validateEnvelope({ ok: {} }).state, 'invalid');
  assert.equal(validateEnvelope({ items: {} }).state, 'invalid');
  assert.equal(validateEnvelope({ items: [1, 2], total: 1 }).state, 'invalid');
  assert.equal(validateEnvelope({ total: -1 }).state, 'invalid');
  assert.equal(validateEnvelope({ tradeDate: '2026-02-31' }).state, 'invalid');
  assert.equal(validateEnvelope({ simulated: 'yes' }).state, 'invalid');
  assert.equal(validateEnvelope({ ok: true, items: [{ code: '600000' }], total: 1 }).ok, true);
  assert.equal(validateEnvelope({}, { kind: 'ack' }).ok, false); // 空确认无正向证据
  assert.equal(validateEnvelope({ ok: true }, { kind: 'ack' }).ok, true);
});

test('写后置条件：效果未成立不报成功', () => {
  assert.equal(writePostcondition('/api/holdings', { action: 'add', code: '600000', qty: 100 },
    { items: [{ code: '600000', qty: 50 }] }).ok, false);
  assert.equal(writePostcondition('/api/holdings', { action: 'add', code: '600000', qty: 100, accountId: 'A' },
    { items: [{ code: '600000', qty: 100, accountId: 'A' }] }).ok, true);
  assert.equal(writePostcondition('/api/holdings', { action: 'remove', code: '600000' },
    { items: [{ code: '600000', qty: 100 }] }).ok, false);
  assert.equal(writePostcondition('/api/paper', { action: 'start' }, { state: 'stopped' }).ok, false);
  assert.equal(writePostcondition('/api/lock/revoke', { id: 'd1' }, { items: [{ id: 'd1' }] }).ok, false);
  assert.equal(writePostcondition('/api/unknown', {}, { ok: true }).ok, false);
});

test('executor会话信任：自报角色与会话不一致拒绝且零调用', async () => {
  const authority = createSessionTrustAuthority();
  const mk = (o) => authority.register({ sub: 'u1', expiresAt: Date.now() + 60000, ...o });
  const gate = (o) => executorSessionGate({ authority, ...o });
  assert.throws(() => mk({ role: 'view' }), /本人会话/);
  assert.equal(gate({ role: 'view', session: mk({ role: 'edit' }) }).ok, false);
  assert.equal(gate({ session: mk({ role: 'edit', revoked: true }) }).ok, false);
  assert.equal(gate({ session: mk({ role: 'edit', revoked: 1 }) }).ok, false);
  assert.equal(gate({ session: mk({ role: 'edit', expiresAt: 1 }) }).ok, false);
  assert.equal(gate({ session: mk({ role: 'edit' }) }).role, 'edit');
  // 未登记的自造会话不可信；无会话自报角色不执行
  assert.equal(gate({ session: { role: 'edit', sub: 'u1', expiresAt: Date.now() + 60000 } }).ok, false);
  assert.equal(executorSessionGate({ role: 'edit' }).ok, false);
  let calls = 0;
  const client = { api: async () => { calls++; return { ok: true }; } };
  const r = await executeWrite({ client, route: '/api/paper', role: 'edit',
    body: { action: 'start' }, confirmed: true, writeEnabled: true,
    sessionAuthority: authority,
    session: { role: 'view', sub: 'u1', expiresAt: Date.now() + 60000 } });
  assert.equal(r.state, 'unauthorized');
  assert.equal(calls, 0);
});

test('executeWrite：后置条件失败不报成功，verify 不能覆盖', async () => {
  const client = { api: async (route, opts) => opts?.method === 'POST'
    ? { ok: true } : { items: [{ code: '600000', qty: 50 }] } };
  const r = await executeWrite({ client, route: '/api/holdings', role: 'edit',
    body: { action: 'add', code: '600000', qty: 100 }, confirmed: true,
    writeEnabled: true, ...ownerWriteSession(), verify: () => true });
  assert.equal(r.ok, false);
  assert.equal(r.state, 'postcondition-failed');
});

test('semantics入口gate：串项/拒绝/畸形不进handler', () => {
  const id = C329_BINDINGS[0].id;
  assert.equal(semanticsEntryGate(id, { id: 'OTHER' }).ok, false);
  assert.equal(semanticsEntryGate(id, { ok: false }).ok, false);
  assert.equal(semanticsEntryGate(id, []).empty, true);
  assert.equal(semanticsEntryGate(id, [{ ok: false }]).ok, false);
  assert.equal(dispatchBinding(id, { id: 'OTHER', ok: true }).state, 'rejected');
  assert.equal(dispatchBinding(id, { ok: false, error: 'x' }).ok, false);
});

test('跨进程原子占键：两进程同键只有一个占到', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'claim-'));
  const store = createAtomicClaimStore({ dir });
  const a = await store.claim('k1');
  assert.equal(a.ok, true);
  const b = await store.claim('k1');
  assert.equal(b.ok, false);
  // 子进程抢同一键应失败
  const child = spawn(process.execPath, ['--input-type=module', '-e',
    `import { createAtomicClaimStore } from ${JSON.stringify(new URL('../server/muse-atomic-claim.mjs', import.meta.url).href)};
     const s = createAtomicClaimStore({ dir: ${JSON.stringify(dir)} });
     const r = await s.claim('k1'); console.log(r.ok ? 'WON' : 'LOST');`],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  const out = await new Promise((res, rej) => {
    let d = ''; child.stdout.on('data', (c) => d += c);
    child.on('close', () => res(d.trim())); child.on('error', rej);
  });
  assert.equal(out, 'LOST');
  assert.equal(await a.release(), true);
  const c = await store.claim('k1');
  assert.equal(c.ok, true);
  await c.release();
});

test('红方F1/H4/H5：空回读/模拟ack/串户不报成功', async () => {
  assert.equal(writePostcondition('/api/holdings', { action: 'remove', code: '600000' }, {}).ok, false);
  assert.equal(writePostcondition('/api/lock/revoke', { id: 'd1' }, { ok: true }).ok, false);
  assert.equal(validateEnvelope({ ok: true, simulated: true }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ status: 'pending' }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ ok: true, OK: false }, { kind: 'ack' }).ok, false);
  assert.equal(validateEnvelope({ constructor: 1, ok: true }).ok, true);
  assert.equal(semanticsEntryGate('MD04', { OK: false }).ok, false);
  assert.equal(semanticsEntryGate('MD04', { denied: true }).ok, false);
  assert.equal(writePostcondition('/api/holdings',
    { action: 'add', code: '600000', qty: 100, accountId: 'A' },
    { items: [{ code: '600000', qty: 100, accountId: 'B' }] }).ok, false);
});

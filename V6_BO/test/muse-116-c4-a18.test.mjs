// 116攻坚：C4 预认证 FN068–075 接 server 统一入口 +
// A18 REPORT01/02/07/12 复算证据。隔离账号，不碰真实账户。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createPreauthGate }
  from '../server/muse-server-preauth.mjs';
import { createServerEntry, C4_IDS }
  from '../server/muse-server-entry.mjs';
import { recalcA18Reports, A18_REPORT_IDS }
  from '../public/nova/muse-a18-report-recalc.mjs';

const SECRET = 'test-secret-0123456789-abcdefghij-KLMNOP';
function makeEntry(over = {}) {
  const auth = createServerAuth({ secret: SECRET });
  const writeExecutor = createWriteExecutor({
    store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority,
    accountAuthority: async () => true });
  const gate = createPreauthGate({ handlers: {
    FN068: async ({ credential }) => credential === 'iso-pass'
      ? { ok: true, subject: 'iso-edit', role: 'edit' } : { ok: false },
    FN069: async () => ({ ok: true, subject: 'iso-view', role: 'view' }),
    FN070: async () => ({ ok: true, subject: 'iso-edit', role: 'edit' }),
    FN071: async () => ({ ok: true, subject: 'iso-view', role: 'view' }),
    FN073: async () => ({ ok: true, subject: 'iso-edit' }),
    FN074: async ({ credential }) => ({ ok: credential === '123456' }),
    FN075: async () => ({ ok: true }),
  } });
  const entry = createServerEntry({
    auth, writeExecutor, preauth: gate,
    accountResolver: async ({ subject }) =>
      ({ accountIds: [`iso-${subject}`] }),
    loadPending: async () => ({ pendingCount: 1,
      oldestPendingAt: Date.now() - 60000 }),
    loadOnlineDevices: async () => [{ id: 'dev-1', role: 'edit',
      lastSeenAt: Date.now(), online: true }],
    readHandlers: { '/api/state': async ({ session }) =>
      ({ ok: true, role: session.role }) },
    ...over,
  });
  return { auth, entry };
}
const post = (entry, url, body, extra = {}) =>
  entry.handle({ method: 'POST', url, headers: {}, body,
    clientKey: 'iso-client', ...extra });

test('C4 闭环：FN068 登录签会话 -> FN072/FN048 edit 可达', async () => {
  const { entry } = makeEntry();
  assert.deepEqual([...C4_IDS], ['FN068', 'FN069', 'FN070',
    'FN071', 'FN072', 'FN073', 'FN074', 'FN075']);
  const login = await post(entry, '/api/lock/unlock',
    { purpose: 'unlock', credential: 'iso-pass' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  assert.equal(login.body.sessionIssued, true);
  const headers = { authorization: `Bearer ${login.body.token}` };
  const pending = await entry.handle({ method: 'GET',
    url: '/api/lock/pending-status', headers });
  assert.equal(pending.status, 200, JSON.stringify(pending.body));
  assert.equal(pending.body.pendingCount, 1);
  const devices = await entry.handle({ method: 'GET',
    url: '/api/devices', headers });
  assert.equal(devices.status, 200);
  assert.equal(devices.body.count, 1);
  // 无 token FN072 401；view 会话 FN072 拒绝（edit-only）
  assert.equal((await entry.handle({ method: 'GET',
    url: '/api/lock/pending-status', headers: {} })).status, 401);
  const view = await post(entry, '/api/lock/trust',
    { purpose: 'trust', deviceId: 'device-123' },
    { clientKey: 'iso-client-2' });
  assert.equal(view.status, 200, JSON.stringify(view.body));
  const denied = await entry.handle({ method: 'GET',
    url: '/api/lock/pending-status',
    headers: { authorization: `Bearer ${view.body.token}`,
      'x-role': 'edit' } });
  assert.notEqual(denied.status, 200);
});

test('C4 预认证 7 路由全承接：073 票据 -> 074 验码 -> 075 重置', async () => {
  const { entry } = makeEntry();
  const forgot = await post(entry, '/api/lock/forgot',
    { purpose: 'forgot', masked: '138****0000' });
  assert.equal(forgot.status, 202, JSON.stringify(forgot.body));
  assert.ok(forgot.body.ticket);
  const verify = await post(entry, '/api/lock/verify-code',
    { purpose: 'forgot', credential: '123456',
      ticket: forgot.body.ticket });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.ok(verify.body.nextTicket);
  const reset = await post(entry, '/api/lock/reset-pwd',
    { purpose: 'reset-password', credential: 'new-iso-pass-1',
      ticket: verify.body.nextTicket });
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  assert.equal(reset.body.sessionIssued, false);
  // FN070 setup / FN071 redeem 登录类签会话
  for (const [url, body] of [
    ['/api/lock/setup', { purpose: 'setup',
      credential: 'iso-pass-123', confirm: true }],
    ['/api/auth/redeem', { purpose: 'redeem', credential: 'code-1' }],
  ]) {
    const r = await post(entry, url, body,
      { clientKey: `c-${url}` });
    assert.equal(r.status, 200, `${url} ${JSON.stringify(r.body)}`);
    assert.equal(r.body.sessionIssued, true);
  }
  // 错口令拒绝不签会话
  const bad = await post(entry, '/api/lock/unlock',
    { purpose: 'unlock', credential: 'wrong' },
    { clientKey: 'iso-client-bad' });
  assert.notEqual(bad.status, 200);
  assert.equal(bad.body.token, undefined);
});

test('C4 防绕过：body 自报 id/clientKey 不认，缺 clientKey 400，未配置 501', async () => {
  const { entry } = makeEntry();
  const noKey = await entry.handle({ method: 'POST',
    url: '/api/lock/unlock', headers: {},
    body: { purpose: 'unlock', credential: 'iso-pass',
      id: 'FN068', clientKey: 'spoofed' } });
  assert.equal(noKey.status, 400);
  assert.equal(noKey.body.error, 'client-key-required');
  // 编码路径不进预认证（落 handler 拒绝）
  const enc = await post(entry, '/api/lock%2funlock',
    { purpose: 'unlock', credential: 'iso-pass' });
  assert.notEqual(enc.status, 200);
  // 未注入 preauth：501 如实，不掩盖为 401
  const bare = makeEntry({ preauth: null });
  const r = await post(bare.entry, '/api/lock/unlock',
    { purpose: 'unlock', credential: 'iso-pass' });
  assert.equal(r.status, 501);
  assert.equal(r.body.error, 'preauth-not-configured');
  // 伪造 preauth/auth 构造期拒绝；同名覆盖 FN072 路由拒绝
  assert.throws(() => makeEntry({ preauth: { attempt: async () => ({}) } }),
    /createPreauthGate/);
  assert.throws(() => makeEntry({ readHandlers: {
    '/api/lock/pending-status': async () => ({ ok: true }) } }),
    /不得覆盖/);
  const d = entry.describe();
  assert.equal(d.preauthConfigured, true);
  assert.equal(d.fn072.loadPendingConfigured, true);
  assert.equal(d.signoffDelta, 0);
});

test('A18 复算：REPORT01 本地名册 + 02/07/12 原始行复算对账', () => {
  const nowMs = Date.now();
  const r = recalcA18Reports({ nowMs, archive: {
    REPORT02: { data: { sources: [
      { id: 'tencent', covered: 4605, stale: 0, conflict: 0,
        universe: 5582, asOf: '2026-12-19', coveragePct: 82.5 },
      { id: 'sina', covered: 5582, stale: 10, conflict: 2,
        universe: 5582, asOf: '2026-12-19' }] } },
    REPORT07: { data: { flows: [
      { name: 'login-to-pending', ranAt: nowMs - 1000,
        steps: [{ passed: true }, { passed: true }] }] } },
    REPORT12: { data: { issues: [
      { id: 'H1', verified: true,
        evidenceRef: 'docs/validation/fayo-red17-h123-remediation-20261219.md' },
      { id: 'H2', verified: false }] } },
  } });
  assert.deepEqual([...A18_REPORT_IDS],
    ['REPORT01', 'REPORT02', 'REPORT07', 'REPORT12']);
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  assert.equal(byId.REPORT01.recomputed.moduleCount, 12);
  assert.equal(byId.REPORT01.consistent, true);
  // issues>0 不冒充 ready
  assert.equal(byId.REPORT01.ready,
    byId.REPORT01.recomputed.issuesTotal === 0);
  assert.equal(byId.REPORT02.consistent, true);
  assert.ok(Math.abs(byId.REPORT02.recomputed.sources[0]
    .coveragePct - 4605 / 5582 * 100) < 1e-9);
  assert.equal(byId.REPORT02.ready, true);
  assert.equal(byId.REPORT02.producerCrossCheck, 'produced');
  assert.equal(byId.REPORT07.ready, true);
  assert.equal(byId.REPORT12.ready, false);
  assert.match(byId.REPORT12.lastStep, /未验证：H2/);
  assert.equal(r.signoffDelta, 0);
});

test('A18 复算反例：自报率造假/缺原始计数/未来 ranAt/重复 id 全拦', () => {
  const nowMs = Date.now();
  const r = recalcA18Reports({ nowMs, archive: {
    REPORT02: { data: { sources: [
      { id: 'tencent', covered: 4605, universe: 5582,
        coveragePct: 100, asOf: '2026-12-19' }] } },
    REPORT07: { data: { flows: [
      { name: 'f', ranAt: nowMs + 3600000, steps: 3,
        passedSteps: 3 }] } },
    REPORT12: { data: { issues: [
      { id: 'H1', verified: true },
      { id: 'H1', verified: true, evidenceRef: 'x' }] } },
  } });
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  assert.equal(byId.REPORT02.consistent, false);
  assert.ok(byId.REPORT02.mismatches.some(m => m.includes('自报 100')));
  assert.ok(byId.REPORT02.missingFields.length > 0);
  assert.equal(byId.REPORT07.consistent, false);
  assert.equal(byId.REPORT12.consistent, false);
  assert.deepEqual(r.readyIds.filter(id => id !== 'REPORT01'), []);
  // 无归档：02/07/12 如实 missing，不填假值
  const empty = recalcA18Reports({ nowMs });
  for (const id of ['REPORT02', 'REPORT07', 'REPORT12']) {
    const row = empty.rows.find(x => x.id === id);
    assert.equal(row.ready, false);
    assert.match(row.lastStep, /缺/);
  }
});

test('A18 判定真源门：拒绝/模拟归档计数再齐也不 ready', () => {
  const nowMs = Date.now();
  const good = { sources: [{ id: 'tencent', covered: 4605, stale: 0,
    conflict: 0, universe: 5582, asOf: '2026-12-19' }] };
  for (const archive of [
    { REPORT02: { meta: { ok: false }, data: good } },
    { REPORT02: { simulated: true, data: good } },
    { REPORT02: { data: { ...good, locked: 'locked' } } },
  ]) {
    const row = recalcA18Reports({ nowMs, archive })
      .rows.find(x => x.id === 'REPORT02');
    assert.equal(row.consistent, false);
    assert.equal(row.ready, false);
    assert.equal(row.producerCrossCheck, 'rejected-by-state');
    assert.ok(row.mismatches.some(m => m.includes('判定真源拒绝')));
  }
});

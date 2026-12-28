// 中央集成4：p1b-recon-health-readback(31)+recon2(双账) 接 hub 与
// server handler 注入点。合成导出只验接线/裁决映射，不证明来源
// 真实；正式签收新增0，真实全集导出/双账导出/正式入口仍未验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchIntegrated, INTEGRATION_WIRED, P1B_RECON_WIRING,
  P1B_RECON_HEALTH_IDS, ledgerReconReadback }
  from '../public/nova/muse-integration-hub.mjs';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createReconReadHandlers, RECON_HEALTH_READBACK_ROUTE,
  LEDGER_RECON_READBACK_ROUTE } from '../server/muse-server-recon.mjs';

const T = Date.parse('2026-12-18T07:00:00Z');
const str05Rows = () => Array.from({ length: 40 }, (_, i) => ({
  sampleId: `s${i}`, source: 'export-a', firstKnownAt: T, decisionAt: T,
  singleHit: i < 16, combinedHit: i < 24 }));
const L = (o = {}) => ({ account: 'PAPER-SECRET-1', date: '2026-12-18',
  revision: 3, fingerprint: 'a'.repeat(64), status: 'reconciled',
  kind: 'paper', currency: 'CNY', unit: 'yuan', cash: 123456.78,
  availableCash: 123436.78, reservedCash: 20, equity: 124356.78,
  marketValue: 900,
  positions: [{ code: '600000', shares: 100, cost: 9, available: 100 }],
  ...o });

test('hub:31条统一派发单入口,新增22条不再undecided,空载荷不冒充', () => {
  assert.equal(INTEGRATION_WIRED.p1bReconHealth, 31);
  assert.equal(INTEGRATION_WIRED.p1bReconHealth9, 9);
  assert.equal(INTEGRATION_WIRED.p1bLedgerReconReadback, 1);
  assert.equal(P1B_RECON_WIRING.signoffDelta, 0);
  for (const id of P1B_RECON_HEALTH_IDS) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, true, id);
    assert.equal(r.route, 'p1b-recon-health-readback', id);
    assert.equal(r.id, id, id);
    assert.notEqual(r.status, 'ok-recalculated', id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
  }
  // 大小写归一 + STR05 真复算经 hub 可达
  const ok = dispatchIntegrated('str05', { rows: str05Rows(),
    claimed: { gainPct: 20 } });
  assert.equal(ok.id, 'STR05');
  assert.equal(ok.status, 'ok-recalculated');
  assert.equal(ok.manifest.state, 'unverified'); // 无清单不冒充全集
  assert.equal(dispatchIntegrated('09.O', {}).id, '09.o');
  assert.equal(dispatchIntegrated('NOPE-404', {}).state, 'undecided');
  assert.equal(dispatchIntegrated('__proto__', {}).wired, false);
});

test('hub:recon2命名入口双账回读,漂移停显不伪造编号', () => {
  const pair = { a: L(), b: L() };
  const ok = ledgerReconReadback({ first: pair, readback: pair });
  assert.equal(ok.wired, true);
  assert.equal(ok.route, 'p1b-ledger-recon-readback');
  assert.equal(ok.state, 'balanced-readback');
  assert.equal(ok.amounts.cash, 123456.78);
  const drift = ledgerReconReadback({ first: pair,
    readback: { a: L(), b: L({ cash: 123456.79,
      availableCash: 123436.79, equity: 124356.79 }) } });
  assert.equal(drift.state, 'readback-drift');
  assert.equal(drift.amounts, null);
  assert.ok(!JSON.stringify(drift).includes('123456'));
  assert.ok(!JSON.stringify(drift).includes('PAPER-SECRET'));
});

function fixture(readHandlers) {
  const auth = createServerAuth({ ownerSubject: 'ed',
    secret: 'test-only-secret-0123456789abcdef-0123456789abcdef',
    sessionStore: createMemorySessionStore() });
  const writeExecutor = createWriteExecutor({
    store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority,
    accountAuthority: async () => true });
  const handler = createServerHandler({ auth, writeExecutor, readHandlers });
  const edit = auth.createSession({ sub: 'ed', role: 'edit', ttlMs: 60000 });
  assert.throws(() => auth.createSession({ sub: 'ed', role: 'view' }), /role/);
  const view = { token: 'retired-view' };
  const get = (url, token) => handler.handle({ method: 'GET', url,
    headers: { authorization: `Bearer ${token}` } });
  return { handler, edit, view, get };
}

test('server注入:两路由edit可达/旧角色401零调用/未注入501', async () => {
  let rowCalls = 0, ledgerCalls = 0;
  const readHandlers = createReconReadHandlers({
    loadRows: async () => { rowCalls++; return { rows: str05Rows() }; },
    loadLedger: async () => { ledgerCalls++; return L(); } });
  const f = fixture(readHandlers);
  // 原反例：manifest unverified 的成功复算此前被信封门 422 误杀
  const ok = await f.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=str05`, f.edit.token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.state, 'recalculated-unclaimed');
  assert.equal(ok.body.manifest.state, 'unverified');
  assert.equal(ok.body.readback.state, 'consistent');
  assert.equal(rowCalls, 2); // 首读+回读
  const bal = await f.get(LEDGER_RECON_READBACK_ROUTE, f.edit.token);
  assert.equal(bal.status, 200);
  assert.equal(bal.body.state, 'balanced-readback');
  assert.equal(bal.body.amounts.cash, 123456.78);
  assert.equal(ledgerCalls, 4); // 双账×双读
  assert.ok(!JSON.stringify(bal.body).includes('PAPER-SECRET'));
  // 旧角色 401 且导出零新增调用；权限真源口径一致
  rowCalls = 0; ledgerCalls = 0;
  assert.equal((await f.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=STR05`, f.view.token)).status, 401);
  assert.equal((await f.get(
    LEDGER_RECON_READBACK_ROUTE, f.view.token)).status, 401);
  assert.equal(rowCalls + ledgerCalls, 0);
  assert.equal(permissionFor('view', 'GET',
    RECON_HEALTH_READBACK_ROUTE).allow, false);
  assert.equal(permissionFor('edit', 'GET',
    LEDGER_RECON_READBACK_ROUTE).allow, true);
  // 只注入一侧：另一侧如实 501，不造假成功
  const half = fixture(createReconReadHandlers({
    loadLedger: async () => L() }));
  assert.equal((await half.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=STR05`, half.edit.token)).status, 501);
  assert.throws(() => createReconReadHandlers({}), /loadRows|loadLedger/);
  assert.throws(() => createReconReadHandlers({ loadRows: 1 }), /loadRows/);
  assert.throws(() => createReconReadHandlers({ loadLedger: 1 }), /loadLedger/);
});

test('server裁决映射:漂移/冲突/未知422带详情停显,普通函数形态不变', async () => {
  let phase = 0;
  const readHandlers = {
    ...createReconReadHandlers({
      loadRows: async () => ({ rows: str05Rows().slice(0, ++phase > 1 ? 39 : 40) }),
      loadLedger: async (side, ph) => ph === 'readback' && side === 'b'
        ? L({ cash: 123456.79, availableCash: 123436.79, equity: 124356.79 })
        : L() }),
    '/api/diag': async () => ({ ok: false, state: 'unknown', detail: 'x' }),
    '/api/state': { handle: async () => ({ state: 'conflict' }), verdict: true },
  };
  const f = fixture(readHandlers);
  const drift = await f.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=STR05`, f.edit.token);
  assert.equal(drift.status, 422);
  assert.equal(drift.body.ok, false);
  assert.equal(drift.body.state, 'readback-drift');
  assert.deepEqual(drift.body.differences, ['rows']);
  assert.equal(drift.body.computed, undefined);
  const ledgerDrift = await f.get(LEDGER_RECON_READBACK_ROUTE, f.edit.token);
  assert.equal(ledgerDrift.status, 422);
  assert.equal(ledgerDrift.body.state, 'readback-drift');
  assert.equal(ledgerDrift.body.amounts, null);
  assert.ok(!JSON.stringify(ledgerDrift.body).includes('123456'));
  const badId = await f.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=FN022`, f.edit.token);
  assert.equal(badId.status, 422);
  assert.equal(badId.body.state, 'rejected');
  // 普通函数形态仍全信封门：业务拒绝只回机器码，不透传业务体
  const plain = await f.get('/api/diag', f.edit.token);
  assert.equal(plain.status, 422);
  assert.equal(plain.body.error, 'business-rejected');
  assert.equal(plain.body.detail, undefined);
  // 裁决形态缺布尔 ok / 模拟标记 → 502，不透传
  const shapeless = await f.get('/api/state', f.edit.token);
  assert.equal(shapeless.status, 502);
  const sim = fixture({ '/api/state': {
    handle: async () => ({ ok: true, simulated: true }), verdict: true } });
  assert.equal((await sim.get('/api/state', sim.edit.token)).status, 502);
});

// 145 内部闭环：P1-B9/31 严格 manifest 分母契约接统一派发 +
// hub + server handler 注入。合成导出只验接线/拒绝逻辑，不证明
// 来源真实/全集完整；acceptance 恒 not-formally-accepted，签收+0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchReconHealth, verifyReadbackPair }
  from '../public/nova/muse-p1b-recon-health-readback.mjs';
import { buildSampleManifest }
  from '../public/nova/muse-p1b-manifest.mjs';
import { dispatchIntegrated }
  from '../public/nova/muse-integration-hub.mjs';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createReconReadHandlers, RECON_HEALTH_READBACK_ROUTE,
  buildSampleManifest as buildFromServer }
  from '../server/muse-server-recon.mjs';

const T = Date.parse('2026-12-18T07:00:00Z');
// P1-B9 之一 11.a 普跌行（与 recalc 专项同口径）
const rows11a = () => Array.from({ length: 40 }, (_, i) => ({
  sampleId: `s${i}`, source: 'export-a', firstKnownAt: T, decisionAt: T,
  code: String(600000 + i), tradeDate: '2026-12-18',
  sector: i < 20 ? 'bank' : 'tech', selected: i % 2 === 0,
  returnPct: i < 30 ? -6 : 2 }));
const ctx11a = { tradeDate: '2026-12-18', panicThresholdPct: -5 };
const strictManifest = (rows, meta = {}) => {
  const b = buildSampleManifest(rows, { datasetId: 'study-11a',
    source: 'export-a', exportRevision: 1, asOf: T, ...meta });
  assert.equal(b.ok, true, JSON.stringify(b));
  return b.manifest;
};

test('严格manifest经hub派发:11.a齐备verified,分母呈现', () => {
  const rows = rows11a();
  const r = dispatchIntegrated('11.a',
    { rows, ctx: ctx11a, manifest: strictManifest(rows) });
  assert.equal(r.status, 'recalculated-unclaimed');
  assert.equal(r.manifest.state, 'verified');
  assert.equal(r.manifestStrict.state, 'verified');
  assert.equal(r.manifestStrict.denominator, 40);
  assert.equal(r.manifestStrict.exportRevision, 1);
  assert.equal(r.acceptance, 'not-formally-accepted');
  // server 注入点同处暴露签发函数，与真源同一实现
  assert.equal(buildFromServer, buildSampleManifest);
});

test('原反例:同ID集换内容/静默排除,旧两键verified但严格层拒绝', () => {
  const rows = rows11a();
  const manifest = strictManifest(rows);
  const tampered = rows.map((r, i) =>
    i === 39 ? { ...r, returnPct: -99 } : r);
  const t = dispatchReconHealth('11.a',
    { rows: tampered, ctx: ctx11a, manifest });
  assert.equal(t.manifest.state, 'verified'); // 旧两键抓不住
  assert.equal(t.status, 'rejected');
  assert.equal(t.recalcStatus, 'recalculated-unclaimed');
  assert.equal(t.manifestStrict.state, 'mismatch');
  assert.deepEqual(t.manifestStrict.differences, ['contentHash']);
  assert.equal(t.manifestStrict.denominator, null); // 分母停显
  const excluded = rows.map((r, i) =>
    i === 39 ? { ...r, excluded: true, exclusionReason: 'x' } : r);
  const e = dispatchReconHealth('11.a',
    { rows: excluded, ctx: ctx11a, manifest });
  assert.equal(e.status, 'rejected');
  assert.ok(e.manifestStrict.differences.includes('denominator'));
  // 双读一致也不能绕过严格层
  const pair = { rows: tampered, ctx: ctx11a, manifest };
  const v = verifyReadbackPair('11.a', pair, pair);
  assert.equal(v.ok, false);
  assert.equal(v.state, 'rejected');
  assert.equal(v.readback.state, 'consistent');
});

test('兼容与强制:旧形态不触发严格层,requireStrictManifest则fail-closed', () => {
  const rows = rows11a();
  const legacy = dispatchReconHealth('11.a', { rows, ctx: ctx11a });
  assert.equal(legacy.status, 'recalculated-unclaimed');
  assert.equal(legacy.manifest.state, 'unverified');
  assert.equal(legacy.manifestStrict, null);
  const forced = dispatchReconHealth('11.a', { rows, ctx: ctx11a },
    { requireStrictManifest: true });
  assert.equal(forced.status, 'rejected');
  assert.equal(forced.manifestStrict.state, 'unverified');
  assert.equal(forced.manifestStrict.reason, 'manifest-missing');
  // 严格字段残缺（只有 contentHash）不降回旧两键放行
  const partial = dispatchReconHealth('11.a',
    { rows, ctx: ctx11a, manifest: { contentHash: 'a'.repeat(14) +
      '-' + 'b'.repeat(14) } });
  assert.equal(partial.status, 'rejected');
  assert.equal(partial.manifestStrict.state, 'unverified');
  assert.ok(partial.manifestStrict.missingFields.includes('denominator'));
});

test('身份/时钟只认集成方opts:载荷自报expected/now不自证', () => {
  const rows = rows11a();
  const manifest = strictManifest(rows);
  const input = { rows, ctx: ctx11a, manifest,
    expected: { datasetId: 'study-11a' }, now: T, maxAgeMs: 0 };
  // 无 opts：载荷自报不参与，仍 verified（不因自报 maxAge 误杀）
  assert.equal(dispatchReconHealth('11.a', input)
    .manifestStrict.state, 'verified');
  // opts 身份不符：串数据集拒绝，载荷自报对的也不救
  const pin = dispatchReconHealth('11.a', input,
    { expected: { datasetId: 'other-study' } });
  assert.equal(pin.status, 'rejected');
  assert.equal(pin.manifestStrict.reason, 'expected-identity-mismatch');
  // opts 可信时钟 + 阈值：asOf 过期拒绝；now 函数形态同样生效
  const stale = dispatchReconHealth('11.a', input,
    { maxAgeMs: 1000, now: () => T + 2000 });
  assert.equal(stale.status, 'rejected');
  assert.equal(stale.manifestStrict.state, 'stale');
  const fresh = dispatchReconHealth('11.a', input,
    { maxAgeMs: 1000, now: T + 500,
      expected: { datasetId: 'study-11a', exportRevision: 1 } });
  assert.equal(fresh.manifestStrict.state, 'verified');
  assert.equal(fresh.manifestStrict.freshness, 'within-threshold');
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
  return { edit, view, get };
}

test('server注入闭环:严格清单200/旧角色401零调用/篡改与强制缺清单422', async () => {
  const rows = rows11a();
  const manifest = strictManifest(rows);
  let calls = 0;
  const good = fixture(createReconReadHandlers({
    loadRows: async () => { calls++;
      return { rows, ctx: ctx11a, manifest }; },
    manifestOpts: { requireStrictManifest: true,
      expected: { datasetId: 'study-11a' } } }));
  const ok = await good.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`, good.edit.token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.manifestStrict.state, 'verified');
  assert.equal(ok.body.manifestStrict.denominator, 40);
  assert.equal(calls, 2); // 首读+回读
  calls = 0;
  assert.equal((await good.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`, good.view.token)).status, 401);
  assert.equal(calls, 0);
  // 篡改行集（双读一致）仍 422，分母停显
  const tampered = rows.map((r, i) =>
    i === 39 ? { ...r, returnPct: -99 } : r);
  const bad = fixture(createReconReadHandlers({
    loadRows: async () => ({ rows: tampered, ctx: ctx11a, manifest }) }));
  const rej = await bad.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`, bad.edit.token);
  assert.equal(rej.status, 422);
  assert.equal(rej.body.ok, false);
  assert.equal(rej.body.manifestStrict.state, 'mismatch');
  assert.equal(rej.body.manifestStrict.denominator, null);
  // 集成方强制严格但导出无清单：422 不冒充
  const forced = fixture(createReconReadHandlers({
    loadRows: async () => ({ rows, ctx: ctx11a }),
    manifestOpts: { requireStrictManifest: true } }));
  assert.equal((await forced.get(
    `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`, forced.edit.token)).status,
    422);
  assert.throws(() => createReconReadHandlers({
    loadRows: async () => null, manifestOpts: 1 }), /manifestOpts/);
});

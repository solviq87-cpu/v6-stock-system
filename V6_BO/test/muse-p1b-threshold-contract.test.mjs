// 145 内部闭环：P1-B9 阈值配置契约 + 样本导出组装注入层。
// 合成行只验契约/拒绝逻辑，不证明来源真实/全集完整/阈值为正式值；
// acceptance 恒 not-formally-accepted，formalValuesConfirmed 恒
// false，签收 +0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchReconHealth }
  from '../public/nova/muse-p1b-recon-health-readback.mjs';
import { buildSampleExport }
  from '../public/nova/muse-p1b-manifest.mjs';
import { THRESHOLD_REQUIREMENTS, applyThresholdConfig,
  validateThresholdOptsShape }
  from '../public/nova/muse-p1b-threshold-contract.mjs';
import { dispatchIntegrated }
  from '../public/nova/muse-integration-hub.mjs';
import { createServerAuth, createMemorySessionStore }
  from '../server/muse-server-auth.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createReconReadHandlers, RECON_HEALTH_READBACK_ROUTE,
  buildSampleExport as buildExportFromServer }
  from '../server/muse-server-recon.mjs';

const T = Date.parse('2026-12-18T07:00:00Z');
const base = (i, extra) => ({ sampleId: `s${i}`, source: 'export-a',
  firstKnownAt: T, decisionAt: T, ...extra });
const rows11a = (n = 40) => Array.from({ length: n }, (_, i) => base(i, {
  code: String(600000 + i), tradeDate: '2026-12-18',
  sector: i < n / 2 ? 'bank' : 'tech', selected: i % 2 === 0,
  returnPct: i < n * 3 / 4 ? -6 : 2 }));
const cfg11a = { requireThresholdConfig: true, configVersion: 'cfg-1',
  values: { minSamples: 30, panicThresholdPct: -5,
    tradeDate: '2026-12-18' } };

test('必填表:P1-B9 逐条钉住,30.d/f/g 无阈值为空集', () => {
  assert.deepEqual(THRESHOLD_REQUIREMENTS['11.a'],
    ['minSamples', 'panicThresholdPct', 'tradeDate']);
  assert.deepEqual(THRESHOLD_REQUIREMENTS['11.b'], ['minSamples']);
  assert.deepEqual(THRESHOLD_REQUIREMENTS['13.a'], ['tradeDate']);
  for (const id of ['30.d', '30.f', '30.g'])
    assert.deepEqual(THRESHOLD_REQUIREMENTS[id], []);
  assert.deepEqual(THRESHOLD_REQUIREMENTS['40.a'],
    ['minSamples', 'maxParticipationPct']);
  assert.deepEqual(THRESHOLD_REQUIREMENTS.STR04, ['minSamples']);
  assert.deepEqual(THRESHOLD_REQUIREMENTS.STR09, ['asOfDay']);
  assert.equal(Object.keys(THRESHOLD_REQUIREMENTS).length, 31);
});

test('原反例:导出自报 minSamples=1/恐慌-0.1 自证,注入后被覆盖', () => {
  const rows = rows11a(10);
  const looseCtx = { tradeDate: '2026-12-18', panicThresholdPct: -0.1,
    minSamples: 1, expectedSource: 'export-a', thresholdPct: 99 };
  const legacy = dispatchReconHealth('11.a', { rows, ctx: looseCtx });
  assert.equal(legacy.status, 'recalculated-unclaimed'); // 自报放行
  assert.equal(legacy.thresholdConfig.state,
    'unverified-no-trusted-config');
  const pinned = dispatchReconHealth('11.a', { rows, ctx: looseCtx },
    { thresholdOpts: cfg11a });
  assert.equal(pinned.status, 'insufficient-samples'); // 30 门槛生效
  assert.equal(pinned.thresholdConfig.state, 'verified');
  assert.equal(pinned.thresholdConfig.formalValuesConfirmed, false);
  assert.deepEqual(pinned.thresholdConfig.overriddenKeys,
    ['minSamples', 'panicThresholdPct']);
  assert.deepEqual(pinned.thresholdConfig.strippedKeys,
    ['expectedSource', 'thresholdPct']);
  assert.match(pinned.thresholdConfig.fingerprint,
    /^[0-9a-f]{14}-[0-9a-f]{14}$/);
  assert.equal(pinned.computed.metrics.panicCount, 8); // 按 -5 复算
  // 配置指纹随版本/数值变化,同配置稳定
  const again = applyThresholdConfig('11.a', { ctx: looseCtx }, cfg11a);
  assert.equal(again.verdict.fingerprint,
    pinned.thresholdConfig.fingerprint);
  const v2 = applyThresholdConfig('11.a', { ctx: looseCtx },
    { ...cfg11a, configVersion: 'cfg-2' });
  assert.notEqual(v2.verdict.fingerprint,
    pinned.thresholdConfig.fingerprint);
});

test('40.a/STR09:容量与名册时点只认注入,缺必填拒绝不回落自报', () => {
  const rows = Array.from({ length: 40 }, (_, i) => base(i, {
    code: String(600000 + i), plannedAmount: i < 20 ? 1e6 : 2e7,
    avgDailyAmount: 1e8, price: 10, limitUp: 11, limitDown: 9, volume: 1e7 }));
  const loose = { rows, ctx: { maxParticipationPct: 100, minSamples: 1 } };
  assert.equal(dispatchReconHealth('40.a', loose)
    .computed.numerator, 40);
  const pinned = dispatchReconHealth('40.a', loose, { thresholdOpts: {
    configVersion: 3, values: { minSamples: 30,
      maxParticipationPct: 5 } } });
  assert.equal(pinned.status, 'recalculated-unclaimed');
  assert.equal(pinned.computed.numerator, 20);
  const missing = dispatchReconHealth('40.a', loose, { thresholdOpts: {
    configVersion: 3, values: { minSamples: 30 } } });
  assert.equal(missing.status, 'rejected');
  assert.equal(missing.thresholdConfig.state, 'missing-required');
  assert.deepEqual(missing.thresholdConfig.missingKeys,
    ['maxParticipationPct']);
  const roster = Array.from({ length: 5 }, (_, i) => base(i, {
    code: String(600000 + i), includedInStudy: true,
    rosterStatus: ['listed', 'listed', 'delisted', 'trading-halt',
      'ST'][i], listedDate: '2020-01-01',
    ...(i === 2 ? { delistDate: '2026-06-01' } : {}) }));
  // 载荷自报未来时点会把退市日判成"当时已不在册";注入时点覆盖
  const r = dispatchReconHealth('STR09',
    { rows: roster, ctx: { asOfDay: '2027-01-01' } },
    { thresholdOpts: { configVersion: 'c', values:
      { asOfDay: '2026-01-01' } } });
  assert.equal(r.status, 'recalculated-unclaimed');
  assert.deepEqual(r.thresholdConfig.overriddenKeys, ['asOfDay']);
});

test('fail-closed:要求无配置/无版本/错拼/越域/未知编号/载荷自带', () => {
  const input = { rows: rows11a(), ctx: { tradeDate: '2026-12-18',
    panicThresholdPct: -5 },
    thresholdOpts: cfg11a }; // 载荷自带不参与
  const req = dispatchReconHealth('11.a', input,
    { thresholdOpts: { requireThresholdConfig: true,
      configVersion: 'cfg-1' } });
  assert.equal(req.status, 'rejected');
  assert.equal(req.thresholdConfig.state, 'required-but-missing');
  for (const [opts, err] of [
    [{ values: cfg11a.values }, 'configVersion-missing-or-invalid'],
    [{ configVersion: 'c', values: { ...cfg11a.values,
      panicThreshldPct: -5 } }, 'values-unknown-key:panicThreshldPct'],
    [{ configVersion: 'c', values: { ...cfg11a.values,
      panicThresholdPct: 5 } },
     'values-out-of-domain:panicThresholdPct'],
    [{ configVersion: 'c', values: { ...cfg11a.values,
      minSamples: 0 } }, 'values-out-of-domain:minSamples'],
    [{ configVersion: 'c', values: cfg11a.values,
      byId: { '99.x': {} } }, 'byId-unknown-id:99.x'],
    [{ configVersion: 'c', values: cfg11a.values, bogus: 1 },
     'unknown-key:bogus'],
    ['not-an-object', 'thresholdOpts-not-object-or-rejected'],
  ]) {
    const r = dispatchReconHealth('11.a', input,
      { thresholdOpts: opts });
    assert.equal(r.status, 'rejected', JSON.stringify(opts));
    assert.equal(r.thresholdConfig.state, 'invalid-config');
    assert.ok(r.thresholdConfig.errors.includes(err),
      `${err} in ${r.thresholdConfig.errors}`);
    assert.ok(validateThresholdOptsShape(opts).includes(err));
  }
  // byId 覆盖 values（大小写归一）,30.d 空必填配置可 verified
  const byId = dispatchReconHealth('11.a',
    { rows: rows11a(10), ctx: {} }, { thresholdOpts: {
      configVersion: 'c', values: { ...cfg11a.values, minSamples: 30 },
      byId: { '11.A': { minSamples: 5 } } } });
  assert.equal(byId.status, 'recalculated-unclaimed');
  assert.equal(byId.thresholdConfig.appliedValues.minSamples, 5);
  assert.equal(byId.thresholdConfig.belowLegacyDefaultMinSamples, true);
  const rec = dispatchReconHealth('30.d', { rows: [0, 1, 2].map(i =>
    base(i, { sector: `sec${i}`, troughDate: '2026-12-01',
      recovered: i < 2,
      ...(i < 2 ? { recoverDate: `2026-12-0${3 + i}` } : {}) })) },
    { thresholdOpts: { requireThresholdConfig: true,
      configVersion: 'c', values: {} } });
  assert.equal(rec.status, 'recalculated-unclaimed');
  assert.equal(rec.thresholdConfig.state, 'verified');
  assert.deepEqual(rec.thresholdConfig.requiredKeys, []);
});

test('样本导出组装:严格清单成型/脏行拒绝/自证键拒绝', () => {
  const rows = rows11a();
  const built = buildSampleExport(rows,
    { datasetId: 'study-11a', source: 'export-a', exportRevision: 1,
      asOf: T },
    { ctx: { tradeDate: '2026-12-18', panicThresholdPct: -0.1,
      minSamples: 1 } });
  assert.equal(built.ok, true, JSON.stringify(built));
  assert.equal(buildExportFromServer, buildSampleExport);
  // 组装导出 + 严格 manifest + 阈值注入三层同过（ctx 自报被覆盖）
  const r = dispatchReconHealth('11.a', built.export, {
    requireStrictManifest: true, expected: { datasetId: 'study-11a' },
    thresholdOpts: cfg11a });
  assert.equal(r.status, 'recalculated-unclaimed');
  assert.equal(r.manifestStrict.state, 'verified');
  assert.equal(r.manifestStrict.denominator, 40);
  assert.equal(r.thresholdConfig.state, 'verified');
  assert.equal(r.acceptance, 'not-formally-accepted');
  const dirty = buildSampleExport(
    rows.map((x, i) => i === 0 ? { ...x, sampleId: '' } : x), {});
  assert.equal(dirty.ok, false);
  assert.equal(dirty.export, null);
  for (const k of ['expected', 'now', 'maxAgeMs', 'thresholdOpts',
    'previousManifest']) {
    const bad = buildSampleExport(rows, {}, { [k]: {} });
    assert.equal(bad.ok, false, k);
    assert.ok(bad.errors[0].includes('self-certification'), k);
  }
});

test('hub 透传:合法配置生效,畸形配置拒绝不回落自报', () => {
  const input = { rows: rows11a(10), ctx: { tradeDate: '2026-12-18',
    panicThresholdPct: -0.1, minSamples: 1 } };
  const ok = dispatchIntegrated('11.a', input,
    { thresholdOpts: cfg11a });
  assert.equal(ok.status, 'insufficient-samples');
  assert.equal(ok.thresholdConfig.state, 'verified');
  const bad = dispatchIntegrated('11.a', input,
    { thresholdOpts: { values: { minSamples: 'x' } } });
  assert.equal(bad.status, 'rejected');
  assert.equal(bad.thresholdConfig.state, 'invalid-config');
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

test('server 注入闭环:三层同过200/旧角色401零调用/缺阈值422/构造抛错',
  async () => {
    const built = buildSampleExport(rows11a(),
      { datasetId: 'study-11a', source: 'export-a', exportRevision: 1,
        asOf: T },
      { ctx: { tradeDate: '2026-12-18', panicThresholdPct: -0.1,
        minSamples: 1 } });
    assert.equal(built.ok, true);
    let calls = 0;
    const good = fixture(createReconReadHandlers({
      loadRows: async () => { calls++; return built.export; },
      manifestOpts: { requireStrictManifest: true,
        expected: { datasetId: 'study-11a' } },
      thresholdOpts: cfg11a }));
    const ok = await good.get(
      `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`, good.edit.token);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.thresholdConfig.state, 'verified');
    assert.equal(ok.body.thresholdConfig.formalValuesConfirmed, false);
    assert.equal(ok.body.manifestStrict.denominator, 40);
    assert.equal(calls, 2);
    calls = 0;
    assert.equal((await good.get(
      `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`,
      good.view.token)).status, 401);
    assert.equal(calls, 0);
    // 注入配置缺 panicThresholdPct：422，不回落导出 ctx 自报 -0.1
    const missing = fixture(createReconReadHandlers({
      loadRows: async () => built.export,
      thresholdOpts: { configVersion: 'c',
        values: { minSamples: 30, tradeDate: '2026-12-18' } } }));
    const rej = await missing.get(
      `${RECON_HEALTH_READBACK_ROUTE}?id=11.a`, missing.edit.token);
    assert.equal(rej.status, 422);
    assert.equal(rej.body.thresholdConfig.state, 'missing-required');
    // 结构错构造期抛错（含只注入双账时不静默忽略）
    assert.throws(() => createReconReadHandlers({
      loadRows: async () => null,
      thresholdOpts: { values: { nope: 1 } } }), /thresholdOpts/);
    assert.throws(() => createReconReadHandlers({
      loadLedger: async () => null,
      thresholdOpts: { configVersion: 'c',
        values: { minSamples: -1 } } }), /thresholdOpts/);
  });

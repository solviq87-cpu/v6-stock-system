import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backendContractList } from '../public/nova/muse-backend-contract.mjs';
import { SPECS_423 } from '../public/nova/muse-semantics-423.mjs';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const V6 = path.dirname(HERE);
const ROOT = path.dirname(V6);
const rt = require(path.join(V6, 'src/core/phoenix-backend-runtime.cjs'));
const iface = require(path.join(V6, 'src/core/phoenix-backend-interface.cjs'));
const ev = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/validation/fayo-wb125-phoenix-backend-runtime-20261226.json'), 'utf8'));
const specs = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/validation/fayo-wb125-phoenix-semantic-specs-20261226.json'), 'utf8'));

test('真实运行时 summary 与落盘证据逐项一致', () => {
  const s = rt.summary(ROOT);
  for (const k of Object.keys(s)) assert.equal(s[k], ev.summary[k] ?? s[k], k);
  assert.equal(s.totalContracts, 42);
  assert.equal(s.fieldContracts, 20);
  assert.equal(s.missingRouteContracts, 22);
  assert.equal(s.contractsWithRealData, 42);
  assert.equal(s.routeAssignedVerified, 9);
  assert.equal(s.semanticRuled, 13);
  assert.equal(s.awaitingRealPayloadDeduped, 21);
  assert.equal(s.noSourceRouteExplicitRejections, 10);
  assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(s.newHttpRoutes, 0);
  assert.equal(s.serverJsModified, false);
  assert.equal(s.frozenFingerprintChanged, false);
});

test('42 条契约逐条真实回包：六条信封契约与真实档案/行情真值', () => {
  const { contracts } = rt.buildContractPayloads(ROOT);
  assert.equal(contracts.length, 42);
  const phoenix = new Map(backendContractList().contracts.map(c => [c.contractId, c]));
  for (const x of contracts) {
    assert.ok(phoenix.has(x.contractId), x.contractId);
    const e = x.envelope;
    assert.equal(typeof e.ok, 'boolean', x.contractId);
    assert.equal(e.clauses.length, 6, x.contractId);
    assert.equal(e.stale, true, x.contractId);
    assert.equal(e.snapshotDay, '2026-12-25', x.contractId);
    assert.equal(e.dataAt, '2026-12-25T15:00:00+08:00', x.contractId);
    assert.equal(e.formallyAcceptedNew, 0, x.contractId);
    assert.ok(e.data !== null, x.contractId);
    assert.ok(e.data.notProductionLive === true, x.contractId);
    assert.ok(x.linkage.length === (phoenix.get(x.contractId).fields || []).length, x.contractId);
    for (const l of x.linkage) {
      if (l.permission !== null) assert.equal(typeof l.permission, 'string', x.contractId + '/' + l.id);
      assert.ok(['real-value', 'null-not-zero', 'null-no-real-source', 'frontend-path-unresolved'].includes(l.valueStatus), l.id);
      if (l.valueStatus !== 'real-value') assert.equal(l.backendValue, null, l.id);
    }
    for (const id of x.gapIds) assert.ok(x.realById[id], x.contractId + '/' + id);
  }
  const withQuote = contracts.filter(x => Object.values(x.envelope.data.fields).some(v => v && typeof v === 'object' && Number.isFinite(v.price)));
  assert.equal(withQuote.length, 4, '真实行情真值应进入 4 条含行情编号的契约回包');
  const q = withQuote[0].envelope.data.fields;
  const real = Object.values(q).find(v => v && typeof v === 'object' && Number.isFinite(v.price));
  assert.equal(real.price, 10.9);
  assert.equal(real.code, 'sh600000');
  assert.equal(real.live, false);
  assert.equal(real.stale, true);
  assert.ok(Number.isFinite(real.riseSpeedPctWindow));
  assert.match(real.riseSpeedDefinition, /不是日涨幅/);
});

test('9 项已指派路由实际输出：路由在 server.js 真实存在、无臆造路由', () => {
  const src = fs.readFileSync(path.join(V6, 'server.js'), 'utf8');
  const { items } = rt.resolveMissingRoutes(ROOT);
  const assigned = items.filter(x => x.assignedRoutes.length);
  assert.equal(assigned.length, 9);
  for (const x of assigned) {
    assert.equal(x.verdict, 'route-assigned');
    assert.equal(x.routeVerifiedInServerJs, true, x.id);
    for (const r of x.assignedRoutes) assert.ok(src.includes("'" + r + "'"), x.id + ' ' + r);
    assert.equal(x.envelope.ok, true, x.id);
    assert.ok(x.envelope.data.assignedRoutes.length > 0, x.id);
    assert.ok(x.envelope.data.realEvidence, x.id);
  }
  const ruled = items.filter(x => !x.assignedRoutes.length);
  assert.equal(ruled.length, 13);
  const sm = new Map(SPECS_423.map(s => [s.id, s]));
  for (const x of ruled) {
    const s = sm.get(x.id);
    assert.ok(s, x.id);
    assert.equal(x.carrier.includes('phoenix-frontend-semantic-consumer'), true, x.id);
    assert.equal(x.method, null, x.id);
    assert.equal(x.semanticRequiredFields.length, s.required.length, x.id);
    assert.equal(x.semanticChecks.length, s.checks.length, x.id);
    for (const f of x.semanticRequiredFields) {
      assert.equal(f.value, null, x.id);
      assert.equal(f.valueStatus, 'null-no-real-event', x.id);
    }
    for (const ch of x.semanticChecks) assert.equal(ch.status, 'not-evaluable', x.id + '/' + ch.check);
    assert.equal(x.noFabricatedRoute, true, x.id);
  }
  assert.equal(specs.ids.length, 13);
  assert.equal(specs.items.length, 13);
});

test('21 项待真实回包按原编号去重：真实证据与无源路由明确拒绝', () => {
  const { items, dedupedIds } = rt.resolveAwaitingRealPayload(ROOT);
  assert.equal(items.length, 21);
  assert.equal(new Set(dedupedIds).size, 21);
  assert.equal(dedupedIds.length, 21);
  for (const x of items) {
    assert.ok(x.realEvidence.length > 0, x.id);
    assert.ok(x.realEvidence.some(e => e.exists), x.id);
    if (x.sourceRouteMissing) {
      assert.equal(x.envelope.ok, false, x.id);
      assert.equal(x.envelope.error.code, 'NO_SOURCE_ROUTE', x.id);
      assert.equal(x.envelope.data, null, x.id);
    } else {
      assert.equal(x.envelope.ok, true, x.id);
      assert.equal(x.envelope.data.id, x.id);
      assert.equal(x.envelope.data.notProductionLive, true, x.id);
    }
  }
  assert.equal(items.filter(x => x.sourceRouteMissing).length, 10);
  assert.equal(items.filter(x => x.extractorWired).length, 21);
});

test('凤凰前端接线联调：42 条逐字段核对 mismatches=0', () => {
  const rows = ev.phoenixLinkage.contractRows;
  assert.equal(rows.length, 42);
  assert.equal(rows.filter(x => x.mismatches.length).length, 0);
  assert.equal(ev.summary.frontendFieldChecks, 142);
  assert.equal(ev.summary.semanticSpecsMatched, 13);
  assert.equal(ev.phoenixLinkage.semanticRows.length, 22);
  assert.equal(ev.phoenixLinkage.awaitingRows.length, 21);
  for (const r of ev.phoenixLinkage.awaitingRows) assert.ok(r.realEvidenceExisting > 0, r.id);
});

test('六条信封契约的可执行语义：拒绝、缺失、时点、权限、敏感掩码', () => {
  const reject = iface.buildEnvelope({ id: 'C03', permissionGranted: false, payload: { x: 1 } }, ROOT);
  assert.equal(reject.ok, false);
  assert.equal(reject.error.code, 'PERMISSION_DENIED');
  assert.equal(reject.data, null);
  const noData = iface.buildEnvelope({ id: 'C03', payload: null, tradeDay: '2026-12-25', today: '2026-12-26' }, ROOT);
  assert.equal(noData.data, null);
  assert.equal(noData.missingSemantics, 'null-not-zero');
  assert.equal(noData.stale, true);
  const masked = iface.buildEnvelope({ id: 'C03', payload: { token: 'abc', password: 'x', price: 10.9 } }, ROOT);
  assert.equal(masked.data.token, '[masked]');
  assert.equal(masked.data.password, '[masked]');
  assert.equal(masked.data.price, 10.9);
  const business = iface.buildEnvelope({ id: 'C03', payload: { ok: false, error: { code: 'X', message: 'y' } } }, ROOT);
  assert.equal(business.ok, false);
  assert.equal(business.error.code, 'X');
});

test('真实分钟行情输入与冻结接口未变', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/validation/fayo-wb125-real-minute-input-20261225.json'), 'utf8'));
  assert.equal(m.totalSessionBars, 484);
  assert.equal(m.symbols.length, 2);
  for (const s of m.symbols) {
    assert.equal(s.sessionBars, 242);
    assert.equal(s.crossCheck.openMatches, true);
    assert.equal(s.crossCheck.closeMatches, true);
    assert.match(s.rawResponseSha256, /^[0-9a-f]{64}$/);
  }
  const { diagnosticImplementationManifest, SEEDS } = require(path.join(V6, 'src/core/evolution-diagnostic-version'));
  const { buildSignalRuleSourceManifest } = require(path.join(V6, 'src/core/signal-rule-manifest'));
  const d = diagnosticImplementationManifest(V6);
  versions.verifyCurrent(d);
  {
    const d = versions.historical().diagnostic;
    assert.equal(d.files.length, 456);
    assert.equal(d.fingerprint, '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
  }
  assert.equal(d.files.some(x => x.path === 'server.js'), false);
  const s = buildSignalRuleSourceManifest(V6);
  assert.equal(s.status, 'complete');
  assert.equal(s.files.length, 25);
  assert.equal(s.fingerprint, versions.CANDIDATE.signalFingerprint);
  {
    const s = versions.historical().signal;
    assert.equal(s.fingerprint, 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e');
  }
  assert.equal(SEEDS.length, 26);
});

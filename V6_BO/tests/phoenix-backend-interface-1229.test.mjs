'use strict';
import versions from './versioned-source.cjs';
// WB-124 批次 2：凤凰缺失后端接口契约面与逐编号验收收口衔接。
// 只读核实真实来源、严格信封与冻结接口，不臆造路由、不放宽门禁、不伪造签收。
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = path.join(ROOT, 'docs/validation');
const read = p => JSON.parse(fs.readFileSync(path.join(V, p), 'utf8'));
const d = read('fayo-wb124-phoenix-backend-interface-20261225.json');
const closure = read('fayo-wb124-per-number-acceptance-closure-20261225.json');
const api = read('fayo-muse-handoff-20261215/API.json');
const dev = read('fayo-1149-development.json');
const { loadInterfaceBundle, interfaceById, buildEnvelope, summary } = require('../src/core/phoenix-backend-interface.cjs');
const { diagnosticImplementationManifest, SEEDS } = require('../src/core/evolution-diagnostic-version');
const { buildSignalRuleSourceManifest } = require('../src/core/signal-rule-manifest');
const server = fs.readFileSync(path.join(ROOT, 'V6_BO/server.js'), 'utf8');
const literalRoutes = source => new Set([...source.matchAll(/['"](\/api\/[A-Za-z0-9_.\/-]+)['"]/g)].map(m => m[1]));
const serverRoutes = literalRoutes(server);
const cards = new Map(api.cards.map(c => [c.id, c]));

test('WB-124 凤凰 42 条后端契约与 22 条待指派路由真实派生、零签收', () => {
  const s = d.contractSummary;
  assert.equal(s.totalContracts, 42);
  assert.equal(d.contracts.length, 42);
  assert.equal(s.fieldContracts, 20);
  assert.equal(s.missingRouteContracts, 22);
  assert.equal(s.gapIdsCovered, 74);
  assert.equal(s.gapIdsUnique, 74);
  assert.equal(s.awaitingEvidence, 21);
  assert.equal(s.clauseCount, 6);
  assert.equal(d.clauses.length, 6);
  assert.deepEqual(d.clauses.map(x => x.id),
    ['envelope', 'null-semantics', 'freshness', 'permission', 'sensitive', 'evidence']);
  assert.equal(s.acceptance, 'not-formally-accepted');
  assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(d.contracts.every(c => c.acceptance === 'not-formally-accepted'), true);
  assert.equal(d.missingRouteResolution.total, 22);
  assert.equal(d.awaitingRealPayload.total, 21);
});

test('WB-124 9 项真实路由指派逐条来自凤凰 API.json 且在当前 server.js 存在，13 项不臆造路由', () => {
  const r = d.missingRouteResolution;
  assert.equal(r.routeAssigned, 9);
  assert.equal(r.awaitingBackendRuling, 13);
  assert.equal(r.assignedRoutesVerifiedInServerJs, true);
  assert.equal(r.noFabricatedRoute, true);
  assert.deepEqual(r.assignedIds.sort(),
    ['C03', 'C04', 'C18', 'C19', 'C22', 'C26', 'C31', 'C37', 'C39'].sort());
  assert.equal(r.awaitingIds.length, 13);
  for (const x of r.items) {
    assert.equal(x.noFabricatedRoute, true, x.id);
    assert.equal(x.formallyAcceptedNew, 0, x.id);
    if (x.status === 'route-assigned-from-phoenix-api-index') {
      const card = cards.get(x.id);
      assert.ok(card, x.id);
      assert.deepEqual(x.assignedRoutes, card.targetRoutes, x.id);
      assert.ok(x.assignedRoutes.length > 0, x.id);
      for (const route of x.assignedRoutes) assert.ok(serverRoutes.has(route), x.id + ' ' + route);
      assert.equal(x.assignmentSource, 'docs/validation/fayo-muse-handoff-20261215/API.json cards[].targetRoutes');
      assert.equal(x.cardTitle, card.title, x.id);
    } else {
      assert.equal(x.status, 'awaiting-backend-ruling', x.id);
      assert.deepEqual(x.assignedRoutes, [], x.id);
      assert.equal(x.assignmentSource, null, x.id);
      assert.equal(x.routeVerifiedInServerJs, false, x.id);
    }
  }
  // WB124 counted literal strings, including prefixes. Compare the complete
  // sets so an unrelated route cannot compensate for a lost business path.
  const original = require('node:zlib').gunzipSync(fs.readFileSync(path.join(V, 'fayo-1151-wb123/server.js.gz')));
  const frozen = literalRoutes(original.toString('utf8'));
  assert.equal(frozen.size, d.frozenInterfaceRecheck.serverJsLiteralRouteCount);
  const retired = new Set(['/api/lock/pending-list', '/api/lock/pending-approve',
    '/api/lock/pending-status', '/api/feishu/probe']);
  const prefixes = new Set(['/api/auth/', '/api/lock/']);
  assert.deepEqual(frozen.difference(serverRoutes), retired);
  assert.deepEqual(serverRoutes.difference(frozen), prefixes);
  for (const prefix of prefixes) assert.ok(server.includes("p.startsWith('" + prefix + "')"));
  const targets = new Set(api.cards.flatMap(c => c.targetRoutes));
  assert.equal(targets.size, 105);
  assert.deepEqual(targets.difference(frozen), new Set());
  // owner-only-access-http.test.js exercises GET and POST rejection.
  assert.deepEqual(targets.difference(serverRoutes),
    new Set(['/api/lock/pending-list', '/api/lock/pending-approve']));
});

test('WB-124 接口模块严格实现六条契约：信封/缺值/时点/权限/敏感/证据', () => {
  const s = summary();
  assert.deepEqual(s, {
    totalContracts: 42, fieldContracts: 20, missingRouteContracts: 22,
    routeAssigned: 9, awaitingBackendRuling: 13, awaitingRealPayload: 21,
    clauses: 6, autonomousGapClosure: 3, newHttpRoutes: 0,
    serverJsModified: false, frozenFingerprintChanged: false, formallyAcceptedNew: 0,
  });
  const face = interfaceById('C37');
  assert.equal(face.kind, 'missing-route-contract');
  assert.equal(face.contractId, 'BC-P1A-C37');
  assert.deepEqual(face.assignedRoutes, cards.get('C37').targetRoutes);
  assert.equal(interfaceById('__unknown__'), null);
  assert.equal(interfaceById('EV08').kind, 'awaiting-real-payload');
  assert.equal(interfaceById('FD196').kind, 'field-contract');

  // 严格信封：ok 为布尔、业务拒绝带 error{code,message}
  const ok = buildEnvelope({ id: 'C37', payload: { rows: [], denominator: 0 } });
  assert.equal(ok.ok, true);
  assert.equal(typeof ok.ok, 'boolean');
  assert.equal(ok.sampleRequired, true);
  assert.equal(ok.formallyAcceptedNew, 0);
  assert.deepEqual(ok.clauses, d.clauses.map(x => x.id));
  const rejected = buildEnvelope({ id: 'C37', payload: { ok: false, error: { code: 'NO_DATA', message: 'x' } } });
  assert.equal(rejected.ok, false);
  assert.deepEqual(rejected.error, { code: 'NO_DATA', message: 'x' });
  // 嵌套业务 ok=false 不是信封拒绝
  const nested = buildEnvelope({ id: 'C37', payload: { conditions: [{ ok: false }] } });
  assert.equal(nested.ok, true);
  assert.equal(nested.data.conditions[0].ok, false);
  // 权限：明确拒绝信封，不回空数据冒充无数据
  const denied = buildEnvelope({ id: 'C37', permissionGranted: false, permissionLetter: 'E' });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'PERMISSION_DENIED');
  assert.equal(denied.data, null);
  assert.equal(denied.permissionLetter, 'E');
  // 缺失语义：无数据用 null、有效零原样保留、绝不补零
  const none = buildEnvelope({ id: 'C37' });
  assert.equal(none.data, null);
  assert.equal(none.missingSemantics, 'null-not-zero');
  const zero = buildEnvelope({ id: 'C37', payload: { selected: 0, rejected: 0 } });
  assert.equal(zero.data.selected, 0);
  assert.equal(zero.missingSemantics, 'value-preserved');
  // 敏感：口令/令牌/设备标识只回掩码
  const masked = buildEnvelope({ id: 'C37', payload: { password: 'abc', token: 'xyz', ok: true, rows: 2 } });
  assert.equal(masked.data.password, '[masked]');
  assert.equal(masked.data.token, '[masked]');
  assert.equal(masked.data.rows, 2);
  // 时点：旧快照标 stale/快照日
  const stale = buildEnvelope({ id: 'C37', payload: { a: 1 }, tradeDay: '2026-12-22', today: '2026-12-25' });
  assert.equal(stale.stale, true);
  assert.equal(stale.snapshotDay, '2026-12-22');
  assert.equal(buildEnvelope({ id: 'C37', tradeDay: '2026-12-25', today: '2026-12-25' }).stale, false);
});

test('WB-124 可自主后台接口缺口 R01/R02/R07 与冻结接口、唯一台账核实', () => {
  const a = d.autonomousGapClosure;
  assert.equal(a.total, 3);
  assert.deepEqual(a.ids, ['R01', 'R02', 'R07']);
  assert.deepEqual(a.ids, closure.retainedConditionsSeparately.autonomousBackendInterfaceGapsAssigned.map(x => x.id));
  assert.equal(a.formallyAcceptedNew, 0);
  assert.match(a.autonomousResult, /外部\/真机条件单独保留/);
  const m = diagnosticImplementationManifest(ROOT);
  versions.verifyCurrent(m);
  {
    const m = versions.historical().diagnostic;
    assert.equal(m.files.length, 456);
    assert.equal(m.fingerprint, '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
  }
  const s = buildSignalRuleSourceManifest(path.join(ROOT, 'V6_BO'));
  assert.equal(s.files.length, 25);
  assert.equal(s.fingerprint, versions.CANDIDATE.signalFingerprint);
  {
    const s = versions.historical().signal;
    assert.equal(s.fingerprint, 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e');
  }
  assert.equal(SEEDS.length, 26);
  assert.equal(m.files.some(f => String(f).includes('phoenix-backend-interface')), false);
  assert.equal(s.files.some(f => f.path === 'src/core/phoenix-backend-interface.cjs'), false);
  assert.deepEqual(d.ledger.sixStateDenominators, dev.exclusiveCounts);
  assert.equal(d.ledger.signedNotRedone, 949);
  assert.equal(d.ledger.denominatorUnchanged, true);
  assert.equal(d.interfaceModule.newHttpRoutes, 0);
  assert.equal(d.interfaceModule.serverJsModified, false);
  assert.equal(d.interfaceModule.frozenFingerprintChanged, false);
  assert.ok(d.boundaries.some(x => x.includes('不合并 dev、不部署生产')));
});

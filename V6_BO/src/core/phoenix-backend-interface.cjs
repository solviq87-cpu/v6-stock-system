'use strict';
// WB-124 · 凤凰（MUSE）缺失后端接口的后端侧契约面。
// 只消费 WB-124 机器派生证据与 CONTRACT_CLAUSES；不臆造 HTTP 路由、不发请求、
// 不改 server.js、不改冻结名单/指纹、不计签收。落点 OUT 闭包、非四份名单。
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_EVIDENCE = path.resolve(__dirname, '../../../docs/validation/fayo-wb124-phoenix-backend-interface-20261225.json');
let cache = null;

function loadInterfaceBundle(root) {
  const p = root ? path.resolve(root, 'docs/validation/fayo-wb124-phoenix-backend-interface-20261225.json') : DEFAULT_EVIDENCE;
  if (!cache || cache.__path !== p) {
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    cache = Object.assign({ __path: p }, data);
  }
  return cache;
}

// 按编号查真实契约面：42 条契约（20 字段契约 / 22 待指派路由）、21 条待真实回包。
function interfaceById(id, root) {
  const d = loadInterfaceBundle(root);
  const missing = d.missingRouteResolution.items.find(x => x.id === id);
  if (missing) return Object.assign({}, missing, { kind: 'missing-route-contract', clauses: d.clauses });
  const contract = d.contracts.find(x => Array.isArray(x.ids) && x.ids.includes(id));
  if (contract) return Object.assign({}, contract, { kind: contract.kind, clauses: d.clauses });
  const awaiting = d.awaitingRealPayload.items.find(x => x.id === id);
  if (awaiting) return Object.assign({}, awaiting, { kind: 'awaiting-real-payload', clauses: d.clauses });
  return null;
}

const SENSITIVE = /pass(word)?|token|secret|credential|private|deviceId/i;
function maskSensitive(value) {
  if (Array.isArray(value)) return value.map(maskSensitive);
  if (value === null || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SENSITIVE.test(k) ? (v == null ? null : '[masked]') : maskSensitive(v);
  }
  return out;
}

// 严格回包信封：CONTRACT_CLAUSES 的 envelope / null-semantics / freshness /
// permission / sensitive / evidence 六条逐条落实；嵌套业务 ok 不作信封拒绝。
function buildEnvelope(input, root) {
  const d = loadInterfaceBundle(root);
  const q = input && typeof input === 'object' ? input : {};
  const id = typeof q.id === 'string' ? q.id : null;
  const face = id ? interfaceById(id, root) : null;
  const base = {
    ok: true,
    contractId: face ? (face.contractId || null) : null,
    clauses: d.clauses.map(c => c.id),
    sampleRequired: true,
    formallyAcceptedNew: 0,
  };
  if (q.permissionGranted === false) {
    return Object.assign({}, base, {
      ok: false, error: { code: 'PERMISSION_DENIED', message: '未授权回明确拒绝信封，不回空数据冒充无数据' },
      data: null, state: 'rejected', permissionLetter: q.permissionLetter ?? null,
    });
  }
  const raw = q.payload === undefined ? null : q.payload;
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw) && raw.ok === false) {
    return Object.assign({}, base, {
      ok: false,
      error: raw.error && typeof raw.error === 'object'
        ? { code: raw.error.code ?? 'BUSINESS_REJECTED', message: raw.error.message ?? '' }
        : { code: 'BUSINESS_REJECTED', message: '' },
      data: null, state: 'rejected',
    });
  }
  const data = maskSensitive(raw);
  const tradeDay = typeof q.tradeDay === 'string' ? q.tradeDay : null;
  const today = typeof q.today === 'string' ? q.today : null;
  const stale = Boolean(tradeDay && today && tradeDay !== today);
  return Object.assign({}, base, {
    data,
    state: data === null ? 'no-data' : 'produced',
    // 缺失语义：无数据用 null；有效零与未判定原样保留，绝不补零或拿旧日期冒充。
    missingSemantics: data === null ? 'null-not-zero' : 'value-preserved',
    dataAt: q.dataAt ?? null,
    tradeDay,
    stale,
    snapshotDay: stale ? tradeDay : null,
    permissionLetter: q.permissionLetter ?? null,
    role: q.role ?? null,
  });
}

function summary(root) {
  const d = loadInterfaceBundle(root);
  return {
    totalContracts: d.contractSummary.totalContracts,
    fieldContracts: d.contractSummary.fieldContracts,
    missingRouteContracts: d.contractSummary.missingRouteContracts,
    routeAssigned: d.missingRouteResolution.routeAssigned,
    awaitingBackendRuling: d.missingRouteResolution.awaitingBackendRuling,
    awaitingRealPayload: d.awaitingRealPayload.total,
    clauses: d.contractSummary.clauseCount,
    autonomousGapClosure: d.autonomousGapClosure.total,
    newHttpRoutes: d.interfaceModule.newHttpRoutes,
    serverJsModified: d.interfaceModule.serverJsModified,
    frozenFingerprintChanged: d.interfaceModule.frozenFingerprintChanged,
    formallyAcceptedNew: d.contractSummary.formallyAcceptedNew,
  };
}

module.exports = { loadInterfaceBundle, interfaceById, buildEnvelope, summary };

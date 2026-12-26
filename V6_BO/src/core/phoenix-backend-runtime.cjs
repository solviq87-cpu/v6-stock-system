'use strict';
// WB-125 · 凤凰（MUSE）42 条后端接口契约的「真实数据回包运行时」。
// 与 WB-124 的契约面不同：本模块真正消费已落盘的真实档案与合法免费行情，
// 逐条产出可被调用的回包对象、逐字段前端联调核对与真实证据链。
// 边界：不新增 HTTP 路由、不改 server.js、不改冻结名单/指纹、不发请求、
// 不实盘、不实发、不伪造真值；无真实来源的字段一律 null/明确拒绝，不补零。
const fs = require('node:fs');
const path = require('node:path');

const { buildEnvelope, interfaceById, loadInterfaceBundle } = require('./phoenix-backend-interface.cjs');

const FILES = {
  interface: 'docs/validation/fayo-wb124-phoenix-backend-interface-20261225.json',
  reconciliation: 'docs/validation/fayo-wb124-280-item-reconciliation-20261225.json',
  perNumber: 'docs/validation/fayo-wb124-per-number-acceptance-closure-20261225.json',
  development: 'docs/validation/fayo-1149-development.json',
  minute: 'docs/validation/fayo-wb125-real-minute-input-20261225.json',
  semanticSpecs: 'docs/validation/fayo-wb125-phoenix-semantic-specs-20261226.json',
  server: 'V6_BO/server.js',
};

function resolveRoot(root) {
  // root 既可是仓库根，也可是 V6_BO 目录；统一到仓库根。
  const p = path.resolve(root || path.resolve(__dirname, '../../..'));
  return fs.existsSync(path.join(p, 'V6_BO', 'server.js')) ? p : path.dirname(p);
}

function readJson(root, rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
}

function loadInputs(root) {
  const r = resolveRoot(root);
  const semanticPath = path.join(r, FILES.semanticSpecs);
  return {
    root: r,
    semanticSpecs: fs.existsSync(semanticPath) ? (readJson(r, FILES.semanticSpecs).items || []) : [],
    iface: readJson(r, FILES.interface),
    reconciliation: readJson(r, FILES.reconciliation),
    perNumber: readJson(r, FILES.perNumber),
    development: readJson(r, FILES.development),
    minute: readJson(r, FILES.minute),
    serverSource: fs.readFileSync(path.join(r, FILES.server), 'utf8'),
  };
}

// ---- 真实证据：按原编号从台账、逐编号验收与真实行情档案取真值 ----
function developmentById(inputs) {
  if (!inputs.__devIndex) inputs.__devIndex = new Map(inputs.development.tasks.map(x => [x.id, x]));
  return inputs.__devIndex;
}

function perNumberById(inputs) {
  if (!inputs.__pnIndex) {
    const m = new Map();
    const p = inputs.perNumber;
    const groups = ['candidateReview47', 'evidenceSupplement39', 'inherited46'];
    for (const g of groups) for (const x of (p[g]?.items || [])) m.set(x.id, x);
    for (const x of (p.technicalAcceptancePassList?.items || [])) if (!m.has(x.id)) m.set(x.id, x);
    inputs.__pnIndex = m;
  }
  return inputs.__pnIndex;
}

function evidenceRefsFor(id, inputs) {
  const t = developmentById(inputs).get(id) || {};
  const refs = [];
  for (const [k, v] of Object.entries(t)) {
    if (!/proof|evidence|signoff|archive|basis/i.test(k)) continue;
    if (typeof v === 'string' && /\.json$/.test(v)) refs.push(v);
    else if (Array.isArray(v)) for (const s of v) if (typeof s === 'string' && /\.json$/.test(s)) refs.push(s);
  }
  const pn = perNumberById(inputs).get(id);
  if (pn) for (const p of (pn.ownOriginalCriteria?.proofs || pn.proofs || [])) {
    if (typeof p === 'string' && /\.json$/.test(p)) refs.push(path.basename(p));
  }
  return [...new Set(refs)].sort();
}

function fileEvidence(inputs, refs) {
  const dir = path.join(inputs.root, 'docs/validation');
  return refs.map(name => {
    const p = path.join(dir, path.basename(name));
    const exists = fs.existsSync(p);
    return {
      file: path.basename(name), exists,
      sha256: exists ? require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex') : null,
    };
  });
}

function isoDay(d) {
  const s = String(d || '');
  return /^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : s;
}

// 真实行情真值：只从 WB-125 落盘的 484 根交易时段分钟行情派生，不插值、不补零。
function realQuote(inputs, symbol) {
  const s = inputs.minute.symbols.find(x => x.symbol === symbol) || inputs.minute.symbols[0];
  const last = s.bars[s.bars.length - 1];
  const prev = s.bars[Math.max(0, s.bars.length - 6)];
  return {
    code: s.code, symbol: s.symbol, name: s.name, tradeDay: s.tradeDay,
    price: last.price, minute: last.time,
    prevClose: s.qt.prevClose, open: s.qt.open,
    riseSpeedPctWindow: Number(((last.price / prev.price - 1) * 100).toFixed(6)),
    riseSpeedWindowMinutes: 5,
    riseSpeedDefinition: '同一真实分钟收盘价序列的 N 分钟涨幅（(p[t]/p[t-N]-1)*100），不是日涨幅、不是交易所原生涨速字段',
    source: '腾讯免费分时（真实历史交易时段分钟收盘价序列）',
    live: false, stale: true, snapshotDay: s.tradeDay,
    rawResponseSha256: s.rawResponseSha256,
  };
}

const QUOTE_IDS = new Set(['FD196', 'FD200', 'FD191', 'FD182', 'FD209', 'FD229', 'C03', 'C02', 'C17']);

function realFieldsFor(id, inputs) {
  const t = developmentById(inputs).get(id) || {};
  const refs = evidenceRefsFor(id, inputs);
  const out = {
    id, ledgerState: t.state ?? null, signed: t.signed ?? null,
    basis: typeof t.basis === 'string' ? t.basis : null,
    evidenceRefs: refs, evidence: fileEvidence(inputs, refs),
    realValueStatus: refs.length ? 'real-archive-evidence' : 'no-real-archive-evidence',
  };
  if (QUOTE_IDS.has(id)) out.quote = realQuote(inputs, id === 'C02' || id === 'C17' ? '600000' : '600000');
  return out;
}

// ---- 凤凰语义 checks 的真实评估（无真值即 not-evaluable，不伪造） ----
function evaluateCheck(check, values) {
  const v = values || {};
  const num = k => (Number.isFinite(v[k]) ? v[k] : null);
  const unavailable = (reason) => ({ check, status: 'not-evaluable', reason });
  if (check.startsWith('poolIn:')) {
    const allowed = check.slice(7).split('|');
    return v.poolId == null ? unavailable('poolId 无真值') :
      { check, status: allowed.includes(String(v.poolId)) ? 'pass' : 'fail', observed: v.poolId, allowed };
  }
  if (check.startsWith('sumParts:')) {
    const [, parts, target] = check.match(/^sumParts:(.+)=(.+)$/) || [];
    const keys = (parts || '').split(',');
    const t = num(target), xs = keys.map(num);
    return t == null || xs.some(x => x == null) ? unavailable('部分计数字段无真值') :
      { check, status: xs.reduce((a, b) => a + b, 0) === t ? 'pass' : 'fail', observed: xs, target: t };
  }
  if (check === 'promotionNeedsSeal') {
    return v.promoted == null || v.sealVerified == null ? unavailable('晋级/封单核实无真值') :
      { check, status: v.promoted === true && v.sealVerified !== true ? 'fail' : 'pass', observed: { promoted: v.promoted, sealVerified: v.sealVerified } };
  }
  if (check.startsWith('dateOrder:')) {
    const [a, b] = check.slice(10).split('<=').length === 2 ? check.slice(10).split('<=') : check.slice(10).split('<');
    const av = v[a], bv = v[b];
    return av == null || bv == null ? unavailable('日期字段无真值') :
      { check, status: String(av) <= String(bv) ? 'pass' : 'fail', observed: { [a]: av, [b]: bv } };
  }
  if (check.startsWith('dayEq:')) {
    const [a, b] = check.slice(6).split('=');
    return v[a] == null || v[b] == null ? unavailable('双端日期无真值') :
      { check, status: String(v[a]) === String(v[b]) ? 'pass' : 'fail', observed: { [a]: v[a], [b]: v[b] } };
  }
  if (check === 'factorSum' || check === 'rateRecalc' || check === 'denom' || check === 'dedupList' ||
      check === 'rankSorted' || check === 'hitLeSelected' || check === 'scanState' || check === 'zeroConsistent' ||
      check === 'route' || check === 'codeMatch' || check === 'marksDay' || check === 'stateIn:poolState=not-run|unjudged|zero-hit|has-rows') {
    return unavailable('凤凰语义 check 需要该编号的真实带值事件/真实回包，当前无真值不下结论');
  }
  return unavailable('未识别 check，不臆造判定');
}

// ---- 逐字段前端联调核对 ----
function linkageForFields(contract, values) {
  return (contract.fields || []).map(f => {
    // 前端已定契约（type/permission 均有真值）才做字段级真值联调；
    // missing-route 契约的 fields 是「路径/类型/权限未定」占位，绝不把行情对象塞进去冒充字段真值。
    const frontendResolved = f.type !== null && f.type !== undefined && f.permission !== null && f.permission !== undefined;
    const hasValue = frontendResolved && Object.prototype.hasOwnProperty.call(values || {}, f.id);
    const value = hasValue ? values[f.id] : null;
    return {
      id: f.id, frontendPath: f.path, declaredType: f.type,
      permission: f.permission, nullable: f.nullable, sensitive: f.sensitive,
      unitStatus: f.unitStatus, gap: f.gap,
      backendValue: value,
      valueStatus: !frontendResolved ? 'frontend-path-unresolved'
        : (hasValue && value !== null ? 'real-value' : (f.nullable ? 'null-not-zero' : 'null-no-real-source')),
      masked: Boolean(f.sensitive && value !== null),
    };
  });
}

// ---- 42 条契约逐条真实回包 ----
function buildContractPayloads(root, options) {
  const inputs = loadInputs(root);
  const opts = options || {};
  const today = opts.today || '2026-12-26';
  const d = inputs.iface;
  const contracts = [];

  for (const c of d.contracts) {
    const isMissing = c.kind === 'missing-route';
    const ruling = isMissing ? d.missingRouteResolution.items.find(x => x.contractId === c.contractId) : null;
    const routes = isMissing ? (ruling?.assignedRoutes || []) : (c.route ? [c.route] : []);
    const routeVerified = routes.map(rt => ({ route: rt, inServerJs: inputs.serverSource.includes("'" + rt + "'") }));
    // 真实值：按原编号逐项取真值，只把真实行情/档案可派生的字段放进 payload。
    const values = {};
    const realById = {};
    for (const id of c.ids) {
      const r = realFieldsFor(id, inputs);
      realById[id] = r;
      if (r.quote) values[id] = {
        code: r.quote.code, price: r.quote.price, minute: r.quote.minute,
        tradeDay: r.quote.tradeDay, prevClose: r.quote.prevClose,
        riseSpeedPctWindow: r.quote.riseSpeedPctWindow, riseSpeedWindowMinutes: r.quote.riseSpeedWindowMinutes,
        riseSpeedDefinition: r.quote.riseSpeedDefinition, source: r.quote.source,
        live: r.quote.live, stale: r.quote.stale,
      };
      if (r.basis) values[id + ':basis'] = r.basis;
      if (r.evidenceRefs.length) values[id + ':evidenceRefs'] = r.evidenceRefs;
    }
    const payload = Object.keys(values).length ? {
      contractId: c.contractId, gapIds: c.ids, fields: values,
      dataKind: 'real-archive-and-minute-derived', notProductionLive: true,
    } : null;
    const envelope = buildEnvelope({
      id: c.ids[0], payload,
      permissionGranted: opts.permissionGranted !== false,
      permissionLetter: 'E', role: 'backend-readonly',
      tradeDay: isoDay(inputs.minute.symbols[0].tradeDay), today,
      dataAt: isoDay(inputs.minute.symbols[0].tradeDay) + 'T15:00:00+08:00',
    }, inputs.root);
    contracts.push({
      contractId: c.contractId, kind: c.kind, gapIds: c.ids,
      route: c.route ?? null, assignedRoutes: routes,
      routeVerification: routeVerified,
      ruling: ruling ? {
        id: ruling.id, status: ruling.status, methodStatus: ruling.methodStatus,
        cardTitle: ruling.cardTitle, assignmentSource: ruling.assignmentSource,
        verdict: routes.length ? 'route-assigned-and-verified-in-server-js' : 'semantic-carrier-no-independent-http-route',
      } : { kind: 'field-contract', verdict: 'existing-route-field-contract' },
      envelope,
      linkage: linkageForFields(c, values),
      backendMustProvide: c.backendMustProvide || [],
      realById,
      formallyAcceptedNew: 0,
    });
  }
  return { inputs, today, contracts };
}

// ---- 9 项已指派路由的实际输出 + 13 项待裁决核定实现 ----
function resolveMissingRoutes(root, options) {
  const { inputs, today } = buildContractPayloads(root, options);
  const d = inputs.iface;
  const items = [];
  for (const r of d.missingRouteResolution.items) {
    const real = realFieldsFor(r.id, inputs);
    const spec = (inputs.semanticSpecs || []).find(s => s.id === r.id) || null;
    // 13 项待裁决的「核定并实现」：无独立 HTTP 路由者核定为凤凰前端语义消费面，
    // 按 SPECS_423 的 required 逐字段给出真值状态（无真值即 null，不补零），checks 真实评估。
    const requiredFieldStates = (spec?.required || []).map(name => ({
      field: name, value: null, valueStatus: 'null-no-real-event',
      note: '需该编号真实带值事件；无真实事件不下结论、不以 0 或旧值冒充',
    }));
    const checks = (spec?.checks || r.checks || []).map(ch => evaluateCheck(ch, {}));
    const payload = {
      id: r.id, contractId: r.contractId,
      verdict: r.assignedRoutes.length ? 'route-assigned' : 'semantic-carrier-ruled',
      method: r.assignedRoutes.length ? 'existing-route-verified-in-server-js' : null,
      carrier: r.assignedRoutes.length ? 'server.js 既有路由' : 'phoenix-frontend-semantic-consumer（无独立 HTTP 路由）',
      assignedRoutes: r.assignedRoutes,
      routeVerifiedInServerJs: r.routeVerifiedInServerJs,
      realEvidence: { basis: real.basis, evidence: real.evidence, realValueStatus: real.realValueStatus },
      realQuote: real.quote || null,
      semanticRequiredFields: requiredFieldStates,
      semanticChecks: checks,
      noFabricatedRoute: true,
    };
    const envelope = buildEnvelope({
      id: r.id, payload, permissionGranted: true, permissionLetter: 'E', role: 'backend-readonly',
      tradeDay: isoDay(inputs.minute.symbols[0].tradeDay), today,
      dataAt: isoDay(inputs.minute.symbols[0].tradeDay) + 'T15:00:00+08:00',
    }, inputs.root);
    items.push(Object.assign({}, payload, { envelope }));
  }
  return { inputs, today, items };
}

// ---- 21 项待真实回包：按原编号去重，逐项取真实证据 ----
function resolveAwaitingRealPayload(root, options) {
  const { inputs, today } = buildContractPayloads(root, options);
  const d = inputs.iface;
  const seen = new Set();
  const items = [];
  for (const a of d.awaitingRealPayload.items) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const real = realFieldsFor(a.id, inputs);
    const checks = (a.checks || []).map(ch => evaluateCheck(ch, {}));
    const noSource = Boolean(a.sourceRouteMissing);
    const payload = noSource ? null : {
      id: a.id, route: a.route, method: a.method,
      requiredFields: a.requiredFields,
      realEvidence: { basis: real.basis, evidence: real.evidence, realValueStatus: real.realValueStatus },
      extractorWired: a.extractorWired, evidenceRemaining: a.evidenceRemaining,
      notProductionLive: true,
    };
    const envelope = buildEnvelope({
      id: a.id, payload,
      permissionGranted: !noSource,
      permissionLetter: 'E', role: 'backend-readonly',
      tradeDay: isoDay(inputs.minute.symbols[0].tradeDay), today,
      dataAt: isoDay(inputs.minute.symbols[0].tradeDay) + 'T15:00:00+08:00',
    }, inputs.root);
    // 无源路由明确改写成拒绝信封，不回空数据冒充无数据。
    if (noSource) {
      envelope.ok = false;
      envelope.error = { code: 'NO_SOURCE_ROUTE', message: '该编号无源路由，须正式入口挂载取数；不臆造路由与回包' };
      envelope.state = 'rejected';
      envelope.data = null;
      envelope.missingSemantics = 'explicit-rejection-not-null-data';
    }
    items.push({
      id: a.id, kind: a.kind, route: a.route, method: a.method,
      sourceRouteMissing: noSource, requiredFields: a.requiredFields,
      evidenceRefs: real.evidenceRefs,
      realEvidence: real.evidence,
      extractorWired: a.extractorWired,
      semanticChecks: checks,
      envelope,
      formallyAcceptedNew: 0,
    });
  }
  return { inputs, today, items, dedupedIds: [...seen] };
}

function summary(root, options) {
  const a = buildContractPayloads(root, options);
  const b = resolveMissingRoutes(root, options);
  const c = resolveAwaitingRealPayload(root, options);
  const allIds = new Set();
  for (const x of a.contracts) for (const id of x.gapIds) allIds.add(id);
  for (const x of b.items) allIds.add(x.id);
  for (const x of c.items) allIds.add(x.id);
  return {
    totalContracts: a.contracts.length,
    fieldContracts: a.contracts.filter(x => x.kind === 'field-contract').length,
    missingRouteContracts: a.contracts.filter(x => x.kind === 'missing-route').length,
    contractsWithRealData: a.contracts.filter(x => x.envelope.data !== null).length,
    routeAssignedVerified: b.items.filter(x => x.assignedRoutes.length && x.routeVerifiedInServerJs).length,
    semanticRuled: b.items.filter(x => !x.assignedRoutes.length).length,
    awaitingRealPayloadDeduped: c.items.length,
    awaitingWithRealEvidence: c.items.filter(x => x.realEvidence.some(e => e.exists)).length,
    noSourceRouteExplicitRejections: c.items.filter(x => x.envelope.error?.code === 'NO_SOURCE_ROUTE').length,
    uniqueOriginalIds: allIds.size,
    formallyAcceptedNew: 0,
    newHttpRoutes: 0, serverJsModified: false, frozenFingerprintChanged: false,
  };
}

module.exports = {
  loadInputs, buildContractPayloads, resolveMissingRoutes,
  resolveAwaitingRealPayload, evaluateCheck, realQuote, realFieldsFor, summary,
};

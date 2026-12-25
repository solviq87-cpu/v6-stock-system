'use strict';
// WB-126 · 绯曜 FAYO 后端真实集成运行时（正式入口挂载）。
// 职责：把 WB-125 的 42 条契约回包、盘中运行时与 WB-126 逐号验收状态
// 接入 server.js 的真实 HTTP 调用链，只读、需编辑身份、不补零、不臆造路由。
// 真值来源仅限：真实历史档案（含 SHA256）、WB-125 落盘的合法免费分时、
// 现有生产只读回执。本模块不发起任何外网请求、不写盘、不部署、不改权重。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PHOENIX = require('./phoenix-backend-runtime.cjs');
const INTRADAY = require('./intraday-quote-runtime.cjs');
const IFACE = require('./phoenix-backend-interface.cjs');
const CLOSURE = require('./total-taskbook-closure-runtime.cjs');
const VERIFY_ROUTE = '/api/fayo/taskbook-verification';

const ROUTES = Object.freeze([
  '/api/fayo/phoenix-contract',
  '/api/fayo/intraday-runtime',
  '/api/fayo/lineage-acceptance',
  CLOSURE.ROUTE,
  VERIFY_ROUTE,
]);

const VALIDATION = 'docs/validation';
const MARKER = 'fayo-wb124-phoenix-backend-interface-20261225.json';
function resolveRoot(root) {
  const base = path.resolve(root || process.env.V6_FAYO_ARCHIVE_ROOT || path.join(__dirname, '../../..'));
  // 生产：__dirname=V6_BO，档案在仓库根 docs/validation；隔离夹具：档案在临时根 docs/validation。
  const candidates = [base, path.resolve(base, '..'), path.resolve(base, '../..'), path.join(base, 'V6_BO')];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, VALIDATION, MARKER))) return c;
  }
  throw Error('FAYO 集成运行时需要真实档案根目录');
}
function readJson(root, rel) {
  return JSON.parse(fs.readFileSync(path.join(root, VALIDATION, rel), 'utf8'));
}
function archiveEvidence(root, file) {
  const p = path.join(root, VALIDATION, file);
  const bytes = fs.readFileSync(p);
  return { file, exists: true, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}

// ---- 10 项 NO_SOURCE_ROUTE 的真实档案取数器 ---------------------------------
// 每项 requiredField 只从真实历史档案的具名字段路径取值；路径不存在则保留 null
// 并给出 unavailableReason。绝不插值、不补零、不拿其他编号的值冒充。
const ARCHIVE_SOURCES = Object.freeze({
  EV08: ['fayo-1149-daily-empty.json', 'fayo-1149-momentum193.json', 'fayo-1149-momentum200.json', 'fayo-1149-native-momentum.json', 'fayo-1149-signoff-19.json'],
  C02: ['fayo-1149-bse-turnover.json', 'fayo-1149-pulse-close.json', 'fayo-1149-signoff-84.json', 'fayo-1149-turnover-rollover.json', 'fayo-1149-daily-themes.json'],
  C17: ['fayo-1149-sector-links.json', 'fayo-1149-signoff-84.json', 'fayo-1149-daily-themes.json'],
  REVIEW06: ['fayo-1149-daily-themes.json', 'fayo-1149-signoff-84.json', 'fayo-1149-source-review.json'],
  REVIEW07: ['fayo-1149-daily-themes.json', 'fayo-1149-sector-links.json', 'fayo-1149-signoff-84.json'],
  C24: ['fayo-1149-archive-entry.json', 'fayo-1149-archive-identity.json', 'fayo-1149-research-workspaces.json', 'fayo-1149-signoff-46.json'],
  C30: ['fayo-1149-card-destinations.json', 'fayo-1149-experiment-tasks.json', 'fayo-1149-history-observation-conflict.json', 'fayo-1149-research-viewer.json', 'fayo-1149-signoff-51.json', 'fayo-1149-split-review.json'],
  C32: ['fayo-1149-agent-authority.json', 'fayo-1149-learn-workflow.json', 'fayo-1149-runtime-capacity.json'],
  EV06: ['fayo-1149-chart-marks.json', 'fayo-1149-chart-retry.json', 'fayo-1149-volume-readout.json'],
  REVIEW10: ['fayo-1149-review-core.json'],
});

// field -> [档案文件名, 取值函数]；取值函数只允许读取真实档案对象。
const FIELD_READERS = Object.freeze({
  EV08: {
    poolId: ['fayo-1149-daily-empty.json', d => d.pool],
    rowCount: ['fayo-1149-momentum193.json', d => d.paths?.[0]?.data?.momentumScope?.receivedRows ?? null],
    poolState: ['fayo-1149-momentum193.json', d => d.paths?.[0]?.data?.status ?? null],
  },
  C02: {
    batchId: ['fayo-1149-daily-themes.json', d => d.snapshot],
    indices: ['fayo-1149-daily-themes.json', d => d.index ?? null],
    upCount: ['fayo-1149-daily-themes.json', d => d.market?.adv ?? null],
    downCount: ['fayo-1149-daily-themes.json', d => d.market?.dec ?? null],
    sampleTotal: ['fayo-1149-daily-themes.json', d => d.market?.observed ?? null],
    updatedAt: ['fayo-1149-daily-themes.json', d => d.market?.knownAt ?? null],
  },
  C17: {
    sectorDay: ['fayo-1149-sector-links.json', d => d.day ?? null],
    indexDay: ['fayo-1149-daily-themes.json', d => d.index?.day ?? null],
  },
  REVIEW06: {
    day: ['fayo-1149-daily-themes.json', d => d.groups?.day ?? d.market?.day ?? null],
    themes: ['fayo-1149-daily-themes.json', d => d.groups?.themes ?? null],
  },
  REVIEW07: {
    day: ['fayo-1149-daily-themes.json', d => d.groups?.day ?? d.market?.day ?? null],
    leaders: ['fayo-1149-sector-links.json', d => d.leaders ?? null],
  },
  C24: {
    mode: ['fayo-1149-archive-entry.json', d => d.views?.[0]?.nativeEmpty === true ? 'native-empty' : null],
    original: ['fayo-1149-archive-entry.json', d => d.views?.[0]?.originalReplay ?? null],
    source: ['fayo-1149-archive-identity.json', d => d.paths?.[0]?.event?.source ?? null],
  },
  C30: {
    taskId: ['fayo-1149-experiment-tasks.json', d => d.rows?.[0]?.run?.id ?? null],
    failed: ['fayo-1149-experiment-tasks.json', d => d.invalidInputFailure ?? null],
    finishedAt: ['fayo-1149-experiment-tasks.json', d => d.rows?.[0]?.final?.finishedAt ?? null],
    pageClosed: ['fayo-1149-experiment-tasks.json', d => d.rows?.[0]?.afterTabClose ?? null],
  },
  C32: {
    capacityOk: ['fayo-1149-runtime-capacity.json', d => d.normal?.[0]?.capacity?.hostCapacityCertified ?? null],
    rejectReason: ['fayo-1149-runtime-capacity.json', d => d.rejected?.[0]?.facts ?? null],
    lastSuccessAt: ['fayo-1149-runtime-capacity.json', d => d.normal?.[0]?.lastSuccessfulCheck ?? null],
    experimentReady: ['fayo-1149-learn-workflow.json', d => d.browser?.[0]?.RT024?.ready ?? null],
    productionReady: ['fayo-1149-learn-workflow.json', d => d.browser?.[0]?.FN100?.productionReady ?? null],
  },
  EV06: {
    conclusionDay: ['fayo-1149-chart-marks.json', d => d.day ?? null],
    chartValues: ['fayo-1149-chart-marks.json', d => (d.views?.[0]?.cases ?? []).map(c => ({ code: c.code, bars: c.bars, checked: (c.checked || []).map(x => x.amp) }))],
    rawValues: ['fayo-1149-volume-readout.json', d => (d.views?.[0]?.cases ?? []).map(c => ({ code: c.code, dailyShares: c.dailyShares ?? null, baseline: c.baseline ?? null }))],
  },
  REVIEW10: {
    day: ['fayo-1149-review-core.json', d => d.day ?? null],
    cohortSize: ['fayo-1149-review-core.json', d => {
      const m = /独立发布样本\s+(\d+)/.exec(d.views?.[0]?.strategySummary || '');
      return m ? Number(m[1]) : null;
    }],
  },
});

function archiveLoaded(root, id) {
  const cache = new Map();
  for (const f of ARCHIVE_SOURCES[id] || []) {
    if (!cache.has(f)) cache.set(f, readJson(root, f));
  }
  return cache;
}

function archiveBackedItem(root, spec, today) {
  const files = archiveLoaded(root, spec.id);
  const readers = FIELD_READERS[spec.id] || {};
  const fields = {}; const fieldOrigin = {}; const nullFields = [];
  for (const field of spec.requiredFields) {
    const r = readers[field];
    let value = null, origin = null;
    if (r && files.has(r[0])) {
      value = r[1](files.get(r[0]));
      if (value !== null && value !== undefined) origin = { file: r[0], sha256: archiveEvidence(root, r[0]).sha256, path: 'archive-derived' };
      else value = null;
    }
    fields[field] = value;
    fieldOrigin[field] = origin;
    if (value === null) nullFields.push(field);
  }
  const evidence = (ARCHIVE_SOURCES[spec.id] || []).map(f => archiveEvidence(root, f));
  const payload = {
    id: spec.id,
    sourceRoute: '/api/fayo/phoenix-contract?id=' + spec.id,
    sourceKind: 'real-history-archive-backed-readonly',
    requiredFields: spec.requiredFields,
    fields, fieldOrigin, nullFields,
    unavailableReason: nullFields.length ? '原档案未登记该字段真值，按缺值语义保留 null，不补零、不臆造' : null,
    evidence,
    extractorWired: true,
    notProductionLive: true,
    offlineArchiveEquivalent: true,
    formallyAcceptedNew: 0,
  };
  const tradeDay = String(readJson(root, 'fayo-wb125-real-minute-input-20261225.json').symbols[0].tradeDay).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const envelope = IFACE.buildEnvelope({
    id: spec.id, payload,
    permissionGranted: true, permissionLetter: 'E', role: 'backend-readonly-archive',
    tradeDay, today, dataAt: tradeDay + 'T15:00:00+08:00',
  }, root);
  return Object.assign({}, payload, { envelope, contractId: envelope.contractId,
    resolvedFrom: 'NO_SOURCE_ROUTE', resolution: 'formal-readonly-entry-mounted' });
}

function buildArchiveResolutions(root, options) {
  const iface = IFACE.loadInterfaceBundle(root);
  const today = options?.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const specs = iface.awaitingRealPayload.items.filter(x => x.sourceRouteMissing);
  const items = specs.map(s => archiveBackedItem(root, s, today));
  return { items, ids: items.map(x => x.id), today,
    remainingNoSourceRoute: items.filter(x => x.envelope.error?.code === 'NO_SOURCE_ROUTE').length,
    fieldTotal: items.reduce((n, x) => n + x.requiredFields.length, 0),
    fieldWithRealValue: items.reduce((n, x) => n + x.requiredFields.filter(f => x.fields[f] !== null).length, 0),
    fieldNullPreserved: items.reduce((n, x) => n + x.nullFields.length, 0) };
}

// ---- HTTP 只读适配：纯函数，server.js 直接复用，测试可直接断言 ---------------
function replyFor(root, p, u, role, options) {
  const q = k => u.searchParams.get(k);
  const base = { route: p, method: 'GET', formallyAcceptedNew: 0 };
  if (role !== 'edit') {
    return { status: 403, body: Object.assign({}, base, IFACE.buildEnvelope({
      id: q('id'), permissionGranted: false, permissionLetter: 'E', role: role || 'view',
    }, root)) };
  }
  const today = options?.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  if (p === '/api/fayo/phoenix-contract') {
    const contracts = PHOENIX.buildContractPayloads(root).contracts;
    const missing = PHOENIX.resolveMissingRoutes(root).items;
    const awaiting = PHOENIX.resolveAwaitingRealPayload(root).items;
    const archive = buildArchiveResolutions(root, { today });
    // 10 项原 NO_SOURCE_ROUTE 用正式入口的真实档案回包替换拒绝信封。
    const byId = new Map(archive.items.map(x => [x.id, x]));
    const resolvedAwaiting = awaiting.map(a => byId.has(a.id) ? Object.assign({}, a, {
      sourceRouteMissing: false, sourceRoute: '/api/fayo/phoenix-contract?id=' + a.id,
      envelope: byId.get(a.id).envelope, resolution: 'formal-readonly-entry-mounted',
    }) : a);
    const view = q('view') || (q('id') || q('contract') ? 'detail' : 'summary');
    if (view === 'summary') {
      return { status: 200, body: Object.assign({}, base, {
        ok: true, view, summary: PHOENIX.summary(root),
        archiveResolution: { ids: archive.ids, remainingNoSourceRoute: archive.remainingNoSourceRoute,
          fieldWithRealValue: archive.fieldWithRealValue, fieldNullPreserved: archive.fieldNullPreserved },
        contracts: contracts.length, awaiting: resolvedAwaiting.length,
      }) };
    }
    if (q('contract')) {
      const x = contracts.find(c => c.contractId === q('contract'));
      if (!x) return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'CONTRACT_NOT_FOUND' } }) };
      return { status: 200, body: Object.assign({}, base, x) };
    }
    const id = q('id');
    if (!id) return { status: 400, body: Object.assign({}, base, { ok: false, error: { code: 'ID_REQUIRED' } }) };
    const arch = byId.get(id) || null;
    return { status: 200, body: Object.assign({}, base, { ok: true, id,
      contracts: contracts.filter(c => c.gapIds.includes(id)).map(c => c.contractId),
      missingRoute: missing.find(m => m.id === id) || null,
      awaiting: resolvedAwaiting.find(a => a.id === id) || null,
      archiveBacked: arch,
      interfaceFace: IFACE.interfaceById(id, root),
    }) };
  }
  if (p === '/api/fayo/intraday-runtime') {
    const report = INTRADAY.intraday8Report(root);
    const id = q('id');
    return { status: 200, body: Object.assign({}, base, { ok: true,
      view: id || 'summary', summary: INTRADAY.summary(root),
      items: id ? report.items.filter(x => x.id === id) : report.items,
    }) };
  }
  if (p === CLOSURE.ROUTE) {
    // WB-127 · 长版总任务书六大类统一闭环（只读编排，复用既有模块与真实档案）。
    const d = CLOSURE.buildClosure(root, { today });
    const section = q('section');
    const sections = ['foundation', 'business', 'distillation', 'learning', 'architecture', 'acceptance', 'verification'];
    if (section && !sections.includes(section)) {
      return { status: 400, body: Object.assign({}, base, { ok: false, error: { code: 'SECTION_UNKNOWN' } }) };
    }
    const view = q('view') || 'summary';
    if (section) return { status: 200, body: Object.assign({}, base, { ok: true, view: 'section', section, data: d[section] }) };
    if (view === 'detail') return { status: 200, body: Object.assign({}, base, { ok: true, view, date: d.date, summary: d.summary,
      foundation: d.foundation, business: d.business, distillation: d.distillation,
      learning: d.learning, architecture: d.architecture, acceptance: d.acceptance,
      verification: d.verification, boundaries: d.boundaries }) };
    return { status: 200, body: Object.assign({}, base, { ok: true, view: 'summary', date: d.date,
      summary: d.summary, minimalNecessaryActions: d.acceptance.minimalActions,
      phases8: d.acceptance.phases8.map(x => x.name),
      checkpoints24: { passed: d.verification.passed, failed: d.verification.failed },
      boundaries: d.boundaries }) };
  }
  if (p === VERIFY_ROUTE) {
    // WB-128 · 原八阶段 24 核验点真实业务验收只读入口（不新增鉴权、不写盘）。
    const d = CLOSURE.buildClosure(root, { today });
    const v = d.verification;
    const phase = q('phase'), checkpoint = q('checkpoint');
    if (checkpoint) {
      const item = v.checkpoints24.find(x => x.id === checkpoint);
      if (!item) return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'CHECKPOINT_NOT_FOUND' } }) };
      return { status: 200, body: Object.assign({}, base, { ok: true, view: 'checkpoint', checkpoint: item,
        factorIds: v.factorVerification.factorIds, engine: v.nextSessionReview.engine }) };
    }
    if (phase) {
      const p8 = v.phases8.find(x => x.id === phase);
      if (!p8) return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'PHASE_NOT_FOUND' } }) };
      return { status: 200, body: Object.assign({}, base, { ok: true, view: 'phase', phase: p8,
        checkpoints: v.checkpoints24.filter(x => x.phase === phase) }) };
    }
    return { status: 200, body: Object.assign({}, base, { ok: true, view: 'summary', date: d.date,
      title: v.title, phases8: v.phases8, checkpoints24: v.checkpoints24,
      passed: v.passed, failed: v.failed,
      factorVerification: { formulaDefs: v.factorVerification.formulaDefs,
        allValueVectorsDistinct: v.factorVerification.allValueVectorsDistinct,
        outOfSample: v.factorVerification.outOfSample.perFactor,
        redundantPairs: v.factorVerification.redundancy.redundantPairs },
      nextSessionReview: { simulatedFillsReviewed: v.nextSessionReview.simulatedFillsReviewed,
        observed: v.nextSessionReview.observed, unavailable: v.nextSessionReview.unavailable,
        arithmeticMismatches: v.nextSessionReview.arithmeticMismatches,
        horizons: v.nextSessionReview.horizons, horizonStats: v.nextSessionReview.horizonStats,
        closedTradesNotUsedAsReview: v.nextSessionReview.closedTradesNotUsedAsReview },
      dailyLearning: { days: v.dailyLearning.days, distinctHealthResults: v.dailyLearning.distinctHealthResults,
        versionChainIntact: v.dailyLearning.versionChainIntact, noFutureData: v.dailyLearning.noFutureData,
        productionWeightsChanged: v.dailyLearning.productionWeightsChanged },
      phoenixFieldLinkage: { contractRows: v.phoenixFieldLinkage.contractRows,
        frontendFieldsChecked: v.phoenixFieldLinkage.frontendFieldsChecked,
        mismatches: v.phoenixFieldLinkage.mismatches },
      radarR01R24Clarification: v.radarR01R24Clarification }) };
  }
  if (p === '/api/fayo/lineage-acceptance') {
    const file = 'fayo-wb126-lineage-acceptance-1229.json';
    if (!fs.existsSync(path.join(root, VALIDATION, file))) {
      return { status: 503, body: Object.assign({}, base, { ok: false, error: { code: 'ACCEPTANCE_LEDGER_NOT_READY' } }) };
    }
    const d = readJson(root, file);
    const id = q('id');
    // WB-128：原编号查询不再只回档案，而是真实执行本轮业务功能运行时并返回可核验结果。
    // 只读、不写盘、不签收；档案查询接口本身不冒充业务功能完成。
    let liveBusinessVerification = null;
    if (id) {
      const closure = CLOSURE.buildClosure(root, { today });
      const v = closure.verification;
      const updateFile = path.join(root, VALIDATION, 'fayo-wb128-per-number-acceptance-update-20261226.json');
      const update = fs.existsSync(updateFile) ? readJson(root, 'fayo-wb128-per-number-acceptance-update-20261226.json') : null;
      const row = update?.items.find(x => x.id === id) ?? null;
      liveBusinessVerification = { runtimeExecuted: true, runtime: 'total-taskbook-closure-runtime + taskbook-real-verification-runtime',
        checkpoint: row?.thisRoundBusinessVerification?.checkpoint ?? null,
        realResult: row?.thisRoundBusinessVerification?.realResult ?? null,
        submittedToArbiter: row?.submittedToArbiter ?? false,
        formalSignoff: false,
        checkpoints24: { passed: v.passed, failed: v.failed },
        simulatedFills: closure.business.candidate.totalFills,
        nextSessionReview: { horizons: v.nextSessionReview.horizons,
          horizonStats: v.nextSessionReview.horizonStats,
          arithmeticMismatches: v.nextSessionReview.arithmeticMismatches },
        dailyLearning: { days: v.dailyLearning.days, noFutureData: v.dailyLearning.noFutureData },
        phoenixFieldLinkage: { contractRows: v.phoenixFieldLinkage.contractRows,
          frontendFieldsChecked: v.phoenixFieldLinkage.frontendFieldsChecked,
          mismatches: v.phoenixFieldLinkage.mismatches },
        note: '真实运行时业务功能结果，不是证据哈希或重复报告；正式签收仍归阿音/所有者' };
    }
    return { status: 200, body: Object.assign({}, base, { ok: true,
      view: id || 'summary', summary: d.summary,
      item: id ? (d.items.find(x => x.id === id) || { id, error: 'ID_NOT_FOUND' }) : null,
      liveBusinessVerification,
    }) };
  }
  return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'ROUTE_NOT_FOUND' } }) };
}

// ---- 生产 HTTP 调用链接入（由 src/server/bootstrap.js 的 dispatch 调用） -------
// 不重复实现鉴权：用主链 handle 的同一 token / 只读 / requireEditor 门禁做真实探针，
// 探针路由是既有只读的 /api/research/capabilities，不读私档、不写盘、不改状态。
function authorizeWithMainChain({ req, u, body, handle }) {
  const probeUrl = new URL(u.toString());
  probeUrl.pathname = '/api/research/capabilities';
  let status = null, payload = null, ended = false;
  const probeRes = {
    setHeader() {}, writeHead(code) { status = code; },
    end(chunk) { ended = true; payload = String(chunk ?? ''); },
    writableEnded: false, destroyed: false,
  };
  try { handle(req, probeRes, probeUrl, body); }
  catch { return { ok: false, status: 500, reason: 'main-chain-gate-error' }; }
  if (!ended) return { ok: false, status: status ?? 500, reason: 'main-chain-gate-incomplete' };
  let parsed = null;
  try { parsed = JSON.parse(payload); } catch { /* fail closed */ }
  const ok = status === 200 && parsed?.ok === true;
  return { ok, status: status ?? 0, reason: ok ? null : 'main-chain-editor-gate-denied', probe: parsed };
}

function serveEntry({ req, res, u, body, handle, root }) {
  const p = u.pathname;
  const send = (status, obj) => {
    if (res.writableEnded || res.destroyed) return;
    res.setHeader('Cache-Control', 'private, no-store');
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' });
    res.end(JSON.stringify(obj));
  };
  if (req.method !== 'GET') return send(405, { ok: false, error: '仅允许 GET' });
  for (const key of ['symbol', 'code', 'date', 'day', 'scope', 'provider', 'scanCode', 'scanDay', 'cursor', 'view', 'period', 'id', 'contract', 'section', 'phase', 'checkpoint']) {
    if (u.searchParams.getAll(key).length > 1) return send(400, { ok: false, error: '查询标识重复' });
  }
  const auth = authorizeWithMainChain({ req, u, body, handle });
  if (!auth.ok) {
    return send(403, IFACE.buildEnvelope({
      id: u.searchParams.get('id'), permissionGranted: false,
      permissionLetter: 'E', role: 'view',
    }, resolveRoot(root)));
  }
  const out = replyFor(resolveRoot(root), p, u, 'edit');
  return send(out.status, out.body);
}

module.exports = {
  ROUTES, VERIFY_ROUTE, resolveRoot, archiveEvidence, buildArchiveResolutions,
  replyFor, authorizeWithMainChain, serveEntry, FIELD_READERS, ARCHIVE_SOURCES,
};

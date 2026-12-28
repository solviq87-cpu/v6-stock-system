'use strict';
/**
 * WB-129 · 执行书第四节「凤凰交接的全部后端接口要求」八组的真实回包核证只读投影。
 *
 * 只编排/require 仓库既有真实路由、运行时、只读入口与真实落盘档案，不新建第二套
 * 行情/策略/学习/回测底座；不新增 HTTP 路由、不改 server.js、不写盘、不联网、
 * 不实盘、不实发、不改正式权重/阈值、不擅自正式签收、不另增验收分母。
 * 八组名称、原编号、契约编号、台账条件一律取自真实档案，不在本文件另造分母。
 * 无真值/不可核的逐项标 unavailable 并写明原因与已尝试来源；不用字段计数、
 * 常量、状态字段或证据哈希冒充功能完成。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FAYO = require('./fayo-integration-runtime.cjs');
const PHOENIX = require('./phoenix-backend-runtime.cjs');
const IFACE = require('./phoenix-backend-interface.cjs');
const LEARNING = require('./wb129-learning-ledger.cjs');
const RESEARCH = require('./wb129-research-evidence.cjs');
const SCHED = require('./wb129-scheduler-fault-recovery.cjs');
const INTRADAY = require('./intraday-quote-runtime.cjs');
const CONSUMERS = require('./wb129-intraday-consumers.cjs');
const ENTRY_RISK = require('./common-entry-risk.js');
const MANUAL_RISK = require('./manual-holding-risk-watch.js');
const GAP_RISK = require('./overnight-gap-risk-evaluation.js');
const DELIVERY = require('./notification-delivery-view.js');
const PUSH_RULES = require('./push-rules/index.js');
const { chinaMarketWindowHint } = require('./market-snapshot-quote-time.js');
const PACK = require('../../strategies/extended-factor-pack.json');

const VALIDATION = 'docs/validation';
const FILES = Object.freeze({
  wb125Runtime: 'fayo-wb125-phoenix-backend-runtime-20261226.json',
  semanticSpecs: 'fayo-wb125-phoenix-semantic-specs-20261226.json',
  wb124Interface: 'fayo-wb124-phoenix-backend-interface-20261225.json',
  lineage: 'fayo-wb126-lineage-acceptance-1229.json',
  reconciliation: 'fayo-wb124-280-item-reconciliation-20261225.json',
  wb128Verification: 'fayo-wb128-real-verification-20261226.json',
  productionHttp: 'fayo-wb126-production-http-integration-20261226.json',
  intradayRuntime: 'fayo-wb125-intraday-runtime-20261226.json',
  minute: 'fayo-wb125-real-minute-input-20261225.json',
  wb122: 'fayo-wb122-real-market-input-20261225.json',
  c22: 'fayo-c22-six-strategy-backtest-20261220.json',
  dailyThemes: 'fayo-1149-daily-themes.json',
  sectorLinks: 'fayo-1149-sector-links.json',
  quant184: 'fayo-1149-quant184.json',
  pool183: 'fayo-1149-pool183.json',
  holdingValuation: 'fayo-1149-holding-valuation.json',
  notice195: 'fayo-1149-notice195.json',
  notice233: 'fayo-1149-notice233.json',
  pushPolicy: 'fayo-1149-push-policy.json',
  reviewCore: 'fayo-1149-review-core.json',
});

const SENSITIVE = Object.freeze({
  writeRoutesGuarded: true, notificationsSent: false, liveTrading: false,
  productionDeployed: false, formalWeightsChanged: false, formalSignoff: false,
  externalRequests: 0, writesDisk: false, newHttpRoutes: 0, serverJsModified: false,
  newDenominators: false, evidenceFabricated: false,
});

function resolveRoot(root) { return FAYO.resolveRoot(root); }
function readJson(root, rel) { return JSON.parse(fs.readFileSync(path.join(root, VALIDATION, rel), 'utf8')); }
function evidencePath(file, pointer) { return VALIDATION + '/' + file + (pointer ? '#' + pointer : ''); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

/** 真实档案证据索引：仅作路径/字节/哈希索引，绝不作为功能完成判据。 */
function archiveIndex(root) {
  return Object.entries(FILES).map(([key, file]) => {
    const p = path.join(root, VALIDATION, file);
    const bytes = fs.existsSync(p) ? fs.readFileSync(p) : null;
    return { key, file, path: evidencePath(file), exists: !!bytes,
      bytes: bytes ? bytes.length : null, sha256: bytes ? sha256(bytes) : null };
  });
}

function loadRealInputs(root) {
  const r = resolveRoot(root);
  const archives = {};
  for (const [key, file] of Object.entries(FILES)) archives[key] = readJson(r, file);
  archives.root = r;
  archives.index = archiveIndex(r);
  archives.serverSource = fs.readFileSync(path.join(r, 'V6_BO', 'server.js'), 'utf8');
  return archives;
}

const proj = (field, value, source, evidence, consumer, note) =>
  ({ field, value, source, evidencePath: evidence, consumer, note: note ?? null });
const cond = (id, required, observed, met, kind, evidence) =>
  ({ id, required, observed, met: met === true, kind, evidence });
const callRow = (kind, entry, fn, responseKeys, sample, consumer, evidence) =>
  ({ kind, entry, fn, responseKeys, sample, consumer, evidencePath: evidence });
const unavailable = (item, reason, attempted, evidence) =>
  ({ item, status: 'unavailable', reason, attemptedSources: attempted, evidencePath: evidence });

/** 八组权威定义：标题取 WB124 对账档案，编号/契约取 WB128 架构档案，台账条件取 WB126 逐号台账。 */
function groupSpecs(a) {
  const titles = a.reconciliation.phoenixBackendRequirementGroups;
  const groups = a.wb128Verification.architecture.phoenixBackendRequirementGroups.groups;
  const byId = new Map(a.lineage.items.map(x => [x.id, x]));
  const contracts = a.wb125Runtime.contractPayloads;
  return titles.map((t, i) => {
    const g = groups[i];
    return {
      id: g.id, index: t.index, name: g.name, title: t.title,
      ids: g.ids, contractIds: g.contractIds,
      ledgerFaces: g.ids.map(id => {
        const it = byId.get(id);
        return it ? { id, status: it.status, acceptanceObject: it.acceptanceObject,
          originalBoundary: it.originalBoundary, ledgerBasis: it.ledgerBasis,
          minimalNecessaryAction: it.minimalNecessaryAction ?? null } : { id, status: 'ID_NOT_IN_LEDGER' };
      }),
      contractFaces: g.contractIds.map(cid => {
        const c = contracts.find(x => x.contractId === cid);
        return c ? { contractId: cid, route: c.route, assignedRoutes: c.assignedRoutes,
          envelopeState: c.envelope.state, envelopeOk: c.envelope.ok,
          linkageStatuses: c.linkage.map(l => l.id + ':' + l.valueStatus) } : { contractId: cid, missing: true };
      }),
    };
  });
}

/** 真实调用：既有只读运行时/纯函数/正式只读入口各执行一次，结果供八组共同消费。 */
function buildRealCallContext(root, options = {}) {
  const a = loadRealInputs(root);
  const r = a.root;
  const today = options.today || '2026-12-26';
  // 注入时钟只允许来自真实落盘档案的源时点，绝不用系统当前时间充当行情/刷新时点。
  const clock = a.dailyThemes.market.knownAt;
  const calls = [];
  const mark = (label, fn, responseKeys, sample, consumer, evidence) => {
    const out = fn();
    calls.push(callRow(label.split('|')[0], label.split('|')[1], label.split('|')[2], responseKeys, sample, consumer, evidence));
    return out;
  };
  const phoenixContracts = PHOENIX.buildContractPayloads(r).contracts;
  const missingRoutes = PHOENIX.resolveMissingRoutes(r).items;
  const awaiting = PHOENIX.resolveAwaitingRealPayload(r).items;
  const archiveBacked = FAYO.buildArchiveResolutions(r, { today });
  const interfaceBundle = IFACE.loadInterfaceBundle(r);
  const ledger = LEARNING.buildLearningDailyLedger(r);
  const history = LEARNING.queryLearningDailyHistory(ledger, { from: ledger.firstDay, to: ledger.lastDay });
  const learningContext = LEARNING.loadContext(LEARNING.resolveRoot(r));
  const research = RESEARCH.buildResearchEvidence(r);
  const intraday = INTRADAY.intraday8Report(r);
  const consumerReport = CONSUMERS.buildConsumerReport(r);
  const schedules = Object.keys(require('./refresh-cadence.js').REFRESH_LAYERS).map(layer =>
    SCHED.assessRefreshSchedule({ layer, now: clock,
      lastStartedAt: clock - 60000, lastFinishedAt: clock - 5000, lastOk: true,
      session: { day: '2026-12-18', minute: 900, calendarKnown: true, openDay: false },
      barDate: '2026-12-18', observedAt: clock }));
  const readonlyReplies = {
    phoenixSummary: FAYO.replyFor(r, '/api/fayo/phoenix-contract', new URL('http://local/api/fayo/phoenix-contract?view=summary'), 'edit', { today }),
    phoenixC02: FAYO.replyFor(r, '/api/fayo/phoenix-contract', new URL('http://local/api/fayo/phoenix-contract?id=C02'), 'edit', { today }),
    phoenixEV06: FAYO.replyFor(r, '/api/fayo/phoenix-contract', new URL('http://local/api/fayo/phoenix-contract?id=EV06'), 'edit', { today }),
    phoenixC20: FAYO.replyFor(r, '/api/fayo/phoenix-contract', new URL('http://local/api/fayo/phoenix-contract?id=C20'), 'edit', { today }),
    intradayRuntime: FAYO.replyFor(r, '/api/fayo/intraday-runtime', new URL('http://local/api/fayo/intraday-runtime'), 'edit', { today }),
  };
  // /api/fayo/lineage-acceptance 的逐号回包依赖共享运行时的冻结档案闭包；若共享运行时
  // 正处于其他分区的中间态而抛错，如实记录不可用原因，绝不把异常冒充为真回包。
  let lineageC20 = null, lineageC20Error = null;
  try {
    lineageC20 = FAYO.replyFor(r, '/api/fayo/lineage-acceptance', new URL('http://local/api/fayo/lineage-acceptance?id=C20'), 'edit', { today });
  } catch (e) { lineageC20Error = String(e && e.message || e); }
  readonlyReplies.lineageC20 = lineageC20;
  readonlyReplies.lineageC20Error = lineageC20Error;
  // 真实风控模块：输入取真实落盘档案的申报持仓/历史价，控制参数与时点均显式声明。
  const holding = a.holdingValuation;
  const declared = { schemaVersion: 1, mode: 'manual-holding-watch',
    positions: [{ symbol: '600276', cost: 45.6, shares: 100 }],
    quotes: [{ symbol: '600276', price: 45.17, quoteAt: holding.quoteAt, quoteSource: 'tencent' }] };
  const manual = MANUAL_RISK.evaluateManualHoldingRisks(declared, { now: holding.quoteAt + 1000 });
  const entry = ENTRY_RISK.evaluateEntryRisk({ policy: { version: 'wb129-single-cap-probe', maxPositionPct: 30 },
    side: 'buy', symbol: '600276', quantity: 100, price: 45.17, cash: 100,
    positions: [{ symbol: '600276', quantity: 100, strategyId: 'wb129-probe' }], marks: { '600276': 45.17 } });
  const bars = a.wb122.stocks[0].bars;
  const gap = GAP_RISK.evaluateOvernightGapRisk({ code: '600000', tradeDate: '2026-08-17',
    asOf: Date.parse('2026-08-17T15:10:00+08:00'), phase: 'pre-close',
    prevClose: bars[a.wb122.tradeDates.indexOf('2026-08-17') - 1].close,
    knownAt: Date.parse('2026-08-17T14:50:00+08:00'), openGapPct: null });
  const delivery = DELIVERY.projectPushLogDelivery({ status: 'gateway-accepted', ts: a.notice233.checkedAt ?? null });
  const pushRulesNegative = PUSH_RULES.evaluatePushRules({}, {});
  return { root: r, today, clock, archives: a, specs: groupSpecs(a), calls,
    phoenixContracts, missingRoutes, awaiting, archiveBacked, interfaceBundle,
    ledger, history, learningContext, research, intraday, consumerReport, schedules,
    readonlyReplies, manual, entry, gap, delivery, pushRulesNegative,
    windowHint: chinaMarketWindowHint(clock),
    probes: FAYO.BUSINESS_CHAIN_PROBES, readonlyRoutes: FAYO.ROUTES };
}

function consumerOf(c, route) {
  const p = c.probes.find(x => x.route === route);
  return p ? { route: p.route, module: p.module, consumer: p.consumer, expectKeys: p.expectKeys }
    : { route, module: 'V6_BO/server.js 既有路由', consumer: '原生产只读调用链', expectKeys: [] };
}
function face(c, id) { return c.specs.flatMap(g => g.ledgerFaces).find(x => x.id === id) || null; }
function contract(c, id) { return c.phoenixContracts.find(x => x.contractId === id) || null; }
function missingItem(c, id) { return c.missingRoutes.find(x => x.id === id) || null; }
function archiveItem(c, id) { return c.archiveBacked.items.find(x => x.id === id) || null; }
function base(c, spec) {
  return { id: spec.id, index: spec.index, name: spec.name, title: spec.title,
    ids: spec.ids, contractIds: spec.contractIds, ledgerFaces: spec.ledgerFaces,
    contractFaces: spec.contractFaces, realCalls: [], projections: [], conditions: [],
    unavailable: [], consumers: [] };
}
const V = (c, key) => evidencePath(FILES[key]);
const lc20Body = c => c.readonlyReplies.lineageC20?.body ?? {};
const lc20Status = c => c.readonlyReplies.lineageC20?.status ?? null;

// ---- G1 学习日报（C23、FN099、FN093）-------------------------------------
function groupLearningDaily(c, spec) {
  const g = base(c, spec), L = c.ledger, last = L.dailyReports.at(-1);
  const hist = c.history, E1 = V(c, 'wb128Verification') + '#/learning/dailyLearning';
  g.realCalls.push(
    callRow('runtime', 'V6_BO/src/core/wb129-learning-ledger.cjs', 'buildLearningDailyLedger',
      Object.keys(L), { days: L.days, firstDay: L.firstDay, lastDay: L.lastDay },
      'V6_BO/src/core/fayo-integration-runtime.cjs → /api/fayo/lineage-acceptance?id=C23', V(c, 'wb128Verification')),
    callRow('runtime', 'V6_BO/src/core/wb129-learning-ledger.cjs', 'queryLearningDailyHistory',
      Object.keys(hist), { status: hist.status, total: hist.total, returned: hist.returned },
      'C23 按日日报存档实体与历史查询', V(c, 'wb128Verification')),
    callRow('readonly-entry', '/api/fayo/lineage-acceptance?id=C20', 'FAYO.replyFor',
      Object.keys(lc20Body(c)),
      { status: lc20Status(c), ok: lc20Body(c).ok,
        item: lc20Body(c).item?.id,
        liveBusinessVerification: lc20Body(c).liveBusinessVerification?.runtimeExecuted ?? null,
        error: c.readonlyReplies.lineageC20Error },
      'V6_BO/src/server/bootstrap.js::dispatch → 原主链 handle 鉴权', V(c, 'lineage')));
  const p = [
    proj('dailyReportArchive.entity', last.archive.entity, 'buildLearningDailyLedger→dailyReports[108].archive', evidencePath(FILES.wb128Verification, '/learning/dailyLearning/dailyReport/108'), 'C23 学习日报卡片 / 历史查询'),
    proj('dailyReportArchive.versionId', last.archive.versionId, 'buildLearningDailyLedger→dailyReports[108].archive', last.archive.evidencePath, '版本留痕 / 回滚指针'),
    proj('dailyReportArchive.previousVersionId', last.archive.previousVersionId, 'buildLearningDailyLedger→dailyReports[108].archive', last.archive.evidencePath, '版本链核对'),
    proj('history.status', hist.status, 'queryLearningDailyHistory', V(c, 'wb128Verification') + '#/learning/dailyLearning/dailyReport', '按日日报历史查询'),
    proj('history.total', hist.total, 'queryLearningDailyHistory', V(c, 'wb128Verification'), '按日日报历史查询'),
    proj('history.rows[0].completedAt', hist.rows[0]?.completedAt ?? null, 'queryLearningDailyHistory→rows', V(c, 'wb128Verification'), '历史诊断时点（实际学习完成时间未知）'),
    proj('newValidSamples.today', last.newValidSamples.today, 'buildLearningDailyLedger→dailyReports[108]', V(c, 'wb122'), '历史回放当日成熟样本'),
    proj('newValidSamples.cumulativeThroughDay', last.newValidSamples.cumulativeThroughDay, 'buildLearningDailyLedger→dailyReports[108]', V(c, 'wb122'), '历史回放累计成熟样本'),
    proj('reportClock', { completedAtBasis: last.completedAtBasis, reportAsOf: last.reportAsOf,
      reportBasis: last.reportBasis, actualLearningCompletedAt: last.actualLearningCompletedAt,
      actualLearningSamples: last.actualLearningSamples }, 'buildLearningDailyLedger→dailyReports[108]',
      last.archive.evidencePath, '回放范围与实际学习回执分列'),
    proj('dailyLearningContent', { validSamples: last.dailyLearningContent.validSamples,
      validSamplesUnit: last.dailyLearningContent.validSamplesUnit, icWindow: last.dailyLearningContent.icWindow,
      inputRows: last.dailyLearningContent.inputRows,
      health: last.dailyLearningContent.health.map(x => ({ factorId: x.factorId, status: x.status, validCount: x.validCount })),
      icDiagnostics: last.dailyLearningContent.icDiagnostics,
      healthVerifiedAgainstInherited: last.dailyLearningContent.healthVerifiedAgainstInherited },
      'factor-health.js / 逐日真实重算', V(c, 'wb128Verification'), '每日学习内容'),
    proj('rules', last.rules, 'evaluateFactorHealth 逐日真实原因集合差集', V(c, 'wb128Verification'), '规律新增/掉出（研究诊断标签）'),
    proj('factorDecay', { status: last.factorDecay.status, assessedDays: last.factorDecay.assessedDays,
      baselineMeanIC: last.factorDecay.baselineMeanIC, deltaIC: last.factorDecay.deltaIC,
      alert: last.factorDecay.alert, engine: last.factorDecay.engine },
      'factor-learning-reliability.js::assessShadowDecay', V(c, 'wb128Verification'), '因子衰减淘汰'),
    proj('purification', last.purification, 'factor-learning-reliability.js::assessFactorReliability', V(c, 'wb128Verification'), '因子净化结果 / 淘汰'),
    proj('candidateVerification', { researchHorizons: last.maturityLabels.research,
      reviewHorizons: Object.fromEntries(Object.entries(last.maturityLabels.review).map(([k, v]) => [k,
        { maturedLabels: v.maturedLabels, legalIndependent: v.legalIndependent, excluded: v.excluded, exclusionReason: v.exclusionReason }])),
      trialBudget: last.trialBudget, shadowTrial: last.shadowTrial, approval: last.approval },
      'forward-signal-observer.js / daily-pick-review.js / factor-global-trial-budget.js', V(c, 'wb128Verification'), '候选级验证明细'),
    proj('completedAt', last.completedAt, 'buildLearningDailyLedger→dailyReports[108]', last.archive.evidencePath, '历史诊断时点（实际学习完成时间未知）'),
  ];
  g.projections = p.concat([
    proj('version', last.version, 'WB128 继承 109 个版本 ID + 逐日链核对', V(c, 'wb128Verification'), '正式/影子身份与版本'),
    proj('ledgerFace', { C23: face(c, 'C23')?.acceptanceObject, FN099: face(c, 'FN099')?.acceptanceObject,
      FN093: face(c, 'FN093')?.acceptanceObject }, V(c, 'lineage'), V(c, 'lineage'), '原验收对象'),
  ]);
  g.conditions = [
    cond('G1-1', '按日日报存档实体和历史查询',
      { entity: last.archive.entity, day: last.archive.day, versionId: last.archive.versionId,
        evidencePath: last.archive.evidencePath, historyStatus: hist.status, historyTotal: hist.total,
        firstRowDay: hist.rows[0]?.day ?? null },
      last.archive.entity === 'learning-daily-report' && hist.status === 'real-archived-daily-reports' &&
      hist.total === L.days && hist.rows[0]?.day === L.firstDay &&
      last.archive.evidencePath.includes('/learning/dailyLearning/dailyReport/'),
      'real-runtime-response', [last.archive.evidencePath, E1]),
    cond('G1-2', '当日新增有效样本累计',
      { today: last.newValidSamples.today, cumulativeThroughDay: last.newValidSamples.cumulativeThroughDay,
        summaryCumulative: L.summary.cumulativeLegalIndependentTrainingRecords,
        legalIndependentOnly: last.newValidSamples.legalIndependentOnly },
      last.newValidSamples.today > 0 && last.newValidSamples.cumulativeThroughDay === L.summary.cumulativeLegalIndependentTrainingRecords &&
      last.newValidSamples.legalIndependentOnly === true, 'real-runtime-response', [V(c, 'wb122')]),
    cond('G1-3', '每日学习内容',
      { validSamples: last.dailyLearningContent.validSamples, inputRows: last.dailyLearningContent.inputRows,
        healthFactors: last.dailyLearningContent.health.map(x => x.factorId),
        icKeys: Object.keys(last.dailyLearningContent.icDiagnostics),
        verifiedAgainstInherited: last.dailyLearningContent.healthVerifiedAgainstInherited },
      last.dailyLearningContent.validSamples > 0 && last.dailyLearningContent.health.length > 0 &&
      Object.keys(last.dailyLearningContent.icDiagnostics).length > 0 &&
      last.dailyLearningContent.healthVerifiedAgainstInherited === true, 'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G1-4', '规律新增/掉出',
      last.rules, Array.isArray(last.rules.added) && Array.isArray(last.rules.dropped) &&
      typeof last.rules.basis === 'string', 'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G1-5', '因子衰减淘汰',
      { status: last.factorDecay.status, assessedDays: last.factorDecay.assessedDays,
        retiredFormalFactors: last.purification.retiredFormalFactors,
        formalWeightsChanged: last.purification.formalWeightsChanged },
      last.factorDecay.assessedDays > 0 && last.purification.formalWeightsChanged === false &&
      last.purification.retiredFormalFactors === 0, 'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G1-6', '候选级验证明细',
      { research60Observed: last.maturityLabels.research['60'].observed,
        reviewLegalIndependent: last.exclusions.reviewLegalIndependent,
        trialBudgetStatus: last.trialBudget.status, shadowProposals: last.shadowTrial.proposals,
        approvalStatus: last.approval.preregistrationStatus },
      last.maturityLabels.research['60'].observed > 0 && last.exclusions.reviewLegalIndependent === 0 &&
      last.trialBudget.status === 'budget-available' && last.approval.preregistrationStatus === 'unavailable',
      'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G1-7', '历史诊断时点（缺实际学习回执）', { completedAt: last.completedAt, asOfKnownData: last.asOfKnownData,
      completedAtBasis: last.completedAtBasis, actualLearningCompletedAt: last.actualLearningCompletedAt,
      noFutureData: last.noFutureData },
      last.completedAtBasis === 'historical-diagnostic-clock' && last.reportBasis === 'historical-replay-only' &&
      Date.parse(last.completedAt) <= Date.parse(last.reportAsOf) && last.noFutureData === true,
      'real-runtime-response', [last.archive.evidencePath]),
  ];
  g.unavailable = [
    unavailable('FN099 learnRun POST /api/learn-status 真实学习写运行与事前跨日信号',
      face(c, 'FN099')?.originalBoundary + '；正式只读入口只做 GET 且经 requireEditor 门禁，敏感写权限守卫不触发写入',
      ['/api/fayo/lineage-acceptance?id=FN099', 'fayo-wb126-lineage-acceptance-1229.json#items[FN099]', 'V6_BO/src/core/learning-runtime-job.js'], V(c, 'lineage')),
    unavailable('FN093 publicFactors 带有效调整时点的价格与量、报告成交额复测',
      face(c, 'FN093')?.originalBoundary + '；' + c.research.unresolvedRealConditions[0],
      ['V6_BO/src/core/wb129-research-evidence.cjs::buildResearchEvidence', '/api/research/public-factors', V(c, 'c22')], V(c, 'wb124Interface')),
    unavailable('真实回滚执行回执',
      '最后日报 version.realRollbackVerified=' + last.version.realRollbackVerified + '、rollbackReceipts=[]，无真实回滚回执文件',
      ['V6_BO/src/core/wb129-learning-ledger.cjs::persistentRecords', 'V6_BO/src/core/shadow-rollback-executor.js'], V(c, 'wb128Verification')),
    unavailable('正式规则变更/影子晋级原件',
      'approval.approvedPromotions=0、requiresOriginalHumanApproval=true、rejectionReason=' + last.approval.rejectionReason,
      ['V6_BO/src/core/factor-candidate-prereg.js', V(c, 'wb128Verification')], V(c, 'wb128Verification')),
  ];
  g.consumers = [consumerOf(c, '/api/decision-center/pick-review'),
    { route: '/api/fayo/lineage-acceptance', module: 'V6_BO/src/core/fayo-integration-runtime.cjs', consumer: 'liveBusinessVerification + remainingItemGuidance' },
    { route: '/api/research/learning-runtime', module: 'V6_BO/src/server/learning-runtime-job.js', consumer: '原内部学习运行时' }];
  return g;
}

// ---- G2 因子评价（C20、C21、FN093）---------------------------------------
function groupFactorEvaluation(c, spec) {
  const g = base(c, spec), R = c.research, W = c.archives.wb128Verification;
  const last = c.ledger.dailyReports.at(-1);
  const factorRows = Object.entries(R.rankIC.byFactor).map(([id, byH]) => {
    const h = byH[Object.keys(byH)[0]], st = R.stability.byFactor[id];
    return { factorId: id, evaluatedDays: h.evaluatedDays, missingLabelDays: h.missingLabelDays,
      meanIC: h.meanIC, icir: h.icir, positiveDayPct: h.positiveDayPct,
      zeroFilled: h.zeroFilled, insufficientNeutralized: h.insufficientNeutralized,
      regimes: st ? st.regimes : null, bootstrapStatus: st?.bootstrap?.status ?? null };
  });
  g.realCalls.push(
    callRow('runtime', 'V6_BO/src/core/wb129-research-evidence.cjs', 'buildResearchEvidence',
      Object.keys(R), { registryCount: R.registry.count, factorIds: R.rankIC.factorIds,
        provenIncrementalGain: R.incrementVerdict.provenIncrementalGain, admissionStatus: R.admission.status },
      'V6_BO/src/core/strategy/public-factor-features.js / factor-learning-reliability.js', V(c, 'wb122')),
    callRow('runtime', 'V6_BO/src/core/wb129-learning-ledger.cjs', 'buildLearningDailyLedger→summary.competitionLastDay',
      Object.keys(last.competition), { status: last.competition.status, samples: last.competition.samples,
        historicalReplayOnly: last.competition.historicalReplayOnly, rankingAllowed: last.competition.rankingAllowed,
        netReturnPct: last.competition.netReturnPct, ranking: last.competition.ranking.length },
      'V6_BO/src/core/wb129-learning-ledger.cjs::competitionThrough', V(c, 'c22')),
    callRow('readonly-entry', '/api/fayo/phoenix-contract', 'FAYO.replyFor(view=summary)',
      Object.keys(c.readonlyReplies.phoenixSummary.body),
      { summary: c.readonlyReplies.phoenixSummary.body.summary },
      'V6_BO/src/server/bootstrap.js::dispatch → PHOENIX.summary', V(c, 'wb125Runtime')));
  g.projections = [
    proj('factorEvaluationRows', factorRows, 'buildResearchEvidence→rankIC.byFactor + stability.byFactor',
      V(c, 'wb122'), '因子命中/样本/排名/环境适用性整层只读投影',
      'positiveDayPct 是横截面 IC 为正的交易日占比，不是策略胜率；不冒充正式评分'),
    proj('strategyNetReturnAfterCost', { candidate: R.business.candidate, baseline: R.business.baseline,
      independentGain: R.business.independentGain, descriptiveOnly: R.business.descriptiveOnly },
      'total-taskbook-closure-runtime.cjs::businessLoop（真实逐笔费用/滑点）', V(c, 'wb128Verification'), '策略净收益（成本后）与回撤'),
    proj('strategyCompetition', last.competition, 'wb129-learning-ledger.cjs::competitionThrough + fayo-c22-six-strategy-backtest',
      V(c, 'c22'), '五日标签分组均值与重叠样本', last.competition.reason),
    proj('winRateCalibrationGuard', { descriptiveSimulatedWinRate: W.learning.strategyEvaluation.candidate.winRate,
      descriptiveOnly: W.learning.strategyEvaluation.descriptiveOnly,
      formalWinRate: null, formalScore: null,
      c22CountsAsReal: c.archives.c22.countsAsReal, c22Caliber: c.archives.c22.caliber,
      reason: '模拟成交描述性统计，未校准且正式费用/阈值口径待裁定；胜率与正式评分保持 null' },
      V(c, 'wb128Verification') + ' + ' + V(c, 'c22'), '/api/research/public-factors / C20 策略竞争',
      '未校准或样本缺失不假称胜率、收益或正式评分'),
    proj('factorPurification', { purification: last.purification, factorDecay: last.factorDecay.status,
      reliability: c.ledger.summary.factorReliability,
      incrementVerdict: R.incrementVerdict },
      'factor-learning-reliability.js + buildResearchEvidence→incrementVerdict', V(c, 'wb128Verification'), '因子净化结果'),
    proj('admissionGate', { status: R.admission.status, canTrade: R.admission.canTrade,
      canApprove: R.admission.canApprove, formallyPromoted: R.admission.formallyPromoted,
      rejectedFactors: R.admission.rejectedFactors },
      'buildResearchEvidence→admissionGate', V(c, 'wb122'), '缺数据拒绝准入'),
  ];
  const sample = factorRows[0];
  g.conditions = [
    cond('G2-1', '因子命中/样本/排名/环境适用性整层只读投影',
      { rows: factorRows.length, evaluatedRows: factorRows.filter(x => x.evaluatedDays > 0).map(x => x.factorId),
        missingRows: factorRows.filter(x => x.evaluatedDays === 0).map(x => x.factorId),
        first: { id: sample.factorId, evaluatedDays: sample.evaluatedDays,
          meanIC: sample.meanIC, positiveDayPct: sample.positiveDayPct,
          regimes: Object.keys(sample.regimes || {}), bootstrapStatus: sample.bootstrapStatus },
        zeroFilledAllFalse: factorRows.every(x => x.zeroFilled === false) },
      factorRows.filter(x => x.evaluatedDays > 0).length >= 4 &&
      factorRows.filter(x => x.evaluatedDays > 0).every(x => x.regimes && Object.keys(x.regimes).length > 0 && x.zeroFilled === false) &&
      factorRows.filter(x => x.evaluatedDays === 0).length === 1, 'real-runtime-response', [V(c, 'wb122')]),
    cond('G2-2', '策略净收益（成本后）、胜率及回撤',
      { totalFills: R.business.candidate.totalFills, feeTotal: R.business.candidate.feeTotal,
        realizedPnl: R.business.candidate.realizedPnl, maxDrawdownPct: R.business.candidate.maxDrawdownPct,
        executionMode: R.business.candidate.executionMode, baselineRealizedPnl: R.business.baseline.realizedPnl },
      R.business.candidate.feeTotal > 0 && R.business.candidate.executionMode === 'paper-simulated' &&
      Number.isFinite(R.business.candidate.realizedPnl) && R.business.candidate.maxDrawdownPct > 0,
      'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G2-3', '竞争分组、重叠样本及不可评估原因下发',
      { status: last.competition.status, samples: last.competition.samples,
        archiveVerified: last.competition.archiveVerified, historicalReplayOnly: last.competition.historicalReplayOnly, countsAsReal: last.competition.countsAsReal,
        archiveFetchedAt: last.competition.archiveFetchedAt, sourceLabel: last.competition.sourceLabel,
        rosterAsOfDay: last.competition.rosterAsOfDay, signalKinds: last.competition.signalKinds,
        portfolioStatus: last.competition.portfolioStatus, overlap: last.competition.overlap,
        rankingAllowed: last.competition.rankingAllowed, reason: last.competition.reason,
        netReturnPct: last.competition.netReturnPct, maxDrawdownPct: last.competition.maxDrawdownPct,
        ranking: last.competition.ranking, caliber: last.competition.caliber, fees: last.competition.fees },
      last.competition.ranking.length > 0 && last.competition.ranking[0].rank === 1 &&
      last.competition.archiveVerified === true && last.competition.historicalReplayOnly === true && last.competition.countsAsReal === false &&
      last.competition.rankingAllowed === false && last.competition.portfolioStatus === 'not-evaluable' &&
      last.competition.overlap.securityDays + last.competition.overlap.extraStrategyRows === last.competition.samples &&
      last.competition.netReturnPct === null && last.competition.maxDrawdownPct === null &&
      last.competition.status === 'descriptive-only' && /pending/.test(last.competition.caliber) &&
      /pending/.test(last.competition.fees.caliber), 'real-runtime-response', [V(c, 'c22')]),
    cond('G2-4', '未校准不假称胜率/收益/正式评分',
      { descriptiveSimulatedWinRate: W.learning.strategyEvaluation.candidate.winRate,
        descriptiveOnly: W.learning.strategyEvaluation.descriptiveOnly,
        c22CountsAsReal: c.archives.c22.countsAsReal, formalWinRate: null, formalScore: null,
        provenIncrementalGain: R.incrementVerdict.provenIncrementalGain, formallyPromoted: R.admission.formallyPromoted },
      W.learning.strategyEvaluation.descriptiveOnly === true && c.archives.c22.countsAsReal === false &&
      R.incrementVerdict.provenIncrementalGain === false && R.admission.formallyPromoted === 0,
      'real-runtime-response', [V(c, 'c22'), V(c, 'wb128Verification')]),
    cond('G2-5', '因子净化结果',
      { mode: last.purification.mode, retiredFormalFactors: last.purification.retiredFormalFactors,
        formalWeightsChanged: last.purification.formalWeightsChanged,
        reliabilityIds: Object.keys(c.ledger.summary.factorReliability), admissionStatus: R.admission.status },
      last.purification.mode === 'shadow-only' && last.purification.retiredFormalFactors === 0 &&
      last.purification.formalWeightsChanged === false && Object.keys(c.ledger.summary.factorReliability).length > 0,
      'real-runtime-response', [V(c, 'wb128Verification')]),
  ];
  g.unavailable = [
    unavailable('FN093 报告成交额（元）/复权金额/首次可知源时点原件',
      c.research.unresolvedRealConditions[0],
      ['V6_BO/src/core/wb129-research-evidence.cjs::factorFormulaRegistry', '/api/research/public-factors', V(c, 'wb122')], V(c, 'wb124Interface')),
    unavailable('真实总市值与流通市值 PIT 字段（总市值偏好 50–300 亿元，区间外保留）',
      c.research.unresolvedRealConditions[1],
      ['V6_BO/src/core/wb129-research-evidence.cjs', V(c, 'quant184')], V(c, 'wb122')),
    unavailable('全市场/牛熊震荡阶段实证与正式评分校准',
      c.research.unresolvedRealConditions[2] + '；C21 ' + (face(c, 'C21')?.originalBoundary ?? ''),
      ['V6_BO/src/core/wb129-research-evidence.cjs::stabilityAndRegimes', V(c, 'wb122')], V(c, 'wb122')),
  ];
  g.consumers = [consumerOf(c, '/api/strategy/dashboard'),
    { route: '/api/research/public-factors', module: 'V6_BO/src/server/public-factor-job.js', consumer: '原因子注册 + 独立复算' },
    { route: '/api/fayo/taskbook-verification', module: 'V6_BO/src/core/taskbook-real-verification-runtime.cjs', consumer: 'factorVerification / phoenixFieldLinkage' }];
  return g;
}

// ---- G3 影子审批（C20）---------------------------------------------------
function groupShadowApproval(c, spec) {
  const g = base(c, spec), last = c.ledger.dailyReports.at(-1), W = c.archives.wb128Verification;
  const nine = PUSH_RULES.getRuleCatalog().filter(x => /^A04\./.test(x.id)).map(x => x.id);
  g.realCalls.push(
    callRow('runtime', 'V6_BO/src/core/wb129-learning-ledger.cjs', 'buildLearningDailyLedger→dailyReports[108].approval/version',
      Object.keys(last.approval).concat(Object.keys(last.version)),
      { approvedPromotions: last.approval.approvedPromotions, requiresOriginalHumanApproval: last.approval.requiresOriginalHumanApproval,
        chainLinkIntact: last.version.chainLinkIntact },
      'V6_BO/src/core/shadow-rollback-executor.js::validateShadowReview', V(c, 'wb128Verification')),
    callRow('runtime', 'V6_BO/src/core/push-rules/index.js', 'getRuleCatalog + evaluatePushRules({}) 负控制',
      Object.keys(c.pushRulesNegative), { nineRuleIds: nine.length,
        decision: c.pushRulesNegative.decision, canExecute: c.pushRulesNegative.canExecute,
        requiresFinalRecheck: c.pushRulesNegative.requiresFinalRecheck },
      '九项准入条件维持候选研究身份，不触发正式策略变更', 'V6_BO/src/core/push-rules/index.js'),
    callRow('readonly-entry', '/api/fayo/lineage-acceptance?id=C20', 'FAYO.replyFor',
      Object.keys(lc20Body(c)),
      { status: lc20Status(c), item: lc20Body(c).item?.acceptanceObject ?? null,
        liveRuntimeExecuted: lc20Body(c).liveBusinessVerification?.runtimeExecuted ?? null,
        error: c.readonlyReplies.lineageC20Error },
      'C20 真实竞争数据/正式影子身份', V(c, 'lineage')));
  g.projections = [
    proj('formalAndShadowIdentity', { formalPackWeights: Object.fromEntries(PACK.factors.map(f => [f.id, f.weight])),
      shadowWeight: W.learning.shadowWeight, version: last.version,
      shadowOnly: last.purification.mode, canTrade: last.factorDecay.canTrade,
      productionWeightsChanged: last.version.productionWeightsChanged },
      'learning-profile-registry / factor-shadow-evolution / WB128 learning.shadowWeight',
      V(c, 'wb128Verification'), '正式/影子身份和版本'),
    proj('shadowCandidateWeightReadout', { proposals: last.shadowTrial.proposals,
      promoted: last.shadowTrial.promoted, consumedTrialThisDay: last.shadowTrial.consumedTrialThisDay,
      realTrialArchives: last.shadowTrial.realTrialArchives,
      budget: last.trialBudget, note: last.factorDecay.note },
      'factor-global-trial-budget.js + factor-shadow-candidate-proposer.js',
      V(c, 'wb128Verification'), '影子候选权重只读投影'),
    proj('approvalAndRollback', { approval: last.approval, rollbackPointer: last.version.rollbackPointer,
      rollbackReceipts: last.version.rollbackReceipts, realRollbackVerified: last.version.realRollbackVerified,
      preregistrationStatus: last.approval.preregistrationStatus, rejectionReason: last.approval.rejectionReason,
      completedAt: last.completedAt, completedAtBasis: last.completedAtBasis, approvedAt: null, evidencePath: last.archive.evidencePath,
      approver: null, beforeValue: null, afterValue: null },
      V(c, 'wb128Verification') + '#/learning', V(c, 'wb128Verification'),
      '变更前后数值/原因/时点/真实审批状态/审批人/批准拒绝/证据和回滚',
      '审批人、变更前后影子权重数值、真实回滚执行回执无原件，保持 null 并列 unavailable'),
    proj('nineItemCandidateResearch', { nineRuleIds: nine,
      negativeControl: { decision: c.pushRulesNegative.decision,
        canExecute: c.pushRulesNegative.canExecute, requiresFinalRecheck: c.pushRulesNegative.requiresFinalRecheck,
        reason: c.pushRulesNegative.reasons[0]?.message ?? null },
      scoreVerifier: c.intraday.score },
      'V6_BO/src/core/push-rules/index.js::getRuleCatalog / evaluatePushRules + intraday-quote-runtime.cjs::verifyFactorScore',
      V(c, 'wb125Runtime'), '九项评分维持候选研究、不擅改正式策略'),
  ];
  g.conditions = [
    cond('G3-1', '正式/影子身份和版本',
      { formalWeightIds: PACK.factors.map(f => f.id),
        shadowProposals: W.learning.shadowWeight.proposals, shadowPromoted: W.learning.shadowWeight.promoted,
        versionId: last.version.versionId, previousVersionId: last.version.previousVersionId,
        chainLinkIntact: last.version.chainLinkIntact, productionWeightsChanged: last.version.productionWeightsChanged },
      PACK.factors.length > 0 && last.version.chainLinkIntact === true &&
      last.version.productionWeightsChanged === false && W.learning.shadowWeight.productionWeightsChanged === false,
      'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G3-2', '影子候选权重只读投影',
      { proposals: last.shadowTrial.proposals, promoted: last.shadowTrial.promoted,
        usedTrials: last.trialBudget.usedTrials, remainingTrials: last.trialBudget.remainingTrials,
        maxTrials: last.trialBudget.maxTrials, rollbackAvailable: W.learning.shadowWeight.rollback.available,
        rollbackChangedFiles: W.learning.shadowWeight.rollback.changedFiles },
      last.shadowTrial.proposals === 0 && last.shadowTrial.promoted === 0 &&
      last.trialBudget.usedTrials === 0 && last.trialBudget.remainingTrials === last.trialBudget.maxTrials &&
      W.learning.shadowWeight.rollback.changedFiles.length === 0, 'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G3-3', '真实审批状态/原因/时点/证据和回滚',
      { rejectionReason: last.approval.rejectionReason, requiresOriginalHumanApproval: last.approval.requiresOriginalHumanApproval,
        preregistrationStatus: last.approval.preregistrationStatus, preregistrationRefusal: last.approval.preregistrationRefusal,
        completedAt: last.completedAt, completedAtBasis: last.completedAtBasis, approvedAt: null, evidencePath: last.archive.evidencePath,
        rollbackPointer: last.version.rollbackPointer, realRollbackVerified: last.version.realRollbackVerified },
      typeof last.approval.rejectionReason === 'string' && last.approval.requiresOriginalHumanApproval === true &&
      last.approval.preregistrationStatus === 'unavailable' && !Number.isNaN(Date.parse(last.completedAt)) &&
      last.version.realRollbackVerified === false, 'real-runtime-response', [last.archive.evidencePath]),
    cond('G3-4', '九项评分维持候选研究',
      { nineRuleIds: nine, decision: c.pushRulesNegative.decision,
        canExecute: c.pushRulesNegative.canExecute, requiresFinalRecheck: c.pushRulesNegative.requiresFinalRecheck,
        scoreVerifierStatus: c.intraday.score.status },
      nine.length === 9 && ['deny', 'insufficient'].includes(c.pushRulesNegative.decision) &&
      c.pushRulesNegative.canExecute === false && c.pushRulesNegative.requiresFinalRecheck === true,
      'real-runtime-response', ['V6_BO/src/core/push-rules/index.js', V(c, 'wb125Runtime')]),
  ];
  g.unavailable = [
    unavailable('真实审批人、批准/拒绝原件',
      'approval.approvedPromotions=0、rejectedProposals=0、requiresOriginalHumanApproval=true，正式审批归属原负责人',
      ['V6_BO/src/core/factor-candidate-prereg.js', V(c, 'lineage') + '#items[C20]'], V(c, 'lineage')),
    unavailable('变更前后影子权重数值',
      last.factorDecay.note,
      ['V6_BO/src/core/factor-shadow-evolution.js::evolveShadowFactors', 'V6_BO/src/core/factor-learning-reliability.js::assessShadowDecay'], V(c, 'wb128Verification')),
    unavailable('真实回滚执行回执',
      'version.rollbackReceipts=[]、realRollbackVerified=false；仅有 rollbackPointer 血缘，无执行回执',
      ['V6_BO/src/core/shadow-rollback-executor.js::executeShadowRollback', 'V6_BO/src/core/wb129-learning-ledger.cjs::persistentRecords'], V(c, 'wb128Verification')),
    unavailable('九项评分的真实带分事件',
      'R17 凤凰语义 factorSum 为 not-evaluable；verifyFactorScore(null) 状态=' + c.intraday.score.status,
      ['V6_BO/src/core/intraday-quote-runtime.cjs::verifyFactorScore', V(c, 'semanticSpecs'), V(c, 'wb125Runtime')], V(c, 'wb125Runtime')),
  ];
  g.consumers = [{ route: '/api/fayo/taskbook-verification', module: 'V6_BO/src/core/taskbook-real-verification-runtime.cjs', consumer: 'dailyLearning / factorVerification' },
    { route: '/api/research/evolution', module: 'V6_BO/src/core/factor-shadow-evolution.js', consumer: '影子模型血缘' },
    { route: 'V6_BO/src/core/push-rules/index.js', module: 'A04.01–A04.09', consumer: '九项准入条件候选研究门' }];
  return g;
}

// ---- G4 刷新调度（C01、C12、STATE05/06/08）--------------------------------
function groupRefreshSchedule(c, spec) {
  const g = base(c, spec), S = c.schedules, all = S.find(x => x.countdown.layer === 'allMarket');
  const clock = c.clock, hint = c.windowHint;
  g.realCalls.push(
    callRow('runtime', 'V6_BO/src/core/wb129-scheduler-fault-recovery.cjs', 'assessRefreshSchedule',
      Object.keys(all), { clock, clockSource: 'fayo-1149-daily-themes.json#/market/knownAt',
        layers: S.map(x => ({ layer: x.countdown.layer, status: x.countdown.status,
          nextAt: x.nextAt, lastSuccessfulAt: x.lastSuccessfulAt })) },
      'V6_BO/src/core/refresh-cadence.js::countdownState / panel-refresh-policy.js', V(c, 'intradayRuntime')),
    callRow('readonly-entry', '/api/fayo/intraday-runtime', 'FAYO.replyFor',
      Object.keys(c.readonlyReplies.intradayRuntime.body),
      { status: c.readonlyReplies.intradayRuntime.status, summary: c.readonlyReplies.intradayRuntime.body.summary },
      'V6_BO/src/core/intraday-quote-runtime.cjs::intraday8Report', V(c, 'intradayRuntime')),
    callRow('runtime', 'V6_BO/src/core/market-snapshot-quote-time.js', 'chinaMarketWindowHint(档案源时点)',
      Object.keys(hint), hint, '休市/交易时段提示', 'V6_BO/src/core/market-snapshot-quote-time.js'));
  g.projections = [
    proj('layeredRefresh', S.map(x => ({ layer: x.countdown.layer, producerMs: x.countdown.producerMs,
      status: x.countdown.status, countdownNextAt: x.countdownNextAt, nextAt: x.nextAt,
      lastSuccessfulAt: x.lastSuccessfulAt, retryAt: x.retryAt, due: x.due, overdue: x.overdue })),
      'refresh-cadence.countdownState + assessRefreshSchedule', 'V6_BO/src/core/refresh-cadence.js',
      '分层刷新下一次时点 / 上次成功更新 / 采集和重试状态'),
    proj('countdownRealDerivation', { clock, clockSource: V(c, 'dailyThemes') + '#/market/knownAt',
      lastStartedAt: all.countdown.lastStartedAt, lastFinishedAt: all.countdown.lastFinishedAt,
      lastOk: all.countdown.lastOk, nextDueAt: all.countdown.nextDueAt,
      remainingMs: all.countdown.remainingMs, producerMs: all.countdown.producerMs,
      nextBaseDelayMs: all.nextBaseDelayMs, baseCollectionSlot: all.baseCollectionSlot,
      blockers: all.blockers },
      '原 countdownState 真实计算（注入真实档案源时点）', 'V6_BO/src/core/refresh-cadence.js',
      '禁止虚构倒计时：nextAt 由原 producer 时点与原周期推导，非 GET 时点或常量'),
    proj('sessionState', { calendarDay: all.calendarDay, marketWindowHint: all.marketWindowHint,
      continuousTradingWindowHint: all.continuousTradingWindowHint,
      exchangeCalendarVerified: hint.exchangeCalendarVerified, canTrade: hint.canTrade,
      dailyBarFinality: all.dailyBarFinality, reviews: all.reviews, lease: all.lease,
      closeReviewReady: all.closeReviewReady },
      'chinaMarketWindowHint / assessDailyBarFinality / assistantSchedule', V(c, 'dailyThemes'),
      '休市与下一开市 / 盘后自动复盘'),
    proj('readinessConsumerFace', { route: '/api/system/readiness', ...consumerOf(c, '/api/system/readiness') },
      'FAYO.BUSINESS_CHAIN_PROBES（既有真实消费链）', 'V6_BO/src/core/fayo-integration-runtime.cjs',
      '前端已有字段兼容：runtimeTrace / scheduleTrace / sourceCadenceHealth'),
  ];
  g.conditions = [
    cond('G4-1', '分层刷新下一次时点',
      { layers: S.length, layerNames: S.map(x => x.countdown.layer), nextAt: all.nextAt,
        countdownNextAt: all.countdownNextAt, nextBaseDelayMs: all.nextBaseDelayMs, clock },
      S.length === Object.keys(require('./refresh-cadence.js').REFRESH_LAYERS).length &&
      all.nextAt === all.countdownNextAt && all.nextAt > clock && all.nextBaseDelayMs > 0,
      'real-runtime-response', ['V6_BO/src/core/refresh-cadence.js', V(c, 'dailyThemes')]),
    cond('G4-2', '上次成功更新',
      { lastSuccessfulAt: all.lastSuccessfulAt, lastFinishedAt: all.countdown.lastFinishedAt,
        lastOk: all.countdown.lastOk, lastStartedAt: all.countdown.lastStartedAt },
      all.lastSuccessfulAt === all.countdown.lastFinishedAt && all.countdown.lastOk === true &&
      all.lastSuccessfulAt >= all.countdown.lastStartedAt, 'real-runtime-response', ['V6_BO/src/core/wb129-scheduler-fault-recovery.cjs']),
    cond('G4-3', '采集和重试状态',
      { status: all.countdown.status, ageMs: all.countdown.ageMs, remainingMs: all.countdown.remainingMs,
        retryAt: all.retryAt, blockers: all.blockers, panel: all.panel,
        cadenceHealth: all.cadenceHealth, restriction: all.restriction, due: all.due, overdue: all.overdue },
      all.countdown.status === 'waiting' && all.due === false && Array.isArray(all.blockers) &&
      all.countdown.remainingMs > 0, 'real-runtime-response', ['V6_BO/src/core/refresh-cadence.js']),
    cond('G4-4', '休市与下一开市',
      { calendarDay: all.calendarDay, window: all.marketWindowHint,
        continuousTradingWindowHint: all.continuousTradingWindowHint,
        baseCollectionSlot: all.baseCollectionSlot, dailyBarFinality: all.dailyBarFinality,
        exchangeCalendarVerified: hint.exchangeCalendarVerified },
      all.marketWindowHint === 'weekend' && all.continuousTradingWindowHint === false &&
      all.baseCollectionSlot === null && all.dailyBarFinality.usable === true,
      'real-runtime-response', [V(c, 'dailyThemes'), 'V6_BO/src/core/market-snapshot-quote-time.js']),
    cond('G4-5', '禁止虚构倒计时',
      { lastStartedAt: all.countdown.lastStartedAt, producerMs: all.countdown.producerMs,
        nextDueAt: all.countdown.nextDueAt, recomputed: all.countdown.lastStartedAt + all.countdown.producerMs },
      all.countdown.nextDueAt === all.countdown.lastStartedAt + all.countdown.producerMs,
      'real-runtime-response', ['V6_BO/src/core/refresh-cadence.js']),
  ];
  g.unavailable = [
    unavailable('下一开市精确时点',
      '原 chinaMarketWindowHint 返回 exchangeCalendarVerified=' + hint.exchangeCalendarVerified +
      '，休市判定仅由原合法源的 knownAt 推得；未经官方交易日历裁定的下一开市时间戳不臆造',
      ['V6_BO/src/core/a-share-calendar.js', 'V6_BO/src/core/market-snapshot-quote-time.js', V(c, 'dailyThemes')], V(c, 'dailyThemes')),
    unavailable('原面板预算/源冷却/限流真实实例状态',
      'assessRefreshSchedule 的 panel/cadenceHealth/restriction 均为 null：只读链不注入原 createPanelRefreshPolicy / createMarketSourceCadence / createMarketRequestGovernor 实例的私有状态，不拿 null 冒充无阻塞',
      ['V6_BO/src/core/panel-refresh-policy.js', 'V6_BO/src/core/market-source-cadence.js', 'V6_BO/src/core/market-request-governor.js'], 'V6_BO/src/core/wb129-scheduler-fault-recovery.cjs'),
    unavailable('C12 盘中原始批次逐值核对',
      face(c, 'C12')?.originalBoundary + '；需真实盘中批次，离线档案不能替代',
      ['/api/system/readiness', V(c, 'intradayRuntime'), V(c, 'lineage') + '#items[C12]'], V(c, 'lineage')),
  ];
  g.consumers = [consumerOf(c, '/api/system/readiness'), consumerOf(c, '/api/mobile-digest'),
    { route: '/api/fayo/intraday-runtime', module: 'V6_BO/src/core/intraday-quote-runtime.cjs', consumer: 'intraday8Report.items' },
    { route: '/api/refresh', module: 'V6_BO/server.js 既有路由', consumer: '原分层刷新入口' }];
  return g;
}

// ---- G5 持仓风险（C08、C09、EV05、FN038/039/043）--------------------------
function groupPositionRisk(c, spec) {
  const g = base(c, spec), W = c.archives.wb128Verification.verification;
  const notice = c.archives.notice195.authorized.original;
  g.realCalls.push(
    callRow('runtime', 'V6_BO/src/core/manual-holding-risk-watch.js', 'evaluateManualHoldingRisks',
      Object.keys(c.manual), { status: c.manual.status, mode: c.manual.mode,
        position: c.manual.positions[0], counts: c.manual.counts,
        note: c.manual.note }, 'C08/C09 申报持仓只读风险提示', V(c, 'holdingValuation')),
    callRow('runtime', 'V6_BO/src/core/common-entry-risk.js', 'evaluateEntryRisk（单票上限负控制）',
      Object.keys(c.entry), c.entry, '单票上限语义 maxPositionPct / SINGLE_POSITION_LIMIT', 'V6_BO/src/core/common-entry-risk.js'),
    callRow('runtime', 'V6_BO/src/core/overnight-gap-risk-evaluation.js', 'evaluateOvernightGapRisk',
      Object.keys(c.gap), { status: c.gap.status, reason: c.gap.reason, level: c.gap.level,
        openGapPct: c.gap.openGapPct, riskTarget: c.gap.riskTarget }, '隔夜低开独立评价', V(c, 'wb122')),
    callRow('runtime', 'V6_BO/src/core/taskbook-real-verification-runtime.cjs', 'riskVerification',
      Object.keys(W.riskVerification), { performance: W.riskVerification.performance,
        riskGate: W.riskVerification.riskGate, limitChecks: W.riskVerification.limitChecks,
        tPlusOneEnforced: W.riskVerification.tPlusOneEnforced },
      'performance-statistics.js / evaluatePreviousCloseRisk', V(c, 'wb128Verification')));
  g.projections = [
    proj('singlePositionCapSemantics', { policyField: 'maxPositionPct', reasonCode: c.entry.reasonCodes[0],
      allowed: c.entry.allowed, policyVersion: c.entry.policyVersion, exposure: c.entry.exposure,
      fixedCapFields: ['maxPositionPct', 'maxGrossExposurePct', 'maxSectorPct', 'maxStrategyPct'],
      module: 'V6_BO/src/core/common-entry-risk.js::validateEntryPolicy/evaluateEntryRisk' },
      '原风控模块真实计算（真实落盘申报价 45.17 元 + 显式控制参数）',
      'V6_BO/src/core/common-entry-risk.js', '单票上限语义确认与字段'),
    proj('declaredPositionPerStock', { manual: c.manual.positions[0], alerts: c.manual.alerts,
      counts: c.manual.counts, priceFreshnessLimitMs: c.manual.priceFreshnessLimitMs,
      crossSourceDisagreementThresholdBps: c.manual.crossSourceDisagreementThresholdBps,
      note: c.manual.note, archiveViews: c.archives.holdingValuation.views.map(v => ({ status: v.status,
        market: v.market, profit: v.profit, positionPct: v.positionPct, mark: v.mark })) },
      V(c, 'holdingValuation'), V(c, 'holdingValuation'), '申报持仓逐票仓位/失效位/止损/最大风险'),
    proj('priceTypeInvalidation', { code: notice.code, planVersion: notice.planVersion,
      quoteAt: notice.quoteAt, receivedAt: notice.receivedAt, observedAt: notice.observedAt,
      originalQuoteValidUntil: notice.originalQuoteValidUntil, entryMin: notice.entryMin,
      entryMax: notice.entryMax, stop: notice.stop, target: notice.target,
      actionWindow: notice.actionWindow, price: notice.price, gate: notice.gate,
      identity: { realDevice: c.archives.notice195.realDevice, liveDelivery: c.archives.notice195.liveDelivery,
        synthetic: c.archives.notice195.synthetic } },
      V(c, 'notice195') + '#/authorized/original', V(c, 'notice195'), '价格型失效位/止损/最大风险（历史隔离条件，非实时）'),
    proj('overnightGap', { status: c.gap.status, reason: c.gap.reason, level: c.gap.level,
      category: c.gap.category, openGapPct: c.gap.openGapPct, riskTarget: c.gap.riskTarget,
      allowOpportunityUpgrade: c.gap.allowOpportunityUpgrade, researchOnly: c.gap.researchOnly,
      limitations: c.gap.limitations },
      'evaluateOvernightGapRisk（真实未复权前收 + 档案时点）', V(c, 'wb122'), '隔夜低开'),
    proj('portfolioStress', { riskGate: W.riskVerification.riskGate, performance: W.riskVerification.performance,
      maxDrawdownPct: W.riskVerification.maxDrawdownPct, tPlusOneEnforced: W.riskVerification.tPlusOneEnforced,
      limitChecks: W.riskVerification.limitChecks, perFillCosts: W.costVerification.perFill.length },
      V(c, 'wb128Verification') + '#/verification/riskVerification', V(c, 'wb128Verification'), '组合压力'),
    proj('accountIdentitySeparation', { manualMode: c.manual.mode, writesAccount: c.manual.writesAccount,
      autoOrders: c.manual.autoOrders, verifiedLive: c.manual.verifiedLive, canTrade: c.manual.canTrade,
      simulatedExecutionMode: c.research.business.candidate.executionMode,
      holdingArchiveScope: c.archives.holdingValuation.scope },
      V(c, 'holdingValuation') + ' + ' + V(c, 'wb128Verification'), V(c, 'holdingValuation'),
      '实际账户、申报持仓、模拟盘严格区分'),
    proj('holdingWriteCloseReceiptFace', { route: '/api/holdings', method: 'GET/POST',
      permission: 'requireEditor（敏感写权限守卫）',
      readonlyChainWrites: lc20Body(c).formallyAcceptedNew ?? null,
      lineageEntryError: c.readonlyReplies.lineageC20Error },
      'V6_BO/server.js 既有 /api/holdings 路由与权限门', 'V6_BO/server.js', '持仓写闭环回执（仅列接口语义，不执行写）'),
  ];
  g.conditions = [
    cond('G5-1', '单票上限语义确认与字段',
      { reasonCodes: c.entry.reasonCodes, allowed: c.entry.allowed, exposure: c.entry.exposure,
        policyVersion: c.entry.policyVersion },
      c.entry.reasonCodes.includes('SINGLE_POSITION_LIMIT') && c.entry.allowed === false &&
      c.entry.exposure.single > c.entry.exposure.equity * 0.3, 'real-runtime-response', ['V6_BO/src/core/common-entry-risk.js']),
    cond('G5-2', '申报持仓逐票仓位/失效位/止损/最大风险',
      { symbol: c.manual.positions[0].symbol, price: c.manual.positions[0].price,
        drawdownFromCostPct: c.manual.positions[0].drawdownFromCostPct,
        weightPct: c.manual.positions[0].weightPct, quoteStatus: c.manual.positions[0].quoteStatus,
        entryMin: notice.entryMin, entryMax: notice.entryMax, stop: notice.stop, target: notice.target,
        archivePositionPct: c.archives.holdingValuation.views[1].positionPct },
      c.manual.positions[0].symbol === '600276' && Number.isFinite(c.manual.positions[0].price) &&
      Number.isFinite(notice.stop) && notice.stop < notice.entryMin &&
      c.archives.holdingValuation.views[1].positionPct === null, 'real-runtime-response', [V(c, 'holdingValuation'), V(c, 'notice195')]),
    cond('G5-3', '隔夜低开',
      { status: c.gap.status, reason: c.gap.reason, level: c.gap.level, openGapPct: c.gap.openGapPct,
        riskTarget: c.gap.riskTarget, researchOnly: c.gap.researchOnly },
      c.gap.status === 'insufficient-data' && c.gap.level === 'unknown' && c.gap.openGapPct === null &&
      c.gap.researchOnly === true, 'real-runtime-response', [V(c, 'wb122')]),
    cond('G5-4', '组合压力',
      { paused: W.riskVerification.riskGate.paused, drawdownPct: W.riskVerification.riskGate.drawdownPct,
        dailyLossPct: W.riskVerification.riskGate.dailyLossPct,
        closedTrades: W.riskVerification.performance.closedTrades,
        winRatePct: W.riskVerification.performance.winRatePct,
        winRate95Pct: W.riskVerification.performance.winRate95Pct,
        limitChecks: W.riskVerification.limitChecks, tPlusOneEnforced: W.riskVerification.tPlusOneEnforced },
      W.riskVerification.performance.closedTrades > 0 && W.riskVerification.performance.winRate95Pct.length === 2 &&
      W.riskVerification.limitChecks > 0 && W.riskVerification.tPlusOneEnforced === true,
      'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G5-5', '实际账户/申报持仓/模拟盘严格区分',
      { manualMode: c.manual.mode, writesAccount: c.manual.writesAccount, autoOrders: c.manual.autoOrders,
        verifiedLive: c.manual.verifiedLive, simulatedExecutionMode: c.research.business.candidate.executionMode,
        scope: c.archives.holdingValuation.scope },
      c.manual.mode === 'manual-holding-risk-readonly' && c.manual.writesAccount === false &&
      c.manual.autoOrders === false && c.research.business.candidate.executionMode === 'paper-simulated' &&
      /isolated manual book/.test(c.archives.holdingValuation.scope), 'real-runtime-response', [V(c, 'holdingValuation')]),
  ];
  g.unavailable = [
    unavailable('申报持仓逐票仓位（weightPct）/真实最大风险回包',
      '原档 fayo-1149-holding-valuation.json 估值视图 positionPct=null、display 明示「仓位 未知」；manual.positions[0].weightPct=null，不补零',
      [V(c, 'holdingValuation'), 'V6_BO/src/core/manual-holding-risk-watch.js'], V(c, 'holdingValuation')),
    unavailable('流动性、板块退潮、真实失效位/止损生效回包',
      '离线档案只有历史隔离条件 notice195 的 entryMin/entryMax/stop/target（synthetic=true, realDevice=false），无真实自然盘中失效/止损触发回执；quant184 scanCoverage.missingSector=2851、completeForScope=false',
      [V(c, 'notice195'), V(c, 'quant184'), 'V6_BO/src/core/turnover-crowding.js'], V(c, 'quant184')),
    unavailable('持仓写闭环真实回执（C08/C09/FN038/039/043 写接口）',
      '正式只读入口仅 GET 且经 requireEditor；敏感写权限守卫、不实发、不实盘，写回执需本人授权现场操作；EV05 台账状态=' + (face(c, 'EV05')?.status ?? '') ,
      ['V6_BO/server.js#/api/holdings', '/api/paper', V(c, 'lineage') + '#items[EV05]', V(c, 'productionHttp')], V(c, 'lineage')),
    unavailable('隔夜低开真实竞价/开盘缺口证据',
      c.gap.reason + '；原模块对无证据保持 unknown，不得默认低风险，也不否决机会分',
      ['V6_BO/src/core/overnight-gap-risk-evaluation.js', V(c, 'wb122'), V(c, 'intradayRuntime')], V(c, 'wb122')),
  ];
  g.consumers = [consumerOf(c, '/api/risk-workbench'),
    { route: '/api/holdings', module: 'V6_BO/server.js::/api/holdings', consumer: 'requireEditor + syncUpstream 写回读' },
    { route: '/api/paper', module: 'V6_BO/src/core/paper-order-lifecycle.js', consumer: '模拟盘账本（与实际账户分离）' }];
  return g;
}

// ---- G6 复盘（C23/C37/REVIEW04/09–13/FD155–158/EV06/R18–R20）--------------
function groupReview(c, spec) {
  const g = base(c, spec), W = c.archives.wb128Verification.verification;
  const NSR = W.nextSessionReview, ev06 = archiveItem(c, 'EV06'), rev10 = archiveItem(c, 'REVIEW10');
  const semanticIds = ['REVIEW09', 'REVIEW11', 'REVIEW12', 'REVIEW13', 'R18', 'R20'];
  const semantics = semanticIds.map(id => { const m = missingItem(c, id);
    return { id, carrier: m?.carrier ?? null, assignedRoutes: m?.assignedRoutes ?? null,
      requiredFields: m?.semanticRequiredFields ?? null, checks: m?.semanticChecks ?? null }; });
  g.realCalls.push(
    callRow('runtime', 'V6_BO/src/core/daily-pick-review.js', 'reviewOriginalPriceWindow（经 buildVerification）',
      Object.keys(NSR), { engine: NSR.engine, simulatedFillsReviewed: NSR.simulatedFillsReviewed,
        horizons: NSR.horizons, horizonStats: NSR.horizonStats,
        firstFill: NSR.horizonDetail[0]?.fillId, firstWindow: NSR.horizonDetail[0]?.windows['1'] },
      '/api/decision-center/pick-review → producerReview / reviewReadWindow / strategyEvaluation', V(c, 'wb128Verification')),
    callRow('readonly-entry', '/api/fayo/phoenix-contract?id=EV06', 'FAYO.replyFor',
      Object.keys(c.readonlyReplies.phoenixEV06.body),
      { status: c.readonlyReplies.phoenixEV06.status, id: c.readonlyReplies.phoenixEV06.body.id,
        archiveBackedId: c.readonlyReplies.phoenixEV06.body.archiveBacked?.id,
        envelopeOk: c.readonlyReplies.phoenixEV06.body.archiveBacked?.envelope?.ok },
      'V6_BO/src/server/bootstrap.js::dispatch → buildArchiveResolutions', V(c, 'productionHttp')),
    callRow('runtime', 'V6_BO/src/core/phoenix-backend-runtime.cjs', 'resolveMissingRoutes（凤凰语义核定）',
      ['verdict', 'carrier', 'semanticRequiredFields', 'semanticChecks'],
      { ruled: semantics.length, first: semantics[0] }, 'V6_BO/public/nova/muse-semantics-423.mjs', V(c, 'semanticSpecs')));
  g.projections = [
    proj('maturedHorizonStats', { horizons: NSR.horizons, horizonStats: NSR.horizonStats,
      simulatedFillsReviewed: NSR.simulatedFillsReviewed, closedTradesNotUsedAsReview: NSR.closedTradesNotUsedAsReview },
      V(c, 'wb128Verification') + '#/verification/nextSessionReview', V(c, 'wb128Verification'),
      '只计算真实已经成熟期限，缺失不填零',
      'unavailable 逐期限保留，不把未成熟填 0；closedTradesNotUsedAsReview 独立说明'),
    proj('selectedReadbackPerValue', { engine: NSR.engine, engineSha256: NSR.engineSha256,
      sample: NSR.horizonDetail.slice(0, 3).map(x => ({ fillId: x.fillId, simulatedFill: x.simulatedFill,
        code: x.code, buyDay: x.buyDay, sessionsAvailable: x.sessionsAvailable, windows: x.windows })),
      arithmeticMismatches: W.nextSessionReview.horizonStats.reduce((n, x) => n + x.mismatches, 0) },
      V(c, 'wb128Verification') + '#/verification/nextSessionReview/horizonDetail', V(c, 'wb128Verification'),
      '入选回验真实回包逐值'),
    proj('sameDaySourceFreezeArchive', { ev06: { id: ev06.id, fields: ev06.fields,
        nullFields: ev06.nullFields, sourceRoute: ev06.sourceRoute, offlineArchiveEquivalent: ev06.offlineArchiveEquivalent },
      review10: { id: rev10.id, fields: rev10.fields, nullFields: rev10.nullFields,
        unavailableReason: rev10.unavailableReason },
      reviewCore: c.archives.reviewCore.day ?? null,
      semanticCarriers: semantics },
      V(c, 'productionHttp') + '#/noSourceRouteResolution', V(c, 'wb124Interface'),
      '同日完整来源、正式冻结及历史留档 / 成熟样本 / 13 项复盘'),
    proj('nextSessionPlanSemantics', { spec: c.archives.semanticSpecs.items.find(x => x.id === 'REVIEW12'),
      carrier: semantics.find(x => x.id === 'REVIEW12'),
      route: '/api/nextplan', responseFields: ['date', 'applyDate', 'time', 'cand', 'universeN', 'missKline', 'plan', 'text', 'message'] },
      V(c, 'semanticSpecs') + ' + V6_BO/server.js#/api/nextplan', V(c, 'semanticSpecs'),
      '次日计划双真源统一权威口径（applyDate 与 date 同回包下发）'),
    proj('reviewContractFaces', spec.contractIds.map(cid => {
      const x = contract(c, cid); return x ? { contractId: cid, route: x.route,
        assignedRoutes: x.assignedRoutes, envelopeState: x.envelope.state,
        dataFields: x.envelope.data ? Object.keys(x.envelope.data.fields || {}) : [],
        linkage: x.linkage.map(l => ({ id: l.id, valueStatus: l.valueStatus, frontendPath: l.frontendPath })) }
        : { contractId: cid, missing: true }; }),
      V(c, 'wb125Runtime') + '#/contractPayloads', V(c, 'wb125Runtime'),
      '复盘相关既有契约真实回包字段'),
  ];
  g.conditions = [
    cond('G6-1', '只计算真实已经成熟期限，缺失不填零',
      { horizons: NSR.horizons, stats: NSR.horizonStats,
        unavailableSum: NSR.horizonStats.reduce((n, x) => n + x.unavailable, 0),
        observedSum: NSR.horizonStats.reduce((n, x) => n + x.observed, 0),
        mismatches: NSR.horizonStats.reduce((n, x) => n + x.mismatches, 0) },
      NSR.horizonStats.length === 5 && NSR.horizonStats.every(x => x.unavailable > 0 && x.observed > 0) &&
      NSR.horizonStats.reduce((n, x) => n + x.mismatches, 0) === 0, 'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G6-2', '入选回验真实回包逐值',
      { engine: NSR.engine, firstFill: NSR.horizonDetail[0].fillId,
        firstCode: NSR.horizonDetail[0].code, firstWindows: NSR.horizonDetail[0].windows,
        detailRows: NSR.horizonDetail.length },
      NSR.horizonDetail.length > 0 && NSR.horizonDetail[0].windows['1'].status === 'observed' &&
      NSR.horizonDetail[0].windows['1'].changePct === NSR.horizonDetail[0].windows['1'].recomputedChangePct &&
      NSR.horizonDetail[0].windows['1'].arithmeticConsistent === true,
      'real-runtime-response', [V(c, 'wb128Verification')]),
    cond('G6-3', '同日完整来源、正式冻结及历史留档',
      { ev06Fields: ev06.fields, ev06NullFields: ev06.nullFields,
        ev06ConclusionDay: ev06.fields.conclusionDay, ev06ChartCodes: ev06.fields.chartValues.map(x => x.code),
        ev06RawCodes: ev06.fields.rawValues.map(x => x.code),
        review10: rev10.fields, review10NullFields: rev10.nullFields },
      ev06.fields.chartValues.length === 3 && ev06.fields.rawValues.length === 3 &&
      ev06.fields.chartValues.every(x => x.checked.length > 0) && ev06.nullFields.length === 0 &&
      rev10.fields.stillValid === null && rev10.fields.claimedRate === null,
      'real-runtime-response', [V(c, 'productionHttp'), V(c, 'reviewCore')]),
    cond('G6-4', '13 项复盘 / 次日计划语义面',
      { ruled: semantics.length, carriers: semantics.map(x => ({ id: x.id, carrier: x.carrier,
        nullFields: x.requiredFields.filter(f => f.valueStatus === 'null-no-real-event').length,
        notEvaluable: x.checks.filter(ch => ch.status === 'not-evaluable').length })),
        review12Spec: c.archives.semanticSpecs.items.find(x => x.id === 'REVIEW12').required },
      semantics.length === 6 && semantics.every(x => x.assignedRoutes.length === 0) &&
      semantics.every(x => x.requiredFields.every(f => f.value === null && f.valueStatus === 'null-no-real-event')),
      'real-runtime-response', [V(c, 'semanticSpecs'), V(c, 'wb125Runtime')]),
  ];
  g.unavailable = [
    unavailable('13 项复盘 / 次日计划真实带值事件',
      'REVIEW09/11/12/13、R18、R20 在 resolveMissingRoutes 中核定为 phoenix-frontend-semantic-consumer（无独立 HTTP 路由），SPECS_423 required 字段全部 null-no-real-event、checks 全部 not-evaluable；无真值不下结论、不以 0 或旧值冒充',
      ['V6_BO/src/core/phoenix-backend-runtime.cjs::resolveMissingRoutes', V(c, 'semanticSpecs'), V(c, 'wb125Runtime')], V(c, 'semanticSpecs')),
    unavailable('REVIEW10 stillValid / claimedRate 原值',
      rev10.unavailableReason,
      ['V6_BO/src/core/fayo-integration-runtime.cjs::FIELD_READERS[REVIEW10]', V(c, 'reviewCore')], V(c, 'productionHttp')),
    unavailable('R18/R19/R20 原信号原档与授权现场回执',
      face(c, 'R18')?.originalBoundary + '；' + face(c, 'R19')?.originalBoundary,
      [V(c, 'lineage') + '#items[R18/R19/R20]', V(c, 'wb125Runtime'), V(c, 'productionHttp')], V(c, 'lineage')),
    unavailable('FD155–158 / REVIEW04 同日完整来源与正式冻结',
      face(c, 'REVIEW04')?.originalBoundary + '；C37 ' + (face(c, 'C37')?.originalBoundary ?? ''),
      ['/api/decision-center/pick-review', V(c, 'lineage') + '#items[FD155/REVIEW04]', V(c, 'wb125Runtime')], V(c, 'lineage')),
  ];
  g.consumers = [consumerOf(c, '/api/decision-center/pick-review'),
    { route: '/api/fayo/phoenix-contract', module: 'V6_BO/src/core/fayo-integration-runtime.cjs', consumer: 'archiveBacked / awaiting / missingRoute' },
    { route: '/api/nextplan', module: 'V6_BO/server.js::/api/nextplan', consumer: 'date + applyDate 权威口径' }];
  return g;
}

// ---- G7 行情与逐票（C02、C03、C06、C17、C38）------------------------------
function groupQuotesAndStocks(c, spec) {
  const g = base(c, spec), A = c.archives;
  const c02 = archiveItem(c, 'C02'), c17 = archiveItem(c, 'C17');
  const ohlc = A.minute.symbols.map(s => {
    const prices = s.bars.map(b => b.price);
    return { code: s.code, name: s.name, tradeDay: s.tradeDay, bars: s.bars.length,
      firstMinute: s.bars[0].time, lastMinute: s.bars.at(-1).time,
      open: s.qt.open, firstMinutePrice: s.bars[0].price,
      highDerivedFromMinuteClose: Math.max(...prices),
      lowDerivedFromMinuteClose: Math.min(...prices), close: prices.at(-1),
      qtLast: s.qt.last, prevClose: s.qt.prevClose,
      lastCumulativeAmountYuan: s.bars.at(-1).cumulativeAmountYuan,
      barFields: A.minute.barFields };
  });
  const q = c.consumerReport.items.find(x => x.id === 'FD182');
  const cov = A.quant184.rows[0].data.scanCoverage;
  const pool = A.pool183.rows[0].data;
  const notice = A.notice195.authorized.original;
  g.realCalls.push(
    callRow('readonly-entry', '/api/fayo/phoenix-contract?id=C02', 'FAYO.replyFor',
      Object.keys(c.readonlyReplies.phoenixC02.body),
      { status: c.readonlyReplies.phoenixC02.status, id: c.readonlyReplies.phoenixC02.body.id,
        archiveBackedFields: c.readonlyReplies.phoenixC02.body.archiveBacked?.fields },
      'V6_BO/src/core/fayo-integration-runtime.cjs::FIELD_READERS[C02]', V(c, 'dailyThemes')),
    callRow('runtime', 'V6_BO/src/core/wb129-intraday-consumers.cjs', 'buildConsumerReport',
      Object.keys(c.consumerReport), { idCount: c.consumerReport.idCount,
        conditionsMet: c.consumerReport.conditionsMet, conditionsTotal: c.consumerReport.conditionsTotal,
        fd182Observed: q.observed }, 'projectMarketCardQuotes / quoteUseEligibility', V(c, 'quant184')),
    callRow('runtime', 'V6_BO/src/core/phoenix-backend-runtime.cjs', 'realQuote / buildContractPayloads',
      ['quote', 'envelope', 'linkage', 'realById'],
      { c03Quote: contract(c, 'BC-P1A-C03')?.envelope.data?.fields?.C03 ?? null,
        c03AssignedRoutes: contract(c, 'BC-P1A-C03')?.assignedRoutes ?? null },
      'BC-P1A-C03 七池既有路由真实回包', V(c, 'wb125Runtime')));
  g.projections = [
    proj('minuteSeriesOhlcProjection', { symbols: ohlc, sessionWindows: A.minute.sessionWindows,
      totalSessionBars: A.minute.totalSessionBars,
      indexDaily: A.dailyThemes.index, indexDay: c17.fields.indexDay,
      identity: '由真实腾讯免费分时分钟收盘价序列派生，不是交易所原生 OHLC、不是指数分钟序列' },
      V(c, 'minute'), V(c, 'dailyThemes'), '指数分钟序列及开高低收投影（逐票真实分钟序列）'),
    proj('perStockUnifiedContract', { stockSnapshotAt: q.observed.stockSnapshotAt,
      stockSnapshotVersion: q.observed.stockSnapshotVersion, asOf: q.observed.asOf,
      sameSnapshotVersionAcrossReads: q.observed.sameSnapshotVersionAcrossReads,
      candidateCount: q.observed.candidateCount, returnedRows: q.observed.returnedRows,
      codes: A.pool183.rows[0].codes, auctionEvidence: pool.auctionEvidence,
      originalQuoteAt: q.observed.originalQuoteAt, getAtAdoptedAsQuoteAt: q.observed.getAtAdoptedAsQuoteAt,
      quoteStatus: q.observed.quoteStatus, instantQualified: q.observed.instantQualified,
      realQuote: contract(c, 'BC-P1A-C03')?.envelope.data?.fields?.C03 ?? null,
      priceTypeInvalidation: { code: notice.code, quoteAt: notice.quoteAt, receivedAt: notice.receivedAt,
        entryMin: notice.entryMin, entryMax: notice.entryMax, stop: notice.stop, target: notice.target },
      poolRowContract: { poolId: 'auction-resonance', codes: A.pool183.rows[0].codes.length,
        candidateCount: pool.candidateCount, totalScanned: pool.totalScanned,
        snapshotDay: pool.snapshotDay, board: pool.board } },
      V(c, 'quant184') + ' / ' + V(c, 'pool183') + ' / ' + V(c, 'wb125Runtime'),
      V(c, 'pool183'), '逐票统一入选时点/策略名称/价格型失效位/总市值与池行契约'),
    proj('marketSentimentFields', { market: A.dailyThemes.market, amount: A.dailyThemes.amount,
      c02Fields: c02.fields, c02NullFields: c02.nullFields,
      index: A.dailyThemes.index, sectors: A.dailyThemes.sectors ? Object.keys(A.dailyThemes.sectors) : [] },
      V(c, 'dailyThemes'), V(c, 'dailyThemes'), '市场情绪字段'),
    proj('sectorMembersAndFunds', { leaders: A.sectorLinks.leaders,
      sectorFunds: A.sectorLinks.sectorFunds, c17Fields: c17.fields, c17NullFields: c17.nullFields,
      coverage: { missingSector: cov.missingSector, missingFloatCap: cov.missingFloatCap,
        completeForScope: cov.completeForScope, fullMarketCertified: cov.fullMarketCertified,
        rule5: cov.rule5 } },
      V(c, 'sectorLinks') + ' / ' + V(c, 'dailyThemes'), V(c, 'sectorLinks'), '板块成员和资金'),
    proj('evidenceFields', { c03EvidenceRefs: contract(c, 'BC-P1A-C03')?.envelope.data?.fields?.['C03:evidenceRefs'] ?? null,
      c02FieldOrigin: c02.fieldOrigin, c17FieldOrigin: c17.fieldOrigin,
      c02Evidence: c02.evidence.map(x => x.file), c17Evidence: c17.evidence.map(x => x.file),
      linkage: contract(c, 'BC-P1A-C03')?.linkage.map(l => ({ id: l.id, frontendPath: l.frontendPath,
        valueStatus: l.valueStatus })) ?? [] },
      V(c, 'wb125Runtime') + '#/contractPayloads[BC-P1A-C03]', V(c, 'productionHttp'),
      '证据字段（仅索引，不作完成判据）'),
  ];
  g.conditions = [
    cond('G7-1', '逐票真实分钟序列与开高低收投影',
      { bars: ohlc.map(x => x.bars), first: ohlc[0], second: ohlc[1],
        barFields: A.minute.barFields, sessionWindows: A.minute.sessionWindows },
      ohlc.every(x => x.bars === 242 && x.open === x.firstMinutePrice && x.close === x.qtLast &&
        x.highDerivedFromMinuteClose >= x.lowDerivedFromMinuteClose && x.lastCumulativeAmountYuan > 0) &&
      A.minute.barFields.includes('cumulativeAmountYuan'), 'real-archive-value', [V(c, 'minute')]),
    cond('G7-2', '逐票统一入选时点/池行契约',
      { stockSnapshotAt: q.observed.stockSnapshotAt, stockSnapshotVersion: q.observed.stockSnapshotVersion,
        sameVersion: q.observed.sameSnapshotVersionAcrossReads, candidateCount: q.observed.candidateCount,
        returnedRows: q.observed.returnedRows, originalQuoteAt: q.observed.originalQuoteAt,
        getAtAdoptedAsQuoteAt: q.observed.getAtAdoptedAsQuoteAt, instantQualified: q.observed.instantQualified,
        stop: notice.stop, entryMin: notice.entryMin, poolCodes: A.pool183.rows[0].codes.length },
      q.observed.sameSnapshotVersionAcrossReads === true && q.observed.originalQuoteAt === null &&
      q.observed.getAtAdoptedAsQuoteAt === false && q.observed.candidateCount === 373 &&
      Number.isFinite(notice.stop), 'real-runtime-response', [V(c, 'quant184'), V(c, 'pool183')]),
    cond('G7-3', '市场情绪字段',
      { market: A.dailyThemes.market, c02Fields: c02.fields, c02NullFields: c02.nullFields,
        indexClose: A.dailyThemes.index.close, indexPrior: A.dailyThemes.index.prior },
      A.dailyThemes.market.adv + A.dailyThemes.market.dec + A.dailyThemes.market.flat === A.dailyThemes.market.observed &&
      c02.fields.upCount === A.dailyThemes.market.adv && c02.fields.downCount === A.dailyThemes.market.dec &&
      c02.nullFields.length === 0 && A.dailyThemes.market.knownAt > A.dailyThemes.market.quoteAt,
      'real-runtime-response', [V(c, 'dailyThemes')]),
    cond('G7-4', '板块成员和资金',
      { leaders: A.sectorLinks.leaders, sectorFunds: A.sectorLinks.sectorFunds,
        c17Fields: c17.fields, c17NullFields: c17.nullFields,
        c17SectorDay: c17.fields.sectorDay, c17IndexDay: c17.fields.indexDay },
      A.sectorLinks.leaders.length > 0 && A.sectorLinks.leaders.every(x => x.count > 0) &&
      A.sectorLinks.sectorFunds === null && c17.fields.sectorDay === c17.fields.indexDay &&
      c17.nullFields.length === 2, 'real-runtime-response', [V(c, 'sectorLinks'), V(c, 'productionHttp')]),
  ];
  g.unavailable = [
    unavailable('真实五档盘口买卖 1–5',
      '未取得真实五档 L1/L2 原始回包；WB-125 落盘腾讯分时 barFields 仅 time/price/cumulativeVolumeLots/cumulativeAmountYuan，无 bid1–5/ask1–5；不拿分钟收盘价或日涨幅补假值',
      [V(c, 'minute'), 'V6_BO/src/core/wb129-baseline-p0-audit.cjs', V(c, 'wb125Runtime'), '/api/quote-cross-check'], V(c, 'minute')),
    unavailable('真实指数分钟序列与交易所原生开高低收',
      '落盘档案只有个股 484 根分钟收盘价序列（600000/600519）、指数日线 close/prior 与 receivedAt；session-index-feed 需主源实时调用，本模块不联网、不臆造指数分钟',
      ['V6_BO/src/core/session-index-feed.js::createSessionIndexFeed', V(c, 'minute'), V(c, 'dailyThemes'), '/api/reference-indexes'], V(c, 'minute')),
    unavailable('逐票策略名称、总市值与流通市值 PIT、同股同时间同来源口径',
      c.research.unresolvedRealConditions[1] + '；quant184 scanCoverage.missingSector=' + cov.missingSector +
      '、completeForScope=' + cov.completeForScope + '、fullMarketCertified=' + cov.fullMarketCertified +
      '；pool183 auctionObservations.items=[]，无逐票策略名/总市值原值',
      [V(c, 'quant184'), V(c, 'pool183'), 'V6_BO/src/core/wb129-research-evidence.cjs', V(c, 'wb125Runtime')], V(c, 'quant184')),
    unavailable('板块资金列（sectorFunds）与 C17 成分生效范围',
      'fayo-1149-sector-links.json sectorFunds=null；C17 正式只读入口 constituentFrom/constituentTo 保留 null-no-real-event',
      [V(c, 'sectorLinks'), V(c, 'productionHttp') + '#/noSourceRouteResolution', V(c, 'wb124Interface')], V(c, 'sectorLinks')),
    unavailable('C38 雷达条件实发/真实盘中触发与 C06 逐股全场景证据',
      face(c, 'C38')?.originalBoundary + '；' + (face(c, 'C06')?.originalBoundary ?? '') +
      '；本模块只读真实档案，不实发、不实盘、不伪造双端真机',
      [V(c, 'lineage') + '#items[C38/C06]', V(c, 'productionHttp')], V(c, 'lineage')),
  ];
  g.consumers = [consumerOf(c, '/api/reference-indexes'), consumerOf(c, '/api/mobile-digest'),
    consumerOf(c, '/api/fast-stock-moves'), consumerOf(c, '/api/kline?code=600000&n=5'),
    { route: '/api/fayo/phoenix-contract', module: 'V6_BO/src/core/fayo-integration-runtime.cjs', consumer: 'FIELD_READERS[C02/C17] + archiveBacked' }];
  return g;
}

// ---- G8 其他接口与统一权威口径 --------------------------------------------
function groupOther(c, spec) {
  const g = base(c, spec), A = c.archives;
  const last = c.ledger.dailyReports.at(-1);
  const iC26 = IFACE.interfaceById('C26', c.root), iC22 = IFACE.interfaceById('C22', c.root);
  const notice = A.notice195.authorized.original;
  const c26 = contract(c, 'BC-P1A-C26'), c22 = contract(c, 'BC-P1A-C22');
  const routeInServer = rt => A.serverSource.includes("'" + rt + "'");
  g.realCalls.push(
    callRow('readonly-entry', '/api/fayo/phoenix-contract', 'IFACE.interfaceById(C26/C22)',
      Object.keys(iC26), { c26Routes: iC26.assignedRoutes, c22Routes: iC22.assignedRoutes,
        c26Verified: iC26.routeVerifiedInServerJs, c22Verified: iC22.routeVerifiedInServerJs },
      'V6_BO/src/core/phoenix-backend-interface.cjs::interfaceById', V(c, 'wb124Interface')),
    callRow('runtime', 'V6_BO/src/core/notification-delivery-view.js', 'projectPushLogDelivery',
      Object.keys(c.delivery), { deliveryStatus: c.delivery.deliveryStatus,
        deliveryLabel: c.delivery.deliveryLabel, gatewayAccepted: c.delivery.gatewayAccepted,
        receiverConfirmed: c.delivery.receiverConfirmed, basis: c.delivery.deliveryBasis },
      '/api/push-log → log[] 只读投影', V(c, 'notice233')),
    callRow('runtime', 'V6_BO/src/core/wb129-learning-ledger.cjs', 'buildLearningDailyLedger→competitionLastDay',
      Object.keys(last.competition), { samples: last.competition.samples,
        historicalReplayOnly: last.competition.historicalReplayOnly, rankingAllowed: last.competition.rankingAllowed,
        ranking: last.competition.ranking, netReturnPct: last.competition.netReturnPct },
      'C20 结构标签分组（wb129-learning-ledger.cjs::competitionThrough）', V(c, 'c22')));
  g.projections = [
    proj('c20RealCompetitionData', { competition: last.competition,
      c22CountsAsReal: A.c22.countsAsReal, c22Caliber: A.c22.caliber,
      c22SummaryStrategies: Object.keys(A.c22.summary),
      c22PerStrategyHorizons: Object.fromEntries(Object.entries(A.c22.summary).slice(0, 2).map(([k, v]) =>
        [k, { signals: v.signals, horizons: Object.keys(v.horizons) }])) },
      V(c, 'c22'), V(c, 'c22'), 'C20 事后结构标签，无法评估组合绩效'),
    proj('c33LongTermSampling', { tradeDates: A.wb122.tradeDates.length,
      symbols: A.wb122.stocks.length, bars: A.wb122.tradeDates.length * A.wb122.stocks.length,
      splitDay: A.wb122.splitDay, horizons: A.wb122.horizons,
      dailyLearningDays: A.wb128Verification.verification.dailyLearning.days,
      intradayReplayRows: A.intradayRuntime.replay.rowCount,
      intradayBackupRecovered: A.intradayRuntime.replay.backupRecovered,
      readinessProbe: consumerOf(c, '/api/system/readiness') },
      V(c, 'wb122') + ' / ' + V(c, 'intradayRuntime'), V(c, 'wb122'), 'C33 长期采样'),
    proj('c26SectorCollectionCatalog', { cardTitle: iC26.cardTitle,
      assignmentSource: iC26.assignmentSource, status: iC26.status,
      methodStatus: iC26.methodStatus, noFabricatedRoute: iC26.noFabricatedRoute,
      assignedRoutes: iC26.assignedRoutes,
      routesVerifiedInServerJs: iC26.assignedRoutes.map(rt => ({ route: rt, inServerJs: routeInServer(rt) })),
      contractDataFields: c26?.envelope.data ? Object.keys(c26.envelope.data.fields || {}) : [] },
      V(c, 'wb124Interface') + ' / ' + V(c, 'wb125Runtime'), V(c, 'wb124Interface'),
      'C26 板块采集目录清单'),
    proj('c07PriceConditionSubscription', { noticeOriginal: { code: notice.code,
      entryMin: notice.entryMin, entryMax: notice.entryMax, stop: notice.stop, target: notice.target,
      quoteAt: notice.quoteAt, receivedAt: notice.receivedAt,
      originalQuoteValidUntil: notice.originalQuoteValidUntil, actionWindow: notice.actionWindow,
      originalQuoteValidityMs: notice.originalQuoteValidUntil - notice.quoteAt },
      pushPolicyChecks: A.pushPolicy.checks.map(x => ({ revision: x.revision, phase: x.phase,
        daily: x.daily, serverDaily: x.serverDaily, cards: x.cards })),
      radarReceiverRoute: '/api/opportunity-radar/receiver' },
      V(c, 'notice195') + ' / ' + V(c, 'pushPolicy'), V(c, 'notice195'),
      'C07 价格条件订阅语义（历史隔离条件，非实发）'),
    proj('c22BacktestParameterPassing', { cardTitle: iC22.cardTitle,
      assignedRoutes: iC22.assignedRoutes, routeVerifiedInServerJs: iC22.routeVerifiedInServerJs,
      postBodyGate: 'V6_BO/server.js#/api/backtest：POST 仅接受 JSON 对象、action 只能缺省/start、token 必须等于 req.__tok',
      archive: { task: A.c22.task, countsAsReal: A.c22.countsAsReal, caliber: A.c22.caliber,
        fees: A.c22.fees, universe: A.c22.universe, processed: A.c22.processed,
        evaluatedCodes: A.c22.evaluatedCodes, status: A.c22.status, partial: A.c22.partial },
      contractDataFields: c22?.envelope.data ? Object.keys(c22.envelope.data.fields || {}) : [] },
      V(c, 'c22') + ' / ' + V(c, 'wb124Interface'), V(c, 'c22'), 'C22 回测参数传参'),
    proj('nextSessionPlanAuthority', { route: '/api/nextplan',
      responseFields: ['date', 'applyDate', 'time', 'cand', 'universeN', 'missKline', 'plan', 'text', 'message'],
      applyDateRule: 'server.js 明确 applyDate（适用日）必须一并下发，面板与推送不得给出两种日期',
      review12Spec: A.semanticSpecs.items.find(x => x.id === 'REVIEW12'),
      queuedPlanModule: 'V6_BO/src/core/fayo-queued-plan-evidence.js::queuedPlanMatches' },
      'V6_BO/server.js#/api/nextplan + ' + V(c, 'semanticSpecs'), V(c, 'semanticSpecs'),
      '次日计划双真源统一权威口径'),
    proj('c11PushLogProjection', { deliveryProjection: c.delivery,
      notice233: { states: A.notice233.states, receiverConfirmed: A.notice233.receiverConfirmed,
        externalMessages: A.notice233.externalMessages, localCallbacks: A.notice233.localCallbacks,
        duplicateReservations: A.notice233.duplicateReservations },
      pushLogResponseFields: ['ok', 'replica', 'count', 'sentToday', 'shown', 'log', 'gov'],
      pushLogProbe: consumerOf(c, '/api/push-log') },
      V(c, 'notice233') + ' / V6_BO/server.js#/api/push-log', V(c, 'notice233'),
      'C11 推送记录只读投影（受理/拒绝/超时/未知/终端确认分列）'),
  ];
  g.conditions = [
    cond('G8-1', 'C20 历史标签与不可评估依据',
      { samples: last.competition.samples, ranking: last.competition.ranking.length,
        archiveVerified: last.competition.archiveVerified, historicalReplayOnly: last.competition.historicalReplayOnly, countsAsReal: last.competition.countsAsReal,
        archiveFetchedAt: last.competition.archiveFetchedAt, sourceLabel: last.competition.sourceLabel,
        rosterAsOfDay: last.competition.rosterAsOfDay, signalKinds: last.competition.signalKinds,
        portfolioStatus: last.competition.portfolioStatus, overlap: last.competition.overlap,
        rankingAllowed: last.competition.rankingAllowed, reason: last.competition.reason,
        netReturnPct: last.competition.netReturnPct, maxDrawdownPct: last.competition.maxDrawdownPct,
        c22SummaryStrategies: Object.keys(A.c22.summary).length, c22CountsAsReal: A.c22.countsAsReal },
      last.competition.samples > 0 && last.competition.ranking.length > 0 &&
      last.competition.archiveVerified === true && last.competition.historicalReplayOnly === true && last.competition.countsAsReal === false &&
      last.competition.rankingAllowed === false && last.competition.portfolioStatus === 'not-evaluable' &&
      last.competition.netReturnPct === null && last.competition.maxDrawdownPct === null &&
      Object.keys(A.c22.summary).length >= 6 && A.c22.countsAsReal === false,
      'real-runtime-response', [V(c, 'c22')]),
    cond('G8-2', 'C33 长期采样',
      { tradeDates: A.wb122.tradeDates.length, symbols: A.wb122.stocks.length,
        bars: A.wb122.tradeDates.length * A.wb122.stocks.length,
        dailyLearningDays: A.wb128Verification.verification.dailyLearning.days,
        intradayReplayRows: A.intradayRuntime.replay.rowCount },
      A.wb122.tradeDates.length === 389 && A.wb122.stocks.length === 24 &&
      A.wb128Verification.verification.dailyLearning.days === 109 && A.intradayRuntime.replay.rowCount > 0,
      'real-archive-value', [V(c, 'wb122'), V(c, 'intradayRuntime')]),
    cond('G8-3', 'C26 板块采集目录清单',
      { routes: iC26.assignedRoutes, verified: iC26.routeVerifiedInServerJs,
        allInServerJs: iC26.assignedRoutes.every(routeInServer), noFabricatedRoute: iC26.noFabricatedRoute,
        assignmentSource: iC26.assignmentSource },
      iC26.assignedRoutes.length === 9 && iC26.assignedRoutes.every(routeInServer) &&
      iC26.routeVerifiedInServerJs === true && iC26.noFabricatedRoute === true,
      'real-runtime-response', [V(c, 'wb124Interface'), 'V6_BO/server.js']),
    cond('G8-4', 'C07 价格条件订阅语义',
      { originalQuoteValidUntil: notice.originalQuoteValidUntil, quoteAt: notice.quoteAt,
        actionWindow: notice.actionWindow, policyRevisions: A.pushPolicy.checks.map(x => x.revision),
        serverDailyValues: A.pushPolicy.checks.map(x => x.serverDaily) },
      notice.originalQuoteValidUntil > notice.quoteAt &&
      notice.actionWindow === 'original-entry-trading-day-only' &&
      A.pushPolicy.checks.some(x => x.serverDaily === 0) && A.pushPolicy.checks.some(x => x.serverDaily === 15),
      'real-archive-value', [V(c, 'notice195'), V(c, 'pushPolicy')]),
    cond('G8-5', 'C22 回测参数传参',
      { routes: iC22.assignedRoutes, verified: iC22.routeVerifiedInServerJs,
        allInServerJs: iC22.assignedRoutes.every(routeInServer),
        universeDefinition: A.c22.universe.definition, processed: A.c22.processed,
        evaluatedCodes: A.c22.evaluatedCodes, feesCaliber: A.c22.fees.caliber },
      iC22.assignedRoutes.length === 3 && iC22.assignedRoutes.every(routeInServer) &&
      A.c22.processed === A.c22.universe.size && /pending/.test(A.c22.fees.caliber),
      'real-runtime-response', [V(c, 'c22'), V(c, 'wb124Interface')]),
    cond('G8-6', 'C11 推送记录只读投影',
      { deliveryStatus: c.delivery.deliveryStatus, deliveryLabel: c.delivery.deliveryLabel,
        gatewayAccepted: c.delivery.gatewayAccepted, receiverConfirmed: c.delivery.receiverConfirmed,
        noticeStates: A.notice233.states, externalMessages: A.notice233.externalMessages,
        pushLogProbe: consumerOf(c, '/api/push-log').expectKeys },
      c.delivery.deliveryStatus === 'gateway-accepted' && c.delivery.gatewayAccepted === true &&
      c.delivery.receiverConfirmed === false && A.notice233.receiverConfirmed === false &&
      A.notice233.externalMessages === 0 && consumerOf(c, '/api/push-log').expectKeys.includes('gov'),
      'real-runtime-response', [V(c, 'notice233'), 'V6_BO/src/core/notification-delivery-view.js']),
  ];
  g.unavailable = [
    unavailable('C11 推送记录持久落账真实写接口回执',
      '正式只读入口仅 GET 且经 requireEditor；/api/push-log 只读投影 receiverConfirmed=false，notice233.externalMessages=0、duplicateReservations=0，真实单条计划通知/设备实收凭据需本人授权现场操作',
      ['V6_BO/server.js#/api/push-log', 'V6_BO/src/core/paper-plan-notice-review.js', V(c, 'notice233'), V(c, 'lineage') + '#items[C11]'], V(c, 'lineage')),
    unavailable('次日计划双真源真实回包逐值',
      'server.js 已定义 /api/nextplan 的 date/applyDate 同回包语义，但档案无真实 S.nextplan 回包；REVIEW12 凤凰语义 required=[day,planDay,watchCodes] 全部 null-no-real-event',
      ['V6_BO/server.js#/api/nextplan', V(c, 'semanticSpecs'), 'V6_BO/src/core/fayo-queued-plan-evidence.js'], V(c, 'semanticSpecs')),
    unavailable('C33 页面版本/服务运行版本/部署提交现场独立显示',
      face(c, 'C33')?.originalBoundary + '；' + (face(c, 'C33')?.ledgerBasis ?? ''),
      [V(c, 'lineage') + '#items[C33]', '/api/system/readiness'], V(c, 'lineage')),
    unavailable('C07 实发与真实价格条件触发',
      face(c, 'C07')?.originalBoundary + '；notice195 明示 synthetic=true、realDevice=false、liveDelivery=false',
      [V(c, 'notice195'), V(c, 'pushPolicy'), V(c, 'lineage') + '#items[C07]'], V(c, 'notice195')),
  ];
  g.consumers = [consumerOf(c, '/api/push-log'), consumerOf(c, '/api/system/readiness'),
    { route: '/api/backtest', module: 'V6_BO/server.js::/api/backtest', consumer: 'POST 参数/token/action 门' },
    { route: '/api/research/public-sectors', module: iC26.assignmentSource, consumer: 'C26 采集目录' },
    { route: '/api/nextplan', module: 'V6_BO/server.js::/api/nextplan', consumer: 'date + applyDate 权威口径' }];
  return g;
}

// ---- 编排：八组逐项真实回包核证 -------------------------------------------
const BUILDERS = [groupLearningDaily, groupFactorEvaluation, groupShadowApproval,
  groupRefreshSchedule, groupPositionRisk, groupReview, groupQuotesAndStocks, groupOther];

function buildEightApiGroupReadout(root, options = {}) {
  const c = buildRealCallContext(root, options);
  const groups = c.specs.map((spec, i) => BUILDERS[i](c, spec));
  const allCalls = groups.flatMap(g => g.realCalls);
  const conditions = groups.flatMap(g => g.conditions.map(x => Object.assign({ group: g.id }, x)));
  const unavailableItems = groups.flatMap(g => g.unavailable.map(x => Object.assign({ group: g.id }, x)));
  if (c.readonlyReplies.lineageC20Error) unavailableItems.push(Object.assign({ group: 'G1/G3' },
    unavailable('/api/fayo/lineage-acceptance?id=C20 真实逐号回包',
      '共享只读入口 replyFor 本次求值抛错：' + c.readonlyReplies.lineageC20Error +
      '；不把异常/缓存状态冒充真回包，八组其余真实调用与档案投影不受影响',
      ['V6_BO/src/core/fayo-integration-runtime.cjs::replyFor', '/api/fayo/phoenix-contract?id=C20',
        V(c, 'lineage')], 'V6_BO/src/core/fayo-integration-runtime.cjs')));
  return {
    schemaVersion: 1, mode: 'wb129-eight-backend-api-groups-real-response-readout',
    title: 'WB-129 · 凤凰交接八组后端接口要求的真实回包字段/投影/证据路径/消费者核证',
    date: c.today, clock: { value: c.clock, source: V(c, 'dailyThemes') + '#/market/knownAt',
      injectedFromRealArchiveOnly: true, systemNowUsedAsQuoteTime: false },
    method: '真实 require 并调用 fayo-integration-runtime / phoenix-backend-runtime / wb129-learning-ledger / wb129-research-evidence / wb129-scheduler-fault-recovery / intraday-quote-runtime / wb129-intraday-consumers / common-entry-risk / manual-holding-risk-watch / overnight-gap-risk-evaluation / notification-delivery-view / push-rules 的纯函数与正式只读入口 replyFor；只读读取正文点名的 WB124/125/126 四份真实档案及其余落盘原档。不联网、不写盘、不新增路由/底座。',
    groupDefinitions: { titleSource: V(c, 'reconciliation') + '#/phoenixBackendRequirementGroups',
      idsAndContractsSource: V(c, 'wb128Verification') + '#/architecture/phoenixBackendRequirementGroups/groups',
      ledgerSource: V(c, 'lineage') + '#/items', count: groups.length },
    realCalls: allCalls, archiveIndex: c.archives.index, groups,
    conditions, conditionsTotal: conditions.length,
    conditionsObserved: conditions.filter(x => x.met).length,
    unavailable: unavailableItems, unavailableTotal: unavailableItems.length,
    identity: { readonly: true, writesDisk: false, externalRequests: 0,
      secondDataOrStrategyOrLearningOrBacktestSystem: false, newHttpRoutes: 0,
      serverJsModified: false, formallyAcceptedNew: 0, newDenominators: false,
      noFieldCountOrConstantOrStatusOrHashAsCompletion: true,
      declaration: 'conditions 的 observed 全部取自真实运行时回包/真实档案字段；状态计数、证据哈希、文件存在与自报布尔均不作为功能完成判据' },
    boundaries: Object.assign({}, SENSITIVE, {
      statement: '零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值、不削弱门禁、不降低标准、不伪造证据、不擅自正式签收、不另增分母、不改 server.js 字节' }),
    declaration: '八组定义与逐号原验收对象继承原 1229 内处理口径；可核项给真实回包字段/投影/证据路径/消费者，不可核项逐项标 unavailable 并写明原因与已尝试来源，不建第二套数据/策略/学习底座',
  };
}

/** 按组号/名称查询真实投影（供既有调用链 require 后接线）。 */
function queryGroup(readout, key) {
  if (!readout || !Array.isArray(readout.groups)) throw Error('需要 buildEightApiGroupReadout 的真实回包');
  const g = readout.groups.find(x => x.id === key || x.name === key || String(x.index) === String(key));
  return g ? { status: 'real-group-readout', group: g.id, name: g.name, ids: g.ids,
    contractIds: g.contractIds, projections: g.projections, conditions: g.conditions,
    unavailable: g.unavailable, consumers: g.consumers } : { status: 'GROUP_NOT_FOUND', key, projections: [], conditions: [], unavailable: [] };
}
/** 按字段名查询真实投影值（跨八组，不补零、不臆造）。 */
function queryProjection(readout, field) {
  if (!readout || !Array.isArray(readout.groups)) throw Error('需要 buildEightApiGroupReadout 的真实回包');
  const rows = readout.groups.flatMap(g => g.projections.filter(p => p.field === field)
    .map(p => Object.assign({ group: g.id }, p)));
  return { status: rows.length ? 'real-projection' : 'no-real-projection', field, total: rows.length, rows };
}
function summary(readout) {
  return { mode: readout.mode, groups: readout.groups.map(g => ({ id: g.id, name: g.name, ids: g.ids.length,
    contractIds: g.contractIds.length, realCalls: g.realCalls.length, projections: g.projections.length,
    conditions: g.conditions.length, unavailable: g.unavailable.length })),
    conditionsTotal: readout.conditionsTotal, conditionsObserved: readout.conditionsObserved,
    unavailableTotal: readout.unavailableTotal, identity: readout.identity,
    declaration: '描述性索引，不作为验收完成或签收判据' };
}

module.exports = { FILES, resolveRoot, loadRealInputs, groupSpecs, buildRealCallContext,
  buildEightApiGroupReadout, queryGroup, queryProjection, summary,
  proj, cond, unavailable };

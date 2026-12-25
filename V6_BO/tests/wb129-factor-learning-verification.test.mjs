'use strict';
// WB-129 · 执行书第二节第2/3/4项真实缺陷修复专项复验。
// 断言只针对真实调用原模块/原消费者的计算结果，不接受自报布尔、证据哈希或重复报告冒充功能。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const V = require('../src/core/taskbook-real-verification-runtime.cjs');
const C = require('../src/core/total-taskbook-closure-runtime.cjs');
const { featureObservation, catalog, names } = require('../src/strategy/public-factor-features.js');
const { analyzePublicFactors } = require('../src/server/public-factor-job.js');
const { assessGlobalTrialBudget, MAX_TRIALS, WINDOW_DAYS } = require('../src/core/factor-global-trial-budget.js');
const { evaluatePreviousCloseRisk, validateRiskLimits } = require('../src/core/portfolio-risk-gate.js');
const { evaluateEntryRisk } = require('../src/core/common-entry-risk.js');
const { assessFactorReliability } = require('../src/core/factor-learning-reliability.js');
const { exactLimitPrices } = require('../src/core/a-share-price-limit.js');
const { verifyRiskThresholds } = require('../src/core/wb129-execution-constraints.cjs');
const sha256 = x => crypto.createHash('sha256').update(x).digest('hex');
const sha = p => sha256(fs.readFileSync(p));
const input = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/validation/fayo-wb122-real-market-input-20261225.json'), 'utf8'));
const dates = input.tradeDates, syms = input.stocks.map(s => s.symbol);
const bySym = new Map(input.stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
const split = input.splitDay;
const d = C.buildClosure(ROOT, { today: '2026-12-26' });
const v = d.verification;
const packFingerprint = sha(path.join(ROOT, 'V6_BO/strategies/public-research-factors.json'));

test('一、原因子注册与消费者真实接线：保留研究 ID/语义名，公开公式不冒充原业务因子', () => {
  const reg = V.factorRegistration(ROOT);
  assert.deepEqual([...reg.registeredIds], [...names]);
  assert.equal(reg.catalogSha256, sha256(JSON.stringify(catalog)));
  assert.equal(reg.trendSha256, sha256(JSON.stringify(input.optionalTrendFactor ?? JSON.parse(
    fs.readFileSync(path.join(ROOT, 'V6_BO/strategies/public-research-factors.json'), 'utf8')).optionalTrendFactor)));
  assert.deepEqual(reg.researchIds, ['qlib_cord20', 'qlib_vsumd20', 'qlib_wvma20', 'amihud_illiq20_rmb', 'qlib_sumd20']);
  assert.equal(reg.registryExclusion.sourceRef, 'V6_BO/strategies/public-research-factors.json');
  assert.match(reg.registryExclusion.reason, /因子层/);
  assert.ok(reg.consumers.includes('V6_BO/src/server/public-factor-job.js::analyzePublicFactors'));
  assert.ok(reg.consumers.includes('V6_BO/src/core/factor-learning-reliability.js::assessFactorReliability'));
  assert.ok(reg.featureSets.some(s => s.name === 'public-trend-path-v1' && s.ids.includes('qlib_sumd20')));
  // 原业务因子字段无真实数据：不补零、不投影、不改名、不给研究 ID。
  assert.equal(reg.businessFields.length, 3);
  for (const f of reg.businessFields) {
    assert.ok(['sectorHeatScore', 'leaderStrengthScore', 'auctionQualityScore'].includes(f.field));
    assert.equal(f.value, null); assert.equal(f.status, 'unavailable');
    assert.equal(f.researchId, null); assert.match(f.reason, /^REQUIRES_REAL_/);
    assert.ok(!reg.researchIds.includes(f.field));
  }
  const f = v.factorVerification;
  assert.equal(f.formulaDefs, 5);
  assert.equal(f.registration.catalogVersion, '1.0.0');
  assert.equal(f.formalDecisionGate.admittedSamples, 0);
  assert.equal(f.formalDecisionGate.legalSourceLiveCall, false);
  const l = v.dailyLearning;
  assert.equal(l.fieldBindings, undefined, '不得再存在业务字段投影绑定');
  assert.equal(l.diagnosticProjectionOnly, true);
  assert.ok(l.researchBindings.every(b => b.registration === 'public-research-factors.json' &&
    b.consumer === 'public-factor-features.featureObservation'));
  assert.deepEqual(l.researchBindings.map(b => b.id), reg.researchIds);
  for (const id of reg.researchIds) assert.equal(l.researchBindings.find(b => b.id === id).semanticName, reg.semanticNames[id]);
  for (const f2 of l.businessFields) {
    assert.equal(f2.value, null); assert.equal(f2.researchId, null);
    assert.equal(f2.status, 'unavailable'); assert.match(f2.reason, /REQUIRES_REAL|不得|不补零|不臆造/);
  }
});

test('二、独立公式与 public-factor-features.js 原消费者真实复算逐值一致，缺真实成交额如实 unavailable', () => {
  const cons = v.factorVerification.formulaConsistency;
  assert.equal(cons.mode, 'independent-recomputation-vs-original-public-factor-features');
  assert.ok(cons.comparisons >= 30 && cons.consumerCalls >= 3 && cons.trendCalls >= 9);
  assert.equal(cons.allConsistent, true);
  assert.equal(cons.consistentComparisons, cons.comparisons);
  assert.ok(cons.maxAbsDiff <= 1e-12);
  assert.equal(cons.formulaImplementationSha256, sha(path.join(ROOT, 'V6_BO/src/strategy/public-factor-features.js')));
  // 不消费模块自报字段：直接调用原消费者 + 独立实现，在同一真实档案窗口重算一遍。
  const idx = dates.indexOf(cons.sampleDays[0]);
  const fix = V.recomputationFixture(dates, syms, bySym, idx);
  const batch = analyzePublicFactors(fix);
  assert.equal(batch.mode, 'public-factor-research-batch');
  assert.equal(batch.observations.length, 3);
  for (const obs of batch.observations) {
    const prefix = [];
    for (let k = idx - 20; k <= idx; k++) prefix.push(bySym.get(obs.symbol).get(dates[k]));
    const ind = V.independentFactorValues(prefix);
    for (const id of names) {
      const c = obs.values[id], i = ind.values[id];
      if (c === null) assert.equal(i, null, id + ' 原消费者缺真实成交额时独立实现也不得伪造');
      else { assert.ok(Number.isFinite(i), id); assert.ok(Math.abs(c - i) <= 1e-12 * Math.max(1, Math.abs(i)), id); }
    }
    const trend = featureObservation(fix.stocks.find(s => s.symbol === obs.symbol),
      { asOf: fix.asOf, observedAt: fix.observedAt, tradingDates: dates, includeTrend: true });
    const ti = ind.values.qlib_sumd20;
    assert.ok(Math.abs(trend.values.qlib_sumd20 - ti) <= 1e-12 * Math.max(1, Math.abs(ti)));
    assert.equal(trend.values.amihud_illiq20_rmb, null);
    assert.ok(trend.reasons.includes('MISSING_OR_INVALID_AMOUNT'));
    assert.equal(trend.provenance.verification, 'declared-unverified');
    assert.equal(trend.canTrade, false); assert.equal(trend.productionWeightsChanged, false);
  }
  assert.equal(ind0().amihud_illiq20_rmb, null);
  function ind0() { return V.independentFactorValues(Array.from({ length: 21 }, (_, k) => bySym.get(syms[0]).get(dates[k]))).values; }
});

test('三、冻结档案回看身份与合法源实时调用严格区分，缺真实数据样本不进入正式决策', () => {
  const ns = v.nextSessionReview;
  assert.equal(ns.sourceIdentity.legalSourceLiveCall, false);
  assert.equal(ns.sourceIdentity.frozenArchiveReplay, true);
  assert.equal(ns.sourceIdentity.independentSameDaySourceArchive, false);
  assert.equal(ns.sourceIdentity.declaredKnownAt, 9336);
  assert.equal(ns.sourceIdentity.declaredObservedAt, 9336);
  assert.equal(ns.sourceIdentity.declaredAmountCny, 0);
  assert.equal(ns.sourceIdentity.declaredIsSt, 0);
  assert.equal(ns.sourceIdentity.declaredCorporateAction, 0);
  assert.equal(ns.pitReview.corporateActionEvidence, 'declared-empty-not-independent-source');
  assert.equal(ns.pitReview.historicalStSuspensionCorporateAction, 'unavailable-not-declared-in-archive');
  const b0 = input.stocks[0].bars[0];
  assert.equal(Date.parse(b0.knownAt), Date.parse(b0.date + 'T15:00:00+08:00'), '档案真实声明的首次可知时点');
  assert.ok(ns.horizonDetail.every(x => Object.values(x.windows).every(w =>
    w.corporateActionDeclaration === undefined || w.corporateActionDeclaration === 'archive-declared-empty-not-independent-source')));
  // 原消费者在真实档案声明下失败关闭（直接调用，不只读模块自报收据）。
  const gate = v.factorVerification.consumerGate;
  assert.equal(gate.raw.status, 'unavailable');
  assert.ok(gate.raw.reasons.includes('SOURCE_METADATA_REQUIRED'));
  assert.ok(gate.declaredUnadjusted.reasons.includes('ADJUSTMENT_OR_VOLUME_UNIT_UNVERIFIED'));
  assert.equal(gate.admittedSamples, 0); assert.equal(gate.formalDecisionAdmitted, false);
  const idx = dates.indexOf(gate.day), bars = [];
  for (let k = 0; k <= idx; k++) {
    const b = bySym.get(gate.symbol).get(dates[k]);
    bars.push({ date: b.date, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
      complete: true, availableAt: b.knownAt, observedAt: b.observedAt });
  }
  const raw = featureObservation({ symbol: gate.symbol, bars },
    { asOf: gate.day, observedAt: gate.day + 'T15:10:00+08:00', tradingDates: dates, includeTrend: true });
  assert.equal(raw.status, 'unavailable');
  assert.ok(raw.reasons.includes('SOURCE_METADATA_REQUIRED'));
  assert.equal(raw.canTrade, false);
  assert.equal(v.factorVerification.formalDecisionGate.canTrade, false);
  assert.equal(v.factorVerification.formalDecisionGate.productionWeightsChanged, false);
});

test('四、原自动盘后队列真实闭环：预注册、两套原期限成熟标签、漂移分离、持久试验留账与真实预算', () => {
  const l = v.dailyLearning, reports = l.dailyReport;
  assert.equal(l.days, 109);
  assert.equal(l.distinctHealthResults, 109);
  assert.equal(l.shadowTrialDays, 109);
  assert.equal(l.versionChainIntact, true);
  assert.equal(l.rollbackAvailable, true);
  assert.equal(l.productionWeightsChanged, false);
  assert.equal(l.noFutureData, true);
  assert.equal(l.futureLeakDays, 0);
  assert.equal(l.qualityReturnDriftSeparated, true);
  assert.deepEqual([...l.originalHorizons], [1, 3, 5, 10, 20]);
  assert.deepEqual([...l.researchHorizons], [1, 5, 20, 60]);
  assert.equal(MAX_TRIALS, 6); assert.equal(WINDOW_DAYS, 90);
  assert.ok(l.preRegistrationProtocol.cohortsFrozen >= 109);
  assert.equal(l.preRegistrationProtocol.consumer, 'forward-signal-observer.freezeCohort');
  assert.ok(reports.every(r => r.preRegistration.verified === true && r.preRegistration.sealedBeforeFutureSignals === true));
  assert.ok(reports.every(r => r.strategyEvaluation.forwardLabelsMatured > 0));
  assert.ok(reports.every(r => r.newSamples && r.dropped && r.patternChanges && r.outcomeReasons && r.candidateStates));
  assert.ok(reports.every(r => r.noFutureData === true && r.asOfKnownData === r.day));
  assert.ok(reports.every(r => r.qualityDrift.mode === 'input-quality-drift' &&
    r.returnDrift.mode === 'matured-forward-return-drift'));
  assert.ok(reports.every(r => Object.keys(r.returnDrift.byHorizon).length === 6));
  assert.ok(reports.every(r => r.factorQuality.length === 5 && r.factorEffect.length === 5 && r.health.length === 5));
  assert.ok(reports.every(r => r.version.productionWeightsChanged === false && r.version.canRollback === true &&
    r.version.approval.state === 'research-only-not-promoted' && r.version.approval.promotions === 0));
  assert.equal(new Set(reports.map(r => r.version.versionId)).size, 109);
  assert.equal(reports.reduce((n, r) => n + r.shadowTrial.proposals, 0) > 0, true);
  assert.equal(reports.reduce((n, r) => n + r.shadowTrial.promoted, 0), 0);
  assert.equal(l.approvedPromotions, 0); assert.equal(l.retiredFormalFactors, 0);
  // 真实消费者复算：日报的 meanIC / reasons 必须等于 assessFactorReliability 的真实输出。
  const icRows = reports.map(r => ({ day: r.day, ic: r.factorEffect.find(e => e.id === 'qlib_cord20').ic }))
    .filter(x => Number.isFinite(x.ic));
  const rel = assessFactorReliability(icRows);
  const last = reports.at(-1).factorEffect.find(e => e.id === 'qlib_cord20');
  assert.equal(rel.meanIC, last.meanIC);
  assert.deepEqual([...rel.reasons], [...last.reasons]);
  assert.equal(rel.canTrade, false); assert.equal(rel.productionWeightsChanged, false);
  // 持久原试验记录（非 []）逐份可由原档案校验，并真实改变原预算模块结果。
  const entries = l.trialLedger.entries;
  assert.equal(entries.length, l.trialLedger.records);
  assert.ok(entries.every(e => e.mode === 'v6-factor-shadow-evolution-v1' && e.schemaVersion === 1 &&
    e.shadowOnly === true && e.canTrade === false && e.productionWeightsChanged === false));
  assert.ok(entries.every(e => {
    const { fingerprint, ...payload } = e;
    return /^[a-f0-9]{64}$/.test(fingerprint) && fingerprint === sha256(JSON.stringify(payload));
  }));
  const signalDays = dates.slice(0, dates.indexOf(l.lastDay) + 1);
  const fromEmpty = assessGlobalTrialBudget([], signalDays, packFingerprint);
  const fromLedger = assessGlobalTrialBudget(entries, signalDays, packFingerprint);
  assert.equal(fromEmpty.usedTrials, 0);
  assert.ok(fromLedger.usedTrials > 0 && fromLedger.usedTrials <= MAX_TRIALS);
  assert.equal(fromLedger.usedTrials, l.budget.usedTrials);
  assert.equal(fromLedger.remainingTrials, MAX_TRIALS - fromLedger.usedTrials);
  assert.equal(fromLedger.allTimeTrialCount, l.trialLedger.inspectedTrials);
  assert.equal(fromLedger.archiveEvidence, 'sealed-native-verified');
  assert.equal(fromLedger.status, 'budget-available');
  assert.equal(l.budget.forcedToExhaust, false);
  assert.equal(l.budget.status, 'budget-available');
  // 没有成熟标签、没有真实试验记录的天数不得计 shadowTrialDays。
  assert.equal(reports.filter(r => r.strategyEvaluation.forwardLabelsMatured > 0 &&
    l.trialLedger.fingerprints.includes(r.shadowTrial.realTrialRecord)).length, l.shadowTrialDays);
  assert.ok(reports.every(r => /^[a-f0-9]{64}$/.test(r.shadowTrial.realTrialRecord)));
  // 版本链指针存在不证明可回滚：隔离实际恢复并核数据与预算不丢。
  assert.equal(l.recoveryDrill.dataPreserved, true);
  assert.equal(l.recoveryDrill.budgetPreserved, true);
  assert.equal(l.recoveryDrill.chainPreserved, true);
  const restoredEntries = entries.filter(e => e.lastObservationDay <= l.recoveryDrill.restoredTo);
  const restored = assessGlobalTrialBudget(restoredEntries,
    dates.slice(0, dates.indexOf(l.recoveryDrill.restoredTo) + 1), packFingerprint);
  assert.equal(restored.usedTrials, l.recoveryDrill.restoredBudget.usedTrials);
  assert.equal(restored.remainingTrials, l.recoveryDrill.checkpointBudget.remainingTrials);
  assert.equal(restoredEntries.length, l.recoveryDrill.restoredLedgerRecords);
  // 原健康消费者在「无真实业务分数」时真实拒绝冻结基线。
  assert.equal(l.businessHealthNegativeControl.refused, true);
  assert.equal(l.businessHealthNegativeControl.consumer, 'factor-health.freezeHealthBaseline');
});

test('五、原风险配置边界与真实负例：阈值非 null 时保护真实生效、交易受限、成交限制与 PIT 复核', () => {
  const r = v.riskVerification, bv = r.boundaryVerification;
  assert.equal(bv.originalConfig.file, 'docs/validation/fayo-opensource-20261202/model-protocol.json');
  assert.equal(bv.originalConfig.sha256, sha(path.join(ROOT, bv.originalConfig.file)));
  assert.equal(bv.originalConfig.datedRulesSha256, sha(path.join(ROOT, bv.originalConfig.datedRulesFile)));
  assert.equal(bv.originalConfig.maxDrawdownPausePct, null);
  assert.equal(bv.originalConfig.maxDailyLossPausePct, null);
  assert.equal(bv.originalConfig.feeBps, 8);
  assert.equal(bv.originalConfig.slippageBps, 10);
  assert.equal(bv.originalConfig.sellTaxBps, 5);
  assert.equal(bv.originalConfig.lotSize, 100);
  assert.equal(bv.originalConfigProtectionEnabled, false);
  assert.equal(r.riskGate.paused, false, '原配置阈值 null 时保护未启用，如实不冒充生效');
  assert.equal(r.riskGate.paused, bv.riskGate.paused);
  assert.ok(bv.boundary.drawdownLimit > 0 && bv.boundary.drawdownLimit <= 100);
  assert.ok(bv.boundary.dailyLossLimit > 0 && bv.boundary.dailyLossLimit <= 100);
  assert.equal(bv.boundary.atBoundary.paused, true);
  assert.ok(bv.boundary.atBoundary.reasons.includes('前日收盘回撤超限'));
  assert.equal(bv.boundary.justInside.paused, false);
  assert.ok(bv.negativeCases.every(x => x.accepted === false));
  assert.equal(bv.policyValidation[0].accepted, true);
  assert.equal(bv.policyValidation[1].accepted, false);
  assert.equal(bv.assertions.allVerified, true);
  // 直接调原模块复核边界与负例，不消费自报布尔。
  const eq = bv.realEquity;
  const gate = evaluatePreviousCloseRisk({ priorEquity: eq.priorEquity, priorPeak: eq.priorPeak,
    previousEquity: eq.previousEquity, maxDrawdownPausePct: bv.boundary.drawdownLimit,
    maxDailyLossPausePct: bv.boundary.dailyLossLimit });
  assert.equal(gate.paused, true);
  assert.ok(gate.reasons.includes('前日收盘回撤超限'));
  assert.equal(Math.abs(gate.drawdownPct - eq.drawdownPct) < 1e-9, true);
  const inside = evaluatePreviousCloseRisk({ priorEquity: eq.priorEquity, priorPeak: eq.priorPeak,
    previousEquity: eq.previousEquity, maxDrawdownPausePct: Math.min(100, bv.boundary.drawdownLimit + 0.01),
    maxDailyLossPausePct: Math.min(100, bv.boundary.dailyLossLimit + 0.01) });
  assert.equal(inside.paused, false);
  for (const x of [0, -1, 101, NaN]) assert.throws(() => validateRiskLimits({ maxDrawdownPausePct: x }));
  const entry = evaluateEntryRisk({ policy: { version: 'boundary-probe',
    maxDrawdownPausePct: bv.boundary.drawdownLimit, maxDailyLossPausePct: bv.boundary.dailyLossLimit },
    side: 'buy', symbol: '600000', quantity: 100, price: 10, cash: d.business.candidate.initialCash,
    previousClose: { priorEquity: eq.priorEquity, priorPeak: eq.priorPeak, previousEquity: eq.previousEquity } });
  assert.equal(entry.allowed, false);
  assert.ok(entry.reasonCodes.includes('PREVIOUS_CLOSE_LOSS_LIMIT'));
  const missing = evaluateEntryRisk({ policy: { version: 'boundary-probe', maxDrawdownPausePct: bv.boundary.drawdownLimit },
    side: 'buy', symbol: '600000', quantity: 100, price: 10, cash: d.business.candidate.initialCash, previousClose: null });
  assert.ok(missing.reasonCodes.includes('MISSING_PRIOR_CLOSE_EVIDENCE'));
  // 接回原成交约束分区 verifyRiskThresholds：原 ledgerBacktest 在真实档案上做 null/非 null 阈值对照，
  // 保护生效由成交笔数、risk-paused 笔数与净值真实变化判定，而非函数被调用或自报 passed。
  const te = bv.thresholdEnforcement;
  assert.equal(te.status, 'real-negative-cases');
  assert.equal(te.consumer, 'wb129-execution-constraints.verifyRiskThresholds');
  assert.equal(te.backtestConsumer, 'position-ledger-backtest.ledgerBacktest');
  assert.equal(te.inputArchive, 'fayo-wb122-real-market-input-20261225.json');
  assert.equal(te.thresholds.maxDrawdownPausePct, bv.boundary.drawdownLimit);
  assert.equal(te.thresholds.maxDailyLossPausePct, bv.boundary.dailyLossLimit);
  assert.equal(te.nullGatePaused, false, '原配置阈值 null 的保护未启用状态须如实复现');
  assert.equal(te.bothGatePaused, true);
  assert.ok(te.bothGateReasons.includes('前日收盘回撤超限'));
  assert.ok(te.bothGateReasons.includes('前日收盘单日亏损超限'));
  assert.ok(te.invalidLimitRejections.length >= 5);
  assert.ok(te.invalidLimitRejections.every(x => typeof x.rejection === 'string' && x.rejection.length > 0));
  assert.ok(te.backtest.filledOrderDifference > 0, '非 null 阈值须真实少成交，而非只被调用');
  assert.equal(te.backtest.withoutLimits.pausedOrders, 0);
  assert.ok(te.backtest.withLimits.pausedOrders > 0);
  assert.ok(te.backtest.withLimits.riskPauseDays > 0);
  assert.notEqual(te.backtest.withLimits.finalEquity, te.backtest.withoutLimits.finalEquity);
  assert.equal(bv.assertions.executionThresholdEnforced, true);
  // 直接调原模块独立复算，不消费运行时自报结果。
  const execStocks = input.stocks.slice(0, 4).map(s => ({ symbol: s.symbol, market: 'main',
    bars: s.bars.slice(0, 60).map(b => ({ ...b })) }));
  const direct = verifyRiskThresholds({ priorClose: eq,
    thresholds: { maxDrawdownPausePct: bv.boundary.drawdownLimit, maxDailyLossPausePct: bv.boundary.dailyLossLimit },
    backtest: { stocks: execStocks, start: 27, end: 50, topN: 1, holdDays: 2,
      selectCandidates: () => [execStocks[0].symbol], slippageBps: bv.originalConfig.slippageBps } });
  assert.equal(direct.nullGate.paused, false);
  assert.equal(direct.bothGate.paused, true);
  assert.equal(direct.backtest.filledOrderDifference, te.backtest.filledOrderDifference);
  assert.equal(direct.backtest.withLimits.finalEquity, te.backtest.withLimits.finalEquity);
  assert.equal(direct.backtest.withoutLimits.finalEquity, te.backtest.withoutLimits.finalEquity);
  // 真实成交限制、费用/滑点/流动性、涨跌停边界、历史 ST/停牌/除权/公司行动与 PIT 语义。
  const t = r.tradingLimitReview;
  assert.ok(t.constraintChecks > 500);
  assert.equal(t.tPlusOneEnforced, true);
  assert.equal(t.unfilledNotCounted, true);
  assert.equal(t.originalFeeBps, 8); assert.equal(t.originalSlippageBps, 10);
  assert.equal(t.originalSellTaxBps, 5); assert.equal(t.originalLotSize, 100);
  assert.equal(t.priceLimitConsumerStatus, 'ok');
  assert.equal(exactLimitPrices({ code: '600000', preClose: 10, st: false, asOf: '2026-12-26' }).status, 'ok');
  assert.match(t.priceLimitStDeclaration, /assumed-not-historical-security-eligibility/);
  assert.equal(t.historicalStSuspensionCorporateAction, 'unavailable-in-frozen-archive');
  assert.equal(t.corporateActionEvidence, 'archive-declared-empty-not-independent-source');
  assert.equal(v.costVerification.feeReconciled, true);
  assert.ok(r.performance.observations > 100);
});

test('六、WB-128 已通过成果完整继承，不回退不降级', () => {
  const c = d.business.candidate, ns = v.nextSessionReview;
  assert.equal(c.executionMode, 'paper-simulated');
  assert.equal(c.totalFills, 267);
  assert.equal(c.buyFills, 135);
  assert.equal(ns.simulatedFillsReviewed, c.buyFills);
  assert.deepEqual([...ns.horizons], [1, 3, 5, 10, 20]);
  assert.ok(ns.horizonStats.every(h => h.mismatches === 0));
  assert.equal(ns.arithmeticMismatches, 0);
  assert.equal(ns.closedTradesNotUsedAsReview, 132);
  assert.ok(ns.observed > 100);
  assert.equal(v.checkpoints24.length, 24);
  assert.equal(v.passed, 24); assert.equal(v.failed, 0);
  assert.equal(d.learning.dailyReportDays, 109);
  assert.equal(d.summary.productionWeightsChanged, false);
});

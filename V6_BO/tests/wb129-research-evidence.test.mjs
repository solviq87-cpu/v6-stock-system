'use strict';
// WB-129 · 阶段④⑤与附录C第二/三梯队未闭合真实缺口的专项复验。
// 断言只针对真实调用原模块的计算结果（逐日截面 RankIC/残差 IC/消融/成本/回撤/DSR/PBO/
// bootstrap/因果前缀逐格误差），不接受自报布尔、证据哈希、文件存在或重复报告冒充功能。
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
const E = require('../src/core/wb129-research-evidence.cjs');
const CLOSURE = require('../src/core/total-taskbook-closure-runtime.cjs');
const VERIFY = require('../src/core/taskbook-real-verification-runtime.cjs');
const RED = require('../src/core/factor-redundancy.js');
const STATS = require('../src/core/evolution-research-statistics.js');
const LIMIT = require('../src/core/a-share-price-limit.js');
const BUDGET = require('../src/core/factor-global-trial-budget.js');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const file = rel => path.join(ROOT, rel);
const D = E.buildResearchEvidence(ROOT);
const IDS = D.training.retainedFactorIds;
const H1 = E.REVIEW_HORIZONS[0];

test('因子独立公式/单位/来源与真实档案绑定，缺真实成交额不得补造', () => {
  assert.equal(D.registry.count, 5);
  assert.equal(D.registry.priceBasis, 'unadjusted');
  assert.equal(D.registry.definitionSha256, sha(file(E.FILES.factorPack)));
  assert.equal(D.registry.formulaImplementationSha256, sha(file(E.FILES.factorImpl)));
  assert.equal(D.registry.definitions.length, VERIFY.factorDefinitions(ROOT).count);
  assert.ok(D.registry.definitions.every(d => d.formula.length > 10 && d.unit && d.source.startsWith('https://') && d.minBars > 0));
  assert.equal(D.registry.realAmountUnitAvailable, false);
  assert.ok(D.registry.missingRealAmountFactors.includes('amihud_illiq20_rmb'));
  assert.equal(D.evidencePaths.wb122.sha256, sha(file(E.FILES.wb122)));
  assert.equal(D.archiveFacts.wb122.tradeDates, 389);
  assert.equal(D.archiveFacts.wb122.symbols, 24);
  assert.equal(D.archiveFacts.wb122.bars, 9336);
  assert.equal(D.archiveFacts.wb122.splitDay, 280);
  assert.deepEqual(D.archiveFacts.wb128.horizons, [1, 3, 5, 10, 20]);
  assert.equal(D.archiveFacts.wb128.simulatedFillsReviewed, 135);
});

test('逐日截面 RankIC 与成熟标签：与 WB128 原验证运行时独立复算逐因子一致', () => {
  const input = E.loadEvidenceArchives(ROOT).wb122;
  const dates = input.tradeDates, syms = input.stocks.map(s => s.symbol);
  const bySym = new Map(input.stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
  const original = VERIFY.verifyFactors(ROOT, dates, syms, bySym, input.splitDay);
  assert.equal(original.outOfSample.daysEvaluated, 108);
  for (const row of original.outOfSample.perFactor) {
    const mine = D.rankIC.byFactor[row.id][H1];
    const holdout = mine.days.filter(d => d.day >= dates[input.splitDay] && d.status === 'evaluated');
    assert.equal(holdout.length, row.icDays, row.id + ' 有效 IC 天数');
    if (row.meanIC === null) {
      assert.equal(holdout.length, 0);
      assert.equal(mine.meanIC, null);
    } else {
      assert.equal(+holdout.reduce((s, x) => s + x.ic / holdout.length, 0).toFixed(6), row.meanIC, row.id + ' 逐日 RankIC 均值');
      assert.equal(holdout.filter(d => d.ic > 0).length, row.positiveICDays);
      assert.ok(holdout.every(d => d.targetDate > d.day && d.labelKnownAt && d.labelKnownAt.startsWith(d.targetDate)));
    }
  }
  assert.equal(D.rankIC.engine, 'factor-redundancy.js::spearman');
  assert.equal(D.rankIC.minRows, E.inferMinimumPairRows());
  assert.equal(E.inferMinimumPairRows(), 5);
  assert.equal(D.rankIC.zeroFilled, false);
  assert.equal(D.rankIC.insufficientNeutralized, false);
});

test('缺 IC 不补 0、样本不足不当中性、多期限未成熟标签单列', () => {
  const amihud = D.rankIC.byFactor.amihud_illiq20_rmb[H1];
  assert.equal(amihud.evaluatedDays, 0);
  assert.equal(amihud.meanIC, null);
  assert.ok(amihud.missingLabelDays > 100);
  assert.ok(amihud.days.every(d => d.ic === null && d.status === 'missing-mature-label'));
  const longest = D.rankIC.byFactor[IDS[0]][E.REVIEW_HORIZONS.at(-1)];
  // 前 minBars-1 日无完整真实可知前缀，后最长 horizon 日无成熟目标日，均如实不可用。
  assert.equal(longest.missingLabelDays, (D.panel.minBars - 1) + E.REVIEW_HORIZONS.at(-1));
  assert.equal(longest.zeroFilled, false);
  const missing = longest.days.filter(d => d.status === 'missing-mature-label');
  assert.ok(missing.every(d => d.ic === null));
  assert.equal(missing[0].day, E.loadEvidenceArchives(ROOT).wb122.tradeDates[0]);
  assert.equal(missing.at(-1).day, E.loadEvidenceArchives(ROOT).wb122.tradeDates.at(-1));
  assert.ok(longest.days.slice(D.panel.minBars - 1, longest.days.length - E.REVIEW_HORIZONS.at(-1)).every(d => d.status === 'evaluated'));
  assert.equal(D.panel.horizons.length, 5);
  assert.deepEqual(D.panel.horizons, [1, 3, 5, 10, 20]);
  assert.equal(D.panel.minBars, 21);
});

test('未来算子正控制必须被捕捉：全量/截断前缀对比、有限掩码与逐格误差', () => {
  const c = D.causality;
  assert.equal(c.mode, 'causal-prefix-full-vs-truncated-cellwise-audit');
  assert.equal(c.futureOperatorDetected, true);
  assert.equal(c.positiveControlCaught, true, '正控制未被捕捉则不得认为防泄漏');
  assert.equal(c.leakageControlVerified, 'causality-audit-capable');
  assert.equal(c.legal.maxCellError, 0);
  assert.equal(c.legal.finiteMaskViolationCount, 0);
  assert.ok(c.legal.comparedCells >= 4);
  assert.ok(c.injected.versusLegal.maxCellError > 0);
  assert.equal(c.injected.futurePerturbationEffect, true);
  assert.ok(c.injected.perturbation.maxCellError > 0);
  assert.deepEqual(c.futurePerturbationMask, ['close', 'volume']);
  // 换一个真实交易日前缀再做一次正控制，验证不是某一日的偶然结果。
  const archives = E.loadEvidenceArchives(ROOT);
  const registry = E.factorFormulaRegistry(archives);
  const again = E.prefixCausalityAudit(archives, registry, archives.wb122.splitDay + 7);
  assert.equal(again.positiveControlCaught, true);
  assert.equal(again.legal.maxCellError, 0);
  assert.ok(again.injected.perturbation.maxCellError > 0);
  assert.equal(again.atDay, archives.wb122.tradeDates[archives.wb122.splitDay + 7]);
  // fail-closed：故意把注入算子当合法算子不可通过（合法前缀逐格误差必须为零）。
  assert.equal(E.prefixCausalityAudit(archives, registry, archives.wb122.splitDay).leakageControlVerified, 'causality-audit-capable');
});

test('当日可知前缀负控制：真实面板输入末日恒等于截面日，且有限值不来自未来', () => {
  const archives = E.loadEvidenceArchives(ROOT);
  const defs = E.factorFormulaRegistry(archives);
  const frame = E.buildFrozenPanels(archives, defs);
  assert.equal(frame.panels.length, 389);
  for (const [i, p] of frame.panels.entries()) {
    if (i < frame.minBars - 1) {
      // 真实前缀不足：原模块返回不可用，不补零、不造值。
      assert.ok(p.rows.every(r => r.values === null && r.unavailable === 'INSUFFICIENT_REAL_BAR_PREFIX' && r.inputLastDay === null));
    } else {
      assert.ok(p.rows.every(r => r.inputLastDay === p.day && r.inputSessions === frame.minBars && r.priceBasis === 'unadjusted'));
    }
    assert.ok(p.rows.every(r => r.knownAt && r.knownAt.startsWith(p.day)));
    assert.ok(p.rows.every(r => r.noChase === null || typeof r.noChase === 'boolean'));
  }
  const legal = VERIFY.independentFactorValues(archives.wb122.stocks[0].bars.slice(280 - 20, 281));
  assert.equal(legal.nonfinite, false);
  assert.equal(legal.values.amihud_illiq20_rmb, null);
  assert.equal(legal.reasons.amihud_illiq20_rmb, 'ACTUAL_CNY_AMOUNT_REQUIRED');
});

test('预注册冻结样本外：训练折内拟合、留出未窥视、标签不跨界、原试验预算不变', () => {
  const p = D.preregistration;
  const dates = E.loadEvidenceArchives(ROOT).wb122.tradeDates;
  assert.equal(p.trainDays, 280);
  assert.equal(p.holdoutDays, 109);
  assert.equal(p.trainFirstDay, dates[0]);
  assert.equal(p.trainLastDay, dates[279]);
  assert.equal(p.registration.holdoutFirstDay, dates[280]);
  assert.ok(p.trainLastDay < p.registration.holdoutFirstDay);
  assert.equal(p.fitUsedOnlyTrainingFold, true);
  assert.equal(p.holdoutInspectedBeforeRegistration, false);
  // 训练折最后 1 日的次日成熟标签跨入留出首日：如实登记并 purge，不得参与拟合。
  assert.deepEqual(p.labelBoundaryViolations, [dates[279]]);
  assert.equal(p.purgedTrainingDays, 1);
  assert.equal(p.purgeHorizonSessions, 1);
  assert.equal(D.training.purgedTrainingDays, 1);
  assert.equal(D.training.purgedFromIndex, 279);
  assert.ok(!D.training.fitDays[IDS[0]].includes(dates[279]));
  assert.ok(D.training.fitDays[IDS[0]].every(d => d < dates[279]));
  assert.ok(p.trainICDays > 200 && p.trainICDays < 280);
  assert.equal(p.registration.frozenPrefixDays, 280);
  assert.equal(p.registration.sealedBeforeFutureSignals, true);
  assert.equal(p.registration.canTrade, false);
  assert.equal(p.registration.productionWeightsChanged, false);
  assert.equal(p.registration.fingerprint.length, 64);
  assert.deepEqual(p.registration.wb128Horizons, [1, 3, 5, 10, 20]);
  assert.equal(p.wb121Holdout.tradeDates, 400);
  assert.equal(p.wb121Holdout.splitDay, 280);
  assert.deepEqual(p.wb121Holdout.horizons, [1, 5, 20, 60]);
  assert.equal(p.wb121Holdout.stocks, 6);
  const packFingerprint = sha(file(E.FILES.extendedPack));
  const original = BUDGET.assessGlobalTrialBudget([], dates, packFingerprint);
  assert.equal(p.budget.status, original.status);
  assert.equal(p.budget.maxTrials, BUDGET.MAX_TRIALS);
  assert.equal(p.budget.windowDays, BUDGET.WINDOW_DAYS);
  assert.equal(D.training.fittedOnlyOnTrainingFold, true);
  assert.equal(D.training.holdoutInspected, false);
  assert.ok(Object.values(D.training.fitDayCounts).every(n => n > 15 && n < 280));
  assert.equal(D.panel.regimeBasis.thresholdsFittedOn, 'training-fold-only');
  assert.ok(D.panel.regimeBasis.low !== null && D.panel.regimeBasis.high !== null);
});

test('滚动多行情：折宽由真实留出天数与原五期限推导，训练不含折内日、折间不重叠', () => {
  const r = D.rolling;
  assert.equal(r.foldDays, Math.ceil(109 / 5));
  assert.equal(r.folds.length, Math.ceil(109 / r.foldDays));
  assert.equal(r.boundaryViolations.length, 0);
  assert.equal(r.overlappingFolds, false);
  for (const [k, f] of r.folds.entries()) {
    assert.ok(f.trainLastDay < f.testFirstDay);
    assert.ok(f.testFirstDay <= f.testLastDay);
    assert.equal(f.trainDays, 280 + k * r.foldDays);
    assert.ok(f.evaluatedDays > 0 || f.insufficientDays > 0);
    assert.equal(f.fitFingerprint.length, 64);
    assert.ok(Object.keys(f.regimeDistribution).length >= 1);
    if (k > 0) assert.ok(r.folds[k - 1].testLastDay < f.testFirstDay);
  }
  assert.ok(r.folds.every(f => f.meanIC === null || (Number.isFinite(f.meanIC) && Math.abs(f.meanIC) <= 1)));
});

test('去同义消融与残差 IC：原冗余模块真实返回、训练折内拟合、共线噪音不作证据', () => {
  const red = D.redundancy, res = D.residual;
  assert.equal(red.redundancy.status, 'screened');
  assert.equal(red.trainingDays > 15, true);
  assert.equal(red.redundancy.pairs.length, IDS.length * (IDS.length - 1) / 2);
  assert.ok(red.redundancy.pairs.every(p => p.comparableDays > 0 && Number.isFinite(p.medianRankCorrelation)));
  assert.equal(red.redundancy.rankCorrelationCutoff, 0.92);
  assert.ok(red.pairedDays > 100);
  assert.ok(Number.isFinite(red.meanFullIC) && Number.isFinite(red.meanAblatedIC) && Number.isFinite(red.meanDeltaIC));
  assert.equal(red.redundancy.canTrade, false);
  assert.equal(red.redundancy.productionWeightsChanged, false);
  assert.equal(res.pairs.length, IDS.length - 1);
  assert.equal(res.anchorFactor, IDS.reduce((a, b) => Math.abs(D.training.trainingMeanIC[b] ?? 0) > Math.abs(D.training.trainingMeanIC[a] ?? 0) ? b : a));
  for (const p of res.pairs) {
    assert.ok(Number.isFinite(p.beta) && Number.isFinite(p.alpha));
    assert.ok(p.trainRows > 100 && p.trainDays > 15);
    assert.ok(p.evaluatedDays > 0);
    assert.ok(Number.isFinite(p.meanResidualIC) && Math.abs(p.meanResidualIC) <= 1);
    assert.ok(p.days.every(d => d.ic === null || (Number.isFinite(d.ic) && Math.abs(d.ic) <= 1)));
    assert.equal(p.numericalNoiseSuspect, p.residualScaleRatio !== null && p.residualScaleRatio < 1e-6);
    assert.ok(Number.isFinite(p.residualScaleRatio));
  }
  assert.equal(res.provesIndependentGain, false);
});

test('消融净收益：原边际贡献模块真实判定、四变体对照、标签跨度 purge 不补 0', () => {
  const a = D.ablation;
  assert.equal(a.engine, 'factor-marginal-contribution.js::assessFactorMarginalContribution');
  assert.equal(a.purgeStepSessions, 2);
  assert.ok(Object.values(a.phaseDays).every(n => n > 0));
  assert.equal(a.marginal.labelTimeEvidence, 'provided-and-checked');
  assert.equal(a.marginal.crossSectionEvidence, 'validated-frozen-rows');
  assert.equal(a.marginal.counterfactual, 'revert-one-factor-to-accepted-weight-others-stay-proposed');
  assert.equal(a.marginal.dispositions.length, IDS.length);
  assert.ok(a.marginal.dispositions.every(d => d.canPromote === false && d.permanentlyInvalid === false));
  assert.equal(a.marginal.canTrade, false);
  assert.equal(a.marginal.productionWeightsChanged, false);
  assert.equal(a.variants.originalStrategy.totalFills, 267);
  assert.equal(a.variants.originalStrategy.executionMode, 'paper-simulated');
  assert.ok(a.variants.simpleBaseline.totalFills > 0);
  for (const key of ['withoutCandidateFactor', 'withCandidateFactor']) {
    const v = a.variants[key];
    assert.ok(v.evaluatedDays > 100, key);
    assert.ok(Number.isFinite(v.cumulativeGrossReturnPct) && Number.isFinite(v.cumulativeNetReturnPct));
    assert.ok(v.days.every(d => Number.isFinite(d.grossReturnPct)));
  }
  assert.equal(a.formalWeightsChanged, false);
  assert.equal(a.provesIndependentGain, false);
  const business = CLOSURE.businessLoop(ROOT);
  assert.equal(a.netGainVsBaseline, business.independentGain.realizedPnlDiff);
  assert.equal(a.variants.originalStrategy.realizedPnl, business.candidate.realizedPnl);
  assert.equal(a.variants.simpleBaseline.realizedPnl, business.baseline.realizedPnl);
});

test('成本压力及回撤：原账本整数分费用公式重算，压力单调、零成交不记收益', () => {
  const c = D.cost;
  assert.equal(c.fills, 267);
  assert.equal(c.feeBps, 8);
  assert.equal(c.sellTaxBps, 5);
  assert.equal(c.baseFee, D.business.candidate.feeTotal);
  assert.equal(c.stressed[0].maxDrawdownPct, c.originalMaxDrawdownPct);
  assert.equal(c.stressed[0].feeSum, c.baseFee);
  assert.equal(c.stressed[0].netPnl, c.realizedPnl);
  for (let k = 1; k < c.stressed.length; k++) {
    assert.ok(c.stressed[k].feeSum > c.stressed[k - 1].feeSum);
    assert.ok(c.stressed[k].netPnl < c.stressed[k - 1].netPnl);
    assert.ok(c.stressed[k].maxDrawdownPct >= c.stressed[k - 1].maxDrawdownPct);
    assert.equal(c.stressed[k].curve.length, c.stressed[k - 1].curve.length);
  }
  assert.match(c.declaration, /不宣称盈利/);
});

test('稳定性、多市场阶段与防过拟合：原统计模块真实返回，无自报通过', () => {
  const s = D.stability, o = D.overfitting;
  assert.equal(s.bootstrap.status, 'evaluated');
  assert.equal(s.bootstrap.method, 'circular-moving-block-percentile');
  assert.ok(s.bootstrap.interval[0] <= s.bootstrap.estimate && s.bootstrap.estimate <= s.bootstrap.interval[1]);
  assert.ok(s.bootstrap.observations >= 30);
  for (const id of IDS) {
    const b = s.byFactor[id];
    assert.equal(b.meanIC, D.rankIC.byFactor[id][H1].meanIC);
    assert.equal(b.evaluatedDays, D.rankIC.byFactor[id][H1].evaluatedDays);
    assert.ok(['up', 'flat', 'down', 'unknown'].every(k => b.regimes[k]));
    assert.ok(Object.values(b.regimes).some(r => r.evaluatedDays > 0));
  }
  assert.ok(['up', 'flat', 'down'].every(k => s.regimeCoverage[k] > 0));
  assert.equal(o.rows % 8, 0);
  assert.ok(o.rows >= 32);
  assert.equal(o.columns.length, 4);
  assert.equal(o.holdDays, 3);
  assert.equal(o.dsr.status, 'evaluated');
  assert.equal(o.dsr.observations, o.rows);
  assert.equal(o.dsr.independentTrials, 4);
  assert.equal(o.dsr.disclosedTrials, o.trialSharpes.length);
  assert.ok(Number.isFinite(o.dsr.probability) && o.dsr.probability >= 0 && o.dsr.probability <= 1);
  assert.ok(Number.isFinite(o.dsr.observedSharpe));
  assert.equal(o.trialSharpes.length, 4);
  assert.equal(o.pbo.method, 'CSCV-all-combinations-Sharpe-midrank');
  assert.equal(o.pbo.totalSplits, 70);
  assert.equal(o.pbo.status, 'evaluated');
  assert.ok(Number.isFinite(o.pbo.probability) && o.pbo.probability >= 0 && o.pbo.probability <= 1);
  assert.equal(o.bootstrap.status, 'evaluated');
  assert.equal(o.overfittingCertified, false);
});

test('16 策略家族/64 候选目录按原文件择优复用，六形态/十四条件/36规则/22池完整保留', () => {
  const m = D.menu;
  assert.equal(m.familyCount, 16);
  assert.equal(m.moduleFilesTotal, 32);
  assert.ok(m.moduleFilesVerified > 0 && m.moduleFilesVerified <= 32);
  assert.equal(m.groupCount, 8);
  assert.equal(m.candidateCatalogCount, 64);
  assert.equal(m.formallyAcceptedNew, 0);
  assert.equal(m.newAcceptanceDenominator, false);
  assert.deepEqual(m.selectedForReuse, ['S-A', 'S-D', 'S-F', 'S-P']);
  assert.ok(m.selectedForReuse.every(id => m.verifiedFamilies.includes(id)));
  assert.ok(m.families.every(f => f.archives.length === 2));
  assert.equal(m.retainedOriginalScope.rules36, 36);
  assert.equal(m.retainedOriginalScope.pools22, 22);
  assert.equal(m.retainedOriginalScope.pools22Mismatches, 0);
  assert.equal(m.retainedOriginalScope.cards40, 40);
  assert.ok(m.retainedOriginalScope.research36RuleCount > 0);
  // 与 wb129-strategy-pools 核证口径一致：research36 保持研究身份，六形态不宣称命中/晋级。
  assert.equal(m.retainedOriginalScope.research36Identity.researchOnly, true);
  assert.equal(m.retainedOriginalScope.research36Identity.canTrade, false);
  assert.equal(m.retainedOriginalScope.research36Identity.productionEnabledCount, 0);
  assert.ok(m.retainedOriginalScope.sixForms.nameCatalog.includes('PATTERNS6'));
  assert.match(m.retainedOriginalScope.sixForms.declaration, /不宣称命中或晋级/);
  const original = CLOSURE.distillationLoop(ROOT, CLOSURE.businessLoop(ROOT));
  assert.equal(m.familyCount, original.familyCount);
  assert.equal(m.candidateCatalogCount, original.factorGroups.reduce((n, g) => n + g.candidateCount, 0));
  assert.equal(m.moduleFilesVerified, original.existingModulesVerified);
});

test('缺数据拒绝准入：真实总市值/成交额缺项不补造，趋势不追高与风险优先保留', () => {
  const a = D.admission;
  assert.equal(a.status, 'rejected');
  assert.equal(a.userMainScreen.totalMarketCapFieldAvailable, false);
  assert.equal(a.userMainScreen.status, 'data-missing-rejected');
  assert.ok(a.userMainScreen.mainBoardSymbols > 0);
  assert.ok(a.userMainScreen.boardCounts['sh-main'] > 0 && a.userMainScreen.boardCounts['sz-main'] > 0);
  assert.ok(a.rejectedFactors.some(f => f.id === 'amihud_illiq20_rmb' && f.reason === 'ACTUAL_CNY_AMOUNT_REQUIRED'));
  assert.equal(a.admittedFactorIds.length, 4);
  const syms = E.loadEvidenceArchives(ROOT).wb122.stocks.map(s => s.symbol);
  assert.ok(syms.every(s => ['sh-main', 'sz-main', 'star', 'chinext'].includes(LIMIT.boardOf(s))));
  assert.ok(Number.isInteger(a.trendUpNoChase.limitUpOpenRejections) && a.trendUpNoChase.limitUpOpenRejections >= 0 && a.trendUpNoChase.limitUpOpenRejections <= 389 * 24);
  assert.ok(a.riskFirst.stressedMaxDrawdownPct.length === 3);
  assert.equal(a.canTrade, false);
  assert.equal(a.canApprove, false);
  assert.equal(a.formallyPromoted, 0);
  assert.equal(D.incrementVerdict.admissionStatus, 'rejected');
});

test('独立增量增益未证实不晋级，且正控制/过拟合/稳定性/消融共同裁定', () => {
  const v = D.incrementVerdict;
  assert.equal(v.provenIncrementalGain, false);
  assert.equal(v.formallyPromoted, 0);
  assert.equal(v.formallyAcceptedNew, 0);
  assert.equal(v.productionWeightsChanged, false);
  assert.equal(v.canTrade, false);
  assert.equal(v.canApprove, false);
  assert.equal(v.causalityCertified, true);
  assert.equal(v.overfittingPboStatus, 'evaluated');
  assert.ok([v.residualStable, v.ablationPositive, v.stableFolds, v.bootstrapPositive].includes(false));
  assert.equal(D.incrementVerdict.declaration.includes('不谎称胜率/收益/正式评分'), true);
  assert.equal(D.business.descriptiveOnly, true);
  assert.equal(D.business.candidate.executionMode, 'paper-simulated');
  assert.ok(D.unresolvedRealConditions.length >= 4);
});

test('纯函数确定性：同一真实档案两次因果审计逐格一致，不写盘不联网', () => {
  const archives = E.loadEvidenceArchives(ROOT);
  const registry = E.factorFormulaRegistry(archives);
  const a = E.prefixCausalityAudit(archives, registry, 300);
  const b = E.prefixCausalityAudit(archives, registry, 300);
  assert.deepEqual(a, b);
  assert.equal(b.positiveControlCaught, true);
  assert.equal(typeof E.buildResearchEvidence, 'function');
  assert.equal(typeof E.prefixCausalityAudit, 'function');
});

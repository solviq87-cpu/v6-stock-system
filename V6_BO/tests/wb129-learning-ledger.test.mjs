'use strict';
// WB-129 · 学习日报逐日真实留账的验收：断言只针对原模块真实计算结果与真实档案数值，
// 不接受空数组 budget.status、自报布尔、哈希、文件存在或重复报告冒充功能。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..');
const LEDGER = require('../src/core/wb129-learning-ledger.cjs');
const { assessGlobalTrialBudget, MAX_TRIALS, WINDOW_DAYS } = require('../src/core/factor-global-trial-budget.js');
const { evaluateForward, HORIZONS } = require('../src/core/forward-signal-observer.js');
const { reviewOriginalPriceWindow } = require('../src/core/daily-pick-review.js');
const { assessFactorReliability } = require('../src/core/factor-learning-reliability.js');
const { strategyCompetition } = require('../src/core/evolution-research-statistics.js');
const { performanceStatistics } = require('../src/core/performance-statistics.js');
const { discoverCaptureGaps } = require('../src/core/factor-maturity-manifest.js');
const { captureRecoveryPlan } = require('../src/core/factor-daily-research-cycle.js');
const crypto = require('node:crypto');

const sha = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ledger = LEDGER.buildLearningDailyLedger(ROOT);
const ctx = LEDGER.loadContext(LEDGER.resolveRoot(ROOT));
const queue = LEDGER.frozenSignalQueue(ctx);
const wb128 = JSON.parse(fs.readFileSync(path.join(ctx.root, 'docs/validation/fayo-wb128-real-verification-20261226.json'), 'utf8'));
const c22 = JSON.parse(fs.readFileSync(path.join(ctx.root, 'docs/validation/fayo-c22-six-strategy-backtest-20261220.json'), 'utf8'));

test('109 份日报逐日真实核对：复用 WB128 的 109 个版本 ID、逐日健康诊断由原模块重算', () => {
  assert.equal(ledger.days, 109);
  assert.equal(ledger.dailyReports.length, 109);
  assert.equal(ledger.firstDay, ctx.dates[ctx.input.splitDay]);
  assert.equal(ledger.lastDay, ctx.lastRealDay);
  assert.equal(new Set(ledger.dailyReports.map(r => r.archive.versionId)).size, 109);
  assert.deepEqual(ledger.dailyReports.map(r => r.archive.versionId), wb128.learning.dailyLearning.dailyReport.map(r => r.version.versionId));
  assert.equal(ledger.summary.versionChainLinksIntact, 109);
  assert.equal(ledger.summary.healthVerifiedDays, 109);
  assert.equal(ledger.summary.distinctRecomputedHealthResults, 109);
  const series = LEDGER.healthSeries(ctx);
  assert.equal(series.length, 109);
  for (let i = 0; i < 109; i++) {
    // evaluateFactorHealth 的真实摘要，而非自报「已学习」布尔或哈希。
    assert.equal(series[i].health.mode, 'factor-health-diagnostic');
    assert.equal(series[i].health.weightsChanged, false);
    assert.equal(series[i].health.factors[0].validCount, 24);
    assert.equal(ledger.dailyReports[i].dailyLearningContent.validSamples, 72);
    assert.equal(ledger.dailyReports[i].dailyLearningContent.healthVerifiedAgainstInherited, true);
    assert.equal(ledger.dailyReports[i].completedAt, new Date(Date.parse(ledger.dailyReports[i].day + 'T15:10:00+08:00') + 60000).toISOString());
    assert.match(ledger.dailyReports[i].archive.evidencePath, /fayo-wb128-real-verification-20261226\.json#\/learning\/dailyLearning\/dailyReport\//);
  }
});

test('空试验记录不计 shadowTrialDays：assessGlobalTrialBudget 原模块真实 empty-input', () => {
  const last = ledger.dailyReports.at(-1);
  const direct = assessGlobalTrialBudget([], ctx.dates, sha(require('../strategies/extended-factor-pack.json')));
  assert.equal(direct.archiveEvidence, 'empty-input');
  assert.equal(direct.usedTrials, 0);
  assert.equal(direct.remainingTrials, MAX_TRIALS);
  assert.equal(direct.windowTradingDays, WINDOW_DAYS);
  assert.equal(last.trialBudget.archiveEvidence, direct.archiveEvidence);
  assert.equal(last.trialBudget.usedTrials, direct.usedTrials);
  assert.equal(last.trialBudget.remainingTrials, direct.remainingTrials);
  assert.equal(last.trialBudget.maxTrials, 6);
  assert.equal(last.trialBudget.windowDays, 90);
  assert.equal(last.shadowTrial.consumedTrialThisDay, 0);
  assert.equal(ledger.summary.shadowTrialDays, 0);
  assert.equal(ledger.summary.emptyTrialRecordsNotCounted, true);
  assert.equal(ledger.summary.trialBudgetUsedTrials, 0);
  assert.equal(ledger.summary.trialBudgetRemaining, 6);
  for (const r of ledger.dailyReports) {
    assert.equal(r.trialBudget.persistentArchives, 0);
    assert.equal(r.shadowTrial.proposals, 0);
    assert.equal(r.shadowTrial.promoted, 0);
  }
});

test('研究 1/5/20/60 与复盘 1/3/5/10/20 按各自原期限逐日成熟：evaluateForward 真实回包一致', () => {
  assert.deepEqual([...HORIZONS], [1, 5, 20, 60]);
  assert.deepEqual([...LEDGER.REVIEW_HORIZONS], [1, 3, 5, 10, 20]);
  const lastDay = ledger.lastDay;
  const forward = LEDGER.forwardForDay(ctx, queue, lastDay);
  assert.equal(forward.mode, 'forward-signal-price-observation');
  assert.equal(forward.asOf, lastDay);
  const last = ledger.dailyReports.at(-1);
  for (const h of HORIZONS) {
    const observed = forward.records.map(r => r.windows.find(w => w.tradingDays === h)).filter(w => w.status === 'observed').length;
    const pending = forward.records.map(r => r.windows.find(w => w.tradingDays === h)).filter(w => w.status === 'pending').length;
    assert.equal(last.maturityLabels.research[h].observed, observed, 'H' + h + ' observed');
    assert.equal(last.maturityLabels.research[h].pending, pending, 'H' + h + ' pending');
    assert.equal(ledger.summary.researchMaturedLastDay[h], observed);
  }
  assert.equal(ledger.dailyReports[0].maturityLabels.research[1].pending, queue.signals.filter(s => s.signalDate === ctx.dates[ctx.input.splitDay]).length);
  assert.equal(ledger.dailyReports[0].maturityLabels.research[1].observed, 0);
  assert.equal(ledger.dailyReports[0].maturityLabels.trainingEligibleRecords, 0);
  assert.equal(ledger.summary.cumulativeLegalIndependentTrainingRecords, 1440);
  assert.equal(last.newValidSamples.cumulativeThroughDay, 1440);
  assert.equal(last.newValidSamples.today, 24);
  let previous = 0;
  for (const r of ledger.dailyReports) {
    assert.ok(r.newValidSamples.cumulativeThroughDay >= previous);
    previous = r.newValidSamples.cumulativeThroughDay;
    for (const t of r.maturityLabels.trainingEligibleSample) assert.ok(t.targetDate <= r.day);
    assert.equal(r.maturityLabels.noFutureDataPollution, true);
  }
});

test('只有已成熟、合法、独立记录进入训练；T+ 期限原复盘引擎无独立源档时如实拒绝', () => {
  const example = ledger.dailyReports.find(r => r.maturityLabels.review[1].originalEngineReceipt?.status === 'invalid-bar');
  assert.ok(example);
  const check = LEDGER.reviewEngineCheck(ctx, queue, example.day, 1);
  assert.equal(check.status, 'invalid-bar');
  assert.equal(check.changePct, null);
  assert.equal(check.rawChangePct, null);
  const last = ledger.dailyReports.at(-1);
  assert.equal(ledger.summary.reviewLegalIndependentLabels, 0);
  assert.ok(ledger.summary.reviewMaturedLabelsLastDay > 0);
  for (const h of LEDGER.REVIEW_HORIZONS) {
    const r = last.maturityLabels.review[h];
    assert.equal(r.legalIndependent, 0);
    assert.equal(r.excluded, r.maturedLabels);
    assert.equal(r.originalEngineReceipt.engine, LEDGER.MODULE.review);
    for (const s of r.sample) { assert.equal(s.legal, false); assert.equal(s.independent, false); }
  }
  assert.equal(ledger.summary.noFutureData, true);
  assert.equal(ledger.summary.futureLeakDays, 0);
});

test('C22 历史错误复利按原算法重演，今日仅可描述标签，四体系竞争如实未评', () => {
  // Captured from 181e14e3 with the original C22 archive. Retain every old
  // arithmetic assertion as a counterexample, including on shallow CI clones.
  const original = require('./fixtures/c22-legacy-overlap-181e14e3.json');
  assert.equal(sha(original), '70daf9da4d87082c547248d8cbd89b865ea99389d1238b1a82313c209682c2da');
  assert.equal(sha(c22), '54f4b5855b943736210bee7290a1b8df740d23c6805444f4018f3aa478562493');
  assert.equal(original.asOf, ledger.lastDay);
  const { competition } = original;
  assert.equal(competition.status, 'descriptive-only');
  assert.equal(competition.samples, 608);
  assert.ok(competition.maxDrawdownPct > 0 && competition.maxDrawdownPct <= 100);
  assert.ok(Number.isFinite(competition.netReturnPct));
  assert.equal(competition.ranking.length, 5);
  assert.equal(competition.fees.caliber, 'assumed-default, formal fee caliber pending');
  // 还原历史错误算式，确认这个负例对应的是五日标签连乘。
  const byDay = new Map();
  for (const s of c22.signals) {
    const start = ctx.dates.indexOf(s.entryDay), t = ctx.dates[start + 4];
    if (!t || t > competition.lastEvidenceDay || !s.netReturnPctByHorizon || !Number.isFinite(s.netReturnPctByHorizon['5'])) continue;
    if (!byDay.has(t)) byDay.set(t, []);
    byDay.get(t).push(s.netReturnPctByHorizon['5']);
  }
  let equity = 10000;
  const curve = [...byDay.keys()].sort().map(d => { equity *= 1 + (byDay.get(d).reduce((a, b) => a + b, 0) / byDay.get(d).length) / 100; return { value: equity }; });
  const perf = performanceStatistics(curve, { initialCash: 10000 });
  assert.equal(competition.observations, perf.observations);
  assert.ok(Math.abs(competition.maxDrawdownPct - perf.maxDrawdownPct) < 1e-3);
  assert.ok(Math.abs(competition.netReturnPct - perf.returnPct) < 1e-3);
  const current = LEDGER.competitionThrough(ctx, ledger.lastDay);
  assert.equal(current.status, 'descriptive-only');
  assert.equal(current.samples, 608);
  assert.equal(current.lastEvidenceDay, competition.lastEvidenceDay);
  assert.deepEqual(current.ranking, competition.ranking);
  assert.deepEqual(current.fees, competition.fees);
  assert.equal(current.overlap.targetDays, competition.observations);
  assert.equal(current.overlap.overlappingAdjacentWindows, 53);
  assert.equal(current.rankingAllowed, false);
  assert.equal(current.netReturnPct, null);
  assert.equal(current.maxDrawdownPct, null);
  assert.deepEqual(ledger.summary.competitionLastDay, current);
  const history = LEDGER.queryLearningDailyHistory(ledger);
  for (const row of history.rows) {
    assert.equal(row.competition.portfolioStatus, 'not-evaluable');
    assert.equal(row.competition.netReturnPct, null);
    assert.equal(row.competition.maxDrawdownPct, null);
    assert.equal(row.competition.rankingAllowed, false);
  }
  const four = strategyCompetition([], { asOf: Date.parse(ledger.lastDay + 'T16:00:00+08:00') + 2000, horizon: 5 });
  assert.equal(four.status, 'not-evaluated');
  assert.equal(ledger.summary.fourSystemCompetition.status, four.status);
  assert.equal(ledger.summary.fourSystemCompetition.reason, four.reason);
});

test('真实因子衰减/可靠性：assessShadowDecay 与 assessFactorReliability 原模块结果', () => {
  const ic = LEDGER.icSeries(ctx);
  assert.equal(ic.length, 108);
  const daily = ic.filter(x => Number.isFinite(x.ic.qlib_cord20)).map(x => ({ day: x.day, ic: x.ic.qlib_cord20 }));
  const direct = assessFactorReliability(daily);
  assert.equal(direct.days, 108);
  assert.equal(ledger.summary.factorReliability.qlib_cord20.days, direct.days);
  assert.ok(Math.abs(ledger.summary.factorReliability.qlib_cord20.meanIC - direct.meanIC) < 1e-6);
  assert.equal(ledger.summary.factorReliability.qlib_cord20.reliable, direct.reliable);
  assert.deepEqual(ledger.summary.factorReliability.qlib_cord20.reasons, direct.reasons);
  const decay = LEDGER.decayForDay(ctx, ic, ledger.lastDay);
  assert.ok(['no-decay-detected', 'insufficient-fresh-evidence', 'decay-alert-unverified'].includes(decay.status));
  assert.equal(decay.canTrade, false);
  assert.equal(decay.productionWeightsChanged, false);
  assert.equal(ledger.dailyReports.at(-1).factorDecay.status, decay.status);
  assert.equal(ledger.summary.decayAlerts, ledger.dailyReports.filter(r => r.factorDecay.alert === true).length);
  for (const r of ledger.dailyReports) {
    assert.equal(r.purification.retiredFormalFactors, 0);
    assert.equal(r.purification.formalWeightsChanged, false);
    assert.equal(r.rules.basis.includes('evaluateFactorHealth'), true);
  }
  assert.equal(ledger.summary.retiredFormalFactors, 0);
  assert.equal(ledger.summary.productionWeightsChanged, false);
  assert.equal(ledger.summary.approvedPromotions, 0);
});

test('日报历史查询与不可恢复项的真实原因、最后有效时点、自动补采和下一条件', () => {
  const one = LEDGER.queryLearningDailyHistory(ledger, { day: '2026-12-25' });
  assert.equal(one.total, 1);
  assert.equal(one.rows[0].versionId, wb128.learning.dailyLearning.dailyReport.at(-1).version.versionId);
  assert.equal(one.rows[0].learningContentVerified, true);
  const range = LEDGER.queryLearningDailyHistory(ledger, { from: '2026-12-01', to: '2026-12-25' });
  assert.equal(range.total, ctx.dates.filter(d => d >= '2026-12-01').length);
  assert.equal(range.returned, range.total);
  assert.equal(LEDGER.queryLearningDailyHistory(ledger, { day: '2026-01-01' }).total, 0);
  const capture = LEDGER.captureRecovery(ctx);
  const gaps = discoverCaptureGaps(path.join(ctx.root, capture.captureDir));
  assert.deepEqual(gaps, { partialDays: [], attemptDays: [], recordedGapDays: [] });
  assert.equal(captureRecoveryPlan({ status: 'unknown', partialCaptureDays: [], attemptDays: [], recordedGapDays: [] },
    { asOf: ctx.lastRealDay, status: 'skip-no-captured-signal-days' }, 'observe').action, capture.plan.action);
  assert.equal(ledger.summary.autoRecaptureAction, capture.plan.action);
  assert.ok(ledger.unavailable.length >= 6);
  for (const item of ledger.unavailable) {
    assert.ok(item.reason, item.item);
    assert.ok(item.lastValidAt, item.item);
    assert.ok(item.autoRecapture, item.item);
    assert.ok(item.nextCondition, item.item);
  }
  assert.equal(ledger.summary.trialBudgetArchiveEvidence, 'empty-input');
  assert.match(ledger.unavailable.find(x => x.item.includes('持久原试验记录')).reason, /assessGlobalTrialBudget 返回 empty-input/);
  assert.match(ledger.unavailable.find(x => x.item.includes('真实预注册候选')).reason, /固定种子配置协议无效/);
  assert.match(ledger.unavailable.find(x => x.item.includes('影子审批回执')).reason, /影子回执字段不符/);
  assert.match(ledger.unavailable.find(x => x.item.includes('四体系')).reason, /共同样本/);
  assert.ok(ledger.summary.manifestLineageRefusal.length > 0);
  assert.equal(ledger.dailyReports.every(r => r.version.realRollbackVerified === false), true);
});

'use strict';
// WB-127 · 长版总任务书六大类统一闭环与 1229 项同步收口的真实性复验。
// 全部断言针对真实运行既有模块的输出与真实落盘档案（含 SHA256），不接受自报布尔。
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
const V = path.join(ROOT, 'docs/validation');
const C = require('../src/core/total-taskbook-closure-runtime.cjs');
const I = require('../src/core/fayo-integration-runtime.cjs');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const d = C.buildClosure(ROOT, { today: '2026-12-26' });

test('一、统一数据底座：真实历史档案合同零违规、主备与覆盖真实可核', () => {
  const f = d.foundation;
  assert.equal(f.sameSourceUnadjustedContract, true);
  assert.deepEqual(f.contractViolations, []);
  assert.equal(f.barsChecked, 9336);
  assert.equal(f.symbols, 24);
  assert.equal(f.tradeDates, 389);
  assert.equal(f.historyCoverage.complete, true);
  assert.equal(f.priceAdjustment.mode, 'unadjusted');
  assert.equal(f.primaryBackupReplay.netRecovered, 50);
  assert.equal(f.primaryBackupReplay.unrecovered, 0);
  assert.equal(f.primaryBackupReplay.replayRows, 50);
  assert.ok(f.inputArchives.every(a => a.exists && /^[a-f0-9]{64}$/.test(a.sha256)));
  for (const a of f.inputArchives) assert.equal(sha(path.join(V, a.file)), a.sha256, a.file);
  assert.equal(sha(path.join(V, 'fayo-wb122-real-market-input-20261225.json')),
    f.inputArchives.find(a => a.file === 'fayo-wb122-real-market-input-20261225.json').sha256);
});

test('二、真实历史样本外业务闭环：非零成交、T+1/涨跌停/整手/成本与次日复盘由既有账本真实执行', () => {
  const b = d.business;
  assert.equal(b.inputArchive.exists, true);
  assert.equal(sha(path.join(V, b.inputArchive.file)), b.inputArchive.sha256);
  assert.equal(b.priceBasis, 'unadjusted');
  assert.equal(b.candidate.descriptiveOnly, true);
  assert.equal(b.candidate.formalWeightsChanged, false);
  assert.ok(b.candidate.totalFills > 0, '不得用零成交冒充策略有效');
  assert.ok(b.candidate.buyFills > 0 && b.candidate.sellFills > 0, '买卖两侧都要有真实成交');
  assert.equal(b.candidate.auditOk, true);
  assert.deepEqual(b.candidate.auditErrors, []);
  assert.equal(b.candidate.feeBps, 8);
  assert.equal(b.candidate.sellTaxBps, 5);
  assert.equal(b.candidate.lotSize, 100);
  assert.ok(b.candidate.feeTotal > 0, '交易成本必须真实计入');
  assert.ok(b.candidate.constraintCount > 0, '成交约束应逐条登记');
  assert.ok(b.candidate.constraints.every(c => typeof c.reason === 'string' && c.reason.length > 0));
  assert.ok(b.candidate.closedTrades > 0);
  assert.equal(b.candidate.reviews.length, Math.min(12, b.candidate.reviewCount));
  // WB-128：132 笔平仓不再冒充次日复盘，改由原复盘引擎逐笔真实历史次日核对。
  assert.equal(b.nextDayReview.engine, 'daily-pick-review.reviewOriginalPriceWindow');
  assert.equal(b.nextDayReview.simulatedFillsReviewed, b.candidate.buyFills);
  assert.ok(b.nextDayReview.observed > 100);
  assert.equal(b.nextDayReview.arithmeticMismatches, 0);
  assert.ok(b.candidate.sampleDays > 60);
  assert.equal(b.baseline.useSignal, false);
  assert.ok(b.independentGain && typeof b.independentGain.realizedPnlDiff === 'number', '独立增益须有真实消融对照');
  assert.ok(b.counterEvidence.failureConditions.length >= 3);
  assert.match(b.declaration, /不以零成交或门禁拒绝冒充策略有效/);
});

test('三、公开源码蒸馏：16 策略家族与 64 项因子候选复用既有模块，不晋级正式策略', () => {
  const x = d.distillation;
  assert.equal(x.familyCount, 16);
  assert.equal(x.existingModuleFilesTotal, 32);
  assert.equal(x.existingModulesVerified, 32);
  for (const f of x.families) {
    assert.equal(f.formallyPromoted, false);
    assert.equal(f.mode, 'reuse-existing-module');
    for (const a of f.archives) {
      assert.equal(a.exists, true, a.file);
      assert.equal(sha(path.join(ROOT, a.file)), a.sha256, a.file);
    }
  }
  assert.equal(x.factorGroups.length, 8);
  assert.equal(x.factorGroups.reduce((n, g) => n + g.candidateCount, 0), 64);
  assert.ok(x.existingPackFactorCount > 0);
  assert.equal(x.formallyAcceptedNew, 0);
  assert.ok(x.independentGainVerification.result && typeof x.independentGainVerification.result.realizedPnlDiff === 'number');
});

test('四、内部自主学习：冻结信号、成熟标签、因子净化、影子权重与回滚均不依赖外部大模型', () => {
  const l = d.learning;
  assert.equal(l.externalLlmDependency, false);
  assert.equal(l.frozenCohort.signalCount, 24);
  assert.equal(l.frozenCohort.canTrade, false);
  assert.match(l.frozenCohort.fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(l.forwardObservation.recordCount, 24);
  assert.deepEqual(l.forwardObservation.horizons, [1, 5, 20, 60]);
  assert.ok(l.forwardObservation.observedByHorizon.every(h => h.observed > 0));
  assert.equal(l.factorHealth.weightsChanged, false);
  assert.ok(l.factorHealth.factors.length >= 3);
  assert.equal(l.purification.retiredFormalFactors, 0);
  assert.equal(l.shadowWeight.promoted, 0);
  assert.equal(l.shadowWeight.productionWeightsChanged, false);
  assert.equal(l.shadowWeight.trialBudget.usedTrials, 0);
  assert.equal(l.shadowWeight.trialBudget.maxTrials, 6);
  assert.equal(l.shadowWeight.rollback.available, true);
  assert.deepEqual(l.shadowWeight.rollback.changedFiles, []);
  assert.equal(l.dailyReportDays, 109);
  // WB-128：日报改为逐日真实学习结果，109 份健康结果互不相同、无未来数据。
  assert.ok(l.dailyReport.every(r => r.noFutureData === true && r.asOfKnownData === r.day &&
    r.productionWeightsChanged === false && r.shadowTrial.promoted === 0 &&
    typeof r.version === 'string' && Array.isArray(r.inputQuality) && r.inputQuality.length >= 3));
  assert.equal(new Set(l.dailyReport.map(r => r.version)).size, 109);
  assert.equal(l.strategyEvaluation.descriptiveOnly, true);
});

test('五、架构统一：不新建第二套系统，42 契约/22 池/24 核验点逐项核证', () => {
  const a = d.architecture;
  assert.equal(a.serverJsModified, false);
  assert.equal(a.secondSystemCreated, false);
  assert.deepEqual(a.newHttpRoutes, ['/api/fayo/total-taskbook-closure']);
  assert.equal(a.phoenixContracts.total, 42);
  assert.equal(a.phoenixContracts.contractsWithMismatches, 0);
  assert.equal(a.phoenixContracts.frontendFieldChecks, 142);
  assert.equal(a.frozenFingerprints.diagnosticImplementationManifest.files, 456);
  assert.equal(a.frozenFingerprints.diagnosticImplementationManifest.fingerprint,
    '43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e');
  assert.equal(a.frozenFingerprints.buildSignalRuleSourceManifest.fingerprint,
    '7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11');
  const p = a.pools22;
  assert.equal(p.count, 22);
  assert.equal(p.mismatchesTotal, 0);
  assert.equal(p.pools.length, 22);
  assert.deepEqual(p.pools.map(x => x.id), Array.from({ length: 22 }, (_, i) => 'POOL' + String(i + 1).padStart(2, '0')));
  assert.equal(p.inRemaining106, 3);
  assert.equal(p.evidenceHitsMatched, p.withProductionReadOnlyReceipt);
  for (const x of p.pools) {
    assert.ok(x.acceptanceObject && x.status, x.id);
    for (const h of x.evidenceHits) assert.equal(h.matches, true, x.id + '/' + h.file);
    if (x.inRemaining106) assert.equal(x.attemptedMethods, 5, x.id + ' 五类等效方案');
  }
  assert.equal(a.radar24Checkpoints.count, 24);
  assert.equal(a.radar24Checkpoints.statuses.length, 24);
  assert.ok(a.radar24Checkpoints.statuses.every(s => typeof s.status === 'string'));
  assert.ok(a.nineWindows.phoenixApiCards >= 40 && a.nineWindows.phoenixApiRoutes >= 195);
  assert.match(a.nineWindows.note, /不臆造/);
  const g = a.phoenixBackendRequirementGroups;
  assert.equal(g.count, 8);
  assert.equal(g.totalIds, 45);
  assert.equal(g.uniqueIds, 41);
  assert.ok(g.itemsWithRealEvidence > 0);
  for (const group of g.groups) {
    assert.equal(group.items.length, group.ids.length, group.id);
    assert.equal(Array.isArray(group.contractIds), true, group.id);
    assert.ok(group.items.every(x => typeof x.status === 'string' && x.evidenceSha256Verified !== undefined), group.id);
    assert.equal(group.technicalPass + group.signedInherited + group.retained, group.ids.length, group.id);
  }
  assert.equal(a.cards40.count, 40);
  assert.equal(a.cards40.apiRoutes, 195);
  assert.ok(a.cards40.targetRoutesInApiIndex > 0);
  assert.ok(a.cards40.cards.every(c => Array.isArray(c.targetRoutes) && c.id));
});

test('六、八阶段/24 核验点/1229 项原编号同步收口，最少必要操作集中列明', () => {
  const a = d.acceptance;
  assert.equal(a.totalOriginalItems, 1229);
  assert.equal(a.formallySignedInherited, 949);
  assert.equal(a.technicalAcceptancePass, 174);
  assert.equal(a.formalSignoffRegistrationSubmitted, 4);
  assert.equal(a.remainingUnresolved, 106);
  assert.equal(a.phases8.length, 8);
  assert.equal(a.checkpoints24.count, 24);
  assert.equal(a.resolutionAttempts106, 106);
  assert.deepEqual(a.remainingByVerdict, { 'owner-action-required': 96, 'future-real-event-required': 9, 'external-authorization-required': 1 });
  assert.equal(a.minimalActions.length, 3);
  assert.equal(a.minimalActions.reduce((n, m) => n + m.count, 0), 106);
  assert.ok(a.minimalActions.every(m => m.action.length > 10));
  assert.equal(a.thisRoundNoNewFormalSignoff, 0);
});

test('正式只读入口复用同一主链门禁，六大类可按摘要/明细/分节只读查询', () => {
  assert.ok(I.ROUTES.includes(C.ROUTE));
  const u = s => new URL('http://x' + s);
  const base = '/api/fayo/total-taskbook-closure';
  const s = I.replyFor(ROOT, base, u(base), 'edit');
  assert.equal(s.status, 200);
  assert.equal(s.body.ok, true);
  assert.equal(s.body.summary.businessTotalFills, d.summary.businessTotalFills);
  assert.equal(s.body.minimalNecessaryActions.length, 3);
  assert.equal(s.body.phases8.length, 8);
  const detail = I.replyFor(ROOT, base, u(base + '?view=detail'), 'edit');
  assert.equal(detail.status, 200);
  assert.equal(detail.body.business.candidate.totalFills, d.summary.businessTotalFills);
  const section = I.replyFor(ROOT, base, u(base + '?section=learning'), 'edit');
  assert.equal(section.status, 200);
  assert.equal(section.body.data.dailyReportDays, 109);
  const bad = I.replyFor(ROOT, base, u(base + '?section=unknown'), 'edit');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'SECTION_UNKNOWN');
  const view = I.replyFor(ROOT, base, u(base), 'view');
  assert.equal(view.status, 403);
  assert.equal(view.body.error.code, 'PERMISSION_DENIED');
  assert.equal(view.body.state, 'rejected');
  assert.equal(view.body.data, null);
});

test('WB-127 闭环证据落盘且与真实运行时输出一致', () => {
  const f = 'fayo-wb127-total-taskbook-closure-20261226.json';
  const p = path.join(V, f);
  assert.ok(fs.existsSync(p));
  const e = JSON.parse(fs.readFileSync(p, 'utf8'));
  assert.equal(e.schemaVersion, 1);
  // WB-128 是新批次，WB-127 证据保持原历史标题；核其原有分母字段与当前运行时一致。
  assert.match(e.title, /WB-127/);
  assert.match(d.title, /WB-128/);
  assert.equal(e.date, d.date);
  for (const k of ['foundationContractsOk', 'barsChecked', 'businessTotalFills', 'businessAuditOk',
    'familyCount', 'dailyReportDays', 'totalOriginalItems', 'formallySignedInherited',
    'technicalAcceptancePass', 'remainingUnresolved']) assert.equal(e.summary[k], d.summary[k], k);
  assert.equal(e.business.candidate.totalFills, d.business.candidate.totalFills);
  assert.equal(e.acceptance.remainingUnresolved, 106);
  assert.ok(e.evidenceSha256.length >= 5);
  for (const h of e.evidenceSha256) assert.equal(sha(path.join(V, h.file)), h.sha256, h.file);
});

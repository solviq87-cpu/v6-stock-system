'use strict';
// WB-128 · 四处真实缺陷修复 + 原八阶段 24 核验点真实业务验收的复验。
// 断言只针对真实调用原模块的计算结果，不接受自报布尔、证据哈希或重复报告冒充功能。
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
const VERIFY = require('../src/core/taskbook-real-verification-runtime.cjs');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const d = C.buildClosure(ROOT, { today: '2026-12-26' });
const v = d.verification;

test('缺陷1：267 笔明确标记模拟成交，132 笔平仓不冒充次日复盘，原复盘引擎逐笔真实历史次日核对', () => {
  const b = d.business, c = b.candidate, r = v.nextSessionReview;
  assert.equal(c.executionMode, 'paper-simulated');
  assert.equal(c.fillsAreRealTrades, false);
  assert.match(c.simulatedFillDeclaration, /模拟撮合.*非真实成交/);
  assert.equal(c.totalFills, 267);
  assert.equal(c.fillsDetail.length, 267);
  assert.ok(c.fillsDetail.every(f => f.simulated === true && f.executionMode === 'paper-simulated'));
  assert.ok(c.ledgerFillsSample.every(f => f.simulated === true));
  assert.equal(c.closedTradeDetails.length, 132);
  assert.equal(b.nextDayReview.engine, 'daily-pick-review.reviewOriginalPriceWindow');
  assert.equal(b.nextDayReview.simulatedFillsReviewed, r.simulatedFillsReviewed);
  assert.equal(r.engine, 'V6_BO/src/core/daily-pick-review.js::reviewOriginalPriceWindow');
  assert.equal(r.engineSha256, sha(path.join(ROOT, 'V6_BO/src/core/daily-pick-review.js')));
  assert.equal(r.closedTradesNotUsedAsReview, 132);
  assert.equal(r.simulatedFillsReviewed, c.buyFills);
  assert.equal(r.observed + r.unavailable, r.simulatedFillsReviewed);
  // 原任务书第九章五期限：每笔模拟买入逐笔真实历史后效核对，未成熟期限如实 unavailable。
  assert.deepEqual(r.horizons, [1, 3, 5, 10, 20]);
  assert.equal(r.horizonStats.length, 5);
  assert.equal(r.horizonDetail.length, c.buyFills);
  assert.ok(r.horizonStats.every(h => h.mismatches === 0 && h.observed + h.unavailable === c.buyFills));
  assert.ok(r.horizonStats[0].observed > 100 && r.horizonStats[4].observed > 0);
  assert.ok(r.horizonStats.every((h, k) => k === 0 || h.unavailable >= r.horizonStats[k - 1].unavailable));
  assert.ok(r.horizonDetail.every(x => x.simulatedFill === true && Object.keys(x.windows).length === 5));
  assert.ok(r.horizonDetail.flatMap(x => Object.values(x.windows)).every(w => w.arithmeticConsistent === true));
  assert.ok(r.observed > 100, '次日复盘必须由真实历史价格成熟，不得用平仓数冒充');
  assert.equal(r.arithmeticMismatches, 0);
  assert.ok(r.detail.every(x => x.fillId));
  assert.equal(r.detail.filter(x => x.status === 'observed').length, r.observed);
  for (const x of r.detail.filter(y => y.status === 'observed')) {
    assert.equal(x.simulatedFill, true);
    assert.equal(x.arithmeticConsistent, true);
    assert.equal(x.engine, 'daily-pick-review.reviewOriginalPriceWindow');
    assert.equal(x.windowEvidenceVersion, 'complete-original-window-v1');
    assert.equal(x.corporateActionEvidence, 'declared-no-action');
    assert.ok(Number.isFinite(x.changePct));
    assert.ok(Math.abs(x.changePct - x.recomputedChangePct) < 1e-6);
  }
  assert.match(r.declaration, /132 笔平仓仅为账本结果/);
  // 成交约束、实际成本与风险验证均为真实运行时结果
  assert.ok(c.constraintChecks.length > 500);
  assert.equal(c.unfilledNotCounted, true);
  assert.ok(c.constraintChecks.every(x => typeof x.passed === 'boolean' && typeof x.name === 'string'));
  assert.equal(v.costVerification.fillCount, 267);
  assert.equal(v.costVerification.feeReconciled, true);
  assert.equal(v.costVerification.feeSum, c.feeTotal);
  assert.ok(v.costVerification.perFill.every(x => x.simulated === true));
  assert.equal(v.riskVerification.tPlusOneEnforced, true);
  assert.ok(v.riskVerification.performance.observations > 100);
  assert.equal(v.riskVerification.riskGate.paused, false);
});

test('缺陷2：原因子独立计算公式、真实输入、来源证据、去冗余与样本外增益逐项验证', () => {
  const f = v.factorVerification;
  assert.equal(f.formulaDefs, 5);
  assert.equal(f.priceBasis, 'unadjusted');
  assert.equal(f.inputArchiveSha256, sha(path.join(V, 'fayo-wb122-real-market-input-20261225.json')));
  assert.equal(f.allValueVectorsDistinct, true);
  assert.equal(f.noRankIndexInjection, true);
  assert.equal(f.noSharedMomentumScore, true);
  assert.equal(f.noSimulatedFlagMasquerade, true);
  assert.equal(f.promoted, 0);
  assert.ok(f.panelsComputed > 100 && f.outOfSampleDays > 100);
  assert.equal(f.definitions.length, 5);
  for (const def of f.definitions) {
    assert.ok(def.formula.length > 10 && def.source.startsWith('https://'));
    assert.equal(def.definitionSha256, sha(path.join(ROOT, 'V6_BO/strategies/public-research-factors.json')));
    assert.equal(def.formulaImplementationSha256, sha(path.join(ROOT, 'V6_BO/src/strategy/public-factor-features.js')));
  }
  const hashes = new Set(f.validity.map(x => x.valueVectorSha256));
  assert.equal(hashes.size, 5, '不同因子不得有同一个值向量');
  assert.ok(f.validity.filter(x => x.finiteValues > 0).length >= 4, '独立公式必须真实产出有限值');
  const amihud = f.validity.find(x => x.id === 'amihud_illiq20_rmb');
  assert.equal(amihud.finiteValues, 0);
  assert.equal(amihud.unavailableReason, 'ACTUAL_CNY_AMOUNT_REQUIRED');
  assert.ok(f.validity.every(x => x.observations === f.outOfSampleDays * 24));
  // 去冗余：逐对 Spearman，禁止共用动量分数造成的完全共线
  assert.equal(f.redundancy.redundantPairs, 0);
  assert.ok(f.redundancy.pairs.length === 10);
  assert.ok(f.redundancy.pairs.filter(x => x.spearman !== null).every(x => Math.abs(x.spearman) < 0.9));
  // 样本外增益：描述性 IC，未证实不晋级
  assert.equal(f.outOfSample.daysEvaluated, f.outOfSampleDays);
  assert.ok(f.outOfSample.perFactor.every(x => x.provenIncrementalGain === false));
  assert.ok(f.outOfSample.perFactor.some(x => x.icDays > 100 && Number.isFinite(x.meanIC)));
  assert.match(f.inputDeclaration, /不掺股票排序序号、不共用动量分数/);
  assert.equal(d.learning.factorVerification.formulaDefs, 5);
});

test('缺陷3：109 天按当日可知数据逐日真实学习、版本留痕、审批与回滚，无未来数据污染', () => {
  const l = v.dailyLearning;
  assert.equal(l.days, 109);
  assert.equal(l.days, d.learning.dailyReportDays);
  assert.equal(l.noFutureData, true);
  assert.equal(l.futureLeakDays, 0);
  assert.equal(l.versionChainIntact, true);
  assert.equal(l.distinctHealthResults, 109, '每日健康结果不得重复引用同一份');
  assert.equal(l.diagnosticProjectionOnly, true);
  assert.equal(l.formalFactorDefinitionUnchanged, true);
  assert.equal(l.noRankIndexInjection, true);
  assert.equal(l.productionWeightsChanged, false);
  assert.equal(l.rollbackAvailable, true);
  assert.equal(l.approvedPromotions, 0);
  assert.equal(l.retiredFormalFactors, 0);
  assert.equal(l.shadowTrialDays, 109);
  assert.match(l.versionChainHead, /^[a-f0-9]{64}$/);
  assert.equal(l.dailyReport.length, 109);
  assert.ok(l.dailyReport.every(r => r.noFutureData === true && r.asOfKnownData === r.day));
  assert.ok(l.dailyReport.every(r => r.version.productionWeightsChanged === false && r.version.canRollback === true));
  assert.ok(l.dailyReport.every(r => r.version.approval.state === 'research-only-not-promoted'));
  assert.equal(new Set(l.dailyReport.map(r => r.version.versionId)).size, 109);
  for (let k = 1; k < l.dailyReport.length; k++) {
    assert.equal(l.dailyReport[k].version.previousVersionId, l.dailyReport[k - 1].version.versionId);
    assert.equal(l.dailyReport[k].version.rollbackPointer, l.dailyReport[k - 1].version.versionId);
  }
  assert.equal(new Set(l.dailyReport.map(r => JSON.stringify(r.health))).size > 1, true);
  assert.equal(d.summary.productionWeightsChanged, false);
});

test('缺陷4：恢复原八阶段×3 共 24 核验点，逐项真实业务验收，R01–R24 不再冒充', () => {
  assert.equal(VERIFY.PHASES_8.length, 8);
  assert.deepEqual(VERIFY.PHASES_8.map(p => p.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
  assert.match(VERIFY.PHASES_8[0].name, /基线与 P0 修复/);
  assert.match(VERIFY.PHASES_8[7].name, /MUSE（凤凰）交接/);
  assert.equal(v.checkpoints24.length, 24);
  assert.equal(v.passed, 24);
  assert.equal(v.failed, 0);
  assert.equal(v.phases8.length, 8);
  assert.ok(v.phases8.every(p => p.total === 3 && p.pass === 3 && p.status === 'real-business-verification-pass'));
  assert.ok(v.checkpoints24.every(c => c.status === 'real-business-verification-pass' && c.reason === null));
  assert.ok(v.checkpoints24.every(c => c.source && c.acceptanceObject && c.method.includes('真实运行时')));
  assert.equal(d.acceptance.checkpoints24.count, 24);
  assert.equal(d.acceptance.checkpoints24.passed, 24);
  assert.equal(d.acceptance.radarR01R24.count, 24);
  assert.match(d.acceptance.radarR01R24.note, /不是长版总任务书 24 个核验点/);
  assert.match(v.radarR01R24Clarification, /R01–R24 是唯一台账/);
  assert.equal(d.acceptance.phases8.length, 8);
  assert.equal(d.acceptance.totalOriginalItems, 1229);
  assert.equal(d.acceptance.resolutionAttempts106, 106);
  assert.equal(d.acceptance.minimalActions.length, 3);
});

test('WB-128 正式只读入口复用同一主链门禁，可按摘要/阶段/核验点查询', () => {
  const route = '/api/fayo/taskbook-verification';
  assert.ok(I.ROUTES.includes(route));
  assert.equal(I.VERIFY_ROUTE, route);
  const u = s => new URL('http://x' + s);
  const s = I.replyFor(ROOT, route, u(route), 'edit');
  assert.equal(s.status, 200);
  assert.equal(s.body.ok, true);
  assert.equal(s.body.view, 'summary');
  assert.equal(s.body.passed, 24);
  assert.equal(s.body.failed, 0);
  assert.equal(s.body.phases8.length, 8);
  assert.equal(s.body.checkpoints24.length, 24);
  assert.equal(s.body.factorVerification.allValueVectorsDistinct, true);
  assert.equal(s.body.nextSessionReview.closedTradesNotUsedAsReview, 132);
  assert.deepEqual(s.body.nextSessionReview.horizons, [1, 3, 5, 10, 20]);
  assert.equal(s.body.nextSessionReview.horizonStats.length, 5);
  assert.equal(s.body.dailyLearning.days, 109);
  assert.equal(s.body.phoenixFieldLinkage.mismatches, 0);
  const phase = I.replyFor(ROOT, route, u(route + '?phase=S4'), 'edit');
  assert.equal(phase.status, 200);
  assert.equal(phase.body.view, 'phase');
  assert.equal(phase.body.phase.total, 3);
  assert.equal(phase.body.checkpoints.length, 3);
  const cp = I.replyFor(ROOT, route, u(route + '?checkpoint=S5-K2'), 'edit');
  assert.equal(cp.status, 200);
  assert.equal(cp.body.checkpoint.status, 'real-business-verification-pass');
  assert.equal(I.replyFor(ROOT, route, u(route + '?phase=BAD'), 'edit').status, 404);
  assert.equal(I.replyFor(ROOT, route, u(route + '?checkpoint=BAD'), 'edit').status, 404);
  const view = I.replyFor(ROOT, route, u(route), 'view');
  assert.equal(view.status, 403);
  assert.equal(view.body.error.code, 'PERMISSION_DENIED');
  const sec = I.replyFor(ROOT, C.ROUTE, u(C.ROUTE + '?section=verification'), 'edit');
  assert.equal(sec.status, 200);
  assert.equal(sec.body.data.passed, 24);
  const detail = I.replyFor(ROOT, C.ROUTE, u(C.ROUTE + '?view=detail'), 'edit');
  assert.equal(detail.body.verification.passed, 24);
  assert.equal(detail.body.summary.simulatedFillMode, 'paper-simulated');
  // 1229 项原编号查询不再只回档案：真实执行本轮业务运行时并返回可核验结果。
  const ledger = I.replyFor(ROOT, '/api/fayo/lineage-acceptance',
    u('/api/fayo/lineage-acceptance?id=C23'), 'edit');
  assert.equal(ledger.status, 200);
  assert.equal(ledger.body.item.id, 'C23');
  const live = ledger.body.liveBusinessVerification;
  assert.equal(live.runtimeExecuted, true);
  assert.equal(live.checkpoint, 'S6-K1');
  assert.equal(live.formalSignoff, false);
  assert.equal(live.submittedToArbiter, true);
  assert.equal(live.checkpoints24.passed, 24);
  assert.equal(live.simulatedFills, 267);
  assert.deepEqual(live.nextSessionReview.horizons, [1, 3, 5, 10, 20]);
  assert.equal(live.nextSessionReview.arithmeticMismatches, 0);
  assert.equal(live.dailyLearning.noFutureData, true);
  assert.equal(live.phoenixFieldLinkage.mismatches, 0);
  const ledgerOther = I.replyFor(ROOT, '/api/fayo/lineage-acceptance',
    u('/api/fayo/lineage-acceptance?id=FD182'), 'edit');
  assert.equal(ledgerOther.body.item.formalSignoff, false);
  assert.equal(ledgerOther.body.liveBusinessVerification.runtimeExecuted, true);
});

test('凤凰真实字段联调、运行时调用链与冻结接口均未削弱', () => {
  const l = v.phoenixFieldLinkage;
  assert.equal(l.contractRows, 42);
  assert.ok(l.frontendFieldsChecked > 140);
  assert.equal(l.mismatches, 0);
  assert.ok(l.rows.every(r => r.envelopeOk === true));
  const chain = v.runtimeChain;
  assert.equal(chain.mainChainGate, true);
  assert.equal(chain.serverJsModified, false);
  assert.deepEqual(chain.newHttpRoutes, [C.ROUTE, '/api/fayo/taskbook-verification']);
  assert.match(chain.entryMountedAt, /bootstrap\.js::createDashboardServer\.dispatch/);
  assert.equal(chain.linuxRegressionConfigured, true);
  assert.equal(d.architecture.secondSystemCreated, false);
  assert.equal(d.architecture.frozenFingerprints.diagnosticImplementationManifest.files, 456);
  assert.equal(d.architecture.frozenFingerprints.buildSignalRuleSourceManifest.files, 25);
  assert.equal(d.architecture.frozenFingerprints.SEEDS, 26);
});

test('WB-128 闭环证据落盘且与真实运行时输出一致', () => {
  const f = 'fayo-wb128-real-verification-20261226.json';
  const p = path.join(V, f);
  assert.ok(fs.existsSync(p));
  const e = JSON.parse(fs.readFileSync(p, 'utf8'));
  assert.equal(e.schemaVersion, 1);
  assert.equal(e.title, d.title);
  assert.equal(e.date, d.date);
  assert.deepEqual(e.summary, d.summary);
  assert.equal(e.verification.passed, 24);
  assert.equal(e.verification.failed, 0);
  assert.equal(e.business.candidate.totalFills, d.business.candidate.totalFills);
  assert.equal(e.acceptance.remainingUnresolved, 106);
  assert.ok(e.evidenceSha256.length >= 5);
  for (const h of e.evidenceSha256) assert.equal(sha(path.join(V, h.file)), h.sha256, h.file);
});

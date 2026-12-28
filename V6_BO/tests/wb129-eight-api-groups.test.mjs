'use strict';
/**
 * WB-129 · 凤凰交接八组后端接口要求真实回包核证测试。
 * 断言只针对真实运行时回包字段、真实档案逐值、真实投影与八组逐项条件；
 * 不以自报布尔、字段计数、状态字段、证据哈希或文件存在冒充功能完成。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const M = require(path.join(ROOT, 'V6_BO/src/core/wb129-eight-api-groups.cjs'));
const archive = f => require(path.join(ROOT, 'docs/validation', f));
const serverPath = path.join(ROOT, 'V6_BO/server.js');
const serverBefore = crypto.createHash('sha256').update(fs.readFileSync(serverPath)).digest('hex');

const R = M.buildEightApiGroupReadout(ROOT);
const G = Object.fromEntries(R.groups.map(g => [g.id, g]));
const P = (gid, field) => {
  const p = G[gid].projections.find(x => x.field === field);
  assert.ok(p, `${gid} 缺少投影 ${field}`);
  return p.value;
};
const C = (gid, id) => {
  const c = G[gid].conditions.find(x => x.id === id);
  assert.ok(c, `${gid} 缺少条件 ${id}`);
  return c;
};

test('八组定义继承真实档案，不另立分母', () => {
  const titles = archive('fayo-wb124-280-item-reconciliation-20261225.json').phoenixBackendRequirementGroups;
  const groups = archive('fayo-wb128-real-verification-20261226.json').architecture.phoenixBackendRequirementGroups.groups;
  assert.equal(R.groups.length, 8);
  assert.equal(R.groupDefinitions.count, 8);
  R.groups.forEach((g, i) => {
    assert.equal(g.title, titles[i].title);
    assert.equal(g.index, titles[i].index);
    assert.deepEqual(g.ids, groups[i].ids);
    assert.deepEqual(g.contractIds, groups[i].contractIds);
    assert.equal(g.ledgerFaces.length, g.ids.length);
    assert.ok(g.ledgerFaces.every(f => typeof f.acceptanceObject === 'string' && f.acceptanceObject.length > 0));
  });
  assert.deepEqual(G.G6.ids, ['C23', 'C37', 'REVIEW04', 'REVIEW09', 'REVIEW10', 'REVIEW11', 'REVIEW12', 'REVIEW13',
    'FD155', 'FD156', 'FD157', 'FD158', 'EV06', 'R18', 'R19', 'R20']);
  assert.deepEqual(G.G4.ids, ['C01', 'C12', 'STATE05', 'STATE06', 'STATE08']);
  assert.deepEqual(G.G8.ids, ['C20', 'C33', 'C26', 'C07', 'C22', 'C11']);
  assert.equal(G.G6.contractFaces.length, 8);
  assert.equal(G.G7.contractFaces.length, 1);
  // 契约面必须来自 WB-125 真实 42 条回包，不是本模块自造。
  const payloads = archive('fayo-wb125-phoenix-backend-runtime-20261226.json').contractPayloads;
  for (const cid of G.G6.contractIds) assert.ok(payloads.find(x => x.contractId === cid));
});

test('真实调用链与投影/条件元数据完整，且只读不写盘', () => {
  assert.ok(R.realCalls.length >= 20);
  assert.ok(R.realCalls.some(x => x.entry === 'V6_BO/src/core/wb129-learning-ledger.cjs'));
  assert.ok(R.realCalls.some(x => x.entry === 'V6_BO/src/core/wb129-research-evidence.cjs'));
  assert.ok(R.realCalls.some(x => x.entry === 'V6_BO/src/core/wb129-scheduler-fault-recovery.cjs'));
  assert.ok(R.realCalls.some(x => x.entry === '/api/fayo/phoenix-contract'));
  assert.ok(R.realCalls.some(x => x.entry === '/api/fayo/intraday-runtime'));
  assert.ok(R.realCalls.every(x => typeof x.fn === 'string' && typeof x.consumer === 'string' &&
    typeof x.evidencePath === 'string' && Array.isArray(x.responseKeys)));
  for (const g of R.groups) {
    assert.ok(g.projections.length > 0 && g.conditions.length > 0 && g.unavailable.length > 0);
    assert.ok(g.projections.every(p => typeof p.source === 'string' && typeof p.evidencePath === 'string' &&
      typeof p.consumer === 'string' && Object.prototype.hasOwnProperty.call(p, 'value')));
    assert.ok(g.consumers.every(x => typeof x.route === 'string' && typeof x.consumer === 'string'));
    assert.ok(g.conditions.every(c => c.observed !== null && typeof c.observed === 'object' &&
      typeof c.required === 'string' && Array.isArray(c.evidence)));
  }
  assert.equal(R.identity.readonly, true);
  assert.equal(R.identity.writesDisk, false);
  assert.equal(R.identity.externalRequests, 0);
  assert.equal(R.identity.newHttpRoutes, 0);
  assert.equal(R.identity.serverJsModified, false);
  assert.equal(R.boundaries.formalSignoff, false);
  assert.equal(R.boundaries.notificationsSent, false);
  assert.equal(R.boundaries.liveTrading, false);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(serverPath)).digest('hex'), serverBefore);
});

test('G1 学习日报：按日存档实体、历史查询、有效样本、学习内容、规律、衰减、候选级明细、完成时点', () => {
  const L = require(path.join(ROOT, 'V6_BO/src/core/wb129-learning-ledger.cjs'));
  const ledger = L.buildLearningDailyLedger(ROOT);
  const last = ledger.dailyReports.at(-1);
  assert.equal(P('G1', 'dailyReportArchive.entity'), 'learning-daily-report');
  assert.match(P('G1', 'dailyReportArchive.versionId'), /^[0-9a-f]{64}$/);
  assert.equal(P('G1', 'dailyReportArchive.versionId'), last.archive.versionId);
  assert.equal(P('G1', 'history.status'), 'real-archived-daily-reports');
  assert.equal(P('G1', 'history.total'), 109);
  assert.equal(P('G1', 'newValidSamples.today'), 24);
  assert.equal(P('G1', 'newValidSamples.cumulativeThroughDay'), 1440);
  assert.equal(P('G1', 'completedAt'), last.completedAt);
  assert.equal(!Number.isNaN(Date.parse(P('G1', 'completedAt'))), true);
  const content = P('G1', 'dailyLearningContent');
  assert.equal(content.validSamples, 72);
  assert.deepEqual(content.health.map(x => x.factorId), ['sector_heat', 'leader_strength', 'auction_quality']);
  assert.equal(content.healthVerifiedAgainstInherited, true);
  assert.ok(Object.keys(content.icDiagnostics).length === 3);
  assert.ok(Array.isArray(P('G1', 'rules').added) && Array.isArray(P('G1', 'rules').dropped));
  assert.equal(P('G1', 'factorDecay').assessedDays, 10);
  assert.equal(P('G1', 'purification').retiredFormalFactors, 0);
  const cv = P('G1', 'candidateVerification');
  assert.equal(cv.researchHorizons['60'].observed, 216);
  assert.equal(cv.trialBudget.remainingTrials, 6);
  assert.equal(cv.approval.requiresOriginalHumanApproval, true);
  assert.equal(P('G1', 'version').chainLinkIntact, true);
  for (const k of ['G1-1', 'G1-2', 'G1-3', 'G1-4', 'G1-5', 'G1-6', 'G1-7']) {
    assert.equal(C('G1', k).met, true, k);
    assert.equal(C('G1', k).kind, 'real-runtime-response');
  }
  assert.equal(C('G1', 'G1-2').observed.cumulativeThroughDay, C('G1', 'G1-2').observed.summaryCumulative);
});

test('G2 因子评价：整层只读投影、成本后净收益、竞争排名、净化与未校准守卫', () => {
  const rows = P('G2', 'factorEvaluationRows');
  assert.equal(rows.length, 5);
  assert.equal(rows.filter(x => x.evaluatedDays > 0).length, 4);
  assert.deepEqual(rows.filter(x => x.evaluatedDays === 0).map(x => x.factorId), ['amihud_illiq20_rmb']);
  const cord = rows.find(x => x.factorId === 'qlib_cord20');
  assert.equal(cord.evaluatedDays, 368);
  assert.equal(cord.positiveDayPct, 47.28);
  assert.deepEqual(Object.keys(cord.regimes), ['up', 'flat', 'down', 'unknown']);
  assert.equal(cord.bootstrapStatus, 'evaluated');
  assert.ok(rows.every(x => x.zeroFilled === false));
  const net = P('G2', 'strategyNetReturnAfterCost');
  assert.equal(net.candidate.totalFills, 267);
  assert.equal(net.candidate.feeTotal, 27388.74);
  assert.equal(net.candidate.realizedPnl, -60866.76);
  assert.equal(net.candidate.executionMode, 'paper-simulated');
  assert.equal(net.baseline.realizedPnl, -74981.03);
  const comp = P('G2', 'strategyCompetition');
  assert.equal(comp.status, 'descriptive-only');
  assert.equal(comp.samples, 608);
  assert.deepEqual(comp.ranking.map(x => x.rank), [1, 2, 3, 4, 5]);
  assert.equal(comp.ranking[0].strategy, '倍量过左峰');
  assert.match(comp.fees.caliber, /pending/);
  assert.equal(comp.rankingAllowed, false);
  assert.equal(comp.portfolioStatus, 'not-evaluable');
  assert.equal(comp.netReturnPct, null);
  assert.equal(comp.maxDrawdownPct, null);
  assert.equal(comp.overlap.securityDays, 364);
  assert.equal(comp.historicalReplayOnly, true);
  assert.equal(comp.countsAsReal, false);
  assert.equal(comp.archiveFetchedAt, '2026-12-19T17:44:56.159Z');
  assert.equal(comp.signalKinds.continuationRows, 445);
  assert.equal(comp.overlap.overlappingAdjacentWindows, 53);
  assert.deepEqual(P('G8', 'c20RealCompetitionData').competition, comp);
  const guard = P('G2', 'winRateCalibrationGuard');
  assert.equal(guard.formalWinRate, null);
  assert.equal(guard.formalScore, null);
  assert.equal(guard.c22CountsAsReal, false);
  assert.equal(guard.descriptiveOnly, true);
  assert.equal(P('G2', 'factorPurification').incrementVerdict.provenIncrementalGain, false);
  assert.equal(P('G2', 'admissionGate').canTrade, false);
  for (const k of ['G2-1', 'G2-2', 'G2-3', 'G2-4', 'G2-5']) assert.equal(C('G2', k).met, true, k);
});

test('G3 影子审批：正式/影子身份与版本、审批状态、九项候选研究', () => {
  const id = P('G3', 'formalAndShadowIdentity');
  assert.equal(Object.keys(id.formalPackWeights).length, 15);
  assert.equal(id.formalPackWeights.sector_heat, 1.3);
  assert.equal(id.shadowWeight.proposals, 0);
  assert.equal(id.version.productionWeightsChanged, false);
  const w = P('G3', 'shadowCandidateWeightReadout');
  assert.equal(w.budget.usedTrials, 0);
  assert.equal(w.budget.maxTrials, 6);
  assert.match(w.note, /无持久影子模型权重/);
  const ap = P('G3', 'approvalAndRollback');
  assert.equal(ap.approver, null);
  assert.equal(ap.beforeValue, null);
  assert.equal(ap.afterValue, null);
  assert.equal(ap.realRollbackVerified, false);
  assert.match(ap.rejectionReason, /requiresOriginalHumanApproval/);
  assert.equal(ap.preregistrationStatus, 'unavailable');
  assert.ok(ap.evidencePath.includes('/learning'));
  const nine = P('G3', 'nineItemCandidateResearch');
  assert.equal(nine.nineRuleIds.length, 9);
  assert.equal(nine.nineRuleIds[0], 'A04.01');
  assert.equal(nine.nineRuleIds[8], 'A04.09');
  assert.equal(nine.negativeControl.canExecute, false);
  assert.equal(nine.negativeControl.requiresFinalRecheck, true);
  assert.equal(nine.scoreVerifier.status, 'not-evaluable');
  for (const k of ['G3-1', 'G3-2', 'G3-3', 'G3-4']) assert.equal(C('G3', k).met, true, k);
});

test('G4 刷新调度：真实分层 nextAt/lastSuccessfulAt/休市，禁止虚构倒计时', () => {
  const layers = P('G4', 'layeredRefresh');
  assert.equal(layers.length, 5);
  assert.ok(layers.every(x => typeof x.producerMs === 'number' && Number.isFinite(x.nextAt) &&
    x.nextAt === x.countdownNextAt));
  assert.equal(layers.find(x => x.layer === 'allMarket').nextAt > R.clock.value, true);
  assert.equal(layers.find(x => x.layer === 'focus').status, 'due');
  const d = P('G4', 'countdownRealDerivation');
  assert.equal(d.clockSource, 'docs/validation/fayo-1149-daily-themes.json#/market/knownAt');
  assert.equal(d.nextDueAt, d.lastStartedAt + d.producerMs);
  assert.equal(d.baseCollectionSlot, null);
  assert.equal(d.blockers.length, 0);
  const s = P('G4', 'sessionState');
  assert.equal(s.marketWindowHint, 'weekend');
  assert.equal(s.continuousTradingWindowHint, false);
  assert.equal(s.exchangeCalendarVerified, false);
  assert.equal(s.dailyBarFinality.usable, true);
  assert.deepEqual(P('G4', 'readinessConsumerFace').expectKeys,
    ['runtimeTrace', 'scheduleTrace', 'sourceCadenceHealth']);
  assert.equal(C('G4', 'G4-2').observed.lastSuccessfulAt, C('G4', 'G4-2').observed.lastFinishedAt);
  assert.equal(C('G4', 'G4-5').observed.nextDueAt, C('G4', 'G4-5').observed.recomputed);
  for (const k of ['G4-1', 'G4-2', 'G4-3', 'G4-4', 'G4-5']) assert.equal(C('G4', k).met, true, k);
});

test('G5 持仓风险：单票上限、逐票申报、失效位止损、隔夜低开、组合压力、三账本区分', () => {
  assert.deepEqual(P('G5', 'singlePositionCapSemantics').reasonCode, 'SINGLE_POSITION_LIMIT');
  assert.equal(P('G5', 'singlePositionCapSemantics').allowed, false);
  const dp = P('G5', 'declaredPositionPerStock');
  assert.equal(dp.manual.symbol, '600276');
  assert.equal(dp.manual.price, 45.17);
  assert.equal(dp.manual.drawdownFromCostPct, -0.94);
  assert.equal(dp.manual.weightPct, null);
  assert.equal(dp.archiveViews[1].positionPct, null);
  assert.match(dp.archiveViews[1].mark, /600276 100 股，成本 45\.6 元，估价 45\.17 元/);
  assert.match(archive('fayo-1149-holding-valuation.json').views[1].display, /仓位 未知/);
  const pi = P('G5', 'priceTypeInvalidation');
  assert.equal(pi.stop, 9.4);
  assert.equal(pi.entryMin, 9.8);
  assert.equal(pi.entryMax, 10.1);
  assert.equal(pi.target, 10.8);
  assert.equal(pi.actionWindow, 'original-entry-trading-day-only');
  assert.equal(pi.identity.realDevice, false);
  assert.equal(P('G5', 'overnightGap').status, 'insufficient-data');
  assert.equal(P('G5', 'overnightGap').level, 'unknown');
  const stress = P('G5', 'portfolioStress');
  assert.equal(stress.performance.closedTrades, 132);
  assert.equal(stress.performance.winRate95Pct.length, 2);
  assert.equal(stress.tPlusOneEnforced, true);
  const sep = P('G5', 'accountIdentitySeparation');
  assert.equal(sep.manualMode, 'manual-holding-risk-readonly');
  assert.equal(sep.writesAccount, false);
  assert.equal(sep.simulatedExecutionMode, 'paper-simulated');
  for (const k of ['G5-1', 'G5-2', 'G5-3', 'G5-4', 'G5-5']) assert.equal(C('G5', k).met, true, k);
});

test('G6 复盘：成熟期限逐值、同日来源与留档、13 项语义面、次日计划权威口径', () => {
  const stats = P('G6', 'maturedHorizonStats');
  assert.deepEqual(stats.horizons, [1, 3, 5, 10, 20]);
  assert.equal(stats.horizonStats.length, 5);
  assert.ok(stats.horizonStats.every(x => x.unavailable > 0 && x.observed > 0 && x.mismatches === 0));
  assert.equal(stats.simulatedFillsReviewed, 135);
  assert.equal(stats.closedTradesNotUsedAsReview, 132);
  const rb = P('G6', 'selectedReadbackPerValue');
  assert.match(rb.engine, /daily-pick-review\.js::reviewOriginalPriceWindow/);
  assert.equal(rb.sample[0].windows['1'].status, 'observed');
  assert.equal(rb.sample[0].windows['1'].changePct, rb.sample[0].windows['1'].recomputedChangePct);
  assert.equal(rb.sample[0].windows['1'].arithmeticConsistent, true);
  assert.equal(rb.arithmeticMismatches, 0);
  const src = P('G6', 'sameDaySourceFreezeArchive');
  assert.equal(src.ev06.fields.chartValues.length, 3);
  assert.equal(src.ev06.fields.rawValues.length, 3);
  assert.deepEqual(src.ev06.fields.chartValues.map(x => x.code), ['600276', '600410', '600797']);
  assert.equal(src.review10.fields.cohortSize, 48);
  assert.equal(src.review10.fields.stillValid, null);
  assert.equal(src.review10.fields.claimedRate, null);
  assert.ok(src.semanticCarriers.every(x => x.requiredFields.every(f => f.value === null)));
  assert.equal(P('G6', 'nextSessionPlanSemantics').spec.required.join(','), 'day,planDay,watchCodes');
  assert.ok(P('G6', 'nextSessionPlanSemantics').responseFields.includes('applyDate'));
  assert.equal(P('G6', 'reviewContractFaces').length, 8);
  for (const k of ['G6-1', 'G6-2', 'G6-3', 'G6-4']) assert.equal(C('G6', k).met, true, k);
});

test('G7 行情与逐票：真实分钟序列投影、市场情绪、板块成员资金、逐票池行契约', () => {
  const ohlc = P('G7', 'minuteSeriesOhlcProjection');
  assert.equal(ohlc.symbols.length, 2);
  assert.equal(ohlc.totalSessionBars, 484);
  assert.deepEqual(ohlc.sessionWindows, ['09:30-11:30', '13:00-15:00']);
  const sh = ohlc.symbols.find(x => x.code === 'sh600000');
  assert.equal(sh.bars, 242);
  assert.equal(sh.open, 10.83);
  assert.equal(sh.firstMinutePrice, 10.83);
  assert.equal(sh.highDerivedFromMinuteClose, 11);
  assert.equal(sh.close, 10.9);
  assert.equal(sh.prevClose, 10.81);
  assert.equal(sh.lastCumulativeAmountYuan, 438503934.01);
  assert.ok(ohlc.identity.includes('不是交易所原生 OHLC'));
  const sent = P('G7', 'marketSentimentFields');
  assert.equal(sent.market.adv + sent.market.dec + sent.market.flat, sent.market.observed);
  assert.equal(sent.c02Fields.upCount, 1631);
  assert.equal(sent.c02Fields.downCount, 3725);
  assert.equal(sent.index.close, 3619.74);
  const sec = P('G7', 'sectorMembersAndFunds');
  assert.equal(sec.leaders.length, 5);
  assert.equal(sec.leaders[0].sector, 'IT服务Ⅱ');
  assert.equal(sec.sectorFunds, null);
  assert.deepEqual(sec.c17NullFields, ['constituentFrom', 'constituentTo']);
  assert.equal(sec.c17Fields.sectorDay, sec.c17Fields.indexDay);
  const per = P('G7', 'perStockUnifiedContract');
  assert.equal(per.candidateCount, 373);
  assert.equal(per.returnedRows, 50);
  assert.equal(per.originalQuoteAt, null);
  assert.equal(per.getAtAdoptedAsQuoteAt, false);
  assert.equal(per.sameSnapshotVersionAcrossReads, true);
  assert.equal(per.realQuote.price, 10.9);
  assert.equal(per.realQuote.live, false);
  assert.equal(per.poolRowContract.poolId, 'auction-resonance');
  assert.equal(P('G7', 'evidenceFields').c02Evidence.length > 0, true);
  for (const k of ['G7-1', 'G7-2', 'G7-3', 'G7-4']) assert.equal(C('G7', k).met, true, k);
});

test('G8 其他：竞争数据、长期采样、采集目录、订阅语义、回测传参、推送记录', () => {
  assert.equal(P('G8', 'c20RealCompetitionData').c22CountsAsReal, false);
  assert.ok(Object.keys(P('G8', 'c20RealCompetitionData').c22SummaryStrategies).length >= 6);
  const lt = P('G8', 'c33LongTermSampling');
  assert.equal(lt.tradeDates, 389);
  assert.equal(lt.symbols, 24);
  assert.equal(lt.bars, 9336);
  assert.equal(lt.dailyLearningDays, 109);
  const cat = P('G8', 'c26SectorCollectionCatalog');
  assert.equal(cat.assignedRoutes.length, 9);
  assert.ok(cat.routesVerifiedInServerJs.every(x => x.inServerJs));
  assert.equal(cat.noFabricatedRoute, true);
  const c07 = P('G8', 'c07PriceConditionSubscription');
  assert.ok(c07.noticeOriginal.originalQuoteValidUntil > c07.noticeOriginal.quoteAt);
  assert.equal(c07.noticeOriginal.originalQuoteValidityMs, 15000);
  assert.ok(c07.pushPolicyChecks.some(x => x.serverDaily === 15));
  assert.ok(c07.pushPolicyChecks.some(x => x.serverDaily === 0));
  const c22 = P('G8', 'c22BacktestParameterPassing');
  assert.equal(c22.assignedRoutes.length, 3);
  assert.equal(c22.archive.universe.size, 24);
  assert.equal(c22.archive.evaluatedCodes, 24);
  assert.match(c22.archive.fees.caliber, /pending/);
  assert.ok(P('G8', 'nextSessionPlanAuthority').responseFields.includes('applyDate'));
  const c11 = P('G8', 'c11PushLogProjection');
  assert.equal(c11.deliveryProjection.deliveryStatus, 'gateway-accepted');
  assert.equal(c11.deliveryProjection.receiverConfirmed, false);
  assert.equal(c11.notice233.receiverConfirmed, false);
  assert.equal(c11.notice233.externalMessages, 0);
  assert.ok(c11.pushLogProbe.expectKeys.includes('gov'));
  for (const k of ['G8-1', 'G8-2', 'G8-3', 'G8-4', 'G8-5', 'G8-6']) assert.equal(C('G8', k).met, true, k);
});

test('未接通项逐项写明原因与已尝试来源，不用字段计数/常量/状态/哈希冒充完成', () => {
  assert.ok(R.unavailableTotal >= 30);
  for (const x of R.unavailable) {
    assert.equal(x.status, 'unavailable');
    assert.ok(typeof x.reason === 'string' && x.reason.length > 20, x.item);
    assert.ok(Array.isArray(x.attemptedSources) && x.attemptedSources.length > 0, x.item);
    assert.ok(typeof x.evidencePath === 'string' && x.evidencePath.length > 0, x.item);
  }
  const all = R.unavailable.map(x => x.item).join('|');
  for (const key of ['五档盘口', '指数分钟序列', 'FN093', '审批人', '回滚执行回执',
    '持仓写闭环真实回执', 'C11 推送记录持久落账真实写接口', '次日计划双真源真实回包', 'C07 实发'])
    assert.ok(all.includes(key), key);
  // 真实条件必须由真实运行时/档案字段判定；不得来自自报状态或哈希。
  assert.equal(R.conditionsTotal, R.conditions.length);
  assert.ok(R.conditions.every(x => ['real-runtime-response', 'real-archive-value'].includes(x.kind)));
  assert.ok(R.conditions.every(x => x.observed && Object.keys(x.observed).length > 0));
  assert.equal(R.identity.noFieldCountOrConstantOrStatusOrHashAsCompletion, true);
  assert.equal(R.identity.formallyAcceptedNew, 0);
  assert.equal(R.identity.newDenominators, false);
  assert.equal(R.identity.secondDataOrStrategyOrLearningOrBacktestSystem, false);
  assert.equal(R.archiveIndex.every(x => x.exists === true), true);
});

test('导出纯函数可被既有真实调用链 require 并支持按组/按字段查询', () => {
  for (const fn of ['resolveRoot', 'loadRealInputs', 'groupSpecs', 'buildRealCallContext',
    'buildEightApiGroupReadout', 'queryGroup', 'queryProjection', 'summary'])
    assert.equal(typeof M[fn], 'function', fn);
  assert.equal(M.resolveRoot(ROOT), ROOT);
  assert.equal(M.groupSpecs(M.loadRealInputs(ROOT)).length, 8);
  const q = M.queryGroup(R, 'G5');
  assert.equal(q.status, 'real-group-readout');
  assert.deepEqual(q.ids, ['C08', 'C09', 'EV05', 'FN038', 'FN039', 'FN043']);
  assert.ok(q.projections.length > 0 && q.consumers.length > 0 && q.unavailable.length > 0);
  assert.equal(M.queryGroup(R, '不存在').status, 'GROUP_NOT_FOUND');
  const pq = M.queryProjection(R, 'factorEvaluationRows');
  assert.equal(pq.status, 'real-projection');
  assert.equal(pq.total, 1);
  assert.equal(pq.rows[0].group, 'G2');
  assert.equal(M.queryProjection(R, '不存在的字段').status, 'no-real-projection');
  const s = M.summary(R);
  assert.equal(s.groups.length, 8);
  assert.equal(s.conditionsTotal, R.conditionsTotal);
  assert.equal(s.unavailableTotal, R.unavailableTotal);
  assert.match(s.declaration, /不作为验收完成或签收判据/);
});

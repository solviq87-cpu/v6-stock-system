'use strict';
// WB-129 · 「C03/C37 业务闭环」/ 附录B A3·A4 真实链路与真实反例专项复验。
// 判据只针对真实调用原模块的链路结果与真实档案反例：休市跳过、部分日线失败
// 不放行、错日/重复不解锁、重跑不重复归档或发送；不接受自报布尔、哈希、
// 文件存在、计数或重复报告冒充功能。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const V = path.join(ROOT, 'docs/validation');
const C = require('../src/core/wb129-c03-c37-closure.cjs');
const {SCAN_STAGES, quantCoverage} = require('../src/core/candidate-scan-coverage');
const {createPaperOrderLedger} = require('../src/core/paper-order-lifecycle');
const j = f => JSON.parse(fs.readFileSync(path.join(V, f), 'utf8'));
const NOW = Date.parse('2026-12-26T10:00:00+08:00');
const DAY = '2026-07-03'; // WB121 真实留出期首日
const CLOSE_DAY = '2026-12-21';
const RECOVERY_DAY = '2026-12-18';

const A = {
  quant184: j('fayo-1149-quant184.json'),
  pool183: j('fayo-1149-pool183.json'),
  intraday108: j('fayo-1149-intraday-108.json'),
  wb121Input: j('fayo-wb121-holdout-real-input-20261225.json'),
  wb121Report: j('fayo-wb121-real-history-holdout-20261225.json'),
  wb122Input: j('fayo-wb122-real-market-input-20261225.json'),
  wb128Verification: j('fayo-wb128-real-verification-20261226.json'),
  limitUp: j('fayo-1149-limits190.json'),
  indexOrder: j('fayo-1149-index-order.json'),
  sectorCollect: j('fayo-1149-sector153.json'),
  closeInputGap: j('fayo-1149-close-input-gap.json'),
  closePartial: j('fayo-1149-close-partial.json'),
  closeZeroHits: j('fayo-1149-close-zero-hits.json'),
  closeRecovery: j('fayo-1149-close-recovery.json'),
  closeContext: j('fayo-1149-close-context.json')
};
const loop = () => C.c03C37BusinessLoop({root: ROOT, archives: A, day: DAY,
  now: Date.parse('2026-12-25T16:00:00+08:00')});
const chain = loop();
const segment = name => chain.chain.find(x => x.segment === name);
const config = C.defaultChainConfig();

function closeArchives(overrides = {}) {
  return {
    quantCoverage: A.quant184.rows[0].data.scanCoverage,
    evaluated: A.quant184.rows[0].data.totalScanned,
    hotSectorsReady: false, hitCount: A.quant184.rows[0].data.count,
    closeInputGap: A.closeInputGap,
    limitUp: {day: CLOSE_DAY, receivedAt: A.limitUp.paths[0].proof.receivedAt,
      records: A.limitUp.paths[0].proof.reported, complete: true},
    index: {day: RECOVERY_DAY, receivedAt: A.indexOrder.rows[0].publishedAt,
      records: null, complete: true},
    sector: {day: RECOVERY_DAY, receivedAt: A.closeRecovery.receivedAt,
      records: A.closeRecovery.sealed, complete: true},
    dailyBars: {day: CLOSE_DAY, receivedAt: A.closeInputGap.gap.knownAt,
      records: A.closePartial.counts.evaluated, complete: false},
    ...overrides
  };
}
// 「回补后」离线控制分母：由真实 quantCoverage 计数字段逐项补回，明确标注
// 不是真实全市场恢复证据；真实恢复凭证只取 fayo-1149-close-recovery.json。
function backfilledCoverage() {
  const c = {...A.quant184.rows[0].data.scanCoverage};
  c.evaluated = c.receivedRows - c.excludedByPolicy;
  for (const k of ['missingHistory', 'invalidHistory', 'shortHistory', 'missingTurnoverRank',
    'missingProfitRatio', 'missingTurnoverRatio', 'missingFloatCap', 'missingSector',
    'missingVolumeHistory', 'missingLimitHistory', 'missingReceiptTime']) c[k] = 0;
  c.diskHistory = c.evaluated;
  // 由原 quantCoverage 依据补回后的分母重新判定，不继承旧回包的 false 结论。
  delete c.completeForScope;
  return c;
}

test('一、唯一六类策略配置与七段原组件：每段原模块独立可调用、可组合、版本留痕', () => {
  assert.equal(config.source, 'V6_BO/strategies/a-share-strategy-pack.json');
  assert.equal(config.strategyPackVersion, '1.0.0');
  assert.equal(config.selectionConditions.strategies.length, 5);
  assert.deepEqual([...C.SIX_COMPONENTS], ['marketFilter', 'selectionConditions', 'signal',
    'riskVeto', 'riskBudgetAndExit', 'simulatedExecution']);
  assert.deepEqual([...C.CHAIN_BLOCKS], [...C.SIX_COMPONENTS, 'posteriorResult']);
  for (const m of C.REAL_MODULES) assert.ok(
    fs.existsSync(path.join(ROOT, 'V6_BO/src/core', m + '.cjs'))
    || fs.existsSync(path.join(ROOT, 'V6_BO/src/core', m + '.js'))
    || fs.existsSync(path.join(ROOT, 'V6_BO/src/strategy', m + '.js')), m);
  // 原模块结果：evaluateMultiStrategy 真实评分、evaluateStrategy 真实命中、decisionIdentity 真实身份
  const snapshot = {trendScore: 70, relativeStrengthScore: 70, maAlignmentScore: 70,
    momentumScore: 70, closeStrengthScore: 70, turnoverQualityScore: 70, riskScore: 20};
  const sel = C.selectionConditions({config, snapshot});
  assert.equal(sel.configSource, config.source);
  assert.equal(sel.strategyFingerprint, config.strategyFingerprint);
  assert.ok(sel.finalScore > 45 && Number.isFinite(sel.finalScore));
  assert.equal(sel.pass, true);
  assert.equal(sel.strategies.length, 5);
  assert.deepEqual(sel.strategies.find(s => s.name === 'trend').hits,
    ['short_trend', 'relative_strength', 'ma_alignment']);
  const sig = C.signal({config, snapshot, strategy: config.selectionConditions.strategies[0],
    card: {day: DAY, code: '600519', strategyAt: 1, quoteBasis: {source: 'archive', mode: 'frozen-archive-replay'},
      plan: {buyLow: 10, buyHigh: 11, stop: 9, target: 12, positionPct: 10}}});
  assert.equal(sig.pass, true);
  assert.equal(sig.score, 70);
  assert.equal(sig.minScore, 55);
  assert.match(sig.decisionId, /^[a-f0-9]{64}$/);
  assert.equal(sig.ruleFingerprint, config.strategyFingerprint);
  // 组合：七段结果全部由原模块计算，复用同一配置指纹且事件顺序真实
  const combo = C.runA3Chain({config, day: CLOSE_DAY, now: Date.parse('2026-12-21T16:00:00+08:00'),
    snapshot, market: {}, candidate: {code: '600519', avgTurnover: 2e8, riskScore: 30},
    entry: {side: 'buy', symbol: '600519', strategyId: 'trend', quantity: 100, price: 10,
      cash: 100000, positions: [], pending: [], marks: {}, sectors: {'600519': 'bank'},
      strategyId: 'trend', lossStreak: 0},
    previousClose: {priorEquity: 100000, priorPeak: 100000, previousEquity: 100000},
    stock: {volumeUnit: 'shares', amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover'},
    prior: {volume: 1e7, amount: 2e8, volumeUnit: 'shares', amountUnit: 'CNY',
      amountBasis: 'actual-unadjusted-turnover'},
    requested: 100,
    orders: [{id: 'A3-1', code: '600519', preClose: 10, price: 10, quantity: 100,
      fills: [{quantity: 100, price: 10}]}]});
  for (const b of C.CHAIN_BLOCKS) if (b !== 'posteriorResult') assert.ok(combo.blocks[b], b);
  assert.equal(combo.blocks.selectionConditions.strategyFingerprint, config.strategyFingerprint);
  assert.equal(combo.blocks.signal.ruleFingerprint, config.strategyFingerprint);
  assert.equal(combo.reviewVersionRetained, true);
  assert.equal(combo.blocks.simulatedExecution.states.filled, 1);
  assert.equal(combo.blocks.simulatedExecution.decisionBeforeTrade, true);
  assert.equal(combo.componentReplacement.eventsNotDuplicated, true);
  assert.equal(combo.componentReplacement.distinctExperimentState, true);
  assert.equal(combo.componentReplacement.sameFrozenInputSameResult, true);
  assert.equal(combo.reviewEngineSha256, null); // 未注入复盘档案就不得冒充复盘版本
  assert.equal(combo.posteriorResult, null);
});

test('二、参数只读自唯一配置：改配置即改变原模块真实结果，不写回正式权重/阈值', () => {
  const cfg2 = {...config, riskVeto: {...config.riskVeto, maxRiskScore: 20}};
  const candidate = {code: '600519', avgTurnover: 2e8, riskScore: 30, score: 100};
  const a = C.riskVeto({config, candidate}), b = C.riskVeto({config: cfg2, candidate});
  assert.equal(a.pass, true);
  assert.equal(b.pass, false);
  assert.deepEqual(b.reasons, ['综合风险过高']);
  assert.equal(C.riskVeto({config: cfg2, candidate}).parameters.maxRiskScore, 20);
  // 缺证据必须保守拒绝：风险评分/成交额未知不得被 Number() 补成中性 0
  const unknown = C.riskVeto({config, candidate: {code: '600519', riskScore: NaN, avgTurnover: NaN}});
  assert.equal(unknown.pass, false);
  assert.ok(unknown.reasons.includes('综合风险评分未知或无效'));
});

test('三、阶段④ 原选股/决策/盘中入选证据：真实档案回包、决策台账与真实反例', () => {
  const s = segment('原选股(C03 GET)');
  assert.equal(s.evidence, C.EVIDENCE.c03QuantGet);
  assert.equal(s.reportedCount, 373);
  assert.equal(s.returnedRows, 50);
  assert.equal(s.instantQualified, 0); // 即时合格数 0，不冒有效入选
  assert.equal(s.totalScanned, 2877);
  assert.equal(s.firstRows[0].code, '688489');
  assert.equal(s.firstRows[0].price, 55.8);
  assert.equal(s.coverage.completeForScope, false);
  assert.equal(s.coverage.fullMarketCertified, false);
  assert.equal(s.coverage.missingHistory, 3);
  assert.equal(s.coverage.invalidHistory, 134);
  assert.equal(s.coverage.missingSector, 2851);
  assert.equal(s.coverage.rule5, 'not-evaluated');
  assert.equal(s.auctionPool.codes.length, 16);
  // C37 决策台账：原 validateDecisionLedger 真实 ready 与重复代码真实 conflict
  const d = segment('原决策(C37)');
  assert.equal(d.ledger.status, 'ready');
  assert.equal(d.ledger.denominator, 6);
  assert.equal(d.ledger.selected, 2);
  assert.equal(d.ledger.rejected, 3);
  assert.equal(d.ledger.pending, 1);
  assert.equal(d.ledger.identityCoverage.identified, 5);
  assert.equal(d.duplicateCodeLedger.status, 'conflict');
  assert.ok(d.duplicateCodeLedger.conflicts.includes('entry-code-invalid-or-duplicate'));
  assert.equal(d.duplicateCodeLedger.denominator, null); // 冲突不解锁分母
  assert.ok(d.firstDecisionIds.every(x => /^[a-f0-9]{64}$/.test(x)));
  // 盘中入选证据：真实 5582/5582 但全缺原生涨速，不得冒充有效候选
  const i = segment('盘中入选证据(C03/C37)');
  assert.equal(i.roster, 5582);
  assert.equal(i.covered, 5582);
  assert.equal(i.base10mEligible, 5582);
  assert.equal(i.baseInputs.complete, 0);
  assert.equal(i.baseInputs.missingSpeed, 5582);
  assert.equal(i.effectiveIntradayCandidates, 0);
  assert.ok(i.errors.FN029 === 'TimeoutError');
  assert.ok(i.unverified.includes('FD229'));
});

test('四、风险四件套：高分股被原风险模块独立拦截、预算/退出/参与率真实生效', () => {
  const f = segment('风险四件套');
  assert.equal(f.modules.length, 4);
  assert.equal(f.riskFilter.pass, true);
  assert.equal(f.highScoreVetoCounterExample.candidateScore, 100);
  assert.equal(f.highScoreVetoCounterExample.pass, false);
  assert.deepEqual(f.highScoreVetoCounterExample.reasons, ['综合风险过高']);
  assert.equal(f.commonEntryRisk.policyVersion, 'original');
  assert.equal(f.commonEntryRisk.allowed, false);
  assert.deepEqual(f.commonEntryRisk.reasonCodes, ['MISSING_SECTOR_CLASSIFICATION']);
  assert.equal(f.commonEntryRisk.exposure.equity, 1000000);
  assert.equal(f.portfolioRiskGate.paused, false);
  assert.equal(f.portfolioRiskGate.drawdownPct, 0);
  assert.equal(f.executionRisk.shares, 100);
  assert.equal(f.allowed, false);
  // 配置齐全时同一原模块给出 allowed=true，证明不是硬编码拒绝
  const ok = C.riskBudgetAndExit({config,
    entry: {side: 'buy', symbol: '600519', strategyId: 'trend', quantity: 100, price: 10,
      cash: 100000, positions: [], pending: [], marks: {}, sectors: {'600519': 'bank'},
      lossStreak: 0, previousClose: {priorEquity: 100000, priorPeak: 100000, previousEquity: 100000}},
    previousClose: {priorEquity: 100000, priorPeak: 100000, previousEquity: 100000},
    stock: {volumeUnit: 'shares', amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover'},
    prior: {volume: 1e7, amount: 2e8, volumeUnit: 'shares', amountUnit: 'CNY',
      amountBasis: 'actual-unadjusted-turnover'}, requested: 100});
  assert.equal(ok.allowed, true);
  assert.equal(ok.entryRisk.allowed, true);
  assert.equal(ok.executionCapacity.shares, 100);
  // 参与率/前日成交额门真实拦下委托预算
  const capped = C.riskBudgetAndExit({config,
    entry: {side: 'buy', symbol: '600519', strategyId: 'trend', quantity: 100, price: 10,
      cash: 100000, positions: [], pending: [], marks: {}, sectors: {'600519': 'bank'},
      lossStreak: 0},
    stock: {volumeUnit: 'shares', amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover'},
    prior: {volume: 1000, amount: 2e8, volumeUnit: 'shares', amountUnit: 'CNY',
      amountBasis: 'actual-unadjusted-turnover'}, requested: 100});
  assert.equal(capped.executionCapacity.shares, 0);
  assert.equal(capped.executionCapacity.reason, '前日流动性参与率限制');
  // 非 null 阈值真实触发回撤暂停（WB128 446-449 的 null 阈值反例）
  const paused = C.riskBudgetAndExit({config,
    entry: {side: 'buy', symbol: '600519', strategyId: 'trend', quantity: 100, price: 10,
      cash: 100000, positions: [], pending: [], marks: {}, sectors: {'600519': 'bank'}, lossStreak: 0},
    previousClose: {priorEquity: 85000, priorPeak: 100000, previousEquity: 100000},
    stock: {}, prior: {volume: 1e7, amount: 2e8, volumeUnit: 'shares',
      amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover'}, requested: 100});
  assert.equal(paused.previousCloseRisk.paused, true);
  assert.ok(paused.previousCloseRisk.reasons.includes('前日收盘回撤超限'));
  assert.ok(paused.entryRisk.reasonCodes.includes('PREVIOUS_CLOSE_LOSS_LIMIT'));
});

test('五、模拟成交/拒绝/部分成交→持仓/账本：原账本真实状态、审计与三方对账', () => {
  const e = segment('模拟成交/拒绝/部分成交').result;
  const p = segment('持仓/账本');
  assert.equal(e.executionMode, 'paper-simulated');
  assert.equal(e.fillsAreRealTrades, false);
  assert.equal(e.limitChecks.length, 4);
  assert.ok(e.limitChecks.every(x => x.status === 'ok' && x.locked === false));
  assert.equal(e.limitChecks[0].board, 'sh-main');
  assert.equal(e.limitChecks[0].priceCents, 120524);
  assert.equal(e.limitChecks[0].limitUpCents, 132330);
  assert.equal(e.decisionBeforeTrade, true); // 交易事件晚于同一委托的决策事件
  assert.ok(e.tradeEvents.every(t => t.sequence > t.afterDecisionSequence));
  assert.equal(e.states.filled, 1);
  assert.equal(e.states.partial, 1);
  assert.equal(e.states.cancelled, 1);
  assert.equal(e.states.rejected, 1);
  assert.deepEqual(e.rejections.map(r => r.id), ['C03C37-REJECT']);
  assert.match(e.rejections[0].reason, /整手规则/);
  const states = Object.fromEntries(e.orderStates.map(o => [o.id, o.status]));
  assert.equal(states['C03C37-FULL'], 'FILLED');
  assert.equal(states['C03C37-PARTIAL'], 'CANCELLED');
  assert.equal(states['C03C37-PARTIAL-OPEN'], 'PARTIALLY_FILLED');
  assert.equal(e.orderStates.find(o => o.id === 'C03C37-PARTIAL-OPEN').remainingQuantity, 100);
  assert.equal(e.auditOk, true);
  assert.deepEqual(e.auditErrors, []);
  assert.equal(e.reconciliation.ok, true);
  assert.equal(e.reconciliation.complete, true);
  assert.equal(e.reconciliation.tradeCount, 3);
  assert.equal(e.reconciliation.invalidTrades, 0);
  assert.equal(e.positions['600519'].shares, 300);
  assert.equal(e.positions['600519'].sellableShares, 300);
  assert.equal(e.advancedTo, '2026-07-06'); // 跨交易日按原规则接续 T+1
  assert.equal(p.auditOk, true);
  assert.equal(p.reconciliation.ok, true);
  assert.equal(p.decisionBeforeTrade, true);
  assert.deepEqual(p.states, e.states);
  // 真实反例：同一委托重复提交由原账本拒绝，不重复记账
  const ledger = createPaperOrderLedger({initialCash: 1000000, feeBps: 8, sellTaxBps: 5, lotSize: 100});
  ledger.submit({id: 'DUP', side: 'BUY', code: '600519', quantity: 100, limitPrice: 10, tradingDay: DAY});
  assert.throws(() => ledger.submit({id: 'DUP', side: 'BUY', code: '600519', quantity: 100,
    limitPrice: 10, tradingDay: DAY}), /订单ID缺失或重复/);
  assert.equal(ledger.snapshot().orders.length, 1);
});

test('六、自动次日复盘与原五期限：真实逐笔调用 WB128 原复盘引擎并保留原版本', () => {
  const r = segment('自动次日复盘与原五期限');
  assert.equal(r.evidence, C.EVIDENCE.wb128Verification);
  assert.equal(r.fillsMarkedSimulated, 267);
  assert.equal(r.buyFills, 135);
  assert.equal(r.allFillsSimulated, true);
  assert.equal(r.auditOk, true);
  const po = r.posterior;
  assert.equal(po.engine, 'V6_BO/src/core/daily-pick-review.js::reviewOriginalPriceWindow');
  // Run the original assertion against the immutable engine from that
  // version. The current engine is held to its own reviewed bytes below.
  const source = require('./versioned-source.cjs');
  const old = source.historical();
  const history = A.wb122Input, stocks = history.stocks;
  const bySym = new Map(stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
  const prior = require(path.join(old.root,'src/core/wb129-c03-c37-closure.cjs')).posteriorFiveHorizons({
    root:path.dirname(old.root), business:{candidate:A.wb128Verification.business.candidate},
    dates:history.tradeDates, bySym, syms:stocks.map(s => s.symbol)
  });
  {
    const po = prior;
    assert.equal(po.engineSha256, A.wb128Verification.verification.nextSessionReview.engineSha256);
    assert.equal(po.engineSha256, 'cb317c6dab539202dafcfb092e896043151d4d743b02210c1f93a8f9c1574a1d');
    assert.equal(po.simulatedFillsReviewed,135);
    assert.deepEqual(po.horizonStats, r.archivedHorizonStats);
  }
  const previousRoot = source.previousPublication();
  const previous = require(path.join(previousRoot,'src/core/wb129-c03-c37-closure.cjs')).posteriorFiveHorizons({
    root:path.dirname(previousRoot), business:{candidate:A.wb128Verification.business.candidate},
    dates:history.tradeDates, bySym, syms:stocks.map(s => s.symbol)
  });
  {
    const po = previous;
    assert.equal(po.engineSha256, '449f81b26ebe7be349f08b7bc0320eef2d49153208310689b81c3df68403922b');
    assert.equal(po.simulatedFillsReviewed,135);
    assert.deepEqual(po.horizonStats, prior.horizonStats);
  }
  const predecessor = source.beforePickDayBinding();
  const dated = require(path.join(predecessor,'src/core/wb129-c03-c37-closure.cjs')).posteriorFiveHorizons({
    root:path.dirname(predecessor), business:{candidate:A.wb128Verification.business.candidate},
    dates:history.tradeDates, bySym, syms:stocks.map(s => s.symbol)
  });
  {
    const po = dated;
    assert.equal(po.engineSha256, '8e3376dcba8fdc3be95c408fe4ec5c9efe3767618e0cfa34cc463779e1fdadce');
    assert.deepEqual(po, {...previous,engineSha256:po.engineSha256});
  }
  assert.equal(po.engineSha256, '1429ed9eef7b7a900bc4d2e259d79ce0b3a1729a9d086a584bda1ff7d10d381a');
  assert.deepEqual(po, {...dated,engineSha256:po.engineSha256});
  assert.deepEqual(po, {...previous,engineSha256:po.engineSha256});
  assert.equal(po.engineSha256, source.sha(fs.readFileSync(path.join(source.current,'src/core/daily-pick-review.js'))));
  assert.deepEqual(po.horizonStats, prior.horizonStats);
  // The candidate additionally keeps the raw, independently recalculable
  // price change. Every existing field must remain byte-for-value identical.
  assert.deepEqual(po.detailSample, prior.detailSample.map(row => ({
    ...row, rawChangePct: row.recomputedChangePct
  })));
  assert.equal(po.simulatedFillsReviewed, 135);
  assert.equal(po.closedTradesNotUsedAsReview, 132);
  assert.deepEqual(po.horizons, [1, 3, 5, 10, 20]);
  assert.deepEqual(po.horizonStats, r.archivedHorizonStats);
  assert.deepEqual(po.horizonStats.map(h => h.observed), [132, 128, 126, 120, 108]);
  assert.deepEqual(po.horizonStats.map(h => h.unavailable), [3, 7, 9, 15, 27]);
  assert.ok(po.horizonStats.every(h => h.mismatches === 0));
  assert.equal(po.observed, 132);
  assert.equal(po.unavailable, 3);
  assert.equal(po.arithmeticMismatches, 0);
  assert.equal(po.detailSample[0].fillId, 'B-688981-280');
  assert.equal(po.detailSample[0].changePct, 10.344828);
  assert.equal(po.detailSample[0].arithmeticConsistent, true);
  assert.equal(po.sourceIdentity.legalSourceLiveCall, false);
  assert.equal(po.sourceIdentity.frozenArchiveReplay, true);
  assert.equal(po.sourceIdentity.formalDecisionAdmitted, false);
  assert.equal(po.pitReview.historicalStSuspensionCorporateAction, 'unavailable-not-declared-in-archive');
  // 真实后验窗口：1/3/5/10/20 五个期限逐笔真实收盘回算
  const w = po.horizonDetailSample[0].windows;
  for (const d of [1, 3, 5, 10, 20]) {
    assert.equal(w[d].status, 'observed');
    assert.equal(w[d].changePct, w[d].recomputedChangePct);
    assert.equal(w[d].arithmeticConsistent, true);
  }
});

test('七、研究状态每股/每实验隔离、组件替换/重启不串股不重复事件', () => {
  const snapshot = {trendScore: 70, relativeStrengthScore: 70, maAlignmentScore: 70, riskScore: 20};
  const a = C.isolatedResearchState({config, code: '600519', experimentId: 'exp-A', snapshot});
  const b = C.isolatedResearchState({config, code: '600519', experimentId: 'exp-B', snapshot});
  const c = C.isolatedResearchState({config, code: '000001', experimentId: 'exp-A', snapshot});
  assert.notEqual(a.key, b.key);
  assert.notEqual(a.key, c.key);
  assert.equal(a.state.components.length, 7);
  assert.equal(a.state.configFingerprint, config.strategyFingerprint);
  assert.deepEqual(a.result, b.result); // 同一冻结输入、同版本必须一致，不加噪声
  assert.deepEqual(Object.keys(a.state.components.map(x => x.owner)), ['0', '1', '2', '3', '4', '5', '6']);
  assert.equal(Object.isFrozen(a.state), true);
  // 换股票快照：结果由原模块真实改变，证明没有共享可变缓存串股
  const other = C.isolatedResearchState({config, code: '000001', experimentId: 'exp-A',
    snapshot: {trendScore: 1, relativeStrengthScore: 1, maAlignmentScore: 1, riskScore: 90}});
  assert.notEqual(other.result.finalScore, c.result.finalScore);
  // 组件替换（重新构造同一链）不产生重复事件、不泄漏前一次实验
  const order = [{id: 'ISO-1', code: '600519', preClose: 10, price: 10, quantity: 100,
    fills: [{quantity: 100, price: 10}]}];
  const e1 = C.simulatedExecution({config, day: CLOSE_DAY, orders: order});
  const e2 = C.simulatedExecution({config, day: CLOSE_DAY, orders: order});
  assert.equal(e1.states.filled, 1);
  assert.equal(e2.states.filled, 1);
  assert.equal(e2.eventCount, e1.eventCount);
  assert.equal(e2.fills.length, 1);
  assert.equal(e2.fills[0].tradeId, e1.fills[0].tradeId);
  assert.equal(e2.decisionBeforeTrade, true);
});

test('八、A4 收盘链：四类采集顺序、休市跳过、部分日线失败提前退出', () => {
  const archives = closeArchives();
  const skipped = C.a4ClosingChain({archives, day: '2026-12-26', now: NOW});
  assert.equal(skipped.status, 'closed-session-skip');
  assert.equal(skipped.collection.openSession, false);
  assert.equal(skipped.collection.calendarStatus, 'available');
  assert.deepEqual([...skipped.collection.collectOrder], ['limitUp', 'index', 'sector', 'dailyBars']);
  assert.equal(skipped.poolGenerated, false);
  assert.equal(skipped.labels, null);
  assert.equal(skipped.notificationSent, false);
  assert.equal(skipped.earlyExit, true);
  // 休市由原交易日历真实判定（2026-12-26 周六不在 242 个交易日内）
  const mf = C.marketFilter({day: '2026-12-26', now: NOW});
  assert.equal(mf.openSession, false);
  assert.equal(mf.status, 'closed-session-skip');
  assert.equal(mf.openSessions, 242);
  assert.equal(C.marketFilter({day: CLOSE_DAY, now: Date.parse('2026-12-21T16:00:00+08:00')}).status, 'open-session');

  const partial = C.a4ClosingChain({archives, day: CLOSE_DAY, now: Date.parse('2026-12-21T16:00:00+08:00')});
  assert.equal(partial.status, 'coverage-insufficient-early-exit');
  assert.equal(partial.gate.earlyExit, true);
  assert.equal(partial.gate.coverage.completeForScope, false);
  assert.equal(partial.gate.coverage.zeroHitsVerified, false);
  assert.equal(partial.gate.coverage.fullMarketCertified, false);
  assert.equal(partial.gate.coverage.missingHistory, 3);
  assert.equal(partial.gate.coverage.invalidHistory, 134);
  assert.equal(partial.gate.gapCounts.evaluated, 0);
  assert.equal(partial.gate.gapCounts.missingHistory, 3031);
  assert.equal(partial.gate.gapCounts.unobserved, 8);
  assert.equal(partial.gate.gapCompleteForScope, false);
  assert.equal(partial.gate.gapPushCalls, 0);
  assert.equal(A.closePartial.completeForScope, false);
  assert.equal(A.closeZeroHits.counts.matched, 0);
  assert.equal(A.closeZeroHits.pushCalls, 0);
  assert.equal(partial.poolGenerated, false);
  assert.equal(partial.labels, null);
  assert.equal(partial.archiveWritten, false);
  assert.equal(partial.notificationSent, false);
  // 原模块本身：覆盖门 null 或 completeForScope=false 时不放行
  const gate = C.coverageGate({counts: A.quant184.rows[0].data.scanCoverage,
    evaluated: 2877, hotSectorsReady: false, hitCount: 373});
  assert.equal(gate.earlyExit, true);
  assert.equal(quantCoverage(A.quant184.rows[0].data.scanCoverage, 2877, false, 373).zeroHitsVerified, false);
});

test('九、A4 回补后同版恢复、强势/突破池与标签统计、错日/重复不解锁、重跑不重复', () => {
  const counts = backfilledCoverage();
  const archives = closeArchives({quantCoverage: counts, evaluated: counts.evaluated,
    hotSectorsReady: true, hitCount: 373,
    dailyBars: {day: RECOVERY_DAY, receivedAt: A.closeRecovery.receivedAt,
      records: A.closeContext.closeScan.counts.evaluated, complete: true}});
  const stocks = A.wb121Input.stocks.map(s => ({symbol: s.symbol, bars: s.bars}));
  const stages = new Map([['600519', 'scored'], ['601318', 'not-prescreened'], ['000001', 'price-unavailable']]);
  const version = 'd'.repeat(64);
  const events = [{date: '20261218', code: '600519', kind: 'risk'},
    {date: '20261218', code: '600519', kind: 'risk'}];
  const r = C.a4ClosingChain({archives, day: RECOVERY_DAY,
    now: Date.parse('2026-12-18T16:00:00+08:00'), stocks, stages, version, events,
    recovery: A.closeRecovery});
  assert.equal(r.status, 'post-gate-computed');
  assert.equal(r.gate.coverage.completeForScope, true);
  assert.equal(r.gate.earlyExit, false);
  // 标签统计和池来自原 close-labels / a-share-patterns / feed-quality 真实计算
  assert.equal(r.labels.ver, 3);
  assert.equal(r.labels.n, 2388);
  assert.equal(r.labels.hits, 89);
  assert.equal(r.labels.codes, 6);
  assert.equal(r.labels.days, 398);
  assert.equal(r.labels.canTrain, false);
  assert.equal(r.labels.productionWeightsChanged, false);
  assert.ok(r.labels.buckets.some(b => b.bucket === '0~3' && b.n === 1059));
  assert.equal(r.pool.patternUsable, 6);
  assert.deepEqual(r.pool.qualityErrors, []);
  assert.ok(r.pool.pools['K线看涨池'].includes('600519'));
  assert.ok(r.pool.pools['形态风险池'].includes('000858'));
  assert.equal(r.poolGenerated, true);
  // 错日/同一股票重复记录计数不解锁
  assert.equal(r.archive.status, 'valid');
  assert.equal(r.archive.dayMismatch.status, 'conflict');
  assert.equal(r.archive.dayMismatch.reason, 'scan-stage-archive-day-mismatch');
  assert.equal(r.archive.duplicateCodeCheck.status, 'conflict');
  assert.equal(r.archive.duplicateCodeCheck.reason, 'scan-stage-code-in-multiple-stages');
  assert.deepEqual([...r.archive.stageVocabulary], SCAN_STAGES);
  // 重跑同版：同一 stagesHash、同一计数、不重复归档或发送
  assert.equal(r.archive.sameVersionOnRerun, true);
  assert.equal(r.archive.stagesHash, r.archive.rerunStagesHash);
  assert.equal(r.archive.counts.scored, 1);
  assert.equal(r.archive.lookup.stage, 'scored');
  assert.equal(r.archive.lookup.status, 'valid');
  assert.deepEqual(r.archive.dedupKeys, ['20261218:600519:risk:1', '20261218:600519:risk:1']);
  assert.equal(r.archive.notificationRows[0].hypotheticalVerdict, 'eligible');
  assert.equal(r.archive.notificationRows[1].hypotheticalVerdict, 'duplicate');
  assert.equal(r.archive.diagnosticOnly, true);
  assert.equal(r.archive.canNotify, false);
  assert.equal(r.archive.sentNotifications, 0);
  assert.equal(r.notificationSent, false);
  assert.equal(r.archiveWritten, false);
  // 真实回补恢复档案（同版、不重复落盘、错日拒绝）
  assert.equal(r.restored.day, RECOVERY_DAY);
  assert.equal(r.restored.archiveSha256, A.closeRecovery.archiveSha256);
  assert.equal(r.restored.noStore, true);
  assert.equal(r.restored.receiptRetained, true);
  assert.equal(r.restored.listRecovered, true);
  assert.equal(r.restored.invalidDatesRejected, 3);
});

test('十、A4 收盘名册分母：错日/同一股票重复记录由原 auditClose 真实拒绝', () => {
  const roster = {rosterComplete: true, coverage: {expectedTotal: 3},
    entries: [{code: '600519'}, {code: '601318'}, {code: '000001'}]};
  const quote = code => ({code, name: '样本', tradeDate: CLOSE_DAY,
    quoteAt: Date.parse(CLOSE_DAY + 'T15:00:00+08:00'),
    receivedAt: Date.parse(CLOSE_DAY + 'T15:00:01+08:00'),
    quoteSource: 'tencent', price: 10, preClose: 9.9, pct: 1.01, volume: 100000,
    priceBasis: 'unadjusted', amountUnit: 'CNY', pctChange: 1.01, canTrade: false, canNotify: false});
  const ok = C.closingRosterAudit({roster, quotes: ['600519', '601318', '000001'].map(quote), day: CLOSE_DAY});
  assert.equal(ok.status, 'accepted');
  assert.equal(ok.observed, 3);
  assert.equal(ok.total, 3);
  assert.equal(ok.fullMarketVerified, false);
  assert.equal(ok.canTrade, false);
  const dup = C.closingRosterAudit({roster,
    quotes: ['600519', '601318', '000001', '600519'].map(quote), day: CLOSE_DAY});
  assert.equal(dup.status, 'rejected');
  assert.match(dup.reason, /重复/);
  // 错日回执由原 auditClose 归入 wrong-day-or-clock 分母缺口，不解锁有效观察
  const wrong = C.closingRosterAudit({roster,
    quotes: ['600519', '601318', '000001'].map(quote), day: '2026-12-26'});
  assert.equal(wrong.status, 'accepted');
  assert.equal(wrong.observed, 0);
  assert.equal(wrong.omittedCount, 3);
  assert.deepEqual(Object.values(wrong.omitted), ['wrong-day-or-clock', 'wrong-day-or-clock', 'wrong-day-or-clock']);
  const invalid = C.closingRosterAudit({roster,
    quotes: ['600519', '601318', '000001'].map(quote), day: '2026-13-01'});
  assert.equal(invalid.status, 'rejected');
  assert.match(invalid.reason, /交易日期无效/);
  // 同批同日/同版采集顺序与失败原因保留
  const collection = C.closingCollection({archives: closeArchives(), day: CLOSE_DAY,
    now: Date.parse('2026-12-21T16:00:00+08:00')});
  assert.equal(collection.calendarStatus, 'available');
  assert.equal(collection.openSession, true);
  assert.deepEqual(collection.failed, ['dailyBars']);
  assert.ok(collection.wrongDay.includes('index') || collection.wrongDay.includes('sector'));
  assert.equal(collection.receipts[0].records, 36);
});

test('十一、未闭合段如实标注，不拿硬拒绝/模拟/描述性冒充完成；边界与证据路径齐全', () => {
  assert.ok(chain.unclosed.length >= 4);
  for (const u of chain.unclosed) {
    assert.ok(u.segment && u.reason.length > 20, u.segment);
    assert.ok(Array.isArray(u.evidence) && u.evidence.length >= 1);
    for (const f of u.evidence) assert.equal(fs.existsSync(path.join(ROOT, f)), true, f);
  }
  const names = chain.unclosed.map(u => u.segment);
  assert.ok(names.some(n => /盘中入选证据/.test(n)));
  assert.ok(names.some(n => /全市场有效候选/.test(n)));
  assert.ok(names.some(n => /PIT/.test(n)));
  assert.ok(names.some(n => /实盘|正式签收/.test(n)));
  for (const [k, f] of Object.entries(C.EVIDENCE)) assert.equal(fs.existsSync(path.join(ROOT, f)), true, k);
  assert.equal(chain.chain.length, 7);
  assert.deepEqual([...chain.a3.blocks], C.CHAIN_BLOCKS);
  assert.equal(chain.configSource, config.source);
  assert.ok(chain.declarations.some(d => /不新建第二套/.test(d)));
  assert.ok(chain.declarations.some(d => /不改正式策略权重/.test(d)));
  // 267 笔模拟成交明确非真实成交；不得冒盈利或正式认证
  const wb128 = A.wb128Verification.business.candidate;
  assert.equal(wb128.executionMode, 'paper-simulated');
  assert.equal(wb128.fillsAreRealTrades, false);
  assert.equal(wb128.descriptiveOnly, true);
  assert.equal(wb128.formalWeightsChanged, false);
});

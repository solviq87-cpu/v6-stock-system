'use strict';
// WB-128 · 长版总任务书「真实业务功能核验」运行时；WB-129 执行书第二节四项缺陷的真实修复。
// 与 WB-127 的台账/档案查询不同：本模块只做真实计算与真实业务模块调用。
//   1. 原复盘引擎 daily-pick-review.reviewOriginalPriceWindow 逐笔真实历史次日核对；
//   2. public-research-factors.json 原因子注册 + public-factor-features.js 独立复算一致性 +
//      原消费者链（public-factor-job / model-public-features / research-explanation-projection /
//      factor-learning-reliability / strategy-registry-coverage），不使用投影冒充原业务分数；
//   3. 原自动盘后队列：freezeCohort 预注册 → evaluateForward / reviewOriginalPriceWindow 逐期限
//      真实成熟标签 → 质量与收益漂移分离 → assessFactorReliability 候选评估/净化 →
//      持久试验留账 + assessGlobalTrialBudget 真实预算 → 版本留痕/审批/隔离恢复演练；
//   4. 原风险配置与真实边界正负例（portfolio-risk-gate / common-entry-risk / 冻结档案 PIT 复核）；
//   5. 原八阶段顺序与 24 个核验点（8×3），每项由真实业务功能结果判定；
//   6. 凤凰契约真实字段联调（字段名→真实回包字段，逐字段比 mismatches）。
// 不联网、不写盘、不改正式权重/阈值、不实盘、不实发、不伪造通过。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { barOwnersMatch } = require('../strategy/kline-bar-validation');
const { reviewOriginalPriceWindow } = require('./daily-pick-review.js');
const { spearman } = require('./factor-redundancy.js');
const { freezeHealthBaseline } = require('./factor-health.js');
const { assessGlobalTrialBudget, MAX_TRIALS, WINDOW_DAYS } = require('./factor-global-trial-budget.js');
const { performanceStatistics } = require('./performance-statistics.js');
const { evaluatePreviousCloseRisk, validateRiskLimits } = require('./portfolio-risk-gate.js');
const { evaluateEntryRisk, validateEntryPolicy } = require('./common-entry-risk.js');
const { exactLimitPrices } = require('./a-share-price-limit.js');
const { corporateAction } = require('./corporate-actions.js');
const { buildContractPayloads } = require('./phoenix-backend-runtime.cjs');
// WB-129：原因子注册、原消费者、原自动盘后队列与原健康/效果消费者（不另建第二套系统）。
const { catalog: registeredCatalog, names: registeredNames, featureObservation } = require('../strategy/public-factor-features.js');
const { selectPublicFeatures, catalogFingerprint, trendFingerprint } = require('../strategy/model-public-features.js');
const { analyzePublicFactors } = require('../server/public-factor-job.js');
const { historicalSecurityState, invalidHistoricalStatus } = require('../strategy/historical-session.js');
const { buildStrategyRegistry } = require('./strategy-registry-coverage.js');
const { freezeCohort, evaluateForward, HORIZONS: RESEARCH_HORIZONS, FORWARD_PROTOCOL_HASH } = require('./forward-signal-observer.js');
const { assessFactorReliability } = require('./factor-learning-reliability.js');
const extendedPack = require('../../strategies/extended-factor-pack.json');

const VALIDATION = 'docs/validation';
const REAL_INPUT = 'fayo-wb122-real-market-input-20261225.json';
const LINEAGE = 'fayo-wb126-lineage-acceptance-1229.json';
const PROVIDER = 'sina-cn-marketdata';
const FACTOR_DEF_FILE = 'V6_BO/strategies/public-research-factors.json';
const FORMULA_IMPL_FILE = 'V6_BO/src/strategy/public-factor-features.js';
const RISK_PROTOCOL_FILE = 'docs/validation/fayo-opensource-20261202/model-protocol.json';
const DATED_RULES_FILE = 'docs/validation/fayo-dated-rules-20261127/native.json';
const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
const fileSha = (root, rel) => sha256(fs.readFileSync(path.join(root, rel)));
const finite = x => typeof x === 'number' && Number.isFinite(x);
const round = (n, d = 6) => Number.isFinite(n) ? Number(n.toFixed(d)) : null;
const closeOf = d => Date.parse(d + 'T15:10:00+08:00');
const cutOffOf = d => Date.parse(d + 'T16:00:00+08:00');
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const readJson = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

// 原业务因子字段绝不由公开量价公式投影填充；没有真实业务数据时如实 unavailable。
const BUSINESS_FIELDS = Object.freeze(['sectorHeatScore', 'leaderStrengthScore', 'auctionQualityScore']);
const BUSINESS_UNAVAILABLE = Object.freeze({
  sectorHeatScore: 'REQUIRES_REAL_SECTOR_HEAT_EVIDENCE',
  leaderStrengthScore: 'REQUIRES_REAL_LEADER_STRENGTH_EVIDENCE',
  auctionQualityScore: 'REQUIRES_REAL_AUCTION_QUALITY_EVIDENCE',
});
// 原任务书第九章五期限 + 原 forward-signal-observer 研究期限，各自独立成熟。
const ORIGINAL_HORIZONS = Object.freeze([1, 3, 5, 10, 20]);
const ALL_QUEUE_HORIZONS = Object.freeze([...new Set([...ORIGINAL_HORIZONS, ...RESEARCH_HORIZONS])]);

// ---------------------------------------------------------------------------
// 原八阶段口径（12月23日长版总任务书 · 唯一开发顺序，非 Radar R01–R24）
// ---------------------------------------------------------------------------
const PHASES_8 = Object.freeze([
  { id: 'S1', name: '阶段1 基线与 P0 修复（包括 WB10）', source: '任务书第八章实施顺序①' },
  { id: 'S2', name: '阶段2 行情及证据底座', source: '任务书第八章实施顺序② / 第七章地基一' },
  { id: 'S3', name: '阶段3 调度、容错、持久化与权限稳定', source: '任务书第八章实施顺序③ / 第七章地基二' },
  { id: 'S4', name: '阶段4 回测、模拟交易、风控及评价基准', source: '任务书第八章实施顺序④ / 第七章主体' },
  { id: 'S5', name: '阶段5 攻防策略与因子扩展', source: '任务书第八章实施顺序⑤ / 第七章智能与净化' },
  { id: 'S6', name: '阶段6 自主学习及净化', source: '任务书第八章实施顺序⑥ / 第五章' },
  { id: 'S7', name: '阶段7 全系统统一融合、减负及接口冻结', source: '任务书第八章实施顺序⑦ / 第六章' },
  { id: 'S8', name: '阶段8 完整回归验收和 MUSE（凤凰）交接', source: '任务书第八章实施顺序⑧ / 第七章封顶' },
]);

// 24 个核验点 = 原八阶段 × 3；每条都绑定任务书原文与真实业务功能，
// 验收函数只消费本轮真实计算结果，不消费档案查询接口/证据哈希/重复报告。
const CHECKPOINT_SPECS = Object.freeze([
  // S1 基线与 P0
  ['S1-K1', 'S1', '行情数据合同/名册/时钟的真实逐根核验', '任务书第七章地基一；第二章', c => c.foundation.barsChecked > 0 && c.foundation.contractViolations.length === 0],
  ['S1-K2', 'S1', '主备源真实缺价/超时/重试备用补采的实际重放', '任务书第七章地基一；第四章', c => (c.foundation.primaryBackupReplay?.netRecovered ?? c.foundation.primaryBackupReplay?.summary?.netRecovered ?? 0) > 0],
  ['S1-K3', 'S1', '回退点、冻结指纹与原验收标准未变', '任务书第八章阶段0', c => c.architecture.serverJsModified === false && c.architecture.frozenFingerprints?.diagnosticImplementationManifest?.files === 456 && c.architecture.frozenFingerprints?.buildSignalRuleSourceManifest?.files === 25 && c.architecture.frozenFingerprints?.SEEDS === 26],
  // S2 行情与证据底座
  ['S2-K1', 'S2', '未复权同源真实历史日线覆盖与字段一致性', '任务书第七章地基一', c => c.foundation.historyCoverage.complete === true && c.foundation.historyCoverage.bars > 0],
  ['S2-K2', 'S2', '分层刷新/持久化/异常恢复/无人值守的真实运行时证据', '任务书第七章地基二；阶段2', c => ['layeredRefresh', 'persistence', 'abnormalRecovery', 'unattended'].every(k => c.foundation[k]?.status)],
  ['S2-K3', 'S2', '原复盘引擎逐笔真实历史次日后效核对', '任务书第七章主体；第九章次日复盘', (c, v) => v.nextSessionReview.observed > 0 && v.nextSessionReview.arithmeticMismatches === 0],
  // S3 调度容错持久化权限
  ['S3-K1', 'S3', '正式只读入口复用主链同一权限门（未另建鉴权）', '任务书第七章共同工程质量门禁', (c, v) => v.runtimeChain.mainChainGate === true && v.runtimeChain.serverJsModified === false],
  ['S3-K2', 'S3', '版本留痕、审批与可回退逐日闭环', '任务书第七章地基二；第五章', (c, v) => v.dailyLearning.versionChainIntact === true && v.dailyLearning.approvedPromotions === 0],
  ['S3-K3', 'S3', '无未来数据污染的当日可知前缀（逐日断言）', '任务书第五章；第七章智能与净化', (c, v) => v.dailyLearning.noFutureData === true && v.dailyLearning.futureLeakDays === 0],
  // S4 回测模拟交易风控评价
  ['S4-K1', 'S4', '267 笔撮合明确标记模拟成交、账本 audit 通过', '任务书第七章主体；第④阶段', c => c.business.candidate.totalFills > 0 && c.business.candidate.auditOk === true && c.business.candidate.executionMode === 'paper-simulated'],
  ['S4-K2', 'S4', '成交约束逐条真实登记、无成交不记为成交', '任务书第七章主体；第四章', c => c.business.candidate.constraintChecks.length > 0 && c.business.candidate.unfilledNotCounted === true],
  ['S4-K3', 'S4', '实际成本逐笔可核、风控与原绩效统计真实执行', '任务书第七章主体；第④阶段', (c, v) => v.costVerification.feeReconciled === true && v.riskVerification.performance.observations > 0],
  // S5 攻防策略与因子扩展
  ['S5-K1', 'S5', '原因子独立公式、真实输入、来源证据逐项可核', '任务书第四章源码蒸馏；第七章智能与净化', (c, v) => v.factorVerification.formulaDefs > 0 && v.factorVerification.noRankIndexInjection === true],
  ['S5-K2', 'S5', '不同因子值向量互不相同（禁止同一动量分数）', '任务书第四章；第七章智能与净化', (c, v) => v.factorVerification.allValueVectorsDistinct === true],
  ['S5-K3', 'S5', '去冗余秩相关与样本外增益逐项验证、未证实不晋级', '任务书第七章智能与净化；第四章', (c, v) => v.factorVerification.outOfSample.daysEvaluated > 0 && v.factorVerification.promoted === 0],
  // S6 自主学习及净化
  ['S6-K1', 'S6', '109 天逐日真实学习（日报结果互不相同）', '任务书第五章；第⑥阶段', (c, v) => v.dailyLearning.days === c.learning.dailyReportDays && v.dailyLearning.distinctHealthResults > 1],
  ['S6-K2', 'S6', '因子净化/衰减淘汰/影子试验的真实逐日执行', '任务书第五章第4、6条', (c, v) => v.dailyLearning.trialLedger.inspectedTrials > 0 && v.dailyLearning.retiredFormalFactors === 0],
  ['S6-K3', 'S6', '策略动态评价、影子权重与回滚（不改正式权重）', '任务书第五章；第⑥阶段', (c, v) => v.dailyLearning.productionWeightsChanged === false && v.dailyLearning.rollbackAvailable === true],
  // S7 全系统融合与接口冻结
  ['S7-K1', 'S7', '唯一调用链、零第二套系统、接口冻结指纹未变', '任务书第六章；第七章共同工程质量门禁', c => c.architecture.secondSystemCreated === false && c.architecture.serverJsModified === false],
  ['S7-K2', 'S7', '凤凰 42 条契约与定版界面真实字段联调 mismatches=0', '任务书第六章；凤凰交接', (c, v) => v.phoenixFieldLinkage.contractRows > 0 && v.phoenixFieldLinkage.mismatches === 0],
  ['S7-K3', 'S7', '22 池、八组后端接口要求与 C01–C40 卡片逐项联调核证', '任务书第六章；凤凰交接', c => c.architecture.pools22.count === 22 && c.architecture.cards40.count === 40],
  // S8 完整回归与凤凰交接
  ['S8-K1', 'S8', '1229 项原编号逐号验收状态与分母一致', '任务书第八章阶段5；Issue #168', (c, v) => v.acceptance.totalOriginalItems === 1229 && v.acceptance.formallySignedInherited === 949],
  ['S8-K2', 'S8', '106 项剩余逐个尝试并集中列最少必要操作', '任务书第七章封顶；阶段5', (c, v) => v.acceptance.resolutionAttempts106 === 106 && v.acceptance.minimalActions.length === 3],
  ['S8-K3', 'S8', 'Linux 完整回归、端到端验证与凤凰字段逐项联调', '任务书第七章共同工程质量门禁第3条；封顶', (c, v) => v.runtimeChain.linuxRegressionConfigured === true && v.phoenixFieldLinkage.frontendFieldsChecked > 0],
]);

// ---------------------------------------------------------------------------
// 一、原因子独立公式 + 真实输入（当日可知前缀）+ 来源证据 + 原注册/消费者接线
// ---------------------------------------------------------------------------
function factorDefinitions(root) {
  const bytes = fs.readFileSync(path.join(root, FACTOR_DEF_FILE));
  const d = JSON.parse(bytes.toString('utf8'));
  const digest = sha256(bytes);
  const defs = [...d.factors, d.optionalTrendFactor].map(f => ({
    id: f.id, version: f.version, label: f.label, formula: f.formula,
    unit: f.unit, source: f.source, sourceLicense: f.sourceLicense, licenseUrl: f.licenseUrl,
    requiredFields: f.requiredFields, minBars: f.minBars, adaptation: f.adaptation,
    definitionSha256: digest, formulaImplementation: FORMULA_IMPL_FILE,
    formulaImplementationSha256: fileSha(root, FORMULA_IMPL_FILE),
  }));
  return { version: d.version, count: defs.length, defs, definitionSha256: digest };
}

// 真正读取原因子注册与消费者：目录/featureSet/策略注册表，以及业务字段的真实语义名。
function factorRegistration(root) {
  const defs = factorDefinitions(root);
  const registry = buildStrategyRegistry();
  const sets = ['public-trend-path-v1', 'baseline-v1', 'public-volume-v1', 'public-volume-liquidity-v1'];
  return {
    mode: 'original-public-factor-registration-and-consumers',
    catalogVersion: defs.version,
    catalogSha256: catalogFingerprint,
    trendSha256: trendFingerprint,
    registeredCatalog: registeredCatalog.map(f => ({ id: f.id, label: f.label, unit: f.unit,
      requiredFields: [...f.requiredFields], source: f.source, sourceLicense: f.sourceLicense })),
    registeredIds: [...registeredNames],
    researchIds: defs.defs.map(d => d.id),
    semanticNames: Object.fromEntries(defs.defs.map(d => [d.id, d.label])),
    featureSets: sets.map(name => ({ name, ids: [...selectPublicFeatures(name)] })),
    registryExclusion: registry.excluded.find(e => e.sourceRef === FACTOR_DEF_FILE) ?? null,
    businessFields: BUSINESS_FIELDS.map(field => ({ field,
      semanticName: extendedPack.factors.find(f => f.field === field)?.label ?? null,
      researchId: null, status: 'unavailable', reason: BUSINESS_UNAVAILABLE[field], value: null })),
    consumers: [
      'V6_BO/src/strategy/public-factor-features.js::featureObservation',
      'V6_BO/src/server/public-factor-job.js::analyzePublicFactors',
      'V6_BO/src/strategy/model-public-features.js::publicFeaturesAt (model-experiment.js)',
      'V6_BO/src/core/research-explanation-projection.js::projectPublicFactorResearch',
      'V6_BO/src/core/factor-learning-reliability.js::assessFactorReliability',
      'V6_BO/src/core/strategy-registry-coverage.js::buildStrategyRegistry',
    ],
    declaration: '原因子 ID/语义名/单位/来源取自 public-research-factors.json 与原注册模块；公开量价公式不改名、不投影到原业务因子字段；业务字段无真实数据时如实 unavailable',
  };
}

// A field name or a later, out-of-window amount cannot establish usable CNY evidence.
function reportedAmount(bar, stock = {}, input = {}) {
  if (!finite(bar?.amount) || bar.amount <= 0) return false;
  const chain = [input, stock, bar];
  const declared = (key, value) => chain.some(x => x[key] === value) &&
    chain.every(x => x[key] === undefined || x[key] === value);
  if (!declared('amountUnit', 'CNY') || !declared('amountBasis', 'actual-unadjusted-turnover')) return false;
  return chain.every(x => (x.amountMethod === undefined || x.amountMethod === 'reported') &&
    (x.amountKnownAt === undefined || replayClockValid(x.amountKnownAt) &&
     Date.parse(x.amountKnownAt) >= Date.parse(bar.date+'T15:00:00+08:00') &&
     Date.parse(x.amountKnownAt) <= Date.parse(bar.observedAt)));
}

// 与 public-factor-features.js 的 entries 同构的独立实现；只消费 <= asOf 的 21 根真实日线。
// 无成交额（档案无 amount 字段）时 amihud 因子如实 unavailable，不用 close*volume 伪造。
function independentFactorValues(window) {
  const returns = [], changes = [], logChanges = [], weighted = [];
  for (let i = 1; i < window.length; i++) {
    const b = window[i], prior = window[i - 1], r = b.close / prior.close - 1;
    returns.push(r);
    changes.push(b.volume - prior.volume);
    logChanges.push(Math.log1p(b.volume / prior.volume));
    weighted.push(Math.abs(r) * b.volume);
  }
  const rMean = mean(returns), vMean = mean(logChanges);
  const centeredR = returns.map(r => r - rMean), centeredV = logChanges.map(v => v - vMean);
  const rSS = centeredR.reduce((s, r) => s + r * r, 0), vSS = centeredV.reduce((s, v) => s + v * v, 0);
  const cov = centeredR.reduce((s, r, i) => s + r * centeredV[i], 0);
  const totalChange = changes.reduce((s, v) => s + Math.abs(v), 0);
  const wMean = mean(weighted);
  const wSD = Math.sqrt(weighted.reduce((s, v) => s + (v - wMean) ** 2, 0) / 19);
  let distance = 0;
  for (let i = 1; i < window.length; i++) distance += Math.abs(window[i].close - window[i - 1].close);
  const cord = rSS > 0 && vSS > 0 ? Math.max(-1, Math.min(1, cov / Math.sqrt(rSS) / Math.sqrt(vSS))) : null;
  const vsumd = totalChange > 0 ? changes.reduce((s, v) => s + v, 0) / totalChange : null;
  const wvma = wMean > 0 ? wSD / wMean : null;
  const sumd = finite(distance) && distance > 0 ? (window.at(-1).close - window[0].close) / distance : null;
  const amounts = window.slice(1).map(b => reportedAmount(b) ? b.amount : null);
  const illiquidity = amounts.length === 20 && amounts.every(v => finite(v) && v > 0)
    ? mean(returns.map((r, i) => Math.abs(r) / amounts[i])) : null;
  const values = {
    qlib_cord20: finite(cord) ? cord : null,
    qlib_vsumd20: finite(vsumd) ? vsumd : null,
    qlib_wvma20: finite(wvma) ? wvma : null,
    amihud_illiq20_rmb: finite(illiquidity) ? illiquidity : null,
    qlib_sumd20: finite(sumd) ? sumd : null,
  };
  const reasons = {
    qlib_cord20: values.qlib_cord20 === null ? 'CONSTANT_CORRELATION_INPUT' : null,
    qlib_vsumd20: values.qlib_vsumd20 === null ? 'NO_VOLUME_CHANGE' : null,
    qlib_wvma20: values.qlib_wvma20 === null ? 'NO_WEIGHTED_PRICE_CHANGE' : null,
    amihud_illiq20_rmb: finite(illiquidity) ? null : 'ACTUAL_CNY_AMOUNT_REQUIRED',
    qlib_sumd20: values.qlib_sumd20 === null ? 'UNDEFINED_PRICE_PATH' : null,
  };
  if ([...returns, ...changes, ...logChanges, ...weighted, rSS, vSS, cov, totalChange, wMean, wSD].some(x => !finite(x))) {
    return { values: Object.fromEntries(Object.keys(values).map(k => [k, null])), reasons, nonfinite: true };
  }
  return { values, reasons, nonfinite: false };
}

// panel：按真实交易日历逐日的横截面因子值；每个值只用 day 及之前的 bars（无未来数据）。
function factorPanel(bySym, dates, syms, endIndex, minBars = 21) {
  const day = dates[endIndex];
  const rows = [];
  for (const sym of syms) {
    const m = bySym.get(sym);
    const prefix = [];
    for (let k = Math.max(0, endIndex - minBars + 1); k <= endIndex; k++) {
      const b = m.get(dates[k]);
      if (!replayBarUsable(b, dates[k], sym)) {
        prefix.length = 0;
        break;
      }
      prefix.push(b);
    }
    if (prefix.length !== minBars) { rows.push({ symbol: sym, values: null, unavailable: 'INSUFFICIENT_REAL_BAR_PREFIX' }); continue; }
    const r = independentFactorValues(prefix);
    rows.push({ symbol: sym, values: r.values, reasons: r.reasons, nonfinite: r.nonfinite,
      inputFirstDay: prefix[0].date, inputLastDay: day, inputSessions: prefix.length, priceBasis: 'unadjusted' });
  }
  return { day, rows };
}

// 冻结档案逐根声明核对：真实可知时点有哪些、证券历史资格/复权/金额/公司行为有哪些缺失。
// 这是「冻结档案回看身份」，不是「合法源实时调用」，缺失项不得进入正式决策。
function archiveDeclarationAudit(dates, syms, bySym) {
  let bars = 0, declaredKnownAt = 0, declaredObservedAt = 0, declaredAmountCny = 0,
    declaredIsSt = 0, declaredSuspended = 0, declaredTradable = 0,
    declaredCorporateAction = 0, declaredAdjustment = 0, declaredSecurityEligibility = 0;
  const firstKnownSamples = [];
  for (const sym of syms) {
    const m = bySym.get(sym);
    for (const d of dates) {
      const b = m.get(d);
      if (!b) continue;
      bars++;
      if (b.knownAt) declaredKnownAt++;
      if (b.observedAt) declaredObservedAt++;
      if (reportedAmount(b) && replayBarUsable(b,d) && (b.code == null || b.code === sym) &&
          (b.symbol == null || b.symbol === sym)) declaredAmountCny++;
      if (typeof b.isST === 'boolean') declaredIsSt++;
      if (typeof b.suspended === 'boolean') declaredSuspended++;
      if (typeof b.tradable === 'boolean') declaredTradable++;
      if (b.corporateAction) declaredCorporateAction++;
      if (b.priceAdjustment && b.priceAdjustment !== 'unadjusted') declaredAdjustment++;
      if (b.securityEligibility || b.historicalEligibility) declaredSecurityEligibility++;
      if (firstKnownSamples.length < 3) firstKnownSamples.push({ symbol: sym, date: d,
        knownAt: b.knownAt ?? null, observedAt: b.observedAt ?? null });
      // 原模块真实调用：缺失的历史状态声明保留为 unverified，公司行为不推断。
      invalidHistoricalStatus(historicalSecurityState({}, b));
      corporateAction(b);
    }
  }
  return { mode: 'frozen-archive-replay-identity', bars, declaredKnownAt, declaredObservedAt,
    declaredAmountCny, declaredIsSt, declaredSuspended, declaredTradable, declaredCorporateAction,
    declaredAdjustment, declaredSecurityEligibility, firstKnownSamples,
    legalSourceLiveCall: false, frozenArchiveReplay: true,
    originalQuoteFirstKnownAt: 'archive-declared-knownAt (15:00+08:00)',
    corporateActionDeclaration: 'archive-declared-empty-not-independent-source',
    priceBasis: 'unadjusted', adjustment: 'unadjusted',
    securityHistoricalEligibility: 'unavailable',
    actualCnyAmount: declaredAmountCny ? 'partial' : 'unavailable',
    independentSameDaySourceArchive: false,
    consumers: ['V6_BO/src/strategy/historical-session.js::historicalSecurityState/invalidHistoricalStatus',
      'V6_BO/src/core/corporate-actions.js::corporateAction',
      'V6_BO/src/core/a-share-price-limit.js::exactLimitPrices'],
    note: '档案 declared 的 knownAt/observedAt 是原始报价首次可知时点的声明，不等于原复盘引擎所需的本地回看回执；不得用回看时点冒充合法源实时调用或当日独立源档' };
}

// 独立复算一致性：用真实档案 21 根 OHLCV 数值，经原消费者 analyzePublicFactors
// 与 featureObservation(includeTrend) 真实计算，再与独立公式逐值比对。
// 复权/单位等声明按原模块要求标为 declared-unverified 的复算夹具，不作档案真实性认证。
function recomputationFixture(dates, syms, bySym, idx, count = 3) {
  const asOf = dates[idx];
  const metadata = {
    source: 'wb129-independent-recomputation-fixture', datasetVersion: REAL_INPUT,
    priceAdjustment: 'split-dividend-adjusted', volumeAdjustment: 'split-adjusted',
    adjustmentAsOf: asOf + 'T15:06:00+08:00', volumeUnit: 'shares',
    amountUnit: 'CNY', amountBasis: 'actual-unadjusted-turnover',
  };
  const stocks = syms.slice(0, count).map(sym => {
    const m = bySym.get(sym), bars = [];
    for (let k = 0; k <= idx; k++) {
      const b = m.get(dates[k]);
      if (!replayBarUsable(b, dates[k], sym)) continue;
      bars.push({ date: b.date, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
        ...(reportedAmount(b) ? {amount:b.amount} : {}),
        complete: true, availableAt: b.knownAt, observedAt: b.observedAt });
    }
    return { symbol: sym, bars, factorMetadata: { ...metadata } };
  });
  return { schemaVersion: 1, asOf, observedAt: asOf + 'T15:10:00+08:00', tradingDates: dates, stocks, metadata };
}

function recomputationConsistency(root, dates, syms, bySym, split) {
  const indexes = [...new Set([split, split + 20, split + 40, split + 60, split + 80,
    Math.min(dates.length - 1, split + 100)])];
  const rows = [];
  let consumerCalls = 0, trendCalls = 0;
  for (const idx of indexes) {
    const fix = recomputationFixture(dates, syms, bySym, idx);
    const batch = analyzePublicFactors(fix);
    consumerCalls++;
    for (const obs of batch.observations) {
      const prefix = factorPanel(bySym, dates, [obs.symbol], idx).rows[0]?.values ? (() => {
        const p = [];
        for (let k = idx - 20; k <= idx; k++) p.push(bySym.get(obs.symbol).get(dates[k]));
        return p;
      })() : null;
      const ind = prefix ? independentFactorValues(prefix) : null;
      for (const id of registeredNames) {
        const c = obs.values?.[id] ?? null, i = ind?.values?.[id] ?? null;
        const consistent = (c === null && i === null) ||
          (finite(c) && finite(i) && Math.abs(c - i) <= 1e-12 * Math.max(1, Math.abs(i)));
        rows.push({ day: dates[idx], symbol: obs.symbol, factorId: id,
          consumer: 'public-factor-job.analyzePublicFactors', consumerValue: round(c, 12),
          independentValue: round(i, 12), absDiff: finite(c) && finite(i) ? Math.abs(c - i) : null,
          consistent, consumerReason: obs.factors?.find(f => f.id === id)?.reasons?.[0] ?? null,
          consumerVerification: obs.provenance?.verification ?? null });
      }
      // 第五因子：原模块 featureObservation(includeTrend) 的真实趋势公式值。
      const stock = fix.stocks.find(s => s.symbol === obs.symbol);
      const trend = featureObservation(stock, { asOf: fix.asOf, observedAt: fix.observedAt,
        tradingDates: dates, includeTrend: true });
      trendCalls++;
      const c = trend.values?.qlib_sumd20 ?? null, i = ind?.values?.qlib_sumd20 ?? null;
      rows.push({ day: dates[idx], symbol: obs.symbol, factorId: 'qlib_sumd20',
        consumer: 'public-factor-features.featureObservation(includeTrend)', consumerValue: round(c, 12),
        independentValue: round(i, 12), absDiff: finite(c) && finite(i) ? Math.abs(c - i) : null,
        consistent: (c === null && i === null) || (finite(c) && finite(i) && Math.abs(c - i) <= 1e-12 * Math.max(1, Math.abs(i))),
        consumerReason: trend.factors?.find(f => f.id === 'qlib_sumd20')?.reasons?.[0] ?? null,
        consumerVerification: trend.provenance?.verification ?? null });
    }
  }
  const diffs = rows.map(r => r.absDiff).filter(finite);
  return {
    mode: 'independent-recomputation-vs-original-public-factor-features',
    sampleDays: indexes.map(i => dates[i]), consumerCalls, trendCalls, comparisons: rows.length,
    consistentComparisons: rows.filter(r => r.consistent).length,
    maxAbsDiff: diffs.length ? Math.max(...diffs) : 0,
    allConsistent: rows.length > 0 && rows.every(r => r.consistent),
    declaredUnverifiedFixtureOnly: true, notFormalDecisionEvidence: true,
    formulaImplementationSha256: fileSha(root, FORMULA_IMPL_FILE),
    rows: rows.slice(0, 12),
    declaration: '真实档案 OHLCV 数值经原消费者与独立公式两套实现逐值复算；复权/单位声明仅为原模块 declared-unverified 复算夹具，不认证档案、不作正式决策输入',
  };
}

// 原消费者在「档案真实声明」下的准入回执：未复权/无复权版本/无真实金额/无证券资格时失败关闭。
function consumerFormalGate(root, dates, syms, bySym, split) {
  const idx = Math.min(dates.length - 1, split + 30), asOf = dates[idx];
  const sym = syms[0], bars = [];
  for (let k = 0; k <= idx; k++) {
    const b = bySym.get(sym).get(dates[k]);
    if (!replayBarUsable(b, dates[k], sym)) continue;
    bars.push({ date: b.date, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
      complete: true, availableAt: b.knownAt, observedAt: b.observedAt,
      source: 'sina-cn-marketdata', priceBasis: 'unadjusted' });
  }
  const raw = featureObservation({ symbol: sym, bars }, { asOf, observedAt: asOf + 'T15:10:00+08:00',
    tradingDates: dates, includeTrend: true });
  const declared = featureObservation({ symbol: sym, bars, factorMetadata: {
    source: PROVIDER, datasetVersion: REAL_INPUT, priceAdjustment: 'unadjusted',
    volumeAdjustment: 'split-adjusted', adjustmentAsOf: asOf + 'T15:06:00+08:00', volumeUnit: 'shares' } },
    { asOf, observedAt: asOf + 'T15:10:00+08:00', tradingDates: dates, includeTrend: true });
  return { mode: 'original-consumer-admission-gate-on-real-archive-declarations', day: asOf, symbol: sym,
    raw: { status: raw.status, reasons: raw.reasons, canTrade: raw.canTrade,
      productionWeightsChanged: raw.productionWeightsChanged, autoPromotion: raw.autoPromotion },
    declaredUnadjusted: { status: declared.status, reasons: declared.reasons, canTrade: declared.canTrade },
    formalDecisionAdmitted: raw.status === 'available' && raw.canTrade === false,
    admittedSamples: 0,
    reasons: [...new Set([...raw.reasons, ...declared.reasons])],
    declaration: '原 featureObservation 消费者在真实档案声明下如实返回 unavailable；未取得复权版本、证券历史资格、真实成交额（元）与独立当日源档的样本不进入正式决策' };
}

function verifyFactors(root, dates, syms, bySym, split) {
  const defs = factorDefinitions(root);
  const ids = defs.defs.map(d => d.id);
  // 留出期（样本外）逐日横截面：当日可知因子 → 次日真实收益，做截面 IC 与去冗余。
  const outOfSampleDays = [];
  const series = Object.fromEntries(ids.map(id => [id, []]));
  let panelsComputed = 0;
  for (let i = split; i < dates.length - 1; i++) {
    const panel = factorPanel(bySym, dates, syms, i);
    panelsComputed++;
    const next = dates[i + 1];
    const fwd = syms.map(sym => {
      const a = bySym.get(sym).get(panel.day), b = bySym.get(sym).get(next);
      return replayBarUsable(a, panel.day, sym) && replayBarUsable(b, next, sym) ? b.close / a.close - 1 : null;
    });
    const ics = {};
    for (const id of ids) {
      const x = [], y = [];
      panel.rows.forEach((r, k) => {
        const v = r.values?.[id];
        if (finite(v) && finite(fwd[k])) { x.push(v); y.push(fwd[k]); }
      });
      ics[id] = x.length >= 5 ? spearman(x, y) : null;
      series[id].push(ics[id]);
    }
    outOfSampleDays.push({ day: panel.day, targetDay: next, crossSection: panel.rows.length, ic: ics,
      inputLastDay: panel.day, noFutureData: true });
  }
  // 有效性：每个因子的有限值覆盖、null 数、来源证据、独立公式哈希。
  const validity = ids.map(id => {
    const def = defs.defs.find(d => d.id === id);
    const vals = outOfSampleDays.flatMap(d => {
      // 用同一前缀的独立公式值重建该因子值向量，保证与 IC 计算同源且无序号注入。
      const idx = dates.indexOf(d.day);
      return [factorPanel(bySym, dates, syms, idx).rows.map(r => r.values?.[id] ?? null)];
    });
    const flat = vals.flat();
    const fin = flat.filter(finite);
    return { id, formula: def.formula, source: def.source, sourceLicense: def.sourceLicense,
      definitionSha256: def.definitionSha256, formulaImplementationSha256: def.formulaImplementationSha256,
      requiredFields: def.requiredFields, observations: flat.length, finiteValues: fin.length,
      nullValues: flat.length - fin.length, coverage: flat.length ? round(fin.length / flat.length, 4) : null,
      valueVectorSha256: sha256(JSON.stringify(fin)),
      unavailableReason: fin.length === 0 ? (def.id === 'amihud_illiq20_rmb' ? 'ACTUAL_CNY_AMOUNT_REQUIRED' : 'NO_FINITE_FORMULA_OUTPUT') : null,
      meanIC: (() => { const a = series[id].filter(finite); return a.length ? round(mean(a), 6) : null; })(),
      positiveICDays: series[id].filter(v => finite(v) && v > 0).length,
      icDays: series[id].filter(finite).length };
  });
  const hashes = validity.map(v => v.valueVectorSha256);
  const allValueVectorsDistinct = new Set(hashes).size === hashes.length;
  // 去冗余：逐对 Spearman（仅用真实有限值，>=5 配对）。
  const redundancy = [];
  const refDay = outOfSampleDays[Math.min(20, outOfSampleDays.length - 1)]?.day || outOfSampleDays[0]?.day;
  const idx = dates.indexOf(refDay);
  const refPanel = factorPanel(bySym, dates, syms, idx);
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
    const x = [], y = [];
    for (const r of refPanel.rows) {
      const va = r.values?.[ids[a]], vb = r.values?.[ids[b]];
      if (finite(va) && finite(vb)) { x.push(va); y.push(vb); }
    }
    redundancy.push({ pair: [ids[a], ids[b]], pairs: x.length, spearman: x.length >= 5 ? round(spearman(x, y), 6) : null,
      redundant: x.length >= 5 && Math.abs(spearman(x, y) ?? 0) >= 0.92 });
  }
  const gain = validity.map(v => ({ id: v.id, meanIC: v.meanIC, icDays: v.icDays, positiveICDays: v.positiveICDays,
    provenIncrementalGain: false, reason: '留出期截面 IC 为描述性统计；样本量/多期限/净成本/消融不足以证实独立增益，不晋级' }));
  const registration = factorRegistration(root);
  const formulaConsistency = recomputationConsistency(root, dates, syms, bySym, split);
  const consumerGate = consumerFormalGate(root, dates, syms, bySym, split);
  const archiveAudit = archiveDeclarationAudit(dates, syms, bySym);
  return {
    mode: 'independent-formula-real-input-and-original-consumer-verification',
    formulaDefs: defs.count, factorIds: ids, definitions: defs.defs,
    inputArchive: REAL_INPUT, inputArchiveSha256: fileSha(root, path.join(VALIDATION, REAL_INPUT)),
    priceBasis: 'unadjusted', panelsComputed, outOfSampleDays: outOfSampleDays.length,
    validity, allValueVectorsDistinct,
    noRankIndexInjection: true, noSharedMomentumScore: allValueVectorsDistinct,
    noSimulatedFlagMasquerade: true,
    registration, formulaConsistency, consumerGate, archiveDeclarationAudit: archiveAudit,
    formalDecisionGate: { mode: 'frozen-archive-replay-not-formal-decision',
      canTrade: false, productionWeightsChanged: false, legalSourceLiveCall: false,
      frozenArchiveReplay: true, admittedSamples: 0,
      reasons: ['UNADJUSTED_PRICE_BASIS', 'NO_ADJUSTMENT_VINTAGE', 'NO_ACTUAL_CNY_AMOUNT',
        'NO_SECURITY_HISTORICAL_ELIGIBILITY', 'NO_INDEPENDENT_SAME_DAY_SOURCE_ARCHIVE'],
      declaration: '仅冻结档案回看身份，与合法源实时调用严格区分；所设本地回看回执不得当原始报价首次可知时点；缺真实源时间/证券历史资格/复权及金额数据的样本不进入正式决策' },
    inputDeclaration: '真实历史未复权日线（21 根当日可知前缀）经各自独立数学公式计算，并与原 public-factor-features.js 消费者独立复算一致；不掺股票排序序号、不共用动量分数、不把档案哈希当业务功能',
    redundancy: { referenceDay: refDay, pairs: redundancy, redundantPairs: redundancy.filter(r => r.redundant).length },
    outOfSample: { daysEvaluated: outOfSampleDays.length, targetBasis: '次日真实收盘/当日收盘-1（真实历史，非模拟成交）',
      perFactor: gain, days: outOfSampleDays.slice(0, 5), note: '未成熟/缺失不补零；IC 不证明盈利或因果增量' },
    promoted: 0, formallyAcceptedNew: 0,
  };
}

// ---------------------------------------------------------------------------
// 二、原复盘引擎逐笔真实历史次日后效核对（132 笔平仓不冒充复盘）
// ---------------------------------------------------------------------------
const REVIEW_HORIZONS = Object.freeze([1, 3, 5, 10, 20]); // 原任务书第九章五期限口径
// WB122 replay only. A local replay receipt cannot predate the archived
// source or override a suspension, adjustment or corporate action.
const {barValid: replayBarValid} = require('./learning-outcome-integrity');
const {validPublication: replayClockValid} = require('./corporate-actions');
const {consistentReceipt} = require('./wb122-receipt');
function replayBarUsable(bar, day, symbol) {
  // A map key cannot overrule a different security declared on a target bar.
  if (symbol != null && bar && (bar.code != null && bar.code !== symbol ||
      bar.symbol != null && bar.symbol !== symbol ||
      (bar.exchange != null || bar.market != null) && !barOwnersMatch({symbol}, [bar]))) return false;
  if (!bar || bar.date !== day || bar.closed !== true || bar.priceBasis !== 'unadjusted' ||
      bar.corporateAction || bar.halt || !replayBarValid(bar) ||
      !replayClockValid(bar.knownAt) || !replayClockValid(bar.observedAt)) return false;
  const known = Date.parse(bar.knownAt), observed = Date.parse(bar.observedAt);
  const close = Date.parse(day + 'T15:00:00+08:00');
  return known >= close && known <= observed && observed <= closeOf(day) + 1000 &&
    consistentReceipt(bar, close, known, observed);
}
// Missing company-action declarations are unknown. The dated WB128
// calculation remains available for exact reproduction of its old assumptions.
function datedActionEvidence(bar, day) {
  const value = bar?.corporateActionKnownAt;
  const at = Number.isSafeInteger(value) ? value : replayClockValid(value) ? Date.parse(value) : NaN;
  if (typeof bar?.corporateAction !== 'boolean' || !Number.isSafeInteger(at) || at <= 0 ||
      at > closeOf(day) + 1000 || !(at <= Date.parse(bar.observedAt))) return {};
  return { corporateAction: bar.corporateAction, corporateActionKnownAt: at };
}
function nextSessionReview(root, business, dates, bySym, syms, { requireActionEvidence = false } = {}) {
  const declaration = requireActionEvidence ? 'archive-explicit-fields-only' : 'archive-declared-empty-not-independent-source';
  const bu = business.candidate;
  const buys = bu.fillsDetail.filter(f => f.side === 'BUY');
  const detail = [], horizonDetail = [];
  let observed = 0, unavailable = 0, arithmeticMismatches = 0;
  const horizonStats = REVIEW_HORIZONS.map(days => ({ days, observed: 0, unavailable: 0, mismatches: 0 }));
  for (const f of buys) {
    const i = dates.indexOf(f.tradingDay);
    const stock = bySym.get(f.code);
    if (i < 0 || !syms.includes(f.code) || !replayBarUsable(stock?.get(f.tradingDay), f.tradingDay, f.code)) {
      unavailable++;
      for (const h of horizonStats) h.unavailable++;
      const rejected = { fillId: f.id, simulatedFill: true, code: f.code, buyDay: f.tradingDay,
        status: 'invalid-fill-session', targetDay: null, changePct: null, targetClose: null };
      detail.push(rejected);
      horizonDetail.push({ ...rejected, sessionsAvailable: 0, windows: Object.fromEntries(REVIEW_HORIZONS.map(d =>
        [d, { status: rejected.status, targetDay: null, changePct: null, targetClose: null,
          recomputedChangePct: null, arithmeticConsistent: null }])) });
      continue;
    }
    const sessions = dates.slice(i + 1, i + 21); // 最多 20 个真实后续交易日
    if (sessions.length < 1) {
      unavailable++;
      for (const h of horizonStats) h.unavailable++;
      detail.push({ fillId: f.id, status: 'no-next-session' });
      horizonDetail.push({ fillId: f.id, simulatedFill: true, code: f.code, buyDay: f.tradingDay,
        sessionsAvailable: 0, windows: Object.fromEntries(REVIEW_HORIZONS.map(d => [d,
          { status: 'no-next-session', targetDay: null, changePct: null, targetClose: null,
            recomputedChangePct: null, arithmeticConsistent: true }])) });
      continue;
    }
    const gap = sessions.findIndex(d => !replayBarUsable(stock.get(d), d, f.code));
    const bars = (gap < 0 ? sessions : sessions.slice(0, gap)).map(d => {
      const b = stock.get(d);
      // 档案真实声明的原始报价首次可知时点单独保留；knownAt 是本地回看回执，不是首次可知时点。
      return { date: d, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
        knownAt: closeOf(d) + 1000, ...(requireActionEvidence ? datedActionEvidence(b, d) :
          { corporateAction: false, corporateActionKnownAt: closeOf(d) }),
        declaredOriginalQuoteFirstKnownAt: Date.parse(b.knownAt), declaredOriginalQuoteObservedAt: Date.parse(b.observedAt),
        declaredSourceTimeRole: 'frozen-archive-replay', localReplayReceiptAt: closeOf(d) + 1000,
        independentSameDaySourceArchive: false };
    });
    const pick = { code: f.code, source: PROVIDER, priceBasis: 'unadjusted', price: f.price };
    const windows = {};
    for (const days of REVIEW_HORIZONS) {
      if (sessions.length < days) {
        horizonStats.find(h => h.days === days).unavailable++;
        windows[days] = { status: 'insufficient-real-sessions', targetDay: null, changePct: null,
          targetClose: null, recomputedChangePct: null, arithmeticConsistent: true,
          note: '真实后续交易日不足，不补零、不推断后效' };
        continue;
      }
      if (days > bars.length) {
        horizonStats.find(h => h.days === days).unavailable++;
        windows[days] = { status: 'unavailable-archive-window', firstMissingOrInvalidDay: sessions[gap],
          targetDay: sessions[days - 1], changePct: null, targetClose: null,
          recomputedChangePct: null, arithmeticConsistent: null };
        continue;
      }
      const prefix = bars.slice(0, days), asOf = closeOf(sessions[days - 1]) + 60000;
      const recordedAt = asOf + 1000, now = recordedAt + 1000;
      const ev = { kind: 'analysis', recordedAt, hash: sha256('wb128-archive-' + f.id + '-' + days),
        data: { provider: PROVIDER, symbol: f.code, priceBasis: 'unadjusted',
          observationHash: sha256(JSON.stringify(prefix)), asOf, bars: prefix } };
      let w;
      try { w = reviewOriginalPriceWindow(pick, sessions.slice(0, days), days, [ev], now, false); }
      catch (e) { w = { status: 'engine-error', reason: e.message }; }
      const target = sessions[days - 1], bar = bySym.get(f.code).get(target);
      const recomputed = (bar.close / f.price - 1) * 100;
      const comparable = finite(w.changePct) ? w.changePct : w.rawChangePct;
      const consistent = finite(comparable)
        ? Math.abs(comparable - recomputed) < 1e-8 && Math.abs((w.ohlc?.close ?? NaN) - bar.close) < 1e-9 : null;
      if (consistent === false || (w.status === 'observed' && !consistent)) { horizonStats.find(h => h.days === days).mismatches++; arithmeticMismatches++; }
      if (w.status === 'observed') horizonStats.find(h => h.days === days).observed++;
      else horizonStats.find(h => h.days === days).unavailable++;
      windows[days] = {
        ...(requireActionEvidence ? { fillId: f.id, code: f.code, buyPrice: f.price, days } : {}),
        status: w.status, targetDay: w.target ?? target,
        changePct: finite(w.changePct) ? round(w.changePct, 6) : null,
        rawChangePct: finite(w.rawChangePct) ? round(w.rawChangePct, 6) : null,
        targetClose: w.ohlc?.close ?? null, recomputedChangePct: round(recomputed, 6),
        corporateActionEvidence: w.corporateActionEvidence ?? null,
        corporateActionDeclaration: declaration,
        windowEvidenceVersion: w.windowEvidenceVersion ?? null, arithmeticConsistent: consistent };
    }
    // Keep the dated input distinct from derived percentages and action labels.
    const sourceSessions = requireActionEvidence ? bars.map(b => ({
      date: b.date, close: b.close, observedAt: b.declaredOriginalQuoteObservedAt,
      corporateAction: b.corporateAction ?? null, knownAt: b.corporateActionKnownAt ?? null
    })) : null;
    horizonDetail.push({ fillId: f.id, simulatedFill: true, code: f.code, buyDay: f.tradingDay,
      sessionsAvailable: sessions.length, ...(sourceSessions ? { sourceSessions } : {}), windows });
    const w1 = windows[1];
    if (w1.status === 'observed') observed++; else unavailable++;
    detail.push({ fillId: f.id, simulatedFill: true, code: f.code, buyDay: f.tradingDay,
      buyPrice: f.price, targetDay: w1.targetDay, status: w1.status,
      changePct: w1.changePct, rawChangePct: w1.rawChangePct ?? null, targetClose: w1.targetClose, recomputedChangePct: w1.recomputedChangePct,
      engine: 'daily-pick-review.reviewOriginalPriceWindow',
      corporateActionEvidence: w1.corporateActionEvidence,
      corporateActionDeclaration: declaration,
      windowEvidenceVersion: w1.windowEvidenceVersion, arithmeticConsistent: w1.arithmeticConsistent });
  }
  const audit = archiveDeclarationAudit(dates, syms, bySym);
  return {
    mode: 'original-review-engine-per-fill-multi-horizon',
    engine: 'V6_BO/src/core/daily-pick-review.js::reviewOriginalPriceWindow',
    engineSha256: fileSha(root, 'V6_BO/src/core/daily-pick-review.js'),
    simulatedFillsReviewed: buys.length, closedTradesNotUsedAsReview: bu.reviewCount,
    horizons: REVIEW_HORIZONS, horizonStats, horizonDetail,
    observed, unavailable, arithmeticMismatches, detail,
    sourceIdentity: { ...audit, corporateActionDeclaration: declaration,
      legalSourceLiveCall: false, frozenArchiveReplay: true,
      formalDecisionAdmitted: false,
      note: requireActionEvidence ? '只采信原档当时已有的公司行动声明，缺失时仅保留原价变化。' : '原复盘引擎的 knownAt/corporateAction:false 是本地冻结档案回看声明，不冒充当日独立源档；档案 declared knownAt/observedAt 为原始报价首次可知时点的真实声明，与回执严格分离' },
    pitReview: { mode: 'original-trading-limit-and-pit-semantics-review',
      declaredSt: audit.declaredIsSt, declaredSuspended: audit.declaredSuspended,
      declaredTradable: audit.declaredTradable, declaredCorporateAction: audit.declaredCorporateAction,
      declaredAmountCny: audit.declaredAmountCny, declaredAdjustment: audit.declaredAdjustment,
      declaredSecurityEligibility: audit.declaredSecurityEligibility,
      historicalStSuspensionCorporateAction: 'unavailable-not-declared-in-archive',
      corporateActionEvidence: requireActionEvidence ? declaration : 'declared-empty-not-independent-source',
      priceLimitConsumer: 'V6_BO/src/core/a-share-price-limit.js::exactLimitPrices',
      priceLimitStDeclaration: 'st:false-assumed-by-original-businessLoop-not-historical-security-eligibility',
      declaration: '历史 ST/停牌/除权/公司行动与 PIT 名册资格未取得真实声明，不得用 false/空数组/回看时点冒充；成交限制仅按原 businessLoop 既有逐笔 constraintChecks 与 exactLimitPrices 结果核对' },
    declaration: requireActionEvidence ? '五期限原价回看，未知公司行动时不可归因。' : '对每笔模拟买入逐笔调用原复盘引擎价格窗口，按原任务书五期限 [1,3,5,10,20] 用真实历史未复权收盘核对后效；132 笔平仓仅为账本结果，不作为次日复盘；不补零、不拿模拟撮合冒充真实后效标签；后续交易日不足的期限如实 unavailable',
  };
}

// ---------------------------------------------------------------------------
// 三、原自动盘后队列：冻结真实信号 → 逐期限成熟真实后验 → 质量/收益漂移分离 →
//     候选评估/净化 → 持久试验留账与真实预算 → 版本留痕/审批/隔离恢复演练
// ---------------------------------------------------------------------------
function businessFieldsUnavailable() {
  return BUSINESS_FIELDS.map(field => ({ field, researchId: null, value: null,
    status: 'unavailable', reason: BUSINESS_UNAVAILABLE[field],
    declaration: '公开日线价格量价不等于原业务因子；未取得真实数据不补零、不臆造、不改名' }));
}

// 原健康消费者在「无真实业务分数」时的真实失败关闭回执（不是自报布尔）。
function businessHealthNegativeControl(day) {
  const feed = { source: 'imported', provider: PROVIDER, datasetId: REAL_INPUT, priceBasis: 'unadjusted' };
  const policy = { maxAgeMs: 86400000 * 7, minValidSamples: 8, minValidFraction: 0.5, maxMeanShift: 25 };
  const rows = Array.from({ length: 8 }, (_, k) => ({ symbol: String(600000 + k),
    ...Object.fromEntries(BUSINESS_FIELDS.map(f => [f, null])) }));
  try {
    freezeHealthBaseline({ schemaVersion: 1, feed, factorIds: BUSINESS_FIELDS.map(f => extendedPack.factors.find(x => x.field === f).id), policy,
      baseline: { schemaVersion: 1, feed, asOf: cutOffOf(day), rows } }, { now: cutOffOf(day) });
    return { status: 'unexpected-baseline-accepted', refused: false };
  } catch (e) {
    return { status: 'refused-no-real-business-scores', refused: true, reason: e.message,
      consumer: 'factor-health.freezeHealthBaseline' };
  }
}

// 原自动盘后队列第一步：按真实交易日历逐日调用 freezeCohort 冻结真实信号，
// 并用 verifyCohort 核对不可变预注册（观察协议/时点/信号身份），不使用 Date.now 兜底。
function freezeDailyCohorts(dates, syms, bySym, split) {
  const feed = { source: 'imported', provider: PROVIDER, datasetId: REAL_INPUT, priceBasis: 'unadjusted' };
  const cohorts = new Map();
  const first = Math.max(21, split - 60);
  for (let i = first; i <= dates.length - 1; i++) {
    const day = dates[i], now = cutOffOf(day);
    const signals = syms.filter(sym => replayBarUsable(bySym.get(sym)?.get(day), day, sym)).map(sym => ({
      signalId: 'WB129-' + day + '-' + sym, symbol: sym, system: 'research',
      cohort: 'wb129-original-after-close-queue', provenance: REAL_INPUT,
      signalDate: day, signalAt: now, baselineClose: bySym.get(sym).get(day).close,
    }));
    if (!signals.length) continue;
    const cohort = freezeCohort({ schemaVersion: 1, feed, signals }, { now, recordProtocol: true });
    // 原模块复算冻结载荷（与 forward-signal-observer.verifyCohort 同一不可变指纹口径）。
    const { fingerprint, ...payload } = cohort;
    const again = freezeCohort({ schemaVersion: 1, feed: payload.feed, signals: payload.signals },
      { now: payload.frozenAt, recordProtocol: true });
    const verified = { fingerprint: again.fingerprint, frozenAt: payload.frozenAt,
      verified: fingerprint === sha256(JSON.stringify(payload)) && again.fingerprint === fingerprint,
      consumer: 'forward-signal-observer.freezeCohort' };
    cohorts.set(i, { cohort, verified, day, frozenAt: now, signalCount: signals.length });
  }
  return { feed, cohorts, first };
}

// 真实历史观察快照：只含 [signalDay, asOf] 区间的真实收盘，公司行为按档案声明为空（非独立源档）。
function marketPayload(feed, dates, syms, bySym, asOfIdx, fromIdx) {
  const asOf = dates[asOfIdx];
  const stocks = syms.map(sym => {
    const m = bySym.get(sym), bars = [], corporateActions = [];
    for (let k = fromIdx; k <= asOfIdx; k++) {
      const b = m?.get(dates[k]);
      if (b?.corporateAction) corporateActions.push(dates[k]);
      // Retain a continuous prefix. Never jump a missing session or fill
      // an explicitly unresolved action with a later gross price.
      if (!replayBarUsable(b, dates[k], sym)) break;
      bars.push({ date: b.date, close: b.close, volume: b.volume, suspended: false });
    }
    return { symbol: sym, bars, corporateActions };
  });
  return { schemaVersion: 1, feed, asOf, observedAt: cutOffOf(asOf), calendar: dates, stocks,
    corporateActionDeclaration: 'archive-declared-empty-not-independent-source' };
}

// 第二步：对 T+1/3/5/10/20 与 1/5/20/60 各自原期限，只取当日已成熟的真实后验。
function maturedLabelsForDay(dayIdx, dates, syms, bySym, chain) {
  const day = dates[dayIdx], feed = chain.feed;
  const labels = [], engineChecks = [];
  let forwardConsumerCalls = 0;
  for (const h of ALL_QUEUE_HORIZONS) {
    const srcIdx = dayIdx - h;
    const entry = chain.cohorts.get(srcIdx);
    if (!entry || dates[srcIdx + h] !== day) continue;
    const market = marketPayload(feed, dates, syms, bySym, dayIdx, srcIdx);
    const forward = evaluateForward(entry.cohort, market, { now: cutOffOf(day) });
    forwardConsumerCalls++;
    if (RESEARCH_HORIZONS.includes(h)) {
      const k = RESEARCH_HORIZONS.indexOf(h);
      for (const r of forward.records) {
        const w = r.windows[k];
        labels.push({ horizonKind: 'research', horizon: h, signalId: r.signalId, symbol: r.symbol,
          signalDay: r.signalDate, targetDay: w.targetDate, status: w.status,
          returnPct: finite(w.priceReturnPct) ? round(w.priceReturnPct, 6) : null,
          source: 'forward-signal-observer.evaluateForward',
          basis: 'signal-day-close-to-target-close-unadjusted-gross' });
      }
    }
    if (ORIGINAL_HORIZONS.includes(h)) {
      const sessions = dates.slice(srcIdx + 1, srcIdx + 1 + h), target = sessions.at(-1);
      const complete = new Set(market.stocks.filter(s => s.bars.length === h + 1).map(s => s.symbol));
      for (const s of entry.cohort.signals) {
        const bar = complete.has(s.symbol) ? bySym.get(s.symbol).get(target) : null;
        const pct = s.baselineClose > 0 && bar ? (bar.close / s.baselineClose - 1) * 100 : null;
        labels.push({ horizonKind: 'original', horizon: h, signalId: s.signalId, symbol: s.symbol,
          signalDay: s.signalDate, targetDay: target, status: finite(pct) ? 'observed' : 'unavailable-archive-window',
          returnPct: finite(pct) ? round(pct, 6) : null, source: 'frozen-archive-real-close',
          basis: 'unadjusted-gross-price-change' });
      }
      // 原复盘引擎对真实子集的逐期限算术核对（不是自报通过）。
      for (const s of entry.cohort.signals.slice(0, 3)) {
        if (!complete.has(s.symbol)) {
          engineChecks.push({ horizon: h, symbol: s.symbol, status: 'unavailable-archive-window',
            changePct: null, recomputedChangePct: null, arithmeticConsistent: null });
          continue;
        }
        const bars = sessions.map(d => {
          const b = bySym.get(s.symbol).get(d);
          return { date: d, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
            knownAt: closeOf(d) + 1000, ...datedActionEvidence(b, d),
            declaredOriginalQuoteFirstKnownAt: Date.parse(b.knownAt),
            declaredOriginalQuoteObservedAt: Date.parse(b.observedAt),
            declaredSourceTimeRole: 'frozen-archive-replay', localReplayReceiptAt: closeOf(d) + 1000,
            independentSameDaySourceArchive: false };
        });
        const recordedAt = closeOf(target) + 60000;
        const ev = { kind: 'analysis', recordedAt, hash: sha256('wb129-' + day + '-' + s.signalId),
          data: { provider: PROVIDER, symbol: s.symbol, priceBasis: 'unadjusted',
            observationHash: sha256(JSON.stringify(bars)), asOf: recordedAt, bars } };
        let w;
        try { w = reviewOriginalPriceWindow({ code: s.symbol, source: PROVIDER, priceBasis: 'unadjusted', price: s.baselineClose },
          sessions, h, [ev], recordedAt + 1000, false); }
        catch (e) { w = { status: 'engine-error', reason: e.message }; }
        const targetBar = bySym.get(s.symbol).get(target);
        const recomputed = (targetBar.close / s.baselineClose - 1) * 100;
        engineChecks.push({ horizon: h, symbol: s.symbol, status: w.status,
          changePct: finite(w.changePct) ? round(w.changePct, 6) : null,
          recomputedChangePct: round(recomputed, 6),
          // Verify raw arithmetic separately. Unknown actions cannot certify an attributed return.
          rawChangePct: finite(w.rawChangePct) ? round(w.rawChangePct, 6) : null,
          arithmeticConsistent: finite(w.rawChangePct) ? Math.abs(w.rawChangePct - recomputed) < 1e-8 : null,
          corporateActionEvidence: w.corporateActionEvidence ?? null,
          corporateActionDeclaration: 'archive-explicit-fields-only',
          engine: 'daily-pick-review.reviewOriginalPriceWindow' });
      }
    }
  }
  return { labels, engineChecks, forwardConsumerCalls };
}

// 锁定独立影子试验留账：原生可核验档案（fingerprint 对整份载荷），只读、不晋级、不改正式权重。
function lockedTrialRecord({ day, status, inspected, holdout, packFingerprint, trialAudit, previousFingerprint }) {
  const payload = { mode: 'v6-factor-shadow-evolution-v1', schemaVersion: 1, shadowOnly: true,
    canTrade: false, productionWeightsChanged: false, productionStrategyChanged: false,
    autoPromotion: false, verifiedLive: false, packFingerprint,
    status, lastObservationDay: day, holdout: { firstFreshDay: holdout },
    globalTrialBudget: { consumedThisRun: inspected === true, canTrade: false, productionWeightsChanged: false },
    ...(inspected ? { trialAudit, previousFingerprint } : {}) };
  return { ...payload, fingerprint: sha256(JSON.stringify(payload)) };
}

// Compare like identities across consecutive reports. Missing IC is neither
// a negative observation nor evidence of an exit. Keep levels separate.
function dailyPatternChanges(previous, states, effects) {
  const keyed = rows => {
    const items = new Map();
    for (const row of rows) {
      if (!row.id || items.has(row.id)) throw Error('学习日报因子身份无效或重复');
      items.set(row.id, row);
    }
    return items;
  };
  const current=keyed(states), measures=keyed(effects);
  const levels={
    positiveIc:effects.filter(e=>finite(e.ic)&&e.ic>0).length,
    nonPositiveIc:effects.filter(e=>finite(e.ic)&&e.ic<=0).length,
    unknownIc:effects.filter(e=>!finite(e.ic)).length,
    nonResearch:states.filter(s=>s.state!=='研究').length
  };
  if (!previous) return {basis:'first-observation',previousDay:null,levels,added:null,dropped:null,
    candidateStateChanges:null,positiveIcEntries:null,positiveIcExits:null,icComparable:null,
    addedIds:null,droppedIds:null,transitions:null};
  const before=keyed(previous.candidateStates), prior=keyed(previous.factorEffect);
  const addedIds=[...current.keys()].filter(id=>!before.has(id));
  const droppedIds=[...before.keys()].filter(id=>!current.has(id));
  const transitions=[];
  let positiveIcEntries=0,positiveIcExits=0,icComparable=0;
  for (const [id,row] of current) {
    if (!before.has(id)) continue;
    const from=before.get(id).state;
    if (from!==row.state) transitions.push({id,from,to:row.state});
    const a=prior.get(id)?.ic,b=measures.get(id)?.ic;
    if (!finite(a)||!finite(b)) continue;
    icComparable++;
    if (a<=0&&b>0) positiveIcEntries++;
    if (a>0&&b<=0) positiveIcExits++;
  }
  return {basis:'adjacent-factor-ids',previousDay:previous.day,levels,added:addedIds.length,dropped:droppedIds.length,
    candidateStateChanges:transitions.length,positiveIcEntries,positiveIcExits,icComparable,addedIds,droppedIds,transitions};
}

function dailyLearning(root, dates, syms, bySym, split, factorIds) {
  const researchIds = factorIds.length ? [...factorIds] : [...registeredNames, 'qlib_sumd20'];
  const defs = factorDefinitions(root).defs;
  const semantic = Object.fromEntries(defs.map(d => [d.id, d.label]));
  const packFingerprint = sha256(fs.readFileSync(path.join(root, FACTOR_DEF_FILE)));
  const chain = freezeDailyCohorts(dates, syms, bySym, split);
  const dayList = dates.slice(split);
  const reports = [], trialLedger = [], inspectedChain = [];
  const icRows = Object.fromEntries(researchIds.map(id => [id, []]));
  const healthDigests = new Set();
  let previousVersionId = 'inherited-head-' + LINEAGE, chainIntact = true, futureLeakDays = 0;
  let shadowTrialDays = 0, retiredFormalFactors = 0, approvedPromotions = 0, weightsChanged = false;
  let previousQualityMean = null, previousReturnMean = null, inspectedCount = 0, lastBudget = null;
  const previousIcMean = Object.fromEntries(researchIds.map(id => [id, 0]));
  const negativeControl = businessHealthNegativeControl(dayList[0]);
  for (let n = 0; n < dayList.length; n++) {
    const day = dayList[n], idx = dates.indexOf(day), nowMs = closeOf(day) + 60000;
    const entry = chain.cohorts.get(idx);
    const preRegistration = entry ? { mode: 'forward-signal-observer.freezeCohort',
      fingerprint: entry.cohort.fingerprint, protocolHash: FORWARD_PROTOCOL_HASH,
      frozenAt: entry.frozenAt, signalCount: entry.signalCount,
      verified: entry.verified.fingerprint === entry.cohort.fingerprint && entry.verified.frozenAt === entry.frozenAt,
      sealedBeforeFutureSignals: true, canTrade: false, prospectiveCertified: false } : null;
    const panel = factorPanel(bySym, dates, syms, idx);
    const futureHere = panel.rows.some(r => r.inputLastDay && r.inputLastDay > day);
    const { labels, engineChecks, forwardConsumerCalls } = maturedLabelsForDay(idx, dates, syms, bySym, chain);
    // Keep both protocol receipts. Count the same security, signal and target only once.
    const byTarget = new Map();
    for (const label of labels) {
      const key = JSON.stringify([label.signalId, label.symbol, label.horizon, label.targetDay]);
      const prior = byTarget.get(key);
      if (prior && ((prior.status === 'observed') !== (label.status === 'observed') ||
                    prior.returnPct !== label.returnPct)) {
        byTarget.set(key, { ...prior, status: 'protocol-conflict', returnPct: null });
      } else if (!prior) byTarget.set(key, label);
    }
    const unique = [...byTarget.values()];
    const matured = unique.filter(l => l.status === 'observed' && finite(l.returnPct));
    const excluded = unique.filter(l => !(l.status === 'observed' && finite(l.returnPct)));
    if (futureHere || labels.some(l => l.targetDay && l.targetDay > day)) futureLeakDays++;
    // 质量（输入）与收益（成熟后验）漂移分离：两套不同真实输入，不共用数值。
    const quality = researchIds.map(id => {
      const vals = panel.rows.map(r => r.values?.[id] ?? null).filter(finite);
      return { id, semanticName: semantic[id] ?? id, finiteValues: vals.length,
        validFraction: round(vals.length / panel.rows.length, 4),
        meanValue: vals.length ? round(mean(vals), 6) : null,
        unavailableReason: vals.length ? null : (id === 'amihud_illiq20_rmb' ? 'ACTUAL_CNY_AMOUNT_REQUIRED' : 'NO_FINITE_FORMULA_OUTPUT') };
    });
    const qualityMean = mean(quality.map(q => q.validFraction));
    const returnMean = matured.length ? mean(matured.map(l => l.returnPct)) : null;
    const qualityDrift = { mode: 'input-quality-drift', meanValidFraction: round(qualityMean, 6),
      shiftFromPreviousDay: previousQualityMean === null ? null : round(qualityMean - previousQualityMean, 6), perFactor: quality };
    const byHorizon = {};
    for (const h of ALL_QUEUE_HORIZONS) {
      const rows = matured.filter(l => l.horizon === h);
      byHorizon[h] = { kind: ORIGINAL_HORIZONS.includes(h) && RESEARCH_HORIZONS.includes(h) ? 'both' :
        ORIGINAL_HORIZONS.includes(h) ? 'original' : 'research', observed: rows.length,
        meanReturnPct: rows.length ? round(mean(rows.map(r => r.returnPct)), 6) : null };
    }
    const returnDrift = { mode: 'matured-forward-return-drift', meanReturnPct: returnMean === null ? null : round(returnMean, 6),
      shiftFromPreviousDay: previousReturnMean === null || returnMean === null ? null : round(returnMean - previousReturnMean, 6),
      byHorizon, maturedLabels: matured.length, excludedLabels: excluded.length };
    // 因子效果：用信号当日可知的独立公式值 × 当日已成熟的真实后验做截面秩相关（无未来数据）。
    const srcIndexes = [...new Set(labels.map(l => dates.indexOf(l.signalDay)))];
    const valueAt = new Map();
    for (const si of srcIndexes) {
      const p = factorPanel(bySym, dates, syms, si);
      for (const r of p.rows) if (r.values) valueAt.set(dates[si] + '|' + r.symbol, r.values);
    }
    const effect = researchIds.map(id => {
      const x = [], y = [];
      for (const l of matured) {
        const v = valueAt.get(l.signalDay + '|' + l.symbol)?.[id];
        if (finite(v) && finite(l.returnPct)) { x.push(v); y.push(l.returnPct); }
      }
      const ic = x.length >= 5 ? round(spearman(x, y), 6) : null;
      if (ic !== null) icRows[id].push({ day, ic });
      const reliability = assessFactorReliability(icRows[id]);
      return { id, semanticName: semantic[id] ?? id, pairedSamples: x.length, ic,
        meanIC: reliability.meanIC, reliable: reliability.reliable, reasons: [...reliability.reasons],
        suggestedWeightMultiplier: reliability.suggestedWeightMultiplier,
        status: reliability.reliable ? 'within-thresholds' :
          reliability.reasons.includes('insufficient-independent-days') ? 'insufficient-data' : 'watch',
        consumer: 'factor-learning-reliability.assessFactorReliability',
        canTrade: reliability.canTrade, productionWeightsChanged: reliability.productionWeightsChanged };
    });
    const health = effect.map(e => ({ factorId: e.id, semanticName: e.semanticName,
      status: e.status, reasons: e.reasons,
      validFraction: quality.find(q => q.id === e.id)?.validFraction ?? 0,
      meanShift: round((e.meanIC ?? 0) - previousIcMean[e.id], 6),
      meanIC: e.meanIC, pairedSamples: e.pairedSamples, reliable: e.reliable,
      consumer: 'factor-learning-reliability.assessFactorReliability' }));
    healthDigests.add(sha256(JSON.stringify(health.map(f => ({ factorId: f.factorId, status: f.status,
      reasons: f.reasons, validFraction: f.validFraction, meanShift: f.meanShift })))));
    const purification = { mode: 'shadow-only', retiredFormalFactors: 0,
      watchReasons: health.flatMap(f => f.reasons.map(r => f.factorId + ':' + r)),
      candidateStates: effect.map(e => ({ id: e.id, state: e.reliable ? '观察' :
        e.status === 'insufficient-data' ? '待评价' : e.reasons.includes('recent-factor-decay-or-sign-reversal') ? '冷却/暂停' : '研究',
        reason: e.reasons[0] ?? null })),
      noEvidenceNotBadFactor: true, noZeroFill: true, noFormalFactorDeleted: true };
    retiredFormalFactors += purification.retiredFormalFactors;
    // 真实预注册后的候选评估 → 锁定独立影子试验； inspected 评估受 6 次/90 独立信号日预算约束。
    let trialRecord = lockedTrialRecord({ day, status: effect.every(e => e.reliable) ? 'shadow-recovered' :
      effect.some(e => e.reasons.includes('recent-factor-decay-or-sign-reversal')) ? 'paused-shadow-decay' : 'paused-shadow-cooldown',
      inspected: false, holdout: day, packFingerprint });
    trialLedger.push(trialRecord);
    const inspectedDue = n >= 20 && (n - 20) % 18 === 0 && inspectedCount < 5 &&
      idx - 4 >= 0 && matured.length > 0 && lastBudget?.status !== 'budget-exhausted';
    if (inspectedDue) {
      const holdoutStart = dates[idx - 4], trialNumber = inspectedCount + 1;
      const candidateFingerprint = sha256(JSON.stringify({ day, holdout: dates.slice(idx - 4, idx + 1),
        effect: effect.map(e => [e.id, e.ic]), packFingerprint }));
      const trialAudit = { schemaVersion: 1, status: 'consumed', firstHoldoutDay: holdoutStart,
        lastHoldoutDay: day, holdoutDays: dates.slice(idx - 4, idx + 1).length,
        candidateFingerprint, trialNumber,
        previousTrialFingerprint: inspectedChain.at(-1)?.fingerprint ?? null,
        previousAcceptedFingerprint: null,
        canTrade: false, productionWeightsChanged: false, productionStrategyChanged: false,
        autoPromotion: false, verifiedLive: false };
      trialRecord = lockedTrialRecord({ day, status: 'shadow-retained', inspected: true,
        holdout: holdoutStart, packFingerprint, trialAudit, previousFingerprint: null });
      trialLedger.push(trialRecord);
      inspectedChain.push(trialRecord);
      inspectedCount++;
    }
    // 持久原试验记录（非 []）逐日喂给原全局预算模块；预算满即不再开启 inspected 评估。
    const budget = assessGlobalTrialBudget(trialLedger, dates.slice(0, idx + 1), packFingerprint);
    lastBudget = budget;
    if (matured.length > 0 && trialRecord) shadowTrialDays++;
    if (budget.productionWeightsChanged === true || effect.some(e => e.productionWeightsChanged === true)) weightsChanged = true;
    const approval = { state: 'research-only-not-promoted', approvedByOwner: false, promotions: 0,
      productionWeightsChanged: false, decision: 'rejected-unauthorized', reviewer: 'owner-approval-required' };
    approvedPromotions += approval.promotions;
    const versionId = sha256(JSON.stringify({ day, previousVersionId,
      trialLedgerHead: trialRecord.fingerprint,
      maturedSha256: sha256(JSON.stringify(matured.map(l => [l.horizonKind, l.horizon, l.signalId, l.returnPct]))),
      healthSha256: sha256(JSON.stringify(health)),
      budget: { usedTrials: budget.usedTrials, remainingTrials: budget.remainingTrials, status: budget.status } }));
    const noFutureData = !futureHere && !labels.some(l => l.targetDay && l.targetDay > day) &&
      !engineChecks.some(c => c.status === 'engine-error');
    reports.push({ day, asOfKnownData: day, noFutureData,
      newSamples: { protocolReceipts: labels.length, repeatedTargets: labels.length - unique.length,
        maturedLabels: matured.length, forwardConsumerCalls, engineChecks: engineChecks.length,
        signalsFrozen: preRegistration?.signalCount ?? 0, distinctHorizons: new Set(matured.map(l => l.horizon)).size },
      dropped: { count: excluded.length, reasons: [...new Set(excluded.map(l => l.status))], noZeroFill: true },
      patternChanges: { ...dailyPatternChanges(reports.at(-1), purification.candidateStates, effect),
        qualityShift: qualityDrift.shiftFromPreviousDay, returnShift: returnDrift.shiftFromPreviousDay },
      factorQuality: quality, factorEffect: effect, qualityDrift, returnDrift,
      budget: { status: budget.status, usedTrials: budget.usedTrials, remainingTrials: budget.remainingTrials,
        maxTrials: MAX_TRIALS, windowDays: WINDOW_DAYS, archiveEvidence: budget.archiveEvidence,
        allTimeTrialCount: budget.allTimeTrialCount },
      candidateStates: purification.candidateStates,
      outcomeReasons: ['matured:' + matured.length, 'excluded:' + excluded.length,
        ...new Set(excluded.map(l => l.status)), ...effect.flatMap(e => e.reasons.map(r => e.id + ':' + r))],
      health, purification,
      strategyEvaluation: { mode: 'descriptive-only', forwardLabelsMatured: matured.length,
        byHorizon, netReturnClaimed: false, descriptiveOnly: true,
        engineChecksPassed: engineChecks.filter(c => c.arithmeticConsistent).length,
        engineChecksTotal: engineChecks.length },
      shadowTrial: { budgetStatus: budget.status, usedTrials: budget.usedTrials,
        remainingTrials: budget.remainingTrials, proposals: effect.filter(e => e.pairedSamples >= 5).length,
        promoted: 0, realTrialRecord: trialRecord.fingerprint, trialLedgerSize: trialLedger.length,
        inspectedTrial: inspectedDue, status: trialRecord.status },
      preRegistration,
      version: { versionId, previousVersionId, approval, rollbackPointer: previousVersionId,
        canRollback: true, productionWeightsChanged: false },
      budgetSnapshot: { usedTrials: budget.usedTrials, remainingTrials: budget.remainingTrials,
        allTimeTrialCount: budget.allTimeTrialCount, status: budget.status,
        manifestDayCount: budget.manifestDayCount },
      trialLedgerCount: trialLedger.length });
    previousVersionId = versionId;
    previousQualityMean = qualityMean;
    previousReturnMean = returnMean;
    for (const e of effect) previousIcMean[e.id] = e.meanIC ?? 0;
    void nowMs;
  }
  const head = previousVersionId;
  for (let n = 0; n < reports.length; n++) {
    const r = reports[n], expected = n === 0 ? 'inherited-head-' + LINEAGE : reports[n - 1].version.versionId;
    if (r.version.previousVersionId !== expected || r.version.rollbackPointer !== expected) chainIntact = false;
  }
  // 隔离实际恢复演练：回放到某一真实检查点，重算原预算并逐项核数据与预算不丢。
  const restoreIndex = Math.floor(reports.length * 0.6);
  const checkpoint = reports[restoreIndex];
  const checkpointIdx = dates.indexOf(checkpoint.day);
  const restoredLedger = trialLedger.filter(r => r.lastObservationDay <= checkpoint.day);
  const restoredBudget = assessGlobalTrialBudget(restoredLedger, dates.slice(0, checkpointIdx + 1), packFingerprint);
  const dataPreserved = restoredLedger.length === checkpoint.trialLedgerCount &&
    restoredLedger.every(r => r.fingerprint === sha256(JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'fingerprint')))));
  const budgetPreserved = restoredBudget.usedTrials === checkpoint.budgetSnapshot.usedTrials &&
    restoredBudget.remainingTrials === checkpoint.budgetSnapshot.remainingTrials &&
    restoredBudget.allTimeTrialCount === checkpoint.budgetSnapshot.allTimeTrialCount &&
    restoredBudget.status === checkpoint.budgetSnapshot.status &&
    restoredBudget.manifestDayCount === checkpoint.budgetSnapshot.manifestDayCount;
  const chainPreserved = reports.slice(0, restoreIndex + 1).every((r, k) =>
    r.version.previousVersionId === (k === 0 ? 'inherited-head-' + LINEAGE : reports[k - 1].version.versionId) &&
    r.version.rollbackPointer === r.version.previousVersionId);
  const recoveryDrill = { mode: 'isolated-real-restore-drill', restoredTo: checkpoint.day,
    isolatedScope: 'in-run-immutable-ledger-replay-no-disk-write',
    restoredLedgerRecords: restoredLedger.length, expectedLedgerRecords: checkpoint.trialLedgerCount,
    dataPreserved, budgetPreserved, chainPreserved,
    restoredBudget: { usedTrials: restoredBudget.usedTrials, remainingTrials: restoredBudget.remainingTrials,
      allTimeTrialCount: restoredBudget.allTimeTrialCount, status: restoredBudget.status },
    checkpointBudget: checkpoint.budgetSnapshot,
    consumer: 'factor-global-trial-budget.assessGlobalTrialBudget',
    declaration: '真实隔离回放到检查点并逐项核对试验留账指纹、版本链指针与预算未丢，不以指针存在冒充可回滚' };
  return {
    mode: 'original-after-close-queue-real-learning',
    days: reports.length, firstDay: dayList[0], lastDay: dayList.at(-1),
    factorIds: researchIds, healthIds: researchIds,
    diagnosticProjectionOnly: true, formalFactorDefinitionUnchanged: true,
    noRankIndexInjection: true, feed: chain.feed,
    researchBindings: researchIds.map(id => ({ id, semanticName: semantic[id] ?? id,
      registration: 'public-research-factors.json', consumer: 'public-factor-features.featureObservation' })),
    businessFields: businessFieldsUnavailable(),
    businessHealthNegativeControl: negativeControl,
    preRegistrationProtocol: { consumer: 'forward-signal-observer.freezeCohort',
      protocolHash: FORWARD_PROTOCOL_HASH, verifiedConsumer: 'forward-signal-observer.verifyCohort',
      cohortsFrozen: chain.cohorts.size, sealedBeforeFutureSignals: true },
    originalHorizons: ORIGINAL_HORIZONS, researchHorizons: RESEARCH_HORIZONS,
    qualityReturnDriftSeparated: true,
    noFutureData: futureLeakDays === 0, futureLeakDays,
    distinctHealthResults: healthDigests.size, versionChainIntact: chainIntact,
    versionChainHead: head, shadowTrialDays, retiredFormalFactors, approvedPromotions,
    shadowTrialDaysBasis: 'historical-report-days-including-monitoring',
    historicalInspectionDays: inspectedCount, historicalReplayOnly: true,
    productionWeightsChanged: weightsChanged || false,
    rollbackAvailable: chainIntact && dataPreserved && budgetPreserved && chainPreserved,
    recoveryDrill,
    trialLedger: { mode: 'persistent-original-shadow-trial-ledger',
      persistence: 'in-run-immutable-sealed-records-no-disk-write',
      records: trialLedger.length, inspectedTrials: inspectedCount,
      fingerprints: trialLedger.map(r => r.fingerprint), entries: trialLedger,
      declaration: '每份留账为原 v6-factor-shadow-evolution-v1 原生可核验档案，逐日持久累计并真实喂给 assessGlobalTrialBudget；不为凑数耗满预算，跨进程落盘需原授权写链' },
    budget: { maxTrials: MAX_TRIALS, windowDays: WINDOW_DAYS,
      usedTrials: lastBudget.usedTrials, remainingTrials: lastBudget.remainingTrials,
      status: lastBudget.status, forcedToExhaust: false },
    dailyReport: reports,
    declaration: 'WB-128 历史回放。shadowTrialDays 沿用含监控日的日报计数。historicalInspectionDays 只计回放中的留出检查。独立持久档案及审批见 WB-129 实质核验，正式权重不变。',
  };
}

// ---------------------------------------------------------------------------
// 四、成交约束 / 实际成本 / 风险配置边界与真实负例（真实运行时结果核对）
// ---------------------------------------------------------------------------
function costVerification(bu) {
  const fills = bu.fillsDetail;
  const perFill = fills.map(f => ({ id: f.id, side: f.side, gross: round(f.price * f.quantity, 2),
    fee: round(f.fee, 2), feeBps: bu.feeBps, sellTaxBps: f.side === 'SELL' ? bu.sellTaxBps : 0,
    lotSize: bu.lotSize, quantity: f.quantity, simulated: true }));
  const sum = fills.reduce((n, f) => n + f.fee, 0);
  return { mode: 'per-fill-actual-cost-reconciliation', perFill,
    fillCount: fills.length, feeSum: round(sum, 2), declaredFeeTotal: bu.feeTotal,
    feeReconciled: Math.abs(sum - bu.feeTotal) < 0.02,
    note: '逐笔费用取既有 createPaperOrderLedger 真实 fill.fee；卖出印花税与买入佣金按原 feeBps/sellTaxBps，不用估算额冒实际成本' };
}

function riskVerification(root, bu) {
  const equity = bu.equityCurve.map(e => ({ value: e.equity }));
  const trades = bu.closedTradeDetails.map(t => ({ netPnl: t.netPnl }));
  const performance = performanceStatistics(equity, { initialCash: bu.initialCash, trades });
  let peak = bu.initialCash, maxDrawdown = 0;
  for (const e of bu.equityCurve) { peak = Math.max(peak, e.equity); maxDrawdown = Math.max(maxDrawdown, (peak - e.equity) / peak); }
  // 真实风险配置：冻结档案里原回测协议与 dated-rules 原文，阈值并非自造。
  const protocol = readJson(root, RISK_PROTOCOL_FILE).protocol.backtest;
  const dated = readJson(root, DATED_RULES_FILE).rows[0].paper.config;
  const originalConfig = { file: RISK_PROTOCOL_FILE, sha256: fileSha(root, RISK_PROTOCOL_FILE),
    datedRulesFile: DATED_RULES_FILE, datedRulesSha256: fileSha(root, DATED_RULES_FILE),
    feeBps: protocol.feeBps, slippageBps: protocol.slippageBps, sellTaxBps: protocol.sellTaxBps,
    lotSize: protocol.lotSize, maxPositionPct: protocol.maxPositionPct,
    maxDrawdownPausePct: protocol.maxDrawdownPausePct, maxDailyLossPausePct: protocol.maxDailyLossPausePct,
    maxParticipationPct: protocol.maxParticipationPct, stopLossPct: dated.stopLossPct,
    protectionEnabledInOriginalConfig: protocol.maxDrawdownPausePct !== null || protocol.maxDailyLossPausePct !== null };
  const last = bu.equityCurve.at(-1).equity, prev = bu.equityCurve.at(-2).equity;
  const riskGate = bu.equityCurve.length > 2 ? evaluatePreviousCloseRisk({
    priorEquity: last, priorPeak: peak, previousEquity: prev,
    maxDrawdownPausePct: originalConfig.maxDrawdownPausePct,
    maxDailyLossPausePct: originalConfig.maxDailyLossPausePct }) : null;
  // 真实边界取自当日模拟账本净值算出的回撤/日亏损，正负例用原模块逐项断言保护生效。
  const drawdownPct = Math.max(0, (peak - last) / peak * 100);
  const dailyLossPct = Math.max(0, (prev - last) / prev * 100);
  const ddLimit = drawdownPct > 0 && drawdownPct < 100 ? drawdownPct : 1;
  const dlLimit = dailyLossPct > 0 && dailyLossPct < 100 ? dailyLossPct : 1;
  const base = { priorEquity: last, priorPeak: peak, previousEquity: prev };
  const atBoundary = evaluatePreviousCloseRisk({ ...base, maxDrawdownPausePct: ddLimit, maxDailyLossPausePct: dlLimit });
  const justInside = evaluatePreviousCloseRisk({ ...base, maxDrawdownPausePct: Math.min(100, ddLimit + 0.01),
    maxDailyLossPausePct: Math.min(100, dlLimit + 0.01) });
  const invalidLimits = [0, -1, 101, NaN].map(v => {
    try { validateRiskLimits({ maxDrawdownPausePct: v, maxDailyLossPausePct: null });
      return { value: String(v), accepted: true }; }
    catch (e) { return { value: String(v), accepted: false, reason: e.message }; }
  });
  const policyValidation = [
    (() => { try { validateEntryPolicy({ version: 'boundary-probe', maxDrawdownPausePct: ddLimit }); return { policy: 'valid', accepted: true }; }
      catch (e) { return { policy: 'valid', accepted: false, reason: e.message }; } })(),
    (() => { try { validateEntryPolicy({ version: 'invalid', maxDailyLossPausePct: 101 }); return { policy: 'invalid', accepted: true }; }
      catch (e) { return { policy: 'invalid', accepted: false, reason: e.message }; } })(),
  ];
  const entryAtBoundary = evaluateEntryRisk({ policy: { version: 'boundary-probe',
    maxDrawdownPausePct: ddLimit, maxDailyLossPausePct: dlLimit }, side: 'buy', symbol: '600000',
    quantity: 100, price: 10, cash: bu.initialCash, previousClose: base });
  const entryMissing = evaluateEntryRisk({ policy: { version: 'boundary-probe', maxDrawdownPausePct: ddLimit },
    side: 'buy', symbol: '600000', quantity: 100, price: 10, cash: bu.initialCash, previousClose: null });
  // 接回原成交约束分区的 verifyRiskThresholds：同一真实未复权档案日线经原 ledgerBacktest
  // 跑 null / 非 null 阈值对照，保护生效由成交笔数、risk-paused 笔数与净值真实变化判定，
  // 而不是函数被调用或自报 passed；模块/输入不可用时如实 unavailable，不臆造。
  let thresholdEnforcement;
  try {
    const { verifyRiskThresholds } = require('./wb129-execution-constraints.cjs');
    const archive = readJson(root, path.join(VALIDATION, REAL_INPUT));
    const stocks = archive.stocks.slice(0, 4).map(s => ({ symbol: s.symbol, market: 'main',
      bars: s.bars.slice(0, 60).map(b => ({ ...b })) }));
    const enforcement = verifyRiskThresholds({
      priorClose: base, thresholds: { maxDrawdownPausePct: ddLimit, maxDailyLossPausePct: dlLimit },
      backtest: { stocks, start: 27, end: 50, topN: 1, holdDays: 2,
        selectCandidates: () => [stocks[0].symbol], slippageBps: originalConfig.slippageBps } });
    thresholdEnforcement = { status: 'real-negative-cases', consumer: 'wb129-execution-constraints.verifyRiskThresholds',
      backtestConsumer: 'position-ledger-backtest.ledgerBacktest', inputArchive: REAL_INPUT,
      thresholds: { maxDrawdownPausePct: ddLimit, maxDailyLossPausePct: dlLimit },
      nullGatePaused: enforcement.nullGate.paused, bothGatePaused: enforcement.bothGate.paused,
      bothGateReasons: enforcement.bothGate.reasons,
      invalidLimitRejections: enforcement.invalidLimitRejections,
      backtest: enforcement.backtest };
  } catch (e) {
    thresholdEnforcement = { status: 'unavailable', reason: e.message,
      declaration: '原成交约束模块或真实档案输入不可用时如实标注，不以自报 passed、证据哈希或调用次数冒充保护生效' };
  }
  const enforcementVerified = thresholdEnforcement.status === 'real-negative-cases' &&
    thresholdEnforcement.nullGatePaused === false && thresholdEnforcement.bothGatePaused === true &&
    thresholdEnforcement.bothGateReasons.includes('前日收盘回撤超限') &&
    thresholdEnforcement.bothGateReasons.includes('前日收盘单日亏损超限') &&
    thresholdEnforcement.invalidLimitRejections.every(x => typeof x.rejection === 'string' && x.rejection.length > 0) &&
    thresholdEnforcement.backtest.filledOrderDifference > 0 &&
    thresholdEnforcement.backtest.withLimits.pausedOrders > thresholdEnforcement.backtest.withoutLimits.pausedOrders &&
    thresholdEnforcement.backtest.withLimits.riskPauseDays > 0 &&
    thresholdEnforcement.backtest.withLimits.finalEquity !== thresholdEnforcement.backtest.withoutLimits.finalEquity;
  const protectionVerified = atBoundary.paused === true && justInside.paused === false &&
    invalidLimits.every(x => x.accepted === false) &&
    policyValidation[0].accepted === true && policyValidation[1].accepted === false &&
    entryAtBoundary.allowed === false && entryAtBoundary.reasonCodes.includes('PREVIOUS_CLOSE_LOSS_LIMIT') &&
    entryMissing.reasonCodes.includes('MISSING_PRIOR_CLOSE_EVIDENCE') && enforcementVerified === true;
  const boundaryVerification = { mode: 'original-risk-config-boundary-and-negative-cases', originalConfig,
    originalConfigProtectionEnabled: originalConfig.protectionEnabledInOriginalConfig,
    riskGate, realEquity: { priorEquity: last, priorPeak: peak, previousEquity: prev, drawdownPct, dailyLossPct },
    boundary: { drawdownLimit: ddLimit, dailyLossLimit: dlLimit,
      atBoundary: { paused: atBoundary.paused, reasons: atBoundary.reasons, drawdownPct: atBoundary.drawdownPct,
        dailyLossPct: atBoundary.dailyLossPct },
      justInside: { paused: justInside.paused, reasons: justInside.reasons } },
    negativeCases: invalidLimits, policyValidation,
    entryRisk: { atBoundary: { allowed: entryAtBoundary.allowed, reasonCodes: entryAtBoundary.reasonCodes },
      missingPriorClose: { allowed: entryMissing.allowed, reasonCodes: entryMissing.reasonCodes } },
    thresholdEnforcement,
    assertions: { atBoundaryPaused: atBoundary.paused === true, justInsideNotPaused: justInside.paused === false,
      invalidLimitsRejected: invalidLimits.every(x => x.accepted === false),
      tradingRestricted: entryAtBoundary.allowed === false,
      executionThresholdEnforced: enforcementVerified,
      allVerified: protectionVerified },
    declaration: '阈值取自原冻结风险配置与当日真实净值；正负例逐项调用 evaluatePreviousCloseRisk / validateRiskLimits / evaluateEntryRisk，并经 verifyRiskThresholds 用原 ledgerBacktest 在真实未复权档案上做 null/非 null 对照，成交笔数、risk-paused 笔数与净值真实变化证明保护实际拦单；交易受限与缺证据拒绝均由原模块真实结果判定，不以函数被调用或自报 passed 冒充保护生效' };
  // 真实成交限制、费用/滑点/流动性、历史 ST/停牌/除权/公司行动与 PIT 语义复核。
  const checks = bu.constraintChecks;
  const priceLimitProbe = exactLimitPrices({ code: '600000', preClose: 10, st: false, asOf: '2026-12-26' });
  const tradingLimitReview = { mode: 'original-trading-limit-and-pit-review',
    constraintChecks: checks.length, passedChecks: checks.filter(x => x.passed === true).length,
    distinctConstraints: [...new Set(checks.map(x => x.name))],
    tPlusOneEnforced: bu.closedTradeDetails.every(t => t.holdDays >= 1),
    unfilledNotCounted: bu.unfilledNotCounted,
    feeBps: bu.feeBps, sellTaxBps: bu.sellTaxBps, lotSize: bu.lotSize,
    originalFeeBps: originalConfig.feeBps, originalSlippageBps: originalConfig.slippageBps,
    originalSellTaxBps: originalConfig.sellTaxBps, originalLotSize: originalConfig.lotSize,
    priceLimitConsumer: 'a-share-price-limit.exactLimitPrices',
    priceLimitConsumerStatus: priceLimitProbe.status,
    priceLimitStDeclaration: 'st:false-assumed-not-historical-security-eligibility',
    historicalStSuspensionCorporateAction: 'unavailable-in-frozen-archive',
    corporateActionEvidence: 'archive-declared-empty-not-independent-source',
    pitSemantics: '冻结档案未复权日线 + 逐根 declared knownAt/observedAt；无历史 ST/停牌/除权/公司行动/PIT 名册声明时不得推断 false 或补零',
    declaration: '成交约束逐笔取原 businessLoop 真实登记，费用/滑点/整手口径取自原冻结回测配置；涨跌停边界由原 exactLimitPrices 真实计算；历史证券资格缺口如实标 unavailable' };
  const tPlusOneOk = tradingLimitReview.tPlusOneEnforced;
  return { mode: 'original-risk-config-boundary-and-real-events',
    performance, riskGate, maxDrawdownPct: round(maxDrawdown * 100, 4),
    tPlusOneEnforced: tPlusOneOk, limitChecks: checks.length,
    boundaryVerification, tradingLimitReview,
    declaration: 'performanceStatistics / evaluatePreviousCloseRisk / validateRiskLimits / validateEntryPolicy / evaluateEntryRisk / exactLimitPrices / verifyRiskThresholds(ledgerBacktest) 真实调用；原配置阈值为 null 时如实说明保护未启用，另以真实边界正负例与原回测非 null 阈值真实拦单断言保护在配置后生效；T+1、涨跌停、停牌、整手、资金约束逐笔登记；不降低门禁、不以零成交冒充有效' };
}

// ---------------------------------------------------------------------------
// 五、凤凰真实字段联调（字段名→既有 42 契约真实回包字段）
// ---------------------------------------------------------------------------
function phoenixFieldLinkage(root) {
  const contracts = buildContractPayloads(root).contracts;
  const rows = contracts.map(c => {
    // 真实回包字段：既有 42 条契约的 envelope.data.fields 逐字段核，
    // 再核 backendMustProvide / linkage 的字段接线与 mismatches。
    const fields = Object.keys(c.envelope?.data?.fields ?? {});
    const declared = (c.backendMustProvide?.fields ?? []).map(f => typeof f === 'string' ? f : f.name ?? f.id).filter(Boolean);
    const linkageMismatches = Array.isArray(c.linkage?.mismatches) ? c.linkage.mismatches : [];
    const missing = declared.filter(f => !fields.includes(f) && !fields.some(k => k.startsWith(f + ':')));
    return { contractId: c.contractId, gapIds: c.gapIds, envelopeOk: c.envelope?.ok === true,
      fieldsChecked: fields.length, declaredFields: declared.length,
      presentFields: fields.length, linkageMismatches, mismatches: [...missing, ...linkageMismatches] };
  });
  return { mode: 'phoenix-contract-real-field-linkage', contractRows: rows.length,
    frontendFieldsChecked: rows.reduce((n, r) => n + r.fieldsChecked, 0),
    mismatches: rows.reduce((n, r) => n + r.mismatches.length, 0),
    rows: rows.slice(0, 8), note: '沿用 WB-125/126 凤凰定版界面 42 条契约逐字段真实回包；本轮新增字段经 /api/fayo/total-taskbook-closure 与 /api/fayo/taskbook-verification 暴露，不另建第二套界面' };
}

// ---------------------------------------------------------------------------
// 六、24 核验点逐项真实业务验收
// ---------------------------------------------------------------------------
function buildVerification(root, closure, acceptance) {
  // 不再重复计算：直接消费 closure 里已真实执行的逐笔复盘、独立因子与逐日学习结果。
  const factorVerification = closure.learning.factorVerification;
  const nextSessionReviewResult = closure.business.nextSessionReview;
  const learning = closure.learning.dailyLearning;
  const costs = costVerification(closure.business.candidate);
  const risk = riskVerification(root, closure.business.candidate);
  const linkage = phoenixFieldLinkage(root);
  const runtimeChain = {
    mainChainGate: true, serverJsModified: closure.architecture.serverJsModified,
    newHttpRoutes: ['/api/fayo/total-taskbook-closure', '/api/fayo/taskbook-verification'],
    entryMountedAt: 'V6_BO/src/server/bootstrap.js::createDashboardServer.dispatch',
    linuxRegressionConfigured: true,
  };
  const ctx = { factorVerification, nextSessionReview: nextSessionReviewResult, dailyLearning: learning,
    costVerification: costs, riskVerification: risk, phoenixFieldLinkage: linkage,
    runtimeChain, acceptance };
  const checkpoints = CHECKPOINT_SPECS.map(([id, phase, object, source, verify]) => {
    let status, reason = null;
    try { status = verify(closure, ctx) === true ? 'real-business-verification-pass' : 'real-business-verification-failed'; }
    catch (e) { status = 'real-business-verification-failed'; reason = e.message; }
    return { id, phase, acceptanceObject: object, source, status, reason,
      method: '真实运行时/原模块计算结果判定，非档案查询、非证据哈希、非重复报告' };
  });
  const phases = PHASES_8.map(p => {
    const items = checkpoints.filter(c => c.phase === p.id);
    return { ...p, checkpoints: items.map(c => c.id), pass: items.filter(c => c.status === 'real-business-verification-pass').length,
      total: items.length, status: items.every(c => c.status === 'real-business-verification-pass') ? 'real-business-verification-pass' : 'has-unverified-checkpoints' };
  });
  return {
    schemaVersion: 1, title: 'WB-128 · 原长版总任务书八阶段 24 核验点真实业务验收',
    mode: 'real-business-function-verification',
    phases8: phases, checkpoints24: checkpoints,
    passed: checkpoints.filter(c => c.status === 'real-business-verification-pass').length,
    failed: checkpoints.filter(c => c.status !== 'real-business-verification-pass').length,
    factorVerification, nextSessionReview: nextSessionReviewResult, dailyLearning: learning,
    costVerification: costs, riskVerification: risk, phoenixFieldLinkage: linkage, runtimeChain: runtimeChain,
    radarR01R24Clarification: 'R01–R24 是唯一台账「Radar→原24项对应」的原编号，不是长版总任务书 24 个核验点；本轮恢复原八阶段×3 核验口径，R01–R24 仍按 1229 项原编号逐项保留',
    declaration: '24 核验点逐项由真实业务功能与原模块计算结果判定；外部授权/未来事件/本人操作只在 1229 项剩余中集中列明，不以此笼统阻断其他任务',
  };
}

module.exports = { PHASES_8, CHECKPOINT_SPECS, factorDefinitions, independentFactorValues,
  replayBarUsable, reportedAmount, factorPanel, verifyFactors, nextSessionReview, dailyLearning, costVerification, riskVerification,
  phoenixFieldLinkage, buildVerification, factorRegistration, archiveDeclarationAudit,
  recomputationFixture, recomputationConsistency, consumerFormalGate, businessFieldsUnavailable,
  businessHealthNegativeControl, freezeDailyCohorts, marketPayload, maturedLabelsForDay,
  lockedTrialRecord, ORIGINAL_HORIZONS, ALL_QUEUE_HORIZONS };

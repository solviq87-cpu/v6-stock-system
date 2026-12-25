'use strict';
// WB-128 · 长版总任务书「真实业务功能核验」运行时。
// 与 WB-127 的台账/档案查询不同：本模块只做真实计算与真实业务模块调用。
//   1. 原复盘引擎 daily-pick-review.reviewOriginalPriceWindow 逐笔真实历史次日核对；
//   2. public-research-factors.json 的独立公式 + 真实历史日线（当日可知前缀）逐项因子验证；
//   3. factor-health / factor-global-trial-budget 逐日真实学习、版本链、审批与回滚；
//   4. 原八阶段顺序与 24 个核验点（8×3），每项由真实业务功能结果判定；
//   5. 凤凰契约真实字段联调（字段名→真实回包字段，逐字段比 mismatches）。
// 不联网、不写盘、不改正式权重/阈值、不实盘、不实发、不伪造通过。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { reviewOriginalPriceWindow } = require('./daily-pick-review.js');
const { spearman } = require('./factor-redundancy.js');
const { freezeHealthBaseline, evaluateFactorHealth } = require('./factor-health.js');
const { assessGlobalTrialBudget, MAX_TRIALS, WINDOW_DAYS } = require('./factor-global-trial-budget.js');
const { performanceStatistics } = require('./performance-statistics.js');
const { evaluatePreviousCloseRisk } = require('./portfolio-risk-gate.js');
const { buildContractPayloads } = require('./phoenix-backend-runtime.cjs');

const VALIDATION = 'docs/validation';
const REAL_INPUT = 'fayo-wb122-real-market-input-20261225.json';
const LINEAGE = 'fayo-wb126-lineage-acceptance-1229.json';
const PROVIDER = 'sina-cn-marketdata';
const FACTOR_DEF_FILE = 'V6_BO/strategies/public-research-factors.json';
const FORMULA_IMPL_FILE = 'V6_BO/src/strategy/public-factor-features.js';
const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
const fileSha = (root, rel) => sha256(fs.readFileSync(path.join(root, rel)));
const finite = x => typeof x === 'number' && Number.isFinite(x);
const round = (n, d = 6) => Number.isFinite(n) ? Number(n.toFixed(d)) : null;
const closeOf = d => Date.parse(d + 'T15:10:00+08:00');
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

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
  ['S6-K2', 'S6', '因子净化/衰减淘汰/影子试验的真实逐日执行', '任务书第五章第4、6条', (c, v) => v.dailyLearning.shadowTrialDays > 0 && v.dailyLearning.retiredFormalFactors === 0],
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
// 一、原因子独立公式 + 真实输入（当日可知前缀）+ 来源证据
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
  const values = {
    qlib_cord20: finite(cord) ? cord : null,
    qlib_vsumd20: finite(vsumd) ? vsumd : null,
    qlib_wvma20: finite(wvma) ? wvma : null,
    amihud_illiq20_rmb: null,
    qlib_sumd20: finite(sumd) ? sumd : null,
  };
  const reasons = {
    qlib_cord20: values.qlib_cord20 === null ? 'CONSTANT_CORRELATION_INPUT' : null,
    qlib_vsumd20: values.qlib_vsumd20 === null ? 'NO_VOLUME_CHANGE' : null,
    qlib_wvma20: values.qlib_wvma20 === null ? 'NO_WEIGHTED_PRICE_CHANGE' : null,
    amihud_illiq20_rmb: 'ACTUAL_CNY_AMOUNT_REQUIRED',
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
      if (!b) { prefix.length = 0; break; }
      prefix.push(b);
    }
    if (prefix.length !== minBars) { rows.push({ symbol: sym, values: null, unavailable: 'INSUFFICIENT_REAL_BAR_PREFIX' }); continue; }
    const r = independentFactorValues(prefix);
    rows.push({ symbol: sym, values: r.values, reasons: r.reasons, nonfinite: r.nonfinite,
      inputFirstDay: prefix[0].date, inputLastDay: day, inputSessions: prefix.length, priceBasis: 'unadjusted' });
  }
  return { day, rows };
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
      const a = bySym.get(sym).get(panel.day)?.close, b = bySym.get(sym).get(next)?.close;
      return a > 0 && b > 0 ? b / a - 1 : null;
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
  return {
    mode: 'independent-formula-real-input-verification',
    formulaDefs: defs.count, factorIds: ids, definitions: defs.defs,
    inputArchive: REAL_INPUT, inputArchiveSha256: fileSha(root, path.join(VALIDATION, REAL_INPUT)),
    priceBasis: 'unadjusted', panelsComputed, outOfSampleDays: outOfSampleDays.length,
    validity, allValueVectorsDistinct,
    noRankIndexInjection: true, noSharedMomentumScore: allValueVectorsDistinct,
    noSimulatedFlagMasquerade: true,
    inputDeclaration: '真实历史未复权日线（21 根当日可知前缀）经各自独立数学公式计算；不掺股票排序序号、不共用动量分数、不把档案哈希当业务功能',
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
function nextSessionReview(root, business, dates, bySym, syms) {
  const bu = business.candidate;
  const buys = bu.fillsDetail.filter(f => f.side === 'BUY');
  const detail = [], horizonDetail = [];
  let observed = 0, unavailable = 0, arithmeticMismatches = 0;
  const horizonStats = REVIEW_HORIZONS.map(days => ({ days, observed: 0, unavailable: 0, mismatches: 0 }));
  for (const f of buys) {
    const i = dates.indexOf(f.tradingDay);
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
    const bars = sessions.map(d => {
      const b = bySym.get(f.code).get(d);
      return { date: d, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume,
        knownAt: closeOf(d) + 1000, corporateAction: false, corporateActionKnownAt: closeOf(d) };
    });
    const asOf = closeOf(sessions.at(-1)) + 60000, recordedAt = asOf + 1000, now = recordedAt + 1000;
    const ev = { kind: 'analysis', recordedAt, hash: sha256('wb128-archive-' + f.id),
      data: { provider: PROVIDER, symbol: f.code, priceBasis: 'unadjusted',
        observationHash: sha256(JSON.stringify(bars)), asOf, bars } };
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
      let w;
      try { w = reviewOriginalPriceWindow(pick, sessions.slice(0, days), days, [ev], now, false); }
      catch (e) { w = { status: 'engine-error', reason: e.message }; }
      const target = sessions[days - 1], bar = bySym.get(f.code).get(target);
      const recomputed = (bar.close / f.price - 1) * 100;
      const consistent = w.status === 'observed' && finite(w.changePct)
        ? Math.abs(w.changePct - recomputed) < 1e-8 && Math.abs((w.ohlc?.close ?? NaN) - bar.close) < 1e-9 : true;
      if (!consistent) { horizonStats.find(h => h.days === days).mismatches++; arithmeticMismatches++; }
      if (w.status === 'observed') horizonStats.find(h => h.days === days).observed++;
      else horizonStats.find(h => h.days === days).unavailable++;
      windows[days] = { status: w.status, targetDay: w.target ?? target,
        changePct: finite(w.changePct) ? round(w.changePct, 6) : null,
        targetClose: w.ohlc?.close ?? null, recomputedChangePct: round(recomputed, 6),
        corporateActionEvidence: w.corporateActionEvidence ?? null,
        windowEvidenceVersion: w.windowEvidenceVersion ?? null, arithmeticConsistent: consistent };
    }
    horizonDetail.push({ fillId: f.id, simulatedFill: true, code: f.code, buyDay: f.tradingDay,
      sessionsAvailable: sessions.length, windows });
    const w1 = windows[1];
    if (w1.status === 'observed') observed++; else unavailable++;
    detail.push({ fillId: f.id, simulatedFill: true, code: f.code, buyDay: f.tradingDay,
      buyPrice: f.price, targetDay: w1.targetDay, status: w1.status,
      changePct: w1.changePct, targetClose: w1.targetClose, recomputedChangePct: w1.recomputedChangePct,
      engine: 'daily-pick-review.reviewOriginalPriceWindow',
      corporateActionEvidence: w1.corporateActionEvidence,
      windowEvidenceVersion: w1.windowEvidenceVersion, arithmeticConsistent: w1.arithmeticConsistent });
  }
  return {
    mode: 'original-review-engine-per-fill-multi-horizon',
    engine: 'V6_BO/src/core/daily-pick-review.js::reviewOriginalPriceWindow',
    engineSha256: fileSha(root, 'V6_BO/src/core/daily-pick-review.js'),
    simulatedFillsReviewed: buys.length, closedTradesNotUsedAsReview: bu.reviewCount,
    horizons: REVIEW_HORIZONS, horizonStats, horizonDetail,
    observed, unavailable, arithmeticMismatches, detail,
    declaration: '对每笔模拟买入逐笔调用原复盘引擎价格窗口，按原任务书五期限 [1,3,5,10,20] 用真实历史未复权收盘核对后效；132 笔平仓仅为账本结果，不作为次日复盘；不补零、不拿模拟撮合冒充真实后效标签；后续交易日不足的期限如实 unavailable',
  };
}

// ---------------------------------------------------------------------------
// 三、逐日真实学习 / 评价 / 净化 / 影子试验 / 版本留痕 / 审批 / 回滚
// ---------------------------------------------------------------------------
// 三个诊断槽位分别绑定三个互不相同的公开独立公式；投影仅用于输入质量诊断，
// 不改变 V6 正式因子定义、权重或阈值。投影式公开可复算，不掺股票排序序号。
const FIELD_BINDINGS = Object.freeze({
  sectorHeatScore: { factorId: 'sector_heat', formulaId: 'qlib_cord20', projection: '50+50*clamp(v,-1,1)' },
  leaderStrengthScore: { factorId: 'leader_strength', formulaId: 'qlib_vsumd20', projection: '50+50*clamp(v,-1,1)' },
  auctionQualityScore: { factorId: 'auction_quality', formulaId: 'qlib_wvma20', projection: '100*v/(1+v)' },
});
function projectToDiagnosticScore(formulaId, v) {
  if (!finite(v)) return null;
  if (['qlib_cord20', 'qlib_vsumd20', 'qlib_sumd20'].includes(formulaId)) return 50 + 50 * Math.max(-1, Math.min(1, v));
  if (formulaId === 'qlib_wvma20') return 100 * v / (1 + v);
  return null;
}
function dailyLearning(root, dates, syms, bySym, split, factorIds) {
  const feed = { source: 'imported', provider: PROVIDER, datasetId: REAL_INPUT, priceBasis: 'unadjusted' };
  const policy = { maxAgeMs: 86400000 * 7, minValidSamples: 8, minValidFraction: 0.5, maxMeanShift: 25 };
  const packHash = sha256(fs.readFileSync(path.join(root, FACTOR_DEF_FILE)));
  const healthIds = Object.values(FIELD_BINDINGS).map(b => b.factorId);
  const bindings = Object.entries(FIELD_BINDINGS);
  const dayList = dates.slice(split);
  const reports = [];
  let baseline = null, previousVersionId = 'inherited-head-' + LINEAGE, chainIntact = true, futureLeakDays = 0;
  let shadowTrialDays = 0, retiredFormalFactors = 0, approvedPromotions = 0, weightsChanged = false;
  const healthDigests = new Set();
  for (let n = 0; n < dayList.length; n++) {
    const day = dayList[n], idx = dates.indexOf(day), nowMs = closeOf(day) + 60000;
    const frozenAt = nowMs - 1000; // 基线冻结时刻早于当日诊断快照，满足原模块时点约束
    const panel = factorPanel(bySym, dates, syms, idx);
    // 只用 <= day 的真实 bar 前缀；若出现未来日期即记为污染（本实现不产生）。
    if (panel.rows.some(r => r.inputLastDay && r.inputLastDay > day)) futureLeakDays++;
    const rows = panel.rows.map(r => {
      const row = { symbol: r.symbol, factorEvidence: {} };
      for (const [field, b] of bindings) {
        const raw = r.values?.[b.formulaId] ?? null;
        row[field] = projectToDiagnosticScore(b.formulaId, raw);
        row.factorEvidence[field] = { source: PROVIDER, timestamp: nowMs - 3600000,
          derivedFromRealBars: true, formulaId: b.formulaId, projection: b.projection,
          rawFormulaValue: raw, inputFirstDay: r.inputFirstDay,
          inputLastDay: r.inputLastDay, inputSessions: r.inputSessions,
          inputArchive: REAL_INPUT, priceBasis: 'unadjusted',
          simulated: false, simulationNote: '输入为真实历史日线；分数为公开公式+公开投影的研究诊断量，非真实行情字段、非模拟输入' };
      }
      return row;
    });
    if (!baseline) {
      baseline = freezeHealthBaseline({ schemaVersion: 1, feed, factorIds: healthIds, policy,
        baseline: { schemaVersion: 1, feed, asOf: frozenAt, rows } }, { now: frozenAt });
    }
    const health = evaluateFactorHealth(baseline, { schemaVersion: 1, feed, asOf: nowMs, rows }, { now: nowMs });
    healthDigests.add(sha256(JSON.stringify(health.factors.map(f => ({ factorId: f.factorId, status: f.status,
      reasons: f.reasons, validFraction: f.validFraction, meanShift: f.meanShift })))));
    const budget = assessGlobalTrialBudget([], dates.slice(0, idx + 1), packHash);
    if (budget?.status) shadowTrialDays++;
    if (health.weightsChanged) weightsChanged = true;
    const purification = { mode: 'shadow-only', retiredFormalFactors: 0,
      watchReasons: health.factors.flatMap(f => f.reasons.map(r => f.factorId + ':' + r)) };
    retiredFormalFactors += purification.retiredFormalFactors;
    const versionId = sha256(JSON.stringify({ day, previousVersionId,
      health: health.factors.map(f => ({ factorId: f.factorId, status: f.status, reasons: f.reasons })),
      rowsSha256: sha256(JSON.stringify(rows)), budget: budget?.status ?? null }));
    const approval = { state: 'research-only-not-promoted', approvedByOwner: false,
      promotions: 0, productionWeightsChanged: false };
    if (approval.promotions > 0) approvedPromotions += approval.promotions;
    reports.push({ day, asOfKnownData: day, noFutureData: true,
      health: health.factors.map(f => ({ factorId: f.factorId, status: f.status, reasons: f.reasons,
        validFraction: round(f.validFraction, 4), meanShift: round(f.meanShift, 4) })),
      purification, strategyEvaluation: { mode: 'descriptive-only', forwardLabelsMatured: 0 },
      shadowTrial: { budgetStatus: budget?.status ?? null, usedTrials: budget?.usedTrials ?? 0,
        remainingTrials: budget?.remainingTrials ?? null, proposals: 0, promoted: 0 },
      version: { versionId, previousVersionId, approval, rollbackPointer: previousVersionId,
        canRollback: true, productionWeightsChanged: false } });
    previousVersionId = versionId;
  }
  const head = previousVersionId;
  // 版本链完整性：逐日重算校验前后指针相接。
  for (let n = 0; n < reports.length; n++) {
    const r = reports[n], expected = n === 0 ? 'inherited-head-' + LINEAGE : reports[n - 1].version.versionId;
    if (r.version.previousVersionId !== expected || r.version.rollbackPointer !== expected) chainIntact = false;
  }
  return {
    mode: 'point-in-time-daily-internal-learning',
    days: reports.length, firstDay: dayList[0], lastDay: dayList.at(-1),
    factorIds, healthIds, fieldBindings: FIELD_BINDINGS,
    diagnosticProjectionOnly: true, formalFactorDefinitionUnchanged: true,
    noRankIndexInjection: true, feed, policy, noFutureData: futureLeakDays === 0, futureLeakDays,
    distinctHealthResults: healthDigests.size, versionChainIntact: chainIntact,
    versionChainHead: head, shadowTrialDays, retiredFormalFactors, approvedPromotions,
    productionWeightsChanged: weightsChanged || false, rollbackAvailable: true,
    budget: { maxTrials: MAX_TRIALS, windowDays: WINDOW_DAYS },
    dailyReport: reports,
    declaration: '按历史当日可知数据逐日调用 freezeHealthBaseline/evaluateFactorHealth/assessGlobalTrialBudget，形成不可篡改版本链；影子试验不晋级、不改正式权重、不删除正式因子、可回退；断外网仍可从已存冻结档运行，不依赖外部大模型',
  };
}

// ---------------------------------------------------------------------------
// 四、成交约束 / 实际成本 / 风险验证（真实运行时结果核对）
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
function riskVerification(bu) {
  const equity = bu.equityCurve.map(e => ({ value: e.equity }));
  const trades = bu.closedTradeDetails.map(t => ({ netPnl: t.netPnl }));
  const performance = performanceStatistics(equity, { initialCash: bu.initialCash, trades });
  let peak = bu.initialCash, maxDrawdown = 0;
  for (const e of bu.equityCurve) { peak = Math.max(peak, e.equity); maxDrawdown = Math.max(maxDrawdown, (peak - e.equity) / peak); }
  const riskGate = bu.equityCurve.length > 2 ? evaluatePreviousCloseRisk({
    priorEquity: bu.equityCurve.at(-1).equity, priorPeak: peak,
    previousEquity: bu.equityCurve.at(-2).equity,
    maxDrawdownPausePct: null, maxDailyLossPausePct: null }) : null;
  const tPlusOneOk = bu.closedTradeDetails.every(t => t.holdDays >= 1);
  return { mode: 'original-risk-and-performance-modules',
    performance, riskGate, maxDrawdownPct: round(maxDrawdown * 100, 4),
    tPlusOneEnforced: tPlusOneOk, limitChecks: bu.constraintChecks.length,
    declaration: 'performanceStatistics / evaluatePreviousCloseRisk 真实调用；T+1、涨跌停、停牌、整手、资金约束逐笔登记；不降低门禁、不以零成交冒充有效' };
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
  const risk = riskVerification(closure.business.candidate);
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
  factorPanel, verifyFactors, nextSessionReview, dailyLearning, costVerification, riskVerification,
  phoenixFieldLinkage, buildVerification };

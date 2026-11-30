'use strict';
const {matchesDeclaredSecurity}=require('./repair-evidence-identity');
// The original planner still owns prices, stops and targets. This contract
// carries a research thesis to it and withdraws that thesis when it no longer
// holds. A research draft cannot promote a new strategy into formal picks.
const R = require('./repair-pattern-research');
const digest = require('../core/research-workspace-store').digest;
const {reviewRecommendationEvidence} = require('../core/recommendation-evidence-review');
const validClock = value => Number.isSafeInteger(value) && value > 0;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const clone = value => JSON.parse(JSON.stringify(value));
const stateLabels = {observing: '回撤整理观察', repair_candidate: '修复候选',
  repair_confirmed: '修复确认', weakening: '转弱或疑似派发风险', insufficient_evidence: '证据不足'};

function indexRepairSignals(signals = []) {
  const byCode = new Map(), conflicts = new Set();
  for (const signal of signals) {
    try { R.validateRepairSignal(signal); } catch { continue; }
    if (conflicts.has(signal.code)) continue;
    const previous = byCode.get(signal.code);
    if (previous && digest(previous) !== digest(signal)) {
      byCode.delete(signal.code); conflicts.add(signal.code);
    } else byCode.set(signal.code, signal);
  }
  return {byCode, conflicts};
}

function assessRepairPlan(signal, {now, price, priceBasis = 'unadjusted', rowsPriceBasis = null,
  quote = null, riskTriggered = false} = {}) {
  const blocked = (status, reason) => ({status, reason, canReview: false, canParticipate: false,
    researchOnly: true, canTrade: false, strategyEffectVerified: false});
  try { R.validateRepairSignal(signal); } catch { return blocked('invalid-evidence', '修复信号合同缺失或不完整'); }
  if (!validClock(now) || signal.evaluatedAt > now || signal.availableAt > now) return blocked('unavailable', '修复判断在当前时点尚不可得');
  if (riskTriggered || signal.independentRisks.length) return blocked('independent-risk', '原持仓/重大事实风险独立优先；修复假设不能解除风险');
  if (signal.validUntil === null || now >= signal.validUntil || signal.lifecycle === 'expired') return blocked('expired', '原信号已到期，计划等待新证据复核');
  if (signal.lifecycle === 'invalidated' || signal.state === 'weakening') return blocked('withdrawn', '原结构或证据已失效，撤回修复依据');
  if (signal.state !== 'repair_confirmed' || signal.eligibleForPlanReview !== true) return blocked('waiting-confirmation', '尚未同时满足预设修复确认和数据条件');
  if (signal.priceBasis !== priceBasis || signal.levels.priceBasis !== priceBasis || priceBasis !== 'unadjusted' ||
      quote?.priceBasis != null && quote.priceBasis !== priceBasis) {
    return blocked('price-basis-unverified', '结构价与当前未复权报价尚未完成口径核对，不据此生成参与价位');
  }
  const {confirmation, invalidation} = signal.levels;
  if (!finite(price) || price <= 0 || !finite(confirmation) || !finite(invalidation) || invalidation <= 0 || confirmation <= invalidation) {
    return blocked('price-unavailable', '当前价格或参考结构价位缺失');
  }
  if (price <= invalidation) return blocked('structure-invalidated', '当前价格已跌破原冻结失效位');
  if (price < confirmation) return blocked('waiting-price-check', '当前价格尚未站回冻结确认位');
  if (price > confirmation * (1 + R.repairRuleManifest.thresholds.maximumChaseOverStructurePct / 100)) {
    return blocked('missed-zone', '现价已离开预设结构观察范围，等待新的合理区间');
  }
  if (rowsPriceBasis !== priceBasis) return blocked('plan-history-basis-unverified', '原计划使用的历史K线与结构价、现价口径未核对');
  if (!matchesDeclaredSecurity(quote, signal.code) || quote.code !== signal.code || quote.price !== price || !validClock(quote.quoteAt) ||
      !validClock(quote.receivedAt) || quote.receivedAt < quote.quoteAt || quote.receivedAt > now || quote.quoteAt < signal.dataAt) {
    return blocked('reference-quote-unavailable', '缺少同一原始价格行的证券、来源和时点，不能把旧结构价当当前参考价');
  }
  const quoteDate = new Date(quote.quoteAt + 28800000).toISOString().slice(0, 10);
  if (quote.tradeDate != null && String(quote.tradeDate).replaceAll('-', '') !== quoteDate.replaceAll('-', '')) {
    return blocked('reference-quote-conflict', '原始报价日期与报价时点冲突');
  }
  const evidence = {...quote, researchEvidence: {tradeDate: quoteDate,
    source: quote.quoteSource, receivedAt: quote.receivedAt}};
  const dated = reviewRecommendationEvidence(evidence, {purpose: 'dated-observation', now});
  if (!dated.canObserve) return blocked('reference-quote-unavailable', '原报价未通过已有带日期观察用途审核');
  const live = reviewRecommendationEvidence(quote, {purpose: 'intraday-recommendation', now});
  return {status: 'research-draft', reason: '形态条件可交原计划模块核查；策略效果与前向观察尚未验收',
    referenceQuote: {price, quoteAt: quote.quoteAt, receivedAt: quote.receivedAt, source: quote.quoteSource,
      status: live.canRecommend ? 'fresh-original-quote' : 'dated-original-quote', requiresLiveRecheck: true},
    canReview: true, canParticipate: false, researchOnly: true, canTrade: false, strategyEffectVerified: false};
}

function joinRepairCandidates(original = [], signals = [], {now, stocks = []} = {}) {
  const {byCode, conflicts} = indexRepairSignals(signals);
  const output = original.map(row => ({...row})), present = new Set(output.map(row => row.code));
  for (const row of output) {
    if (conflicts.has(row.code)) row.repairSignalConflict = true;
    const signal = byCode.get(row.code);
    if (signal) row.repairSignal = clone(signal);
  }
  const quoteMap = new Map(), duplicateQuotes = new Set();
  for (const stock of stocks) {
    if (!stock || !/^\d{6}$/.test(stock.code || '') || duplicateQuotes.has(stock.code)) continue;
    if (quoteMap.has(stock.code)) { quoteMap.delete(stock.code); duplicateQuotes.add(stock.code); }
    else quoteMap.set(stock.code, stock);
  }
  for (const signal of byCode.values()) {
    if (present.has(signal.code) || signal.state !== 'repair_confirmed' || signal.lifecycle !== 'active' ||
        signal.eligibleForPlanReview !== true || !validClock(now) || signal.validUntil <= now || signal.evaluatedAt > now) continue;
    const stock = quoteMap.get(signal.code);
    // Preserve the original universe restrictions before the original planner
    // applies its own quality and score gates. No missing cap becomes zero.
    if (!stock || /ST|退/.test(stock.name || '') || stock.suspended || !finite(stock.floatCap) || stock.floatCap < 4e9 ||
        !finite(stock.amount) || stock.amount < 1e8 || !finite(stock.price) || stock.price <= 0) continue;
    const quoteStock = stripFormalPlanFields(stock);
    output.push({...quoteStock, code: signal.code, name: stock.name || signal.name, from: '修复研究',
      repairResearchOnly: true, repairSignal: clone(signal), fourteenRaw: {...quoteStock}});
    present.add(signal.code);
  }
  return output;
}

// The formal participation planner may return a nested integrity-checked plan
// (or reuse a frozen plan) after integration with the lifecycle workstream.
// Research observation must never inherit that separate authorization.
function stripFormalPlanFields(row) {
  const display = {...row};
  for (const key of ['participationPlan', 'candidateKey', 'planId', 'planVersion',
    'termsHash', 'schema', 'signal', 'researchSignal', 'researchContext', 'signalId', 'signalVersion']) delete display[key];
  return display;
}

function researchPlannerInput(input, signal, hasSeparateHistory, now, historyReview) {
  const scoped = {...input, stock: stripFormalPlanFields(input.stock),
    ...(hasSeparateHistory ? {rows: input.repairRows, rowsPriceBasis: input.repairRowsPriceBasis} : {}),
    now, expiresAt: signal.validUntil};
  scoped.quote = scoped.stock;
  for (const key of ['frozenParticipationPlan', 'previousPlan', 'revisionReason',
    'confirmations', 'researchContext']) delete scoped[key];
  // Deliberately do not fabricate a formal signalVersion, holding horizon,
  // structured confirmation or approved evidence. The original research
  // thesis remains available separately; missing plan inputs stay missing.
  scoped.signal = {code: signal.code, name: signal.name, signalId: signal.signalId,
    strategyId: 'fayo-repair-pattern-research', strategyName: '形态修复研究',
    strategyVersion: signal.strategyVersion, dataAt: signal.dataAt,
    expiresAt: signal.validUntil, stage: 'repair-observation',
    invalidation: clone(signal.invalidationConditions)};
  // Both paths use exactly the rechecked rows. An inherited history or
  // legacy cache receipt cannot substitute a different price basis or clock.
  scoped.history = {rows: scoped.rows, source: signal.source,
    priceBasis: scoped.rowsPriceBasis, availableAt: historyReview.availableAt};
  delete scoped.klineMetadata;
  return scoped;
}

function projectResearchDraft(plan) {
  const display = stripFormalPlanFields(plan);
  const nested = plan.participationPlan;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    // Keep only audit references; this is not a complete frozen-plan object
    // and cannot be reused by the formal candidate adapter.
    display.repairPlannerReference = {
      sourcePlanId: typeof nested.planId === 'string' ? nested.planId : null,
      sourcePlanVersion: Number.isSafeInteger(nested.planVersion) ? nested.planVersion : null,
      sourceTermsHash: typeof nested.termsHash === 'string' ? nested.termsHash : null,
      referenceOnly: true};
    display.grade = '修复研究 · 仅观察';
  }
  return {...display, researchOnly: true, repairResearchOnly: true,
    canParticipate: false, canTrade: false, canNotify: false};
}

function buildRepairResearchPlans({universe = [], signals = [], now, buildPlan} = {}) {
  if (!validClock(now) || typeof buildPlan !== 'function') throw TypeError('修复参与计划输入无效');
  const {byCode, conflicts} = indexRepairSignals(signals);
  const blocked = [], ready = [], gates = new Map();
  const seen = new Set(), candidateCodes = new Set(), duplicateCodes = new Set();
  for (const input of universe) {
    const code = input?.stock?.code;
    if (candidateCodes.has(code)) duplicateCodes.add(code);
    else candidateCodes.add(code);
  }
  for (const input of universe) {
    const code = input?.stock?.code;
    if (seen.has(code)) continue;
    seen.add(code);
    const signal = byCode.get(code);
    if (!signal && !conflicts.has(code)) continue;
    // A single original quote/history pair is required. Input order must not
    // determine whether conflicting same-stock plan evidence gets reviewed.
    if (duplicateCodes.has(code)) {
      blocked.push({code, signalId: signal?.signalId || null, status: 'reference-quote-conflict',
        reason: '同股原计划输入重复，无法唯一核验报价及历史证据', canReview: false,
        canParticipate: false, canTrade: false, researchOnly: true});
      continue;
    }
    const hasSeparateHistory = Array.isArray(input.repairRows);
    if (hasSeparateHistory && (input.repairRowsSource !== signal?.source ||
        input.repairRowsDataFingerprint !== signal?.dataFingerprint)) {
      blocked.push({code, signalId: signal?.signalId || null, status: 'research-history-mismatch',
        reason: '计划研究历史与原冻结信号来源或数据内容不一致，等待同版本复核',
        canReview: false, canParticipate: false});
      continue;
    }
    const gate = conflicts.has(code) ? {status: 'evidence-conflict', reason: '同股修复证据版本冲突', canReview: false} :
      assessRepairPlan(signal, {now, price: input.stock.price, priceBasis: input.priceBasis || input.stock.priceBasis || 'unadjusted',
        rowsPriceBasis: hasSeparateHistory ? input.repairRowsPriceBasis : input.rowsPriceBasis, quote: input.stock});
    if (!gate.canReview) { blocked.push({code, signalId: signal?.signalId || null, ...gate}); continue; }
    // Original plan candidates retain their original qfq rows. Only this
    // separate, unreleased research draft uses the matching unadjusted archive.
    const historyReview = R.verifyRepairHistory(signal, hasSeparateHistory ? input.repairRows : input.rows, {asOf: now});
    if (!historyReview.ok) {
      blocked.push({code, signalId: signal.signalId, status: 'research-history-mismatch',
        reason: '实际计划K线未通过原冻结内容与当前可得时点核验',
        historyVerificationReason: historyReview.reason, canReview: false, canParticipate: false});
      continue;
    }
    ready.push(researchPlannerInput(input, signal, hasSeparateHistory, now, historyReview));
    gates.set(code, gate);
  }
  const original = buildPlan(ready, {maxPicks: 6, minScore: 55});
  const chosen = new Set((original?.picked || []).map(row => row.code));
  for (const input of ready) if (!chosen.has(input.stock.code)) blocked.push({code: input.stock.code,
    signalId: byCode.get(input.stock.code).signalId, status: 'original-plan-gate', reason: '原参与计划评分、流动性或风险条件未通过',
    canReview: false, canParticipate: false});
  const drafts = (original?.picked || []).map(plan => {
    const signal = byCode.get(plan.code);
    return {...projectResearchDraft(plan), repairSignalId: signal.signalId, repairStrategyVersion: signal.strategyVersion,
      repairDependency: true, repairSignal: clone(signal), repairGate: gates.get(plan.code),
      repairSupports: clone(signal.supports), repairCounterEvidence: clone(signal.counterEvidence),
      validUntil: signal.validUntil, status: 'research-draft', canParticipate: false, canTrade: false,
      researchOnly: true, note: '价位由原nextplan生成；未通过策略发布和当前报价/风险门禁，不是成交或下单授权'};
  });
  return {schemaVersion: 1, asOf: now, strategyVersion: R.VERSION, drafts, blocked,
    researchOnly: true, canTrade: false, promotionStatus: 'awaiting-independent-and-forward-evidence'};
}

function reconcileRepairPlans(research, signals = [], {now} = {}) {
  if (!research || !Array.isArray(research.drafts)) return research;
  const {byCode, conflicts} = indexRepairSignals(signals);
  const updates = [];
  const drafts = research.drafts.map(originalPlan => {
    const plan = projectResearchDraft(originalPlan);
    const signal = byCode.get(plan.code), expired = !validClock(now) || !validClock(plan.validUntil) || now >= plan.validUntil;
    let reason = null;
    if (conflicts.has(plan.code)) reason = '同股修复依据存在冲突';
    else if (expired) reason = '原修复依据已到期';
    else if (!signal) reason = '原修复依据当前无法核实';
    else if (!validClock(signal.validUntil) || now >= signal.validUntil) reason = '原修复依据已到期';
    else if (plan.validUntil !== signal.validUntil) reason = '缓存草案有效期与原修复依据不一致';
    else if (!validClock(signal.dataAt) || !validClock(signal.availableAt) ||
        signal.dataAt > signal.availableAt || signal.availableAt > now || signal.evaluatedAt > now)
      reason = '原修复依据在当前时点尚不可用';
    else if (signal.signalId !== plan.repairSignalId || signal.lifecycle !== 'active' || signal.independentRisks.length ||
        signal.eligibleForPlanReview !== true || signal.state !== 'repair_confirmed') reason = '原修复依据已替代、失效或出现优先风险';
    if (!reason || plan.status === 'invalidated') return plan;
    updates.push({code: plan.code, oldSignalId: plan.repairSignalId, signalId: signal?.signalId || null,
      status: 'invalidated', at: now, reason});
    // Keep all original entry/stop/target values and the original thesis. A
    // failed plan is retained for review instead of being rewritten as a win.
    return {...plan, status: 'invalidated', invalidatedAt: now, invalidationReason: reason,
      replacementSignalId: signal?.signalId || null, canParticipate: false, canTrade: false};
  });
  return {...research, checkedAt: now, drafts, updates: [...(research.updates || []), ...updates]};
}

// One correction classifier shared by research text, subscription and the
// original queue scheduler. A downgrade from confirmation is a correction
// even though its persisted kind remains "candidate".
function isRepairCorrection(event) {
  return !!event && (event.kind === 'candidate' && event.fromState === 'repair_confirmed' ||
    ['expired', 'withdrawn', 'weakened', 'plan_review_blocked'].includes(event.kind));
}

function repairChangeMessage(event) {
  const signal = event?.signal;
  try { R.validateRepairSignal(signal); } catch { return null; }
  if (!['candidate', 'confirmed', 'weakened', 'withdrawn', 'expired', 'plan_review_blocked'].includes(event.kind)) return null;
  if (['candidate', 'confirmed'].includes(event.kind) && event.fromState === event.toState) return null;
  // A geometric confirmation can regress to a candidate without a complete
  // structural breakdown. That is a correction of the old confirmation,
  // not a new bullish notice. Keep the stored event kind/ID unchanged.
  const confirmationRegressed = event.kind === 'candidate' && event.fromState === 'repair_confirmed';
  const correction = isRepairCorrection(event);
  const blockedConfirmation = event.kind === 'confirmed' && signal.eligibleForPlanReview !== true;
  const label = confirmationRegressed ? '原修复确认撤回 · 继续观察' :
    blockedConfirmation ? '修复确认 · 计划暂停' :
    event.kind === 'expired' ? '信号到期' : event.kind === 'withdrawn' ? '原判断撤回' :
    event.kind === 'plan_review_blocked' ? '计划依据暂停' : stateLabels[signal.state];
  const evidenceText = list => list.slice(0, 3).map(item => item.description).join('；') || '暂无充分证据';
  const level = value => finite(value) ? value.toFixed(3) : '未知';
  const planImpact = correction
    ? '原研究依据已暂停，依赖它的参与草案需要重核；已有持仓风险继续独立生效'
    : blockedConfirmation ? '形态条件成立，但计划审核条件未通过，继续暂停；已有持仓风险独立有效'
    : event.kind === 'confirmed' ? '可交原参与计划检查，尚未放行参与' : '仍在提前观察，不构成已确认参与计划';
  return {code: signal.code, signalId: signal.signalId, supersedesSignalId: event.previousSignalId,
    kind: event.kind, at: event.at, state: signal.state,
    correction, planReviewEligible: signal.eligibleForPlanReview === true,
    text: `═══ 洗盘趋势 · ${label} ═══\n${signal.name}(${signal.code})\n数据日期 ${signal.signalDate || '未知'} · 来源 ${signal.source || '未知'}\n支持：${evidenceText(signal.supports)}\n反面：${evidenceText(signal.counterEvidence)}\n参考结构：支撑 ${level(signal.levels.support)} / 确认 ${level(signal.levels.confirmation)} / 失效 ${level(signal.levels.invalidation)}（${signal.priceBasis || '价基未知'}，需核对现价口径）\n计划影响：${planImpact}\n待确认：${signal.confirmationConditions.join('；')}\n失效：${signal.invalidationConditions.join('；')}\n${signal.independentRisks.length ? '原风险已触发，风险处置优先，修复假设不解除止损。\n' : ''}修复确认仅表示预设形态成立；效果尚未验证，当前价格及不追高条件由参与计划另检。`,
    researchOnly: true, canTrade: false};
}

module.exports = {indexRepairSignals, assessRepairPlan, joinRepairCandidates, buildRepairResearchPlans,
  reconcileRepairPlans, isRepairCorrection, repairChangeMessage};

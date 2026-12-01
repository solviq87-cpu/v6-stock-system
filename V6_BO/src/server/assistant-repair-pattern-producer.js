'use strict';
// A producer for the existing private sender. This module has no transport,
// credentials, subscription defaults, timers or position writes.
const {repairChangeMessage} = require('../strategy/repair-pattern-plan');
const {validateRepairSignal} = require('../strategy/repair-pattern-research');
const {noticeAuthorityVersion} = require('../research/shortline-notice-scheduler');
const {digest} = require('../core/research-workspace-store');
const NOTIFICATION_STATUS = 'assistant-policy-integration-pending';
const POLICY_INTEGRATION_STATUS = NOTIFICATION_STATUS;

function readRepairSubscriptionScope({configuration, signal, holdings = [], watchlist = [], correction: eventCorrection = false} = {}) {
  if (!configuration || configuration.configured !== true) return {ok: false, reason: 'repair-subscription-not-configured'};
  let preferences;
  try { preferences = require('../core/investment-assistant-preferences'); }
  catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return {ok: false, reason: 'original-assistant-integration-pending'};
    throw error;
  }
  try {
    const chosen = preferences.readAssistantPreferences(configuration.preferences);
    if (chosen.schedule.monitor !== true) return {ok: false, reason: 'ordinary-monitor-disabled'};
    const personal = ['holdings-only', 'watchlist-only'].includes(chosen.mode);
    const researchMode = chosen.mode === 'ai-research';
    const correction = eventCorrection === true || signal.lifecycle !== 'active' || signal.state === 'weakening' ||
      signal.independentRisks.length > 0 || signal.planReviewBlockers?.length > 0;
    const match = preferences.assistantSubscription(chosen, {center: personal ? 'stock' : 'research',
      // The original ai-research subscription accepts research/summary. A
      // lifecycle correction belongs to that same subscribed research stream.
      kind: researchMode ? 'research' : correction ? 'correction' : 'research', codes: [signal.code], holdings, watchlist,
      contentCategories: personal ? ['stock'] : researchMode ? ['research'] : ['stock', 'research'],
      authorization: {authorized: true, allowHoldings: true, allowWatchlist: true}});
    return match.matches === true ? {ok: true} : {ok: false, reason: match.reason};
  } catch { return {ok: false, reason: 'saved-repair-subscription-unavailable'}; }
}

function readRepairSubscription(input) {
  // This only narrows scope. The separately owned assistant policy also owns
  // priority, user quota, quiet hours, rule evidence and approved timing.
  return {...readRepairSubscriptionScope(input), scopeOnly: true, canNotify: false,
    policyStatus: POLICY_INTEGRATION_STATUS};
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function buildRepairAssistantHandoff(event) {
  const originalMessage = repairChangeMessage(event);
  if (!originalMessage) return null;
  const signal = JSON.parse(JSON.stringify(event.signal));
  const time = value => Number.isSafeInteger(value) && value > 0;
  const hasSource = typeof signal.source === 'string' && signal.source && !/unknown|未知/i.test(signal.source) &&
    time(signal.dataAt) && time(signal.availableAt) && signal.dataAt <= signal.availableAt && signal.availableAt <= event.at;
  const sourceRefs = hasSource ? [{kind: 'research', source: signal.source, sourceAt: signal.dataAt,
    receivedAt: signal.availableAt, tradeDate: signal.signalDate}] : [];
  const correction = originalMessage.correction === true;
  return freeze({schemaVersion: 1, status: POLICY_INTEGRATION_STATUS, text: originalMessage.text,
    event: {schemaVersion: 1, eventId: digest(['fayo-repair-assistant-event-v1', event.eventId]),
      originalEventId: event.eventId, producerId: 'fayo-repair-pattern-research',
      center: 'research', kind: correction ? 'correction' : 'research', codes: [signal.code],
      contentCategories: ['stock', 'research'], judgedAt: event.at, sourceRefs,
      originalSignalId: signal.signalId, originalSignalValidUntil: signal.validUntil,
      originalChangeKind: event.kind, planReviewEligible: originalMessage.planReviewEligible,
      supersedesSignalId: event.previousSignalId ?? null,
      signal, researchOnly: true, canTrade: false},
    sourceReferencesStatus: hasSource ? 'original-times-retained' : 'insufficient-original-source-references',
    unresolved: ['unified-ad-hoc-review-and-dispatch-entry', 'original-user-and-account-delivery-scope',
      'approved-rule-and-evidence-binding', 'approved-notification-timing-policy',
      'current-priority-quota-quiet-hours-review'],
    notificationExpiresAt: null, approvedRuleIds: null, approvedPriority: null,
    canNotify: false, canTrade: false, requiresUnifiedReview: true});
}

function createRepairPatternNotice({event, readSignal, readSubscription, isAuthorized, clock = Date.now} = {}) {
  const message = repairChangeMessage(event);
  if (!message) return null;
  const signal = JSON.parse(JSON.stringify(event.signal)), createdAt = clock();
  // Reuse the original revocation epoch. A rapid return to primary must not
  // resurrect work queued before that authority was revoked.
  const originalAuthority = noticeAuthorityVersion();
  const authorized = () => isAuthorized() === true && noticeAuthorityVersion() === originalAuthority;
  let lastClock = createdAt;
  const beforeReview = () => {
    try {
      const now = clock();
      if (!Number.isSafeInteger(now) || now < createdAt || now < lastClock || now < event.at) return {ok: false, why: '修复观察时钟无效'};
      lastClock = now;
      if (!authorized()) return {ok: false, why: '原私密发送授权或主实例角色已变化'};
      const selected = readSubscription(signal, {correction: message.correction === true});
      if (!selected || selected.ok !== true) return {ok: false, why: selected?.reason || '修复观察订阅未通过'};
      const current = readSignal(signal.code, now);
      if (!current || current.signalId !== signal.signalId || current.state !== signal.state || current.lifecycle !== signal.lifecycle ||
          current.evaluatedAt !== signal.evaluatedAt || current.availableAt !== signal.availableAt ||
          current.eligibleForPlanReview !== signal.eligibleForPlanReview ||
          current.evidenceFingerprint !== signal.evidenceFingerprint) {
        return {ok: false, why: '修复观察已被替代或撤回，旧提醒不能随同ID恢复'};
      }
      validateRepairSignal(current);
      if (!message.correction && ['candidate', 'confirmed'].includes(event.kind) && (current.validUntil === null || now >= current.validUntil || current.independentRisks.length)) {
        return {ok: false, why: '修复观察已过期或原风险优先'};
      }
      if (!authorized()) return {ok: false, why: '原私密发送授权已变化'};
      if (readSubscription(signal, {correction: message.correction === true})?.ok !== true) return {ok: false, why: '修复观察订阅已变化'};
      return authorized() ? {ok: true} : {ok: false, why: '原私密发送授权已撤销'};
    } catch { return {ok: false, why: '修复观察证据或订阅当前无法核验'}; }
  };
  const beforeSend = () => {
    const current = beforeReview();
    if (!current.ok) return current;
    // The available assistant runtime exposes scheduled-report tick/preview,
    // not an ad-hoc research-event admission API. Scope matching or a module's
    // presence must never substitute for the missing unified policy review.
    return {ok: false, reason: POLICY_INTEGRATION_STATUS, why: POLICY_INTEGRATION_STATUS};
  };
  return {text: message.text, eventId: event.eventId, signalId: signal.signalId,
    policyStatus: POLICY_INTEGRATION_STATUS, assistantHandoff: buildRepairAssistantHandoff(event),
    beforeReview, beforeSend, options: {private: true, repairPatternEvent: {eventId: event.eventId,
      signalId: signal.signalId, previousSignalId: event.previousSignalId, state: signal.state,
      strategyVersion: signal.strategyVersion, researchOnly: true},
    signalRefs: [{code: signal.code, type: 'repair-pattern-' + event.kind, ts: event.at, signalId: signal.evidenceFingerprint}], beforeSend}};
}

module.exports = {NOTIFICATION_STATUS, POLICY_INTEGRATION_STATUS, readRepairSubscription, buildRepairAssistantHandoff, createRepairPatternNotice};

'use strict';
// A producer for the existing private sender. This module has no transport,
// credentials, subscription defaults, timers or position writes.
const {repairChangeMessage} = require('../strategy/repair-pattern-plan');

function readRepairSubscription({configuration, signal, holdings = [], watchlist = []} = {}) {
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
    const correction = signal.lifecycle !== 'active' || signal.state === 'weakening';
    const match = preferences.assistantSubscription(chosen, {center: personal ? 'stock' : 'research',
      kind: correction ? 'correction' : 'research', codes: [signal.code], holdings, watchlist,
      contentCategories: personal ? ['stock'] : researchMode ? ['research'] : ['stock', 'research'],
      authorization: {authorized: true, allowHoldings: true, allowWatchlist: true}});
    return match.matches === true ? {ok: true} : {ok: false, reason: match.reason};
  } catch { return {ok: false, reason: 'saved-repair-subscription-unavailable'}; }
}

function createRepairPatternNotice({event, readSignal, readSubscription, isAuthorized, clock = Date.now} = {}) {
  const message = repairChangeMessage(event);
  if (!message) return null;
  const signal = JSON.parse(JSON.stringify(event.signal)), createdAt = clock();
  let lastClock = createdAt;
  const beforeSend = () => {
    try {
      const now = clock();
      if (!Number.isSafeInteger(now) || now < createdAt || now < lastClock || now < event.at) return {ok: false, why: '修复观察时钟无效'};
      lastClock = now;
      if (isAuthorized() !== true) return {ok: false, why: '原私密发送授权或主实例角色已变化'};
      const selected = readSubscription(signal);
      if (!selected || selected.ok !== true) return {ok: false, why: selected?.reason || '修复观察订阅未通过'};
      const current = readSignal(signal.code, now);
      if (!current || current.signalId !== signal.signalId || current.state !== signal.state || current.lifecycle !== signal.lifecycle) {
        return {ok: false, why: '修复观察已被替代或撤回'};
      }
      if (['candidate', 'confirmed'].includes(event.kind) && (current.validUntil === null || now >= current.validUntil || current.independentRisks.length)) {
        return {ok: false, why: '修复观察已过期或原风险优先'};
      }
      if (isAuthorized() !== true) return {ok: false, why: '原私密发送授权已变化'};
      return readSubscription(signal)?.ok === true ? {ok: true} : {ok: false, why: '修复观察订阅已变化'};
    } catch { return {ok: false, why: '修复观察证据或订阅当前无法核验'}; }
  };
  return {text: message.text, eventId: event.eventId, signalId: signal.signalId,
    beforeSend, options: {private: true, repairPatternEvent: {eventId: event.eventId,
      signalId: signal.signalId, previousSignalId: event.previousSignalId, state: signal.state,
      strategyVersion: signal.strategyVersion, researchOnly: true},
    signalRefs: [{code: signal.code, type: 'repair-pattern-' + event.kind, ts: event.at, signalId: signal.evidenceFingerprint}], beforeSend}};
}

module.exports = {readRepairSubscription, createRepairPatternNotice};

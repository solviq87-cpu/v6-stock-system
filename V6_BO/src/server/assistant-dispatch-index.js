'use strict';

// New recovery candidate, not a byte-for-byte restoration of the lost patch.
// This module validates metadata only. The existing pushgov writer owns all IO.
const crypto = require('node:crypto');
const { MAX_MARKET_INSTANT, aShareCalendarDate, isAShareCalendarDate } = require('../core/a-share-calendar');
const { ASSISTANT_REPORTS } = require('../core/investment-assistant-preferences');
const {
  normalizeAssistantDispatchPolicy,
  normalizeAssistantDispatchSourceRefs
} = require('./investment-assistant-runtime');

const RECORD_FIELDS = Object.freeze(['schemaVersion', 'eventId', 'messageId', 'reportKey', 'day',
  'createdAt', 'at', 'expiresAt', 'sourceRefs', 'policy', 'gatewayAccepted', 'receiverConfirmed',
  'sequence', 'status', 'reason']);
const IDENTITY_FIELDS = Object.freeze(['schemaVersion', 'eventId', 'messageId', 'reportKey', 'day',
  'createdAt', 'expiresAt', 'sourceRefs', 'policy']);
const OUTCOMES = Object.freeze({
  queued: { accepted: null, reasons: ['queued'] },
  sending: { accepted: null, reasons: ['dispatch-persisted'] },
  'gateway-accepted': { accepted: true, reasons: ['gateway-accepted'] },
  failed: { accepted: false, reasons: ['gateway-rejected'] },
  unknown: { accepted: null, reasons: ['restart-unconfirmed', 'transport-unknown', 'dispatch-clock-unverified'] },
  expired: { accepted: false, reasons: ['dispatch-expired-before-send'] },
  revoked: { accepted: false, reasons: ['dispatch-recheck-blocked'] }
});
const NEXT = Object.freeze({
  queued: ['sending', 'unknown', 'expired', 'revoked'],
  sending: ['gateway-accepted', 'failed', 'unknown', 'expired', 'revoked']
});
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const stamp = value => Number.isSafeInteger(value) && value > 0 && value <= MAX_MARKET_INSTANT;
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
function fields(value, allowed) {
  if (!plain(value) || Reflect.ownKeys(value).length !== allowed.length) return false;
  return allowed.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && Object.hasOwn(descriptor, 'value') && descriptor.enumerable;
  });
}
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function sequenceMatches(row) {
  if (row.status === 'queued') return row.sequence === 1;
  if (row.status === 'sending') return row.sequence === 2;
  if (row.status === 'failed' || row.status === 'gateway-accepted') return row.sequence === 3;
  return row.sequence === 2 || row.sequence === 3;
}

function normalizeRecord(raw) {
  try {
    if (!fields(raw, RECORD_FIELDS) || raw.schemaVersion !== 1 || !digest(raw.eventId) || !digest(raw.messageId) ||
      !ASSISTANT_REPORTS.includes(raw.reportKey) || !isAShareCalendarDate(raw.day) ||
      !stamp(raw.createdAt) || !stamp(raw.at) || !stamp(raw.expiresAt) ||
      raw.createdAt > raw.at || raw.createdAt >= raw.expiresAt || aShareCalendarDate(raw.createdAt) !== raw.day ||
      !Number.isSafeInteger(raw.sequence) || raw.sequence < 1 || raw.receiverConfirmed !== false) return null;
    const expected = crypto.createHash('sha256').update('investment-assistant:' + raw.day + ':' + raw.reportKey).digest('hex');
    if (raw.eventId !== expected || !Object.hasOwn(OUTCOMES, raw.status)) return null;
    const outcome = OUTCOMES[raw.status];
    if (raw.gatewayAccepted !== outcome.accepted || !outcome.reasons.includes(raw.reason) ||
      !sequenceMatches(raw) ||
      ['queued','sending'].includes(raw.status) && raw.at >= raw.expiresAt ||
      raw.status === 'expired' && raw.at < raw.expiresAt) return null;
    const policy = normalizeAssistantDispatchPolicy(raw.policy, raw.eventId, raw.createdAt);
    const sourceRefs = normalizeAssistantDispatchSourceRefs(raw.sourceRefs, raw.createdAt);
    // Reject hidden extensions and uncanonical raw identifiers instead of
    // dropping them while claiming that the persisted evidence was identical.
    if (!policy || !same(policy, raw.policy) || !sourceRefs || !same(sourceRefs, raw.sourceRefs) ||
      policy.expiresAt < raw.expiresAt || policy.sourceMessageId && policy.sourceMessageId !== raw.messageId) return null;
    return freeze({ schemaVersion: 1, eventId: raw.eventId, messageId: raw.messageId, reportKey: raw.reportKey,
      day: raw.day, createdAt: raw.createdAt, at: raw.at, expiresAt: raw.expiresAt, sourceRefs, policy,
      gatewayAccepted: raw.gatewayAccepted, receiverConfirmed: false, sequence: raw.sequence,
      status: raw.status, reason: raw.reason });
  } catch { return null; }
}

function normalizeIndex(raw) {
  try {
    if (!fields(raw, ['version', 'day', 'entries']) || raw.version !== 1 || !isAShareCalendarDate(raw.day) ||
      !plain(raw.entries) || Reflect.ownKeys(raw.entries).length > ASSISTANT_REPORTS.length) return null;
    const entries = {};
    for (const key of Reflect.ownKeys(raw.entries)) {
      if (!digest(key)) return null;
      const descriptor = Object.getOwnPropertyDescriptor(raw.entries, key);
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) return null;
      const record = normalizeRecord(descriptor.value);
      if (!record || key !== record.eventId || record.day !== raw.day) return null;
      entries[key] = record;
    }
    return freeze({ version: 1, day: raw.day, entries });
  } catch { return null; }
}

function nextRecord(previous, candidate) {
  const next = normalizeRecord(candidate);
  if (!next) return false;
  if (previous === undefined || previous === null) return next.sequence === 1 && next.status === 'queued';
  const prior = normalizeRecord(previous);
  if (!prior || next.sequence !== prior.sequence + 1 || next.at < prior.at ||
    !NEXT[prior.status]?.includes(next.status)) return false;
  return IDENTITY_FIELDS.every(key => same(prior[key], next[key]));
}

function projectRuleDeliveryHistory(raw) {
  const unavailable = reason => freeze({ ok: false, reason });
  try {
    if (!Array.isArray(raw) || raw.length > 10000)
      return unavailable('ASSISTANT_DELIVERY_HISTORY_UNAVAILABLE');
    const rows = [], groups = new Map();
    for (const item of raw) {
      const record = normalizeRecord(item);
      if (!record) {
        const impossible = fields(item, RECORD_FIELDS) && Object.hasOwn(OUTCOMES, item.status) &&
          Number.isSafeInteger(item.sequence) && item.sequence > 0 && !sequenceMatches(item);
        return unavailable(impossible ? 'ASSISTANT_DELIVERY_HISTORY_CONFLICT' : 'ASSISTANT_DELIVERY_HISTORY_INVALID');
      }
      const scope = record.policy.deliveryScope;
      if (!scope) return unavailable('ASSISTANT_DELIVERY_SCOPE_MISSING');
      // Retain the complete successfully read scope. A caller must not discard
      // missing/foreign owners or filter out its own queued reservation. The
      // separately owned rules decide which valid records belong to this user.
      const identity = [scope.userId, scope.accountId, record.eventId, scope.eventVersion];
      const key = JSON.stringify(identity);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    for (const group of groups.values()) {
      group.sort((a, b) => a.sequence - b.sequence);
      let record = group[0];
      for (const candidate of group.slice(1)) {
        // Identical reads of one durable sequence are idempotent. Different
        // content at the same sequence, a skipped transition, or an attempted
        // rewrite of a terminal outcome cannot provide trusted history.
        if (candidate.sequence === record.sequence) {
          if (!same(record, candidate)) return unavailable('ASSISTANT_DELIVERY_HISTORY_CONFLICT');
        } else {
          if (!nextRecord(record, candidate)) return unavailable('ASSISTANT_DELIVERY_HISTORY_CONFLICT');
          record = candidate;
        }
      }
      // A standalone latest entry is the original index's normal snapshot.
      // When a complete/partial history is supplied, only the last verified
      // state is projected; an earlier queued row must not override a later
      // confirmed rejection. Current queued/unknown reservations still remain.
      const scope = record.policy.deliveryScope;
      const status = record.status === 'gateway-accepted' ? 'accepted'
        : ['sending', 'unknown'].includes(record.status) ? 'unknown'
        : record.status === 'queued' ? 'queued' : 'rejected';
      rows.push({ messageId: record.messageId, eventId: record.eventId, eventVersion: scope.eventVersion,
        userId: scope.userId, ...(scope.accountId === null ? {} : { accountId: scope.accountId }),
        change: scope.change, status });
    }
    return freeze({ ok: true, rows });
  } catch { return unavailable('ASSISTANT_DELIVERY_HISTORY_INVALID'); }
}

function readRuleDeliveryHistory(readLog, query) {
  try {
    if (typeof readLog !== 'function') return freeze({ ok: false, reason: 'ASSISTANT_DELIVERY_HISTORY_UNAVAILABLE' });
    const rows = readLog(query);
    if (rows && typeof rows.then === 'function') {
      Promise.resolve(rows).catch(() => {});
      return freeze({ ok: false, reason: 'ASSISTANT_DELIVERY_HISTORY_UNAVAILABLE' });
    }
    return projectRuleDeliveryHistory(rows);
  } catch { return freeze({ ok: false, reason: 'ASSISTANT_DELIVERY_HISTORY_UNAVAILABLE' }); }
}

module.exports = { normalizeRecord, normalizeIndex, nextRecord, projectRuleDeliveryHistory, readRuleDeliveryHistory };

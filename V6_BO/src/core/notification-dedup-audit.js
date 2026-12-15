'use strict';

// A date/code/kind key is only a comparison scenario. Real risk alerts
// reserve on the retained lifecycle event, independently of that scenario.
const {dateKey} = require('./pushed-outcome-review');
const {digest} = require('./research-workspace-store');
const KINDS = new Set(['ordinary', 'enhanced', 'risk', 'correction']);
const LIFECYCLE = new Set(['first-seen', 'escalated', 'resolved', 'reopened']);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const clock = x => Number.isSafeInteger(x) && x > 0 && x < 8e15;

function dedupKeyOf(event) {
  if (!record(event)) return null;
  const {date, code, kind} = event;
  if (typeof date !== 'string' || dateKey(date) !== date) return null;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  if (!KINDS.has(kind)) return null;
  const episode = event.episode === undefined ? 1 : event.episode;
  if (!Number.isSafeInteger(episode) || episode < 1) return null;
  return date + ':' + code + ':' + kind + ':' + episode;
}

function validKey(key) {
  if (typeof key !== 'string') return false;
  if (hash(key)) return true;
  const [date, code, kind, episode] = key.split(':');
  return dedupKeyOf({date, code, kind, episode: Number(episode)}) === key;
}

function auditNotificationDedup({events, reservedKeys, now} = {}) {
  if (!Array.isArray(events)) throw TypeError('notification dedup audit events must be an array');
  if (reservedKeys !== undefined && !Array.isArray(reservedKeys)) {
    throw TypeError('notification dedup audit reservedKeys must be an array');
  }
  if (now !== undefined && !clock(now)) throw TypeError('notification dedup audit clock invalid');
  const reserved = new Set(), repeated = new Set();
  const keys = {supplied: reservedKeys?.length ?? null, invalid: 0, duplicate: 0};
  for (const key of reservedKeys || []) {
    if (!validKey(key)) { keys.invalid++; continue; }
    if (reserved.has(key)) { keys.duplicate++; repeated.add(key); }
    reserved.add(key);
  }
  const seen = new Set(reserved), byEvent = new Map(), rows = [];
  let invalid = 0;
  for (const [index, event] of events.entries()) {
    if (record(event) && LIFECYCLE.has(event.kind)) {
      // Read group.events or group.notificationReview.rows from the original
      // lifecycle view. Only the original private queue reservation binds.
      const id = Object.hasOwn(event, 'eventId') ? event.eventId : event.id;
      const at = Object.hasOwn(event, 'eventRecordedAt') ? event.eventRecordedAt : event.at;
      if (!hash(id) || !clock(at) || now !== undefined && at > now ||
          Object.hasOwn(event, 'id') && event.id !== id ||
          Object.hasOwn(event, 'at') && event.at !== at) { invalid++; continue; }
      const key = digest([id, 'private-original-queue']);
      const hasDelivery = Object.hasOwn(event, 'deliveryId') || Object.hasOwn(event, 'reservedAt');
      if (event.reservedAt != null && (!clock(event.reservedAt) || event.reservedAt < at ||
          now !== undefined && event.reservedAt > now)) { invalid++; continue; }
      const bound = event.deliveryId === key && event.reservedAt != null;
      const supplied = reservedKeys === undefined ? bound : reserved.has(key);
      const previous = byEvent.get(id);
      if (previous) previous.verdict = 'unknown';
      const observed = !previous && supplied && !repeated.has(key) && (!hasDelivery || bound);
      const row = {index, kind: event.kind, verdict: observed ? 'reservation-observed' : 'unknown'};
      byEvent.set(id, row);
      rows.push(row);
      continue;
    }
    const key = dedupKeyOf(event);
    if (!key) { invalid++; continue; }
    const ordinary = dedupKeyOf({...event, kind: 'ordinary'});
    const hypotheticalVerdict = seen.has(key) ? 'duplicate'
      : event.kind !== 'ordinary' && reserved.has(ordinary) ? 'independent-eligible' : 'eligible';
    rows.push({index, key, kind: event.kind, verdict: 'unknown', hypotheticalVerdict});
    seen.add(key);
  }
  const observed = rows.filter(row => row.verdict === 'reservation-observed').length;
  return {
    schemaVersion: 1,
    kind: 'notification-dedup-audit',
    diagnosticOnly: true,
    canTrade: false,
    canNotify: false,
    cooldownCoverage: 'unknown',
    summary: {inputEvents: events.length, events: rows.length, invalid, reservedKeys: keys,
      reservationObserved: observed, unknown: rows.length - observed},
    rows,
  };
}

module.exports = {auditNotificationDedup, dedupKeyOf};

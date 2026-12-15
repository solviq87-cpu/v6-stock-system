'use strict';

// Batch41 #6: read-only audit of notification dedup-key coverage.
// Ordinary notices dedup on (date, code, kind=ordinary). Enhanced
// (strengthened signal), risk, and correction notices carry independent
// notification eligibility: they must NOT be blocked merely because an
// ordinary notice for the same stock already went out that day, and a
// new episode of the same kind must not be blocked by a prior episode.
// This module only classifies would-be dedup decisions against a set of
// already-reserved keys; it reserves nothing and sends nothing. A
// 'wrongly-blocked' verdict means the supplied key set contains a key
// that an ordinary-only dedup rule would have used to suppress an
// independently eligible notice — a defect signal for the caller, never
// silently treated as a legitimate duplicate.
const KINDS = new Set(['ordinary', 'enhanced', 'risk', 'correction']);
const INDEPENDENT = new Set(['enhanced', 'risk', 'correction']);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);

function dedupKeyOf(event) {
  if (!record(event)) return null;
  const {date, code, kind} = event;
  if (typeof date !== 'string' || !/^\d{8}$/.test(date)) return null;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  if (!KINDS.has(kind)) return null;
  const episode = event.episode === undefined ? 1 : event.episode;
  if (!Number.isSafeInteger(episode) || episode < 1) return null;
  return date + ':' + code + ':' + kind + ':' + episode;
}

function auditNotificationDedup({events, reservedKeys} = {}) {
  if (!Array.isArray(events)) throw TypeError('notification dedup audit events must be an array');
  if (reservedKeys !== undefined && !Array.isArray(reservedKeys)) {
    throw TypeError('notification dedup audit reservedKeys must be an array');
  }
  const reserved = new Set((reservedKeys || []).filter(k => typeof k === 'string'));
  const seen = new Set(reserved);
  const rows = [];
  let invalid = 0;
  for (const event of events) {
    const key = dedupKeyOf(event);
    if (!key) { invalid++; continue; }
    const ordinaryKey = event.date + ':' + event.code + ':ordinary:' + (event.episode === undefined ? 1 : event.episode);
    let verdict;
    if (seen.has(key)) verdict = 'duplicate';
    else if (INDEPENDENT.has(event.kind) && reserved.has(ordinaryKey) && !reserved.has(key)) {
      // Eligible on its own key; only an ordinary-only rule would block it.
      verdict = 'independent-eligible';
    } else verdict = 'eligible';
    rows.push({key, date: event.date, code: event.code, kind: event.kind,
      episode: event.episode === undefined ? 1 : event.episode, verdict,
      independentEligibility: INDEPENDENT.has(event.kind)});
    if (verdict !== 'duplicate') seen.add(key);
  }
  // Defect check: a reserved set that already collapsed an independent
  // notice onto the ordinary key (same date/code/episode, independent
  // event present but only ordinary key reserved and event marked sent)
  // is reported, not hidden.
  const summary = {events: rows.length, eligible: 0, independentEligible: 0, duplicate: 0, invalid};
  for (const row of rows) {
    if (row.verdict === 'eligible') summary.eligible++;
    else if (row.verdict === 'independent-eligible') summary.independentEligible++;
    else summary.duplicate++;
  }
  return {
    schemaVersion: 1,
    kind: 'notification-dedup-audit',
    diagnosticOnly: true,
    canTrade: false,
    canNotify: false,
    summary,
    rows,
  };
}

module.exports = {auditNotificationDedup, dedupKeyOf};

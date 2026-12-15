'use strict';

// Batch41 #5: identity-level, read-only reconciliation across the four
// notification evidence sources — Feishu gateway receipts (push log),
// the page opportunity pool, the pushed-outcome review samples, and the
// notification archive. Batch40 delivered per-record delivery-state
// projection (notification-delivery-view); this module joins the four
// sources on ONE identity (tradeDate:code, the review sample id format)
// and reports, per identity, which sources agree and which are missing
// or contradictory. It never sends, retries, repairs, or asserts device
// receipt: gateway acceptance is not receiver confirmation.
const {dateKey, collectAcceptedGroups, validateStoredReview} = require('./pushed-outcome-review');
const {recordHash} = require('../server/pushlog-original-archive');
const {projectPushLogDelivery} = require('./notification-delivery-view');

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const codeOk = x => typeof x === 'string' && /^\d{6}$/.test(x);
const dayOf = ts => new Date(ts + 28800000).toISOString().slice(0, 10).replace(/-/g, '');

const validClock = n => Number.isSafeInteger(n) && n > 0 && n < 8e15;
const dateFields = ['date', 'tradeDate', 'ds', 'day'];
const wrongDay = (row, ds) => dateFields.some(k => Object.hasOwn(row, k) && dateKey(row[k]) !== ds);
const revoked = row => ['withdrawn', 'retracted', 'revoked', 'invalidated', 'superseded', 'sourceConflict']
  .some(k => [true, 1, 'true', '1', '是'].includes(row[k]) || row[k + 'At'] != null);
const badClock = (row, now) => ['ts', 'recordedAt', 'receivedAt', 'knownAt', 'availableAt'].some(k =>
  Object.hasOwn(row, k) && (!validClock(row[k]) || now !== undefined && row[k] > now));

// Mirror pushed-outcome-review: top-level codes win over nested extra.codes;
// a present-but-empty top-level field must not resurrect stale nested codes.
function codesOf(row) {
  const extra = Object.hasOwn(row, 'codes') ? row : row.extra;
  if (record(extra) && Array.isArray(extra.codes)) return extra.codes.filter(codeOk);
  const match = /['"]codes['"]\s*:\s*\[([^\]]*)\]/.exec(typeof extra === 'string' ? extra : '');
  return match ? match[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(codeOk) : [];
}

function identitiesFromPushRows(rows, ds, invalid, now) {
  const byCode = new Map();
  for (const row of rows) {
    if (!record(row) || !validClock(row.ts)) { invalid.count++; continue; }
    if (dayOf(row.ts) !== ds) continue;
    const codes = [...new Set(codesOf(row))];
    if (!codes.length) { invalid.count++; continue; }
    let hash;
    try { hash = recordHash(row); } catch { invalid.count++; continue; }
    const delivery = projectPushLogDelivery(row);
    const bad = badClock(row, now) || wrongDay(row, ds) || revoked(row) || record(row.extra) && revoked(row.extra);
    if (bad) invalid.count++;
    // The outcome producer admits only original, pre-close stock acceptances.
    // A log label alone (including a security-code receipt) is insufficient.
    let accepted;
    if (!bad && delivery.gatewayAccepted === true && now !== undefined) {
      try { accepted = collectAcceptedGroups({date: ds, now, pushlog: [row]}).groups; }
      catch { /* no admissible pre-close acceptance for this record */ }
    }
    for (const code of codes) {
      const entry = byCode.get(code) || {records: 0, states: new Set(), originals: [], titles: new Set(), firstAt: row.ts, firstAcceptedAt: null};
      entry.records++;
      entry.originals.push(hash);
      if (bad) entry.invalid = true;
      const group = accepted?.get(code);
      if (group) {
        entry.firstAcceptedAt = Math.min(entry.firstAcceptedAt ?? group.firstAcceptedAt, group.firstAcceptedAt);
        for (const title of group.titles) entry.titles.add(title);
      }
      entry.states.add(delivery.deliveryStatus);
      entry.firstAt = Math.min(entry.firstAt, row.ts);
      byCode.set(code, entry);
    }
  }
  return byCode;
}

function reconcileNotificationIdentities({date, receipts, opportunityPool, reviewSamples, archive, now} = {}) {
  const ds = dateKey(date);
  if (!ds) throw TypeError('notification reconciliation date invalid');
  if (now !== undefined && !validClock(now)) {
    throw TypeError('notification reconciliation now must be a positive millisecond instant');
  }
  for (const [name, value] of [['receipts', receipts], ['opportunityPool', opportunityPool],
    ['reviewSamples', reviewSamples], ['archive', archive]]) {
    if (value !== undefined && !Array.isArray(value)) throw TypeError('notification reconciliation ' + name + ' must be an array');
  }
  const invalid = {receipts: {count: 0}, archive: {count: 0}, opportunityPool: 0, reviewSamples: 0};
  const receiptBy = identitiesFromPushRows(receipts || [], ds, invalid.receipts, now);
  const archiveBy = identitiesFromPushRows(archive || [], ds, invalid.archive, now);
  const poolBy = new Map();
  for (const row of opportunityPool || []) {
    if (!record(row) || !codeOk(row.code)) { invalid.opportunityPool++; continue; }
    const pool = poolBy.get(row.code) || {records: 0, dated: true};
    pool.records++;
    if (badClock(row, now) || wrongDay(row, ds) || revoked(row) || Object.hasOwn(row, 'ts') && dayOf(row.ts) !== ds) {
      invalid.opportunityPool++; pool.invalid = true;
    }
    if (!dateFields.some(k => Object.hasOwn(row, k)) && !validClock(row.ts)) pool.dated = false;
    poolBy.set(row.code, pool);
  }
  const reviewBy = new Map();
  for (const row of reviewSamples || []) {
    if (!record(row) || !codeOk(row.code) || (row.id !== ds + ':' + row.code && dateKey(row.ds) !== ds)) {
      invalid.reviewSamples++; continue;
    }
    const review = reviewBy.get(row.code) || {records: 0, firstAcceptedAt: row.firstAcceptedAt, titles: row.titles};
    review.records++;
    try {
      if (row.id !== ds + ':' + row.code || row.ds !== ds || wrongDay(row, ds) || badClock(row, now) ||
          revoked(row) || review.records > 1) throw Error('review conflict');
      if (now !== undefined) validateStoredReview({schemaVersion: 2, mode: 'pushed-close-outcome-review',
        trainEligible: false, canTrade: false, samples: [row]}, now);
    } catch { invalid.reviewSamples++; review.invalid = true; }
    reviewBy.set(row.code, review);
  }
  const codes = [...new Set([...receiptBy.keys(), ...archiveBy.keys(), ...poolBy.keys(), ...reviewBy.keys()])].sort();
  const rows = codes.map(code => {
    const receipt = receiptBy.get(code) || null;
    const archived = archiveBy.get(code) || null;
    const inPool = poolBy.has(code);
    const inReview = reviewBy.has(code);
    const receiptStates = receipt ? [...receipt.states].sort() : [];
    const archiveStates = archived ? [...archived.states].sort() : [];
    const issues = [];
    if (receipt?.invalid || archived?.invalid) issues.push('invalid-original');
    if (poolBy.get(code)?.invalid) issues.push('invalid-pool-evidence');
    if (reviewBy.get(code)?.invalid) issues.push('invalid-review-evidence');
    const review = reviewBy.get(code);
    if (review && !review.invalid && receipt && now !== undefined &&
        (!receipt.firstAcceptedAt || review.firstAcceptedAt !== receipt.firstAcceptedAt ||
         review.titles.length !== receipt.titles.size || review.titles.some(title => !receipt.titles.has(title))))
      issues.push('review-acceptance-mismatch');
    // The archive retains individual originals and their occurrences. A
    // state set loses changed originals and unequal duplicate counts.
    if (receipt && archived && receipt.originals.sort().join() !== archived.originals.sort().join())
      issues.push('receipt-archive-original-mismatch');
    if (inReview && !receipt && receipts !== undefined) issues.push('review-without-receipt');
    if (receipt && receiptStates.includes('gateway-accepted') && !archived && archive !== undefined) issues.push('accepted-not-archived');
    if (archived && !receipt && receipts !== undefined) issues.push('archive-without-receipt');
    if (receipt && receiptStates.length > 1) issues.push('receipt-states-conflict');
    if (receipt && archived && receiptStates.join() !== archiveStates.join()) issues.push('receipt-archive-state-mismatch');
    if (receipt && !inPool && !inReview && opportunityPool !== undefined && reviewSamples !== undefined) issues.push('receipt-without-pool-or-review');
    if (inPool && !receipt && receipts !== undefined) issues.push('pool-without-receipt');
    const status = issues.length ? 'mismatch'
      : receipt && archived && poolBy.get(code)?.dated && inReview && now !== undefined ? 'matched' : 'partial';
    return {
      id: ds + ':' + code, code, status, issues,
      sources: {
        receipt: receipt ? {records: receipt.records, deliveryStates: receiptStates, firstAt: receipt.firstAt} : null,
        archive: archived ? {records: archived.records, deliveryStates: archiveStates, firstAt: archived.firstAt} : null,
        opportunityPool: inPool ? {records: poolBy.get(code).records} : null,
        review: inReview ? {records: reviewBy.get(code).records} : null,
      },
      receiverConfirmed: false,
    };
  });
  const summary = {identities: rows.length, matched: 0, partial: 0, mismatch: 0, issues: {}};
  for (const row of rows) {
    summary[row.status]++;
    for (const issue of row.issues) summary.issues[issue] = (summary.issues[issue] || 0) + 1;
  }
  return {
    schemaVersion: 1,
    kind: 'notification-identity-reconciliation',
    diagnosticOnly: true,
    canTrade: false,
    canNotify: false,
    receiverConfirmed: false,
    // A caller-supplied row array cannot certify a complete journal scan.
    archiveVerified: false,
    inputCounts: {receipts: receipts?.length ?? null, archive: archive?.length ?? null,
      opportunityPool: opportunityPool?.length ?? null, reviewSamples: reviewSamples?.length ?? null},
    date: ds,
    generatedAt: now === undefined ? null : now,
    invalid: {receipts: invalid.receipts.count, archive: invalid.archive.count,
      opportunityPool: invalid.opportunityPool, reviewSamples: invalid.reviewSamples},
    summary,
    rows,
  };
}

module.exports = {reconcileNotificationIdentities};

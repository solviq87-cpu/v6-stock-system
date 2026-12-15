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
const {projectPushLogDelivery} = require('./notification-delivery-view');

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const codeOk = x => typeof x === 'string' && /^\d{6}$/.test(x);
const dayOf = ts => new Date(ts + 28800000).toISOString().slice(0, 10).replace(/-/g, '');

function dateKey(value) {
  if (typeof value !== 'string' && !(Number.isSafeInteger(value) && value >= 10000000 && value <= 99999999)) return null;
  const raw = String(value);
  if (!/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(raw)) return null;
  const s = raw.replace(/-/g, '');
  const iso = s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
  const at = Date.parse(iso + 'T00:00:00Z');
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === iso ? s : null;
}

// Mirror pushed-outcome-review: top-level codes win over nested extra.codes;
// a present-but-empty top-level field must not resurrect stale nested codes.
function codesOf(row) {
  const extra = Object.hasOwn(row, 'codes') ? row : row.extra;
  if (record(extra) && Array.isArray(extra.codes)) return extra.codes.filter(codeOk);
  const match = /['"]codes['"]\s*:\s*\[([^\]]*)\]/.exec(typeof extra === 'string' ? extra : '');
  return match ? match[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(codeOk) : [];
}

function identitiesFromPushRows(rows, ds, invalid) {
  const byCode = new Map();
  for (const row of rows) {
    if (!record(row) || !Number.isSafeInteger(row.ts) || row.ts <= 0) { invalid.count++; continue; }
    if (dayOf(row.ts) !== ds) continue;
    const codes = [...new Set(codesOf(row))];
    if (!codes.length) { invalid.count++; continue; }
    const delivery = projectPushLogDelivery(row);
    for (const code of codes) {
      const entry = byCode.get(code) || {records: 0, states: new Set(), firstAt: row.ts};
      entry.records++;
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
  if (now !== undefined && (!Number.isSafeInteger(now) || now <= 0)) {
    throw TypeError('notification reconciliation now must be a positive millisecond instant');
  }
  for (const [name, value] of [['receipts', receipts], ['opportunityPool', opportunityPool],
    ['reviewSamples', reviewSamples], ['archive', archive]]) {
    if (value !== undefined && !Array.isArray(value)) throw TypeError('notification reconciliation ' + name + ' must be an array');
  }
  const invalid = {receipts: {count: 0}, archive: {count: 0}, opportunityPool: 0, reviewSamples: 0};
  const receiptBy = identitiesFromPushRows(receipts || [], ds, invalid.receipts);
  const archiveBy = identitiesFromPushRows(archive || [], ds, invalid.archive);
  const poolBy = new Map();
  for (const row of opportunityPool || []) {
    if (!record(row) || !codeOk(row.code)) { invalid.opportunityPool++; continue; }
    if (!poolBy.has(row.code)) poolBy.set(row.code, {records: 0});
    poolBy.get(row.code).records++;
  }
  const reviewBy = new Map();
  for (const row of reviewSamples || []) {
    if (!record(row) || !codeOk(row.code) || row.id !== ds + ':' + row.code || dateKey(row.ds) !== ds) {
      invalid.reviewSamples++; continue;
    }
    if (!reviewBy.has(row.code)) reviewBy.set(row.code, {records: 0});
    reviewBy.get(row.code).records++;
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
    if (inReview && !receipt) issues.push('review-without-receipt');
    if (receipt && receiptStates.includes('gateway-accepted') && !archived) issues.push('accepted-not-archived');
    if (archived && !receipt) issues.push('archive-without-receipt');
    if (receipt && receiptStates.length > 1) issues.push('receipt-states-conflict');
    if (receipt && archived && receiptStates.join() !== archiveStates.join()) issues.push('receipt-archive-state-mismatch');
    if (receipt && !inPool && !inReview) issues.push('receipt-without-pool-or-review');
    if (inPool && !receipt) issues.push('pool-without-receipt');
    const status = issues.length ? 'mismatch'
      : receipt && archived && inPool && inReview ? 'matched' : 'partial';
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
    date: ds,
    generatedAt: now === undefined ? null : now,
    invalid: {receipts: invalid.receipts.count, archive: invalid.archive.count,
      opportunityPool: invalid.opportunityPool, reviewSamples: invalid.reviewSamples},
    summary,
    rows,
  };
}

module.exports = {reconcileNotificationIdentities};

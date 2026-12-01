'use strict';

// Pure candidate metadata for the existing pushgov writer, never another store
// or sender. The original writer must commit history and the matching daily
// index together, under its sole-writer/CAS contract, then fsync and read back.
// A read never creates history. begin is an explicit capture cutover, not a
// migration certification or permission to replace an existing history domain.
//
// schemaVersion: 1
// scope: only the five original scheduled-report kinds, not all producers.
// revision: increases on a captured transition or coverage checkpoint.
// coverage: [fromAt, throughAt] is the observed capture interval; priorHistory
// is always unknown. A hash cannot prove an earlier complete snapshot rollback.
// legacyIndex: exact validated daily index at capture, including unscoped rows.
// records: every subsequent canonical transition, without retention trimming.
// indexDigest: binds the current daily index in the SAME pushgov document.
// digest: consistency checksum of all other fields, not source authentication.
//
// normalize returns this complete archive without requiring legacy scope.
// read.rows are RULE projections, not raw transitions. Unknown legacy scope
// blocks that projection; callers can inspect normalized legacyIndex/records as
// private metadata without claiming complete rule history. A pre-cutover pending
// reservation stays unknown even after a later local rejection.
const crypto = require('node:crypto');
const { MAX_MARKET_INSTANT, aShareCalendarDate, isAShareCalendarDate } = require('../core/a-share-calendar');
const { ASSISTANT_REPORTS } = require('../core/investment-assistant-preferences');
const { normalizeRecord, normalizeIndex, nextRecord, projectRuleDeliveryHistory } = require('./assistant-dispatch-index');

const SCOPE = 'assistant-scheduled-reports-v1';
const MAX_HISTORY_ROWS = 10000;
const MAX_HISTORY_BYTES = 16 * 1024 * 1024;
const HISTORY_FIELDS = ['schemaVersion', 'scope', 'revision', 'coverage', 'legacyIndex', 'records', 'indexDigest', 'digest'];
const stamp = value => Number.isSafeInteger(value) && value > 0 && value <= MAX_MARKET_INSTANT;
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
function fields(value, allowed) {
  if (!plain(value) || Reflect.ownKeys(value).length !== allowed.length) return false;
  return allowed.every(key => {
    const property = Object.getOwnPropertyDescriptor(value, key);
    return property && Object.hasOwn(property, 'value') && property.enumerable;
  });
}
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function failure(reason, coverage) {
  return freeze({ ok: false, reason, scope: SCOPE, wholeHistoryComplete: false,
    ...(coverage ? { coverage: { ...coverage } } : {}) });
}
function seal(payload) { return freeze({ ...payload, digest: hash(payload) }); }
function indexAfter(index, record) {
  if (record.day < index.day) return index; // A late receipt must not replace today's index.
  return { version: 1, day: record.day,
    entries: { ...(record.day === index.day ? index.entries : {}), [record.eventId]: record } };
}

function inspect(raw, suppliedIndex) {
  try {
    if (!fields(raw, HISTORY_FIELDS) || raw.schemaVersion !== 1 || raw.scope !== SCOPE ||
      !Number.isSafeInteger(raw.revision) || raw.revision < 1 ||
      !fields(raw.coverage, ['fromAt', 'throughAt', 'priorHistory']) ||
      !stamp(raw.coverage.fromAt) || !stamp(raw.coverage.throughAt) ||
      raw.coverage.fromAt > raw.coverage.throughAt || raw.coverage.priorHistory !== 'unknown' ||
      !Array.isArray(raw.records) || !digest(raw.indexDigest) || !digest(raw.digest) ||
      Buffer.byteLength(JSON.stringify(raw)) > MAX_HISTORY_BYTES) return null;
    const legacyIndex = normalizeIndex(raw.legacyIndex);
    if (!legacyIndex || !same(legacyIndex, raw.legacyIndex) ||
      legacyIndex.day > aShareCalendarDate(raw.coverage.fromAt)) return null;
    const legacy = Object.values(legacyIndex.entries);
    if (legacy.some(row => row.at > raw.coverage.fromAt) ||
      raw.records.length + legacy.length > MAX_HISTORY_ROWS || raw.revision <= raw.records.length) return null;
    const records = [], latest = new Map(legacy.map(row => [row.eventId, row]));
    let index = legacyIndex, priorAt = raw.coverage.fromAt;
    for (const value of raw.records) {
      const row = normalizeRecord(value), previous = row && latest.get(row.eventId);
      if (!row || !same(row, value) || row.at < priorAt || row.at > raw.coverage.throughAt ||
        !nextRecord(previous, row) || !previous && row.createdAt < raw.coverage.fromAt) return null;
      records.push(row); latest.set(row.eventId, row); index = indexAfter(index, row); priorAt = row.at;
    }
    if (hash(index) !== raw.indexDigest) return null;
    if (suppliedIndex !== undefined) {
      const current = normalizeIndex(suppliedIndex);
      if (!current || !same(current, suppliedIndex) || !same(current, index)) return null;
    }
    const payload = { schemaVersion: 1, scope: SCOPE, revision: raw.revision,
      coverage: { fromAt: raw.coverage.fromAt, throughAt: raw.coverage.throughAt, priorHistory: 'unknown' },
      legacyIndex, records, indexDigest: raw.indexDigest };
    if (hash(payload) !== raw.digest) return null;
    return { history: freeze({ ...payload, digest: raw.digest }), index: freeze(index), latest };
  } catch { return null; }
}

function normalizeAssistantDeliveryHistory(raw, { index } = {}) {
  return inspect(raw, index)?.history || null;
}

function beginAssistantDeliveryHistory({ index, at } = {}) {
  try {
    const current = normalizeIndex(index);
    if (!current || !same(current, index) || !stamp(at) || current.day > aShareCalendarDate(at) ||
      Object.values(current.entries).some(row => row.at > at)) return failure('ASSISTANT_CAPTURE_SOURCE_UNAVAILABLE');
    const history = seal({ schemaVersion: 1, scope: SCOPE, revision: 1,
      coverage: { fromAt: at, throughAt: at, priorHistory: 'unknown' },
      legacyIndex: current, records: [], indexDigest: hash(current) });
    return freeze({ ok: true, history, index: current, expected: { absent: true }, wholeHistoryComplete: false });
  } catch { return failure('ASSISTANT_CAPTURE_SOURCE_UNAVAILABLE'); }
}

function appendAssistantDeliveryHistory(raw, { previousIndex, nextIndex, record, at, expected } = {}) {
  const checked = inspect(raw, previousIndex);
  if (!checked) return failure('ASSISTANT_CAPTURE_HISTORY_INVALID');
  const { history } = checked;
  if (!fields(expected, ['revision', 'digest']) || expected.revision !== history.revision || expected.digest !== history.digest)
    return failure('ASSISTANT_CAPTURE_REVISION_CONFLICT', history.coverage);
  try {
    const next = normalizeIndex(nextIndex);
    if (!next || !same(next, nextIndex) || previousIndex === undefined ||
      !stamp(at) || at < history.coverage.throughAt || next.day > aShareCalendarDate(at))
      return failure('ASSISTANT_CAPTURE_CHECKPOINT_INVALID', history.coverage);
    let records = history.records;
    if (record === null) {
      if (!same(next, checked.index)) return failure('ASSISTANT_CAPTURE_INDEX_CONFLICT', history.coverage);
      if (at === history.coverage.throughAt)
        return freeze({ ok: true, history, index: next, expected: { ...expected }, idempotent: true, wholeHistoryComplete: false });
    } else {
      const row = normalizeRecord(record), previous = row && checked.latest.get(row.eventId);
      if (!row || !same(row, record) || row.at > at)
        return failure('ASSISTANT_CAPTURE_RECORD_INVALID', history.coverage);
      if (previous && same(previous, row) && same(next, checked.index))
        return freeze({ ok: true, history, index: next, expected: { ...expected }, idempotent: true, wholeHistoryComplete: false });
      if (!nextRecord(previous, row) || row.at < history.coverage.throughAt ||
        !previous && row.createdAt < history.coverage.fromAt)
        return failure('ASSISTANT_CAPTURE_TRANSITION_INVALID', history.coverage);
      if (!same(next, indexAfter(checked.index, row)))
        return failure('ASSISTANT_CAPTURE_INDEX_CONFLICT', history.coverage);
      if (history.records.length + Object.keys(history.legacyIndex.entries).length >= MAX_HISTORY_ROWS)
        return failure('ASSISTANT_CAPTURE_CAPACITY_EXCEEDED', history.coverage);
      records = [...records, row];
    }
    if (history.revision === Number.MAX_SAFE_INTEGER)
      return failure('ASSISTANT_CAPTURE_REVISION_EXHAUSTED', history.coverage);
    const value = seal({ schemaVersion: 1, scope: SCOPE, revision: history.revision + 1,
      coverage: { ...history.coverage, throughAt: at }, legacyIndex: history.legacyIndex,
      records, indexDigest: hash(next) });
    if (Buffer.byteLength(JSON.stringify(value)) > MAX_HISTORY_BYTES)
      return failure('ASSISTANT_CAPTURE_CAPACITY_EXCEEDED', history.coverage);
    return freeze({ ok: true, history: value, index: next, expected: { ...expected }, wholeHistoryComplete: false });
  } catch { return failure('ASSISTANT_CAPTURE_RECORD_INVALID', history.coverage); }
}

function readAssistantDeliveryHistory(raw, { index, fromAt, throughAt } = {}) {
  if (raw === undefined || raw === null) return failure('ASSISTANT_CAPTURE_HISTORY_UNAVAILABLE');
  const checked = inspect(raw, index);
  if (!checked || index === undefined) return failure('ASSISTANT_CAPTURE_HISTORY_INVALID');
  return readCheckedRange(checked, fromAt, throughAt);
}

function readCheckedRange(checked, fromAt, throughAt) {
  const { history } = checked, coverage = history.coverage;
  if (!stamp(fromAt) || !stamp(throughAt) || fromAt > throughAt)
    return failure('ASSISTANT_CAPTURE_RANGE_REQUIRED', coverage);
  if (fromAt < coverage.fromAt || throughAt > coverage.throughAt)
    return failure('ASSISTANT_CAPTURE_RANGE_UNPROVEN', coverage);
  // Validate the whole archive before selecting the historical cutoff. Retain
  // known older reservations as well; fromAt is a completeness request, never a
  // filter that erases an older duplicate or unknown outcome.
  const legacy = Object.values(history.legacyIndex.entries);
  const projected = projectRuleDeliveryHistory([...legacy, ...history.records.filter(row => row.at <= throughAt)]);
  if (!projected.ok) return failure(projected.reason, coverage);
  const legacyPending = new Set(legacy.filter(row => ['queued', 'sending'].includes(row.status)).map(row => row.eventId));
  const rows = projected.rows.map(row => legacyPending.has(row.eventId) && row.status !== 'accepted'
    ? { ...row, status: 'unknown' } : row);
  return freeze({ ok: true, rows, scope: SCOPE, coverage: { ...coverage }, requestedRange: { fromAt, throughAt },
    completeForRequestedRange: true, wholeHistoryComplete: false });
}

// Only the five original first-version, date-keyed scheduled report events.
// A setting change can move a report earlier in the same day: proving merely
// the current five-minute window is insufficient to rule out an earlier send.
function scheduledReportDayStart(report, eventId, now) {
  if (!plain(report) || !isAShareCalendarDate(report.day) || !ASSISTANT_REPORTS.includes(report.key) ||
      !stamp(now) || !stamp(report.dueAt) || !stamp(report.expiresAt) ||
      report.dueAt > now || now >= report.expiresAt || aShareCalendarDate(now) !== report.day) return null;
  const start = Date.parse(report.day + 'T00:00:00+08:00');
  const key = 'investment-assistant:' + report.day + ':' + report.key;
  if (!stamp(start) || report.dueAt < start || report.expiresAt > start + 86400000 ||
      report.dedupeKey !== key || eventId !== crypto.createHash('sha256').update(key).digest('hex')) return null;
  return start;
}

function prepareScheduledRuleHistoryCheckpoint(raw, { index, report, eventId, now } = {}) {
  try {
    const start = scheduledReportDayStart(report, eventId, now);
    if (start === null) return failure('ASSISTANT_SCHEDULED_HISTORY_SCOPE_INVALID');
    const checked = index === undefined ? null : inspect(raw, index);
    if (!checked) return failure('ASSISTANT_CAPTURE_HISTORY_INVALID');
    const { history } = checked;
    if (history.coverage.fromAt > start || history.coverage.throughAt > now)
      return failure('ASSISTANT_CAPTURE_RANGE_UNPROVEN', history.coverage);
    const expected = { revision: history.revision, digest: history.digest };
    if (history.coverage.throughAt >= start)
      return freeze({ ok: true, history, index: checked.index, expected, idempotent: true, wholeHistoryComplete: false });
    // A real scheduler tick may request a same-index checkpoint. Only the
    // original durable writer can acknowledge it. Reads never call this path.
    return appendAssistantDeliveryHistory(history, { previousIndex: checked.index,
      nextIndex: checked.index, record: null, at: now, expected });
  } catch { return failure('ASSISTANT_CAPTURE_HISTORY_INVALID'); }
}

function readScheduledReportRuleHistory(raw, { index, report, eventId, now } = {}) {
  try {
    const start = scheduledReportDayStart(report, eventId, now);
    if (start === null) return failure('ASSISTANT_SCHEDULED_HISTORY_SCOPE_INVALID');
    const checked = index === undefined ? null : inspect(raw, index);
    if (!checked) return failure('ASSISTANT_CAPTURE_HISTORY_INVALID');
    const { history } = checked;
    if (history.coverage.throughAt > now)
      return failure('ASSISTANT_CAPTURE_RANGE_UNPROVEN', history.coverage);
    // Use the actual captured cutoff, not the caller's clock, and validate the
    // entire current archive against its matching original durable index.
    const projected = readCheckedRange(checked, start, history.coverage.throughAt);
    if (!projected.ok) return projected;
    return freeze({ ...projected, eventId, reportDay: report.day, readAt: now });
  } catch { return failure('ASSISTANT_CAPTURE_HISTORY_INVALID'); }
}

module.exports = { SCOPE, MAX_HISTORY_ROWS, MAX_HISTORY_BYTES, normalizeAssistantDeliveryHistory,
  beginAssistantDeliveryHistory, appendAssistantDeliveryHistory, readAssistantDeliveryHistory,
  prepareScheduledRuleHistoryCheckpoint, readScheduledReportRuleHistory };

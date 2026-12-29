'use strict';
// Last pre-close presentation, separate from prices, accounts and execution state.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { quoteObservationView, quoteConstraints, retainableQuote } = require('./quote-observation-view');
const { sameSourceIndexDiffers, crossSourceIndexDiffers, boundedIndexObservation } = require('./session-index-feed');
const { isAShareCalendarDate } = require('./a-share-calendar');
const { marketFieldDay, beforeClose } = require('./market-display-snapshot');
const STATE_FIELDS = [
  'pool',
  'global',
  'external',
  'sectors',
  'sectorsDay',
  'sectorsAt',
  'auction',
  'ztPool',
  'ztDay',
  'ztDayProbed',
  'ztDayTag',
  'ztExcluded',
  'nameClans',
  'ztBySector',
  'ztTopics',
  'ztTopicSrc',
  'ztReasonHit',
  'ztPre',
  'ztPreBasis',
  'trendScan',
  'trendScanBasis',
  'steadyUp',
  'steadyUpBasis',
  'trendPool',
  'trendRej',
  'smallyang',
  'myrules',
  'nextplan',
  'signals',
  'mainline',
  'bigMoney',
  'abMove',
  'marketFastStockMoves',
  'extLink',
  'preselect',
  'pre',
  'buzhang',
  'idxDisc',
  'ztNameClanScans',
  'stocksAt',
  'mood',
];
const DASHBOARD_FIELDS = [
  'rows',
  'indices',
  'mood',
  'sectors',
  'counts',
  'strategies',
  'observedAt',
  'indexObservedAt',
  'factorCatalog',
];
const KINDS = new Set([
  'state',
  'mobile',
  'quant',
  'auction',
  'intraday',
  'wash',
  'preseal',
  'shortline',
]);
const forbidden =
  /token|password|secret|credential|webhook|cookie|holding|account|balance|cash/i;
const dayOf = (n) =>
  new Date(n + 28800000).toISOString().slice(0, 10).replaceAll('-', '');
// Candidate evidence stays frozen; a later dated index observation must not be
// replaced by the last browser request before close. Compare complete rows only.
const indexCodes = new Set(['1.000001', '0.399001', '0.399006', '1.000688']);
function eligibleIndexObservation(row, cutoff) {
  return row && indexCodes.has(row.code) && Number.isFinite(row.price) && row.price > 0 &&
    (row.pct == null || Number.isFinite(row.pct)) &&
    typeof row.quoteSource === 'string' && row.quoteSource.trim() &&
    !/simulat|fixture|synthetic|mock/i.test(row.quoteSource) &&
    Number.isSafeInteger(row.receivedAt) && Number.isSafeInteger(row.quoteAt) &&
    marketFieldDay('idxRt', {idxRt: {items: [row]}}, cutoff);
}
function latestIndexObservations(saved, current, now) {
  const latest = new Map(), denied = new Set();
  const identity = row => JSON.stringify([row.code, row.quoteSource.trim(), row.quoteAt]);
  for (const observations of [saved, current]) {
    if (!Array.isArray(observations)) continue;
    for (const row of observations) {
      // Keep an explicit veto before filtering ineligible rows. It applies
      // only to this supplier and original instant, never to another tick.
      if (indexCodes.has(row?.code) && typeof row.quoteSource === 'string' &&
          Number.isSafeInteger(row.quoteAt) && Number.isSafeInteger(row.receivedAt) &&
          row.quoteAt <= row.receivedAt && row.receivedAt <= now &&
          (!retainableQuote(row) || quoteConstraints(row).evidenceStatus === 'invalidated')) {
        denied.add(identity(row));
        continue;
      }
      if (!eligibleIndexObservation(row, now)) continue;
      let group = latest.get(row.code);
      if (group && row.quoteAt < group.at) continue;
      if (!group || row.quoteAt > group.at) {
        group = {at: row.quoteAt, sources: new Map(), conflict: false,
          minPrice: row.price, maxPrice: row.price, minPct: null, maxPct: null};
        latest.set(row.code, group);
      }
      const source = row.quoteSource.trim();
      const peer = group.sources.get(source);
      if (peer && sameSourceIndexDiffers(peer, row)) group.conflict = true;
      const preferRow = !peer || (peer.pct == null && row.pct != null) ||
          ((peer.pct != null) === (row.pct != null) && row.receivedAt > peer.receivedAt);
      group.sources.set(source, preferRow ? boundedIndexObservation(row, peer) : boundedIndexObservation(peer, row));
      group.minPrice = Math.min(group.minPrice, row.price);
      group.maxPrice = Math.max(group.maxPrice, row.price);
      if (row.pct != null) {
        group.minPct = Math.min(group.minPct ?? row.pct, row.pct);
        group.maxPct = Math.max(group.maxPct ?? row.pct, row.pct);
      }
    }
  }
  const indices = [];
  for (const group of latest.values()) {
    // Compare extrema so neither array order nor repeated copies can hide a conflict.
    if (group.conflict || crossSourceIndexDiffers(
      {price: group.minPrice, pct: group.minPct}, {price: group.maxPrice, pct: group.maxPct})) continue;
    const row = [...group.sources.values()].filter(r => !denied.has(identity(r))).sort((a, b) => Number(b.pct != null) - Number(a.pct != null) ||
      b.receivedAt - a.receivedAt || a.quoteSource.localeCompare(b.quoteSource))[0];
    if (!row) continue;
    indices.push({...clean(row), ...quoteObservationView(row, now)});
  }
  return indices;
}
// Lunch is part of today's session. Only pre-open, exchange holidays and
// after-close reads use the shared end-of-day bundle.
function closeDisplayDay(session,previousDay) {
  const day=session.day.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if(!session.openDay||session.minute<555)return previousDay(day);
  return session.minute>=900?day:null;
}
function nextMarketOpenAt(session,nextDay){
  if(session.trading)return null;
  const day=session.day.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if(!isAShareCalendarDate(day))return null;
  if(session.openDay&&session.minute<555)return Date.parse(day+'T09:15:00+08:00');
  if(session.openDay&&session.minute>=690&&session.minute<780)return Date.parse(day+'T13:00:00+08:00');
  const next=typeof nextDay==='function'?nextDay(day):null;
  return isAShareCalendarDate(next)&&next>day
    ? Date.parse(next+'T09:15:00+08:00') : null;
}
function clean(v, depth = 0) {
  if (depth > 24) throw Error('snapshot depth');
  if (v === null || ['string', 'boolean'].includes(typeof v)) return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v))
      if (
        !forbidden.test(k) &&
        !['__proto__', 'prototype', 'constructor'].includes(k) &&
        x !== undefined
      )
        out[k] = ['canTrade','canNotify','verifiedLive','certifiedLive','canExecute','canTrain','autoPromotion'].includes(k)
          ? false
          : clean(x, depth + 1);
    return out;
  }
  return null;
}
function pick(v, fields) {
  return Object.fromEntries(
    fields
      .filter((k) => Object.hasOwn(v || {}, k))
      .map((k) => [k, clean(v[k])]),
  );
}
function selectPayload(kind, value, capturedAt) {
  if (kind !== 'state' && kind !== 'mobile') return clean(value);
  const fields = pick(value, STATE_FIELDS);
  if (value.dashboard) {
    const {indices, ...dashboard} = value.dashboard;
    fields.dashboard = pick(dashboard, DASHBOARD_FIELDS);
    // The frozen dashboard owns its observedAt/version pair. Legacy or
    // inconsistent receipts must not inherit the current dashboard's version.
    const at=fields.dashboard.observedAt,version=dashboard.snapshotVersion;
    fields.dashboard.snapshotVersion=Number.isSafeInteger(at)&&at>0&&at<=capturedAt&&
      fields.stocksAt===at&&typeof version==='string'&&/^[a-f0-9]{64}$/.test(version)?version:null;
    if (Array.isArray(indices)) {
      // Check the unsanitized observation against its own capture cutoff. A
      // future tick or malformed clock must not become credible on restart.
      fields.dashboard.indices = indices.filter(row => eligibleIndexObservation(row, capturedAt)).map(row => clean(row));
    }
  }
  return fields;
}
function validKey(key) {
  const [kind, board, ...extra] = String(key).split(':');
  return (
    KINDS.has(kind) && ['all', 'main', 'gem'].includes(board) && !extra.length
  );
}
// A fresh presentation clock cannot turn an old or unfinished candidate result
// into a current-session snapshot. State/mobile retain their per-field dates.
function candidateCaptureEligible(kind, value, sourceDay, now) {
  if (kind === 'state' || kind === 'mobile') return true;
  if (kind === 'quant' && !require('./candidate-scan-coverage').quantHitCountAligned(value)) return false;
  if (kind === 'quant' && value?.scanCoverage?.zeroHitsVerified === true) {
    const c = value.scanCoverage;
    if (value.board !== 'all' || value.count !== 0 || !Array.isArray(value.items) || value.items.length ||
        value.completeForScope !== true || c.completeForScope !== true || value.hasMore || value.nextCursor ||
        value.stockSnapshotAt !== c.stockSnapshotAt || value.stockSnapshotVersion !== c.stockSnapshotVersion ||
        !Number.isSafeInteger(value.asOf) || value.stale || value.withdrawn || value.conflict || value.partial ||
        !require('./candidate-scan-coverage').quantCoverage(c, value.totalScanned, c.rule5 === 'available', 0)?.zeroHitsVerified)
      return false;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.locked || value.needAuth ||
      value.error || value.ok === false || value.freezeUnavailable) return false;
  // A live wash-trend board fallback carries the all-market list. It is a
  // presentation choice and must never replace an exact board receipt.
  if (value.boardFallback === true || value.frozen === true || value.displayOnly === true ||
      value.marketFrozen === true || value.snapshotRetained === true ||
      value.isSnapshot === true || value.historicalStrategyArchive === true ||
      value.pending === true || value.computing === true ||
      ['computing','pending','busy','loading','retrying','unavailable','error','held','stale','failed','locked'].includes(String(value.status || '').toLowerCase()) ||
      value.repairStatus === 'evaluation-unavailable' ||
      /^(行情未就绪|计算异常[：:]|正在计算|全市场行情已更新，等待)/.test(String(value.note || ''))) return false;
  for (const field of ['day','tradeDate','snapshotDay','sourceDay']) {
    const day = value[field];
    if (day == null || day === '') continue;
    if (typeof day !== 'string' || !/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(day) ||
        day.replaceAll('-', '') !== sourceDay) return false;
  }
  for (const field of ['asOf','generatedAt','stockSnapshotAt']) {
    const at = value[field];
    if (at == null) continue;
    if (!Number.isSafeInteger(at) || at <= 0 || at > now || dayOf(at) !== sourceDay) return false;
  }
  if (value.stockSnapshotAt != null && value.asOf != null && value.stockSnapshotAt > value.asOf) return false;
  return true;
}

// Use producer clocks for ordering. A late HTTP completion is not a new scan.
function candidateTime(value) {
  return value?.asOf ?? value?.generatedAt ?? value?.stockSnapshotAt ?? null;
}
function candidateRegresses(previous, next, encoded) {
  if (previous.stockSnapshotAt != null &&
      (next.stockSnapshotAt == null || next.stockSnapshotAt < previous.stockSnapshotAt)) return true;
  const before = candidateTime(previous), after = candidateTime(next);
  if (before != null && (after == null || after < before)) return true;
  if (before != null && before === after) {
    // Accept a fuller projection of the same scan, never a cache timestamp refresh.
    if (previous.completeForScope === true && next.completeForScope !== true) return true;
    if (previous.stockSnapshotAt === next.stockSnapshotAt &&
        previous.stockSnapshotVersion && next.stockSnapshotVersion &&
        previous.stockSnapshotVersion !== next.stockSnapshotVersion) return true;
    if (JSON.stringify(previous) === encoded) return true;
  }
  return false;
}

function createClosingCardSnapshot({
  file,
  clock = Date.now,
  onError = () => {},
} = {}) {
  let saved = {},
    dirty = false,
    lastWrite = 0;
  try {
    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
    );
    let data;
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.size > 16 * 1024 * 1024 || st.mode & 0o077)
        throw Error('snapshot file');
      data = JSON.parse(fs.readFileSync(fd, 'utf8'));
    } finally {
      fs.closeSync(fd);
    }
    if (data.schemaVersion !== 1 || !data.entries)
      throw Error('snapshot schema');
    for (const [key, e] of Object.entries(data.entries))
      if (
        validKey(key) &&
        Number.isSafeInteger(e?.capturedAt) &&
        e.capturedAt > 0 &&
        beforeClose(e.capturedAt) &&
        dayOf(e.capturedAt) === e.day &&
        e.value &&
        typeof e.value === 'object' && !Array.isArray(e.value) &&
        (e.value.board === undefined || e.value.board === key.split(':')[1]) &&
        candidateCaptureEligible(key.split(':')[0], e.value, e.day, e.capturedAt)
      ) {
        try {
          saved[key] = { ...e, value: selectPayload(key.split(':')[0], e.value, e.capturedAt) };
        } catch {
          // One malformed card must not drop the rest of a valid archive.
          onError('closing-card-snapshot-entry');
        }
      }
  } catch (e) {
    if (e.code !== 'ENOENT') onError('closing-card-snapshot-read');
  }
  function flush(force = false) {
    if (!file || !dirty || (!force && clock() - lastWrite < 30000)) return;
    const temp = file + '.' + crypto.randomBytes(10).toString('hex') + '.tmp';
    let fd;
    try {
      const raw = JSON.stringify({ schemaVersion: 1, entries: saved });
      if (Buffer.byteLength(raw) > 16 * 1024 * 1024)
        throw Error('snapshot capacity');
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fd = fs.openSync(temp, 'wx', 0o600);
      fs.writeFileSync(fd, raw);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(temp, file);
      const dir = fs.openSync(path.dirname(file), 'r');
      try {
        fs.fsyncSync(dir);
      } finally {
        fs.closeSync(dir);
      }
      lastWrite = clock();
      dirty = false;
    } catch {
      onError('closing-card-snapshot-write');
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
      try {
        fs.unlinkSync(temp);
      } catch {}
    }
  }
  function remember(key, value, { session, sourceDay } = {}) {
    const now = clock();
    if (
      !validKey(key) ||
      !session?.trading ||
      !beforeClose(now) ||
      sourceDay !== dayOf(now) ||
      session.day !== sourceDay ||
      !value ||
      value.locked ||
      value.error ||
      value.ok === false ||
      value.needAuth
    )
      return false;
    if (
      value.board !== undefined &&
      value.board !== key.split(':')[1]
    )
      return false;
    const kind = key.split(':')[0];
    if (!candidateCaptureEligible(kind, value, sourceDay, now)) return false;
    const next = selectPayload(kind, value, now);
    const encoded = JSON.stringify(next);
    if (Buffer.byteLength(encoded) > 2 * 1024 * 1024) return false;
    const old = saved[key];
    if (old?.capturedAt > now) return false;
    if (old?.day === sourceDay && kind !== 'state' && kind !== 'mobile' &&
        candidateRegresses(old.value, next, encoded)) return false;
    if (
      old?.day === sourceDay &&
      old.value.asOf === next.asOf &&
      Number.isSafeInteger(next.asOf) &&
      old.value.items?.length > next.items?.length
    )
      return false;
    // A transient empty result cannot erase an already observed nonempty card.
    if (old?.day === sourceDay && kind !== 'state' && kind !== 'mobile')
      for (const rows of ['items', 'candidates'])
        if (
          Array.isArray(next[rows]) &&
          !next[rows].length &&
          old.value[rows]?.length &&
          !(rows === 'items' && key === 'quant:all' && next.scanCoverage?.zeroHitsVerified === true &&
            next.asOf > old.value.asOf && next.stockSnapshotAt > old.value.stockSnapshotAt)
        )
          return false;
    saved[key] = { day: sourceDay, capturedAt: now, value: next };
    dirty = true;
    flush();
    return true;
  }
  function read(key, field) {
    const now = clock(),
      e = saved[key];
    flush(!beforeClose(now));
    if (!e || e.capturedAt > now || e.day > dayOf(now)) return null;
    return {
      value: clean(field === undefined ? e.value : e.value[field]),
      meta: {
        marketFrozen: true,
        isSnapshot: true,
        snapshotRetained: true,
        ...(['shortline:all','preseal:all'].includes(key)&&e.value.freezeUnavailable==null?{freezeUnavailable:false}:{}),
        snapshotDay: e.day,
        snapshotCapturedAt: e.capturedAt,
        canTrade: false,
        canNotify: false,
        displayOnly: true,
      },
    };
  }
  function project(kind, value, context) {
    const key = kind + ':all';
    if (context.session.trading && beforeClose(clock())) {
      remember(key, value, context);
      return value;
    }
    const e = read(key);
    if (!e) return { ...value, marketFrozen: true, freezeUnavailable: true };
    const { dashboard, ...fields } = e.value;
    // Rebind the dates of every restored field to the same saved payload,
    // including older files that did not persist individual field dates.
    const now = clock(), snapshotFieldDays = { ...value.snapshotFieldDays };
    for (const key of Object.keys(fields)) snapshotFieldDays[key] = marketFieldDay(key, fields, now);
    if (Object.hasOwn(fields, 'pool')) snapshotFieldDays.candidatePool = snapshotFieldDays.pool;
    if (dashboard && Object.hasOwn(dashboard, 'rows'))
      snapshotFieldDays.dashboard = marketFieldDay('dashboard', { dashboard }, now);
    return {
      ...value,
      ...fields,
      snapshotFieldDays,
      ...(dashboard
        ? { dashboard: { ...value.dashboard, ...dashboard, ...e.meta, snapshotFieldDays,
            indices: latestIndexObservations(dashboard.indices, value.dashboard?.indices, now),
            indexSnapshotPolicy: 'latest-original-time' } }
        : {}),
      ...e.meta,
    };
  }
  // Before-close warming is bounded per card and per phase, not a one-shot
  // global day flag. A slow/failed scanner cannot consume every other card's
  // opportunity. Never launch a second calculation while the first is in flight.
  let warmDay = '', warmAttempts = new Map();
  const warmKinds = new Set(['quant','auction','intraday','shortline']);
  function warmBeforeClose(session, jobs, contextFor) {
    const now = clock(), day = dayOf(now);
    if (!session?.trading || session.day !== day || !beforeClose(now) ||
        !Number.isFinite(session.minute) || session.minute < 14*60+45 ||
        session.minute >= 15*60 || typeof contextFor !== 'function') return [];
    if (warmDay !== day) { warmDay = day; warmAttempts = new Map(); }
    const final = session.minute >= 14*60+55;
    const finalStart = Date.parse(day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')+'T14:55:00+08:00');
    const phase = final ? 'final' : 'early';
    const started = [];
    const currentEntry = key => {
      const entry = saved[key];
      return entry?.day === day && entry.capturedAt <= clock() &&
        candidateCaptureEligible(key.split(':')[0], entry.value, day, entry.capturedAt) ? entry : null;
    };
    for (const [kind, job] of Object.entries(jobs || {})) {
      if (!warmKinds.has(kind) || typeof job !== 'function') continue;
      const key = kind+':all', current = currentEntry(key);
      if (current && (!final || (candidateTime(current.value) ?? 0) >= finalStart)) continue;
      let record = warmAttempts.get(kind);
      if (!record) { record = {pending:false,early:{count:0,last:0},final:{count:0,last:0}}; warmAttempts.set(kind,record); }
      const attempt = record[phase];
      if (record.pending || attempt.count >= 2 || record.early.count+record.final.count >= 3 ||
          (attempt.count && now-attempt.last < 90000)) continue;
      record.pending = true; attempt.count++; attempt.last = now;
      const work = Promise.resolve().then(job).then(value => {
        const finished = clock();
        if (dayOf(finished) !== day || !beforeClose(finished)) return false;
        const context = contextFor();
        if (context?.session?.day !== day || context.sourceDay !== day) return false;
        return remember(key,value,context);
      }).catch(() => false).finally(() => {record.pending=false;attempt.last=clock();});
      started.push(work);
    }
    return started;
  }
  return { remember, read, project, flush, warmBeforeClose };
}
module.exports = {
  createClosingCardSnapshot,
  candidateTime,
  latestIndexObservations,
  beforeClose,
  closeDisplayDay,
  nextMarketOpenAt,
  STATE_FIELDS,
  DASHBOARD_FIELDS,
};

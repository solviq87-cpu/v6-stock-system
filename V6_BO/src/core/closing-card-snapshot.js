'use strict';
// Last pre-close presentation, separate from prices, accounts and execution state.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { quoteObservationView } = require('./quote-observation-view');
const { sameSourceIndexDiffers, crossSourceIndexDiffers } = require('./session-index-feed');
const { isAShareCalendarDate } = require('./a-share-calendar');
const { marketFieldDay } = require('./market-display-snapshot');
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
  const latest = new Map();
  for (const observations of [saved, current]) {
    if (!Array.isArray(observations)) continue;
    for (const row of observations) {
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
      if (!peer || (peer.pct == null && row.pct != null) ||
          ((peer.pct != null) === (row.pct != null) && row.receivedAt > peer.receivedAt)) {
        group.sources.set(source, row);
      }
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
    const row = [...group.sources.values()].sort((a, b) => Number(b.pct != null) - Number(a.pct != null) ||
      b.receivedAt - a.receivedAt || a.quoteSource.localeCompare(b.quoteSource))[0];
    indices.push({...clean(row), ...quoteObservationView(row, now)});
  }
  return indices;
}
function beforeClose(now) {
  const d = new Date(now + 28800000),
    m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return (m >= 555 && m <= 690) || (m >= 780 && m < 900);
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
  if(session.openDay&&session.minute>690&&session.minute<780)return Date.parse(day+'T13:00:00+08:00');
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
// Pending or explicitly wrong-session observations cannot certify today's frozen card.
function cardCaptureReady(kind,value,sourceDay,now){
  if(kind==='state'||kind==='mobile')return true;
  if(value.pending===true||value.computing===true||
     ['computing','pending','busy','loading','retrying','unavailable','error','failed','locked'].includes(String(value.status||'').toLowerCase()))return false;
  for(const key of ['day','tradeDate','snapshotDay']){
    if(value[key]==null||value[key]==='')continue;
    const day=String(value[key]).replace(/-/g,'');
    if(!/^\d{8}$/.test(day)||day!==sourceDay)return false;
  }
  for(const key of ['asOf','generatedAt']){
    const at=value[key];
    if(typeof at==='number'&&(!Number.isSafeInteger(at)||at<=0||at>now||dayOf(at)!==sourceDay))return false;
  }
  return true;
}
// Observe the original calculators only. No concurrent duplicate, no post-close
// write, and one additional attempt only when the original snapshot admission fails.
function createClosingCardWarmup({jobs,save,clock=Date.now}){
  let day='',slots=new Map();
  return function warm(session){
    const now=clock();
    if(!session?.trading||session.minute<14*60+54||session.minute>=15*60||
       !beforeClose(now)||dayOf(now)!==session.day)return [];
    if(day!==session.day){day=session.day;slots=new Map();}
    const runDay=day,started=[];
    for(const [kind,job] of Object.entries(jobs)){
      let slot=slots.get(kind);
      if(!slot){slot={attempts:0,running:false,done:false,nextAt:0};slots.set(kind,slot);}
      if(slot.done||slot.running||slot.attempts>=2||now<slot.nextAt)continue;
      slot.attempts++;slot.running=true;
      const current=slot;
      started.push(Promise.resolve().then(()=>job()).then(value=>{
        if(day!==runDay||dayOf(clock())!==runDay||!beforeClose(clock()))return false;
        current.done=save(kind,value,runDay)===true;
        return current.done;
      }).catch(()=>false).finally(()=>{
        current.running=false;current.nextAt=clock()+90000;
      }));
    }
    return started;
  };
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
        Number.isSafeInteger(e.capturedAt) &&
        e.capturedAt > 0 &&
        beforeClose(e.capturedAt) &&
        dayOf(e.capturedAt) === e.day &&
        e.value &&
        typeof e.value === 'object'
      )
        saved[key] = { ...e, value: selectPayload(key.split(':')[0], e.value, e.capturedAt) };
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
      value.board !== key.split(':')[1] &&
      value.boardFallback !== true
    )
      return false;
    const kind = key.split(':')[0];
    if(!cardCaptureReady(kind,value,sourceDay,now))return false;
    const next = selectPayload(kind, value, now);
    if (Buffer.byteLength(JSON.stringify(next)) > 2 * 1024 * 1024) return false;
    const old = saved[key];
    if (old?.capturedAt > now) return false;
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
          old.value[rows]?.length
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
  return { remember, read, project, flush };
}
module.exports = {
  createClosingCardSnapshot,
  createClosingCardWarmup,
  latestIndexObservations,
  beforeClose,
  closeDisplayDay,
  nextMarketOpenAt,
  STATE_FIELDS,
  DASHBOARD_FIELDS,
};

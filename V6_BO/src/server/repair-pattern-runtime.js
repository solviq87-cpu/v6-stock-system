'use strict';
// Research snapshots use the existing private, locked hash-chain store. Nothing
// in this adapter owns a position, changes a stop, or delivers a message.
const fs = require('node:fs');
const path = require('node:path');
const store = require('../core/research-workspace-store');
const {assessDailyBarFinality} = require('../core/a-share-calendar');
const R = require('../strategy/repair-pattern-research');
const DOMAIN = 'repair-pattern-research-v1';
const DAY = 86400000;
const dayOf = at => new Date(at + 8 * 3600000).toISOString().slice(0, 10);
const validClock = at => Number.isSafeInteger(at) && at > 0 && at <= 8e15;
const copy = value => JSON.parse(JSON.stringify(value));

function repairInputFromCachedBars({stock, rows, readMeta, now, previousSignal = null, riskFacts = []} = {}) {
  const snapshot = readMeta?.snapshot || {};
  const observedAt = snapshot.receivedAt;
  const source = snapshot.source || snapshot.src || null;
  const basis = [snapshot.priceBasis, snapshot.adjustment, snapshot.adjust].filter(x => x != null);
  const priceBasis = basis.length && new Set(basis).size === 1 ? basis[0] : 'unknown';
  const usableReceipt = validClock(observedAt) && observedAt <= now;
  const reportedLegacy = ['em', 'ths', 'eastmoney', 'tonghuashun'].includes(source);
  const exactAmount = (snapshot.amountUnit == null || snapshot.amountUnit === 'CNY') &&
    (snapshot.amountMethod === 'reported' || snapshot.amountMethod == null && reportedLegacy);
  const adapted = (Array.isArray(rows) ? rows : []).map(row => {
    const clocks = [row.availableAt, row.knownAt, usableReceipt ? observedAt : null].filter(validClock);
    const knownAt = clocks.length && usableReceipt ? Math.max(...clocks) : null;
    const complete = usableReceipt && row.complete !== false &&
      assessDailyBarFinality(row.date, {observedAt, now}).usable;
    return {...row, knownAt, availableAt: knownAt, complete,
      // Tencent's legacy daily adapter estimates amount as volume * close.
      // That estimate is not evidence of actual turnover or traded prices.
      amount: exactAmount ? row.amount : null,
      ...(exactAmount ? {amountUnit: 'CNY'} : {})};
  });
  return {code: String(stock?.code || ''), name: stock?.name || '', rows: adapted,
    asOf: now, observedAt: usableReceipt ? observedAt : null, source, priceBasis,
    amountUnit: exactAmount ? 'CNY' : null,
    amountMethod: exactAmount ? 'reported' : snapshot.amountMethod || 'unknown',
    volumeUnit: ['shares', 'lots'].includes(snapshot.volumeUnit) ? snapshot.volumeUnit : null,
    sharesPerLot: snapshot.volumeUnit === 'lots' && Number.isSafeInteger(snapshot.sharesPerLot) && snapshot.sharesPerLot > 0
      ? snapshot.sharesPerLot : null,
    previousSignal, riskFacts,
    suspended: stock?.suspended === true, limitUp: stock?.limitUp === true,
    limitDown: stock?.limitDown === true};
}

function createRepairPatternRuntime({root, clock = Date.now, isPrimary = () => false} = {}) {
  store.privateRoot(root);
  const rootPath = path.resolve(root);
  let cached = null;
  function availableDays() {
    store.privateRoot(rootPath);
    if (!fs.existsSync(rootPath)) return [];
    const days = fs.readdirSync(rootPath).filter(name => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort();
    for (const day of days) {
      if (new Date(Date.parse(day + 'T00:00:00Z')).toISOString().slice(0, 10) !== day) throw Error('修复研究日期目录无效');
    }
    return days;
  }
  function read({asOf = clock(), allHistory = false} = {}) {
    if (!validClock(asOf) || asOf > clock()) throw Error('修复研究查询时点无效');
    const today = dayOf(asOf), earliest = dayOf(asOf - 7 * DAY);
    const days = availableDays().filter(day => day <= today && (allHistory || day >= earliest));
    const records = days.flatMap(day => store.readEvents(path.join(rootPath, day), {asOf}));
    let state = copy(R.emptyRepairState());
    const changes = [];
    for (const record of records) {
      if (record.kind !== 'candidate-lifecycle' || record.data?.domain !== DOMAIN ||
          !record.data.snapshots || !Array.isArray(record.data.samples) || !Array.isArray(record.data.changes)) throw Error('修复研究档案类型无效');
      for (const [hash, signal] of Object.entries(record.data.snapshots)) {
        R.validateRepairSignal(signal);
        if (store.digest(signal) !== hash) throw Error('修复研究信号引用不一致');
      }
      for (const event of record.data.changes) {
        const signal = record.data.snapshots[event.snapshotHash];
        if (!signal || signal.code !== event.code || signal.signalId !== event.signalId) throw Error('修复研究事件快照缺失');
        const {snapshotHash, ...metadata} = event;
        state.byCode[signal.code] = copy(signal);
        changes.push({...metadata, signal: copy(signal)});
      }
      for (const sample of record.data.samples) {
        const signal = record.data.snapshots[sample.snapshotHash];
        if (!signal || sample.code !== signal.code || sample.signalId !== signal.signalId) throw Error('修复研究扫描样本缺失');
      }
      state.updatedAt = record.recordedAt;
      state.revision += record.data.changes.length;
    }
    state.events = changes;
    const expired = R.expireRepairSignals(state, {asOf});
    const result = {schemaVersion: 1, asOf, state: expired.state,
      signals: Object.values(expired.state.byCode), changes, pendingExpiry: expired.events,
      recordCount: records.length, revision: records.filter(r => dayOf(r.recordedAt) === today).length,
      researchOnly: true, canTrade: false};
    cached = result;
    return copy(result);
  }
  function capture({signals = [], scan = {}, asOf = clock()} = {}) {
    if (!validClock(asOf) || asOf > clock()) throw Error('修复研究保存时点无效');
    if (!Array.isArray(signals) || signals.length > 160) throw Error('修复研究单次扫描超限');
    if (!isPrimary()) return {...read({asOf}), persisted: false, reason: 'replica-read-only'};
    const cleanScan = store.canonical(scan);
    signals.forEach(R.validateRepairSignal);
    const before = read({asOf});
    // Re-fetching unchanged facts is not a new independent sample. Keep the
    // first durable receipt, while changed evidence, population, day or expiry
    // has a distinct key. This bounds intraday storage without dropping misses.
    const requestId = 'repair-' + store.digest({day: dayOf(asOf), scan: cleanScan,
      signals: signals.map(signal => ({code: signal.code, signalId: signal.signalId,
        state: signal.state, lifecycle: signal.lifecycle})),
      expired: before.signals.filter(signal => signal.lifecycle === 'expired').map(signal => signal.signalId).sort()});
    const dayRoot = path.join(rootPath, dayOf(asOf));
    const prior = store.readEvents(dayRoot, {asOf}).find(r => r.requestId === requestId);
    if (prior) return {...read({asOf}), changes: [], persisted: true, reused: true,
      archiveHash: prior.hash, sampleCount: signals.length};
    let state = before.state;
    const changes = [...before.pendingExpiry];
    const seen = new Set();
    for (const signal of signals) {
      R.validateRepairSignal(signal);
      if (seen.has(signal.code)) throw Error('修复研究同次扫描重复证券');
      seen.add(signal.code);
      const next = R.reduceRepairSignal(state, {signal, asOf});
      state = next.state;
      changes.push(...next.events);
    }
    // Keep every evaluated row, including misses and unavailable inputs. The
    // scanner's deterministic key makes a retry idempotent without erasing a
    // later failed signal or shortening the original observation population.
    const snapshots = {};
    const remember = signal => {
      const hash = store.digest(signal); snapshots[hash] = signal; return hash;
    };
    const payload = {domain: DOMAIN, asOf, scan: cleanScan,
      samples: signals.map(signal => ({code: signal.code, signalId: signal.signalId,
        snapshotHash: remember(signal)})),
      changes: changes.map(({signal, ...event}) => ({...event, snapshotHash: remember(signal)})), snapshots};
    store.privateRoot(rootPath, true);
    const receipt = store.appendEvent(dayRoot, 'candidate-lifecycle', payload,
      {requestId, expectedRevision: before.revision, now: asOf, beforeCommit: () => isPrimary() === true});
    cached = null;
    const result = read({asOf});
    return {...result, changes: copy(changes), persisted: true, reused: receipt.reused,
      archiveHash: receipt.hash, sampleCount: signals.length};
  }
  return {read, capture, lastRead: () => cached ? copy(cached) : null};
}

// Existing quotes only; previously observed stocks continue through positive
// confirmation days and negative failure days independently of the entry scan.
function continueRepairCandidates(stocks, initial, signals, {limit = 128} = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 160) throw Error('修复跟踪预算无效');
  const quotes = new Map();
  const ambiguous = new Set();
  for (const stock of stocks || []) {
    const code = String(stock?.code || '');
    if (!/^\d{6}$/.test(code) || ambiguous.has(code)) continue;
    if (quotes.has(code)) { quotes.delete(code); ambiguous.add(code); }
    else quotes.set(code, stock);
  }
  const result = [], seen = new Set();
  for (const signal of signals || []) {
    if (!signal || !['active', 'invalidated'].includes(signal.lifecycle) ||
        !['observing', 'repair_candidate', 'repair_confirmed', 'weakening'].includes(signal.state)) continue;
    const quote = quotes.get(signal.code);
    if (quote && !seen.has(signal.code)) { result.push(quote); seen.add(signal.code); }
    if (result.length >= limit) break;
  }
  for (const stock of initial || []) {
    if (result.length >= limit) break;
    if (quotes.get(stock?.code) === stock && !seen.has(stock.code)) { result.push(stock); seen.add(stock.code); }
  }
  return result;
}

module.exports = {DOMAIN, repairInputFromCachedBars, createRepairPatternRuntime, continueRepairCandidates};

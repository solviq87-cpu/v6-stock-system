'use strict';
// Research snapshots use the existing private, locked hash-chain store. Nothing
// in this adapter owns a position, changes a stop, or delivers a message.
const fs = require('node:fs');
const path = require('node:path');
const store = require('../core/research-workspace-store');
const R = require('../strategy/repair-pattern-research');
const DOMAIN = 'repair-pattern-research-v1';
const DAY = 86400000;
const dayOf = at => new Date(at + 8 * 3600000).toISOString().slice(0, 10);
const validClock = at => Number.isSafeInteger(at) && at > 0 && at <= 8e15;
const copy = value => JSON.parse(JSON.stringify(value));

const {repairInputFromCachedBars,continueRepairCandidates}=require('../selection/repair-input');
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
      const version = record.data.snapshotFormat || 1;
      if (![1, 2].includes(version)) throw Error('修复研究快照格式未知');
      for (const [hash, signal] of Object.entries(record.data.snapshots)) {
        if (version === 1) R.validateRepairSignal(signal);
        if (store.digest(signal) !== hash) throw Error('修复研究信号引用不一致');
      }
      const restore = reference => {
        const body = record.data.snapshots[reference.snapshotHash];
        if (!body) throw Error('修复研究信号内容缺失');
        const signal = version === 1 ? body : {...body, lifecycle: reference.lifecycle,
          eligibleForPlanReview: reference.eligibleForPlanReview, supersedesSignalId: reference.supersedesSignalId};
        R.validateRepairSignal(signal);
        return signal;
      };
      for (const event of record.data.changes) {
        const signal = restore(event);
        if (!signal || signal.code !== event.code || signal.signalId !== event.signalId) throw Error('修复研究事件快照缺失');
        const {snapshotHash, lifecycle, eligibleForPlanReview, supersedesSignalId, ...metadata} = event;
        state.byCode[signal.code] = copy(signal);
        changes.push({...metadata, signal: copy(signal)});
      }
      for (const sample of record.data.samples) {
        const signal = restore(sample);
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
    if (!Array.isArray(signals) || signals.length > 128) throw Error('修复研究单次扫描超限');
    if (!isPrimary()) return {...read({asOf}), persisted: false, reason: 'replica-read-only'};
    const cleanScan = store.canonical(scan);
    signals.forEach(R.validateRepairSignal);
    const before = read({asOf});
    // Re-fetching unchanged facts is not a new independent sample. Keep the
    // first durable receipt, while changed evidence, population, day or expiry
    // has a distinct key. This bounds intraday storage without dropping misses.
    const scanIdentity = 'repair-' + store.digest({day: dayOf(asOf), scan: cleanScan,
      signals: signals.map(signal => ({code: signal.code, signalId: signal.signalId,
        state: signal.state, lifecycle: signal.lifecycle})),
      expired: before.signals.filter(signal => signal.lifecycle === 'expired').map(signal => signal.signalId).sort()});
    const dayRoot = path.join(rootPath, dayOf(asOf));
    const prior = store.readEvents(dayRoot, {asOf})
      .filter(r => r.requestId === scanIdentity || r.data?.scanIdentity === scanIdentity).at(-1);
    const next = R.reduceRepairSignals(before.state, {signals, asOf});
    const changes = [...before.pendingExpiry, ...next.events];
    // Deduplicate an exact retry only if applying it to CURRENT state yields
    // no transition. A -> unavailable -> A is a distinct current evaluation
    // (not a new price or an extension of the original signal expiry).
    if (prior && !changes.length) return {...read({asOf}), changes: [], persisted: true, reused: true,
      archiveHash: prior.hash, sampleCount: signals.length};
    const requestId = prior ? 'repair-' + store.digest({scanIdentity,
      precedingRevision: before.state.revision, precedingEventId: before.state.events.at(-1)?.eventId ?? null,
      transitions: changes.map(event => event.eventId)}) : scanIdentity;
    // Keep every evaluated row, including misses and unavailable inputs. The
    // scanner's deterministic key makes a retry idempotent without erasing a
    // later failed signal or shortening the original observation population.
    const snapshots = {};
    const remember = signal => {
      // Lifecycle metadata is an immutable reference to the common evidence,
      // not a second 13KB copy. A 128-stock withdrawal batch must fit the same
      // store limit as its original 128-stock scan, without dropping failures.
      const {lifecycle, eligibleForPlanReview, supersedesSignalId, ...body} = signal;
      const hash = store.digest(body); snapshots[hash] = body;
      return {snapshotHash: hash, lifecycle, eligibleForPlanReview, supersedesSignalId};
    };
    const payload = {domain: DOMAIN, snapshotFormat: 2, asOf, scan: cleanScan, scanIdentity,
      samples: signals.map(signal => ({code: signal.code, signalId: signal.signalId,
        ...remember(signal)})),
      changes: changes.map(({signal, ...event}) => ({...event, ...remember(signal)})), snapshots};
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
function missingRepairQuoteSignals(stocks, signals, {asOf, limit = 128} = {}) {
  if (!validClock(asOf) || !Number.isInteger(limit) || limit < 0 || limit > 128) throw Error('修复报价连续性输入无效');
  const counts = new Map();
  for (const stock of stocks || []) if (/^\d{6}$/.test(stock?.code || '')) counts.set(stock.code, (counts.get(stock.code) || 0) + 1);
  const output = [];
  for (const previousSignal of signals || []) {
    if (output.length >= limit) break;
    R.validateRepairSignal(previousSignal);
    if (previousSignal.lifecycle !== 'active' || previousSignal.validUntil === null || asOf >= previousSignal.validUntil ||
        !['observing', 'repair_candidate', 'repair_confirmed'].includes(previousSignal.state) || counts.get(previousSignal.code) === 1) continue;
    output.push(R.evaluateRepairPattern({code: previousSignal.code, name: previousSignal.name,
      rows: [], asOf, source: previousSignal.source, priceBasis: previousSignal.priceBasis, previousSignal,
      availabilityIssues: [counts.get(previousSignal.code) > 1 ? '同一证券存在冲突报价，暂停修复判断' : '已跟踪证券的原始报价缺失，暂停修复判断']}));
  }
  return output;
}

module.exports = {DOMAIN, repairInputFromCachedBars, createRepairPatternRuntime, continueRepairCandidates, missingRepairQuoteSignals};

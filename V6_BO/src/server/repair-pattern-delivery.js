'use strict';

// Derived evidence for the original private sender. This journal has no
// transport, timer, credentials, subscription defaults or sending authority.
const path = require('node:path');
const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
const store = require('../core/research-workspace-store');
const {normalizeRiskReceipt} = require('../core/risk-alert-lifecycle');

const DOMAIN = 'repair-pattern-delivery-v1';
const RETRY_COOLDOWN_MS = 5 * 60000;
const QUEUE_CONFIRMATION_MS = 30000;
const MAX_ATTEMPTS = 3;
const eventIdOk = value => typeof value === 'string' && /^repair-event-[a-f0-9]{28}$/.test(value);
const signalIdOk = value => typeof value === 'string' && /^repair-[a-f0-9]{28}$/.test(value);
const hashOk = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const timeOk = value => Number.isSafeInteger(value) && value > 0 && value < 8e15;
const clone = value => JSON.parse(JSON.stringify(value));
const kinds = new Set(['candidate', 'confirmed', 'weakened', 'withdrawn', 'expired', 'plan_review_blocked']);
const states = new Set(['observing', 'repair_candidate', 'repair_confirmed', 'weakening', 'insufficient_evidence']);
const statuses = new Set(['gateway-accepted', 'gateway-rejected', 'unconfirmed']);
const flags = {transport: 'original-private-push-chain', researchOnly: true, canTrade: false,
  canNotify: false, receiverConfirmed: false, requiresCurrentProducerReview: true};

function checkedReference(ref) {
  if (!ref || !eventIdOk(ref.eventId) || !signalIdOk(ref.signalId) ||
      ref.previousSignalId !== null && !signalIdOk(ref.previousSignalId) ||
      !/^\d{6}$/.test(ref.code || '') || !kinds.has(ref.kind) || !states.has(ref.state) ||
      !['active', 'invalidated', 'expired'].includes(ref.lifecycle) || !timeOk(ref.at) ||
      !(ref.validUntil === null || timeOk(ref.validUntil)) || !hashOk(ref.evidenceFingerprint) ||
      typeof ref.strategyVersion !== 'string' || !ref.strategyVersion || ref.strategyVersion.length > 120 ||
      /[\x00-\x1f]/.test(ref.strategyVersion)) throw Error('修复通知事件引用无效');
  const expected = ['eventId', 'signalId', 'previousSignalId', 'code', 'kind', 'at', 'strategyVersion',
    'evidenceFingerprint', 'state', 'lifecycle', 'validUntil'];
  if (Object.keys(ref).length !== expected.length || expected.some(key => !Object.hasOwn(ref, key)))
    throw Error('修复通知事件引用字段无效');
  return store.canonical(ref);
}

function referenceOf(event, asOf) {
  const signal = event?.signal;
  if (!signal || signal.code !== event.code || signal.signalId !== event.signalId ||
      !timeOk(signal.evaluatedAt) || signal.evaluatedAt > event.at || event.at > asOf)
    throw Error('修复通知事件及原信号时间不一致');
  return checkedReference({eventId: event.eventId, signalId: event.signalId,
    previousSignalId: event.previousSignalId ?? null, code: event.code, kind: event.kind,
    at: event.at, strategyVersion: signal.strategyVersion, evidenceFingerprint: signal.evidenceFingerprint,
    state: signal.state, lifecycle: signal.lifecycle, validUntil: signal.validUntil});
}

// A timeout cannot remove an accepted receipt. Conflicting definite receipts,
// or an unknown outcome followed only by rejection, remain unsafe to retry.
function statusOf(receipts) {
  const seen = new Set(receipts.map(receipt => receipt.status));
  if (seen.has('gateway-accepted')) return seen.has('gateway-rejected') ? 'unconfirmed' : 'gateway-accepted';
  if (seen.has('unconfirmed')) return 'unconfirmed';
  return seen.has('gateway-rejected') ? 'gateway-rejected' : 'queued';
}

function projection(state, asOf) {
  const attempts = state.attempts.map(attempt => ({...clone(attempt),
    status: attempt.status === 'queued' && asOf - attempt.queuedAt >= QUEUE_CONFIRMATION_MS ? 'unconfirmed' : attempt.status}));
  const uncertain = attempts.some(attempt => ['queued', 'unconfirmed'].includes(attempt.status));
  const accepted = attempts.some(attempt => attempt.status === 'gateway-accepted');
  const hasGatewayAcceptance = attempts.some(attempt => attempt.receipts.some(receipt => receipt.status === 'gateway-accepted'));
  const latest = attempts.at(-1) || null;
  const status = uncertain ? attempts.some(attempt => attempt.status === 'unconfirmed') || accepted ? 'unconfirmed' : 'queued' :
    accepted ? 'gateway-accepted' : latest ? 'gateway-rejected' : 'not-reserved';
  const retryAt = attempts.length && attempts.every(attempt => attempt.status === 'gateway-rejected') && attempts.length < MAX_ATTEMPTS
    ? Math.max(...attempts.flatMap(attempt => attempt.receipts.map(receipt => receipt.at))) + RETRY_COOLDOWN_MS : null;
  return {schemaVersion: 1, domain: DOMAIN, eventId: state.eventId, eventFingerprint: state.eventFingerprint,
    event: clone(state.event), revision: state.revision, status, attempts, latest,
    attemptCount: attempts.length, retryAt, hasGatewayAcceptance, ...flags};
}

function decode(records, eventId, asOf) {
  const state = {eventId, eventFingerprint: null, event: null, revision: records.length, attempts: []};
  for (const record of records) {
    const row = record.data;
    if (record.recordedAt > asOf) throw Error('修复通知时钟回退，原预留不可隐藏');
    if (record.kind !== 'diagnostic' || row?.domain !== DOMAIN || row.schemaVersion !== 1 ||
        row.asOf !== record.recordedAt || !['reserved', 'receipt'].includes(row.action))
      throw Error('修复通知档案类型或时间无效');
    if (row.action === 'reserved') {
      const event = checkedReference(row.event), fingerprint = store.digest(event);
      if (event.eventId !== eventId || row.eventFingerprint !== fingerprint ||
          state.eventFingerprint !== null && state.eventFingerprint !== fingerprint || event.at > row.asOf ||
          ['candidate', 'confirmed'].includes(event.kind) && (event.lifecycle !== 'active' || event.validUntil === null || row.asOf >= event.validUntil) ||
          row.attempt !== state.attempts.length + 1 || row.attempt > MAX_ATTEMPTS || row.queuedAt !== row.asOf ||
          row.deliveryId !== store.digest([DOMAIN, eventId, fingerprint, row.attempt]))
        throw Error('修复通知预留身份或顺序无效');
      const earlier = projection(state, row.asOf);
      if (earlier.attemptCount && (earlier.status !== 'gateway-rejected' || earlier.retryAt === null || row.asOf < earlier.retryAt))
        throw Error('修复通知存在未经确定拒绝或冷却的重复预留');
      state.eventFingerprint = fingerprint; state.event = event;
      state.attempts.push({deliveryId: row.deliveryId, eventId, eventFingerprint: fingerprint,
        attempt: row.attempt, queuedAt: row.queuedAt, updatedAt: row.queuedAt, status: 'queued', receipts: []});
    } else {
      const attempt = state.attempts.find(item => item.deliveryId === row.deliveryId), receipt = row.receipt;
      if (!attempt || row.eventId !== eventId || row.eventFingerprint !== state.eventFingerprint ||
          row.attempt !== attempt.attempt || row.queuedAt !== attempt.queuedAt || row.asOf < attempt.updatedAt ||
          !receipt || !statuses.has(receipt.status) || receipt.receiverConfirmed !== false ||
          receipt.gatewayAccepted !== (receipt.status === 'gateway-accepted') ||
          store.digest(receipt) !== store.digest(normalizeRiskReceipt({status: receipt.status})))
        throw Error('修复通知回执缺少原预留或合法归一化证据');
      if (attempt.receipts.some(old => old.signature === store.digest(receipt))) throw Error('修复通知同回执重复入档');
      attempt.receipts.push({...receipt, at: row.asOf, signature: store.digest(receipt)});
      attempt.updatedAt = row.asOf; attempt.status = statusOf(attempt.receipts);
    }
  }
  return state;
}

function createRepairNoticeJournal({root, clock = Date.now, isPrimary = () => false} = {}) {
  const rootPath = store.privateRoot(root);
  const nowOf = value => {
    const current = clock(), now = value === undefined ? current : value;
    if (!timeOk(current) || !timeOk(now) || now > current || current > Date.now())
      throw Error('修复通知记录时点无效');
    return now;
  };
  const directory = eventId => {
    if (!eventIdOk(eventId)) throw Error('修复通知事件ID无效');
    store.privateRoot(rootPath);
    return path.join(rootPath, store.digest(eventId));
  };
  function load(eventId, asOf) {
    // Read the entire retained chain, then check the clock. Filtering by a
    // rolled-back asOf before checking could hide a reservation and send twice.
    const dir = store.privateRoot(directory(eventId)), guard = path.join(dir, 'workspace.guard');
    const openGuard = () => fs.openSync(guard, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    let fd;
    try { fd = openGuard(); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      let entries;
      try { entries = fs.readdirSync(dir); } catch (failure) {
        if (failure.code === 'ENOENT') return decode([], eventId, asOf);
        throw failure;
      }
      if (!entries.length) return decode([], eventId, asOf);
      if (!entries.includes('workspace.guard')) {
        // Some imported histories have no permanent guard. Preserve the strict
        // reader and all its errors. Recheck if a current writer introduced one.
        const legacy = store.readEvents(dir);
        try { fd = openGuard(); } catch (failure) {
          if (failure.code !== 'ENOENT') throw failure;
          return decode(legacy, eventId, asOf);
        }
      } else fd = openGuard();
    }
    try {
      const stat = {bigint:true}, original = fs.fstatSync(fd, stat);
      function checkGuard() {
        const named = fs.lstatSync(guard, stat), opened = fs.fstatSync(fd, stat);
        if (!original.isFile() || original.nlink !== 1n || original.size !== 0n || (original.mode & 0o077n) !== 0n ||
            ['dev','ino','mode','nlink','size','mtimeNs','ctimeNs'].some(k => original[k] !== named[k] || original[k] !== opened[k]))
          throw Error('修复通知读锁身份无效');
      }
      checkGuard();
      // Share the writer's permanent kernel guard only while reading. This
      // covers link publication and stage cleanup without retrying evidence errors.
      const lock = spawnSync('flock', ['-s', '-w', '0.15', '3'], {stdio:['ignore','ignore','ignore',fd], timeout:500});
      if (lock.error || lock.status !== 0) throw Error('修复通知读锁无法确认');
      checkGuard();
      const state = decode(store.readEvents(dir), eventId, asOf);
      checkGuard();
      return state;
    } finally { fs.closeSync(fd); }
  }
  function read(eventId, {asOf} = {}) {
    const now = nowOf(asOf);
    return projection(load(eventId, now), now);
  }
  function denied(view, reason) {
    return {...view, reserved: false, reason, deliveryId: view.latest?.deliveryId ?? null,
      attempt: view.latest?.attempt ?? null, queuedAt: view.latest?.queuedAt ?? null};
  }
  function admission(state, ref, now) {
    const view = projection(state, now);
    if (state.eventFingerprint !== null && state.eventFingerprint !== store.digest(ref))
      throw Error('同修复通知事件ID的原始依据发生冲突');
    if (['candidate', 'confirmed'].includes(ref.kind) &&
        (ref.lifecycle !== 'active' || ref.validUntil === null || now >= ref.validUntil))
      return denied(view, 'original-repair-signal-expired-or-inactive');
    if (view.attemptCount && view.status !== 'gateway-rejected') return denied(view, 'original-delivery-not-safe-to-repeat');
    if (view.attemptCount >= MAX_ATTEMPTS) return denied(view, 'original-delivery-attempt-limit');
    if (view.retryAt !== null && now < view.retryAt) return denied(view, 'original-delivery-retry-cooldown');
    return null;
  }
  function reserve(event, {asOf} = {}) {
    const now = nowOf(asOf), ref = referenceOf(event, now), state = load(ref.eventId, now);
    const blocked = admission(state, ref, now);
    if (blocked) return blocked;
    if (isPrimary() !== true) return denied(projection(state, now), 'replica-read-only');
    const fingerprint = store.digest(ref), attempt = state.attempts.length + 1;
    const deliveryId = store.digest([DOMAIN, ref.eventId, fingerprint, attempt]);
    const payload = {schemaVersion: 1, domain: DOMAIN, action: 'reserved', asOf: now,
      event: ref, eventFingerprint: fingerprint, attempt, deliveryId, queuedAt: now};
    try {
      store.privateRoot(rootPath, true);
      store.appendEvent(directory(ref.eventId), 'diagnostic', payload, {
        requestId: 'reserve-' + deliveryId, expectedRevision: state.revision, now,
        beforeCommit: () => isPrimary() === true && nowOf() >= now,
        beforeCommitLocked: ({events}) => admission(decode(events, ref.eventId, now), ref, now) === null
      });
    } catch (error) {
      // Concurrent processes may prepare the same attempt at different times.
      // The existing locked CAS admits one; losers read its durable result.
      if (!/版本冲突|同请求ID内容冲突|^账户正在处理其他请求$/.test(error.message) && error.code !== 'WORKSPACE_AUTHORIZATION') throw error;
      const at = nowOf(), latest = load(ref.eventId, at);
      if (latest.eventFingerprint !== null && latest.eventFingerprint !== fingerprint) throw error;
      return denied(projection(latest, at), isPrimary() !== true ? 'replica-read-only' :
        /账户正在处理/.test(error.message) ? 'original-delivery-journal-busy' : 'original-delivery-reserved-concurrently');
    }
    const view = read(ref.eventId);
    if (view.status !== 'queued') return denied(view, 'original-delivery-not-safe-to-repeat');
    return {...view, reserved: true, reason: 'durable-reservation-before-original-sender', deliveryId, attempt, queuedAt: now};
  }
  function recordReceipt(reservation, receipt, {asOf} = {}) {
    const firstAt = nowOf(asOf), eventId = reservation?.eventId;
    if (!eventIdOk(eventId) || !hashOk(reservation?.deliveryId) || !hashOk(reservation?.eventFingerprint))
      throw Error('修复通知回执缺少预留引用');
    const normalized = normalizeRiskReceipt(receipt), signature = store.digest(normalized);
    // Only three normalized outcomes can exist for each of at most three
    // attempts. A bounded CAS retry preserves conflicting simultaneous receipts
    // without a second queue, timer, transport retry or unbounded busy loop.
    for (let retry = 0; retry < 12; retry++) {
      const now = retry ? nowOf() : firstAt;
      const state = load(eventId, now), attempt = state.attempts.find(item => item.deliveryId === reservation.deliveryId);
      if (!attempt || attempt.eventFingerprint !== reservation.eventFingerprint ||
          attempt.attempt !== reservation.attempt || attempt.queuedAt !== reservation.queuedAt)
        throw Error('修复通知回执不属于原预留');
      if (attempt.receipts.some(old => old.signature === signature)) return {...projection(state, now), recorded: false};
      if (isPrimary() !== true) return {...projection(state, now), recorded: false, reason: 'replica-read-only'};
      const payload = {schemaVersion: 1, domain: DOMAIN, action: 'receipt', asOf: now,
        eventId, eventFingerprint: attempt.eventFingerprint, attempt: attempt.attempt,
        deliveryId: attempt.deliveryId, queuedAt: attempt.queuedAt, receipt: normalized};
      try {
        store.appendEvent(directory(eventId), 'diagnostic', payload, {
          requestId: 'receipt-' + store.digest([attempt.deliveryId, normalized]), expectedRevision: state.revision, now,
          beforeCommit: () => isPrimary() === true && nowOf() >= now,
          beforeCommitLocked: ({events}) => {
            const live = decode(events, eventId, now), retained = live.attempts.find(item => item.deliveryId === attempt.deliveryId);
            return !!retained && retained.eventFingerprint === attempt.eventFingerprint;
          }
        });
        return {...read(eventId), recorded: true};
      } catch (error) {
        if (!/版本冲突|同请求ID内容冲突|^账户正在处理其他请求$/.test(error.message) && error.code !== 'WORKSPACE_AUTHORIZATION') throw error;
        const at = nowOf(), latest = load(eventId, at);
        const retained = latest.attempts.find(item => item.deliveryId === attempt.deliveryId);
        if (retained?.receipts.some(old => old.signature === signature)) return {...projection(latest, at), recorded: false};
        if (isPrimary() !== true) return {...projection(latest, at), recorded: false, reason: 'replica-read-only'};
        if (retry === 11 || error.code === 'WORKSPACE_AUTHORIZATION') throw error;
      }
    }
  }
  return {reserve, recordReceipt, read};
}

module.exports = {DOMAIN, RETRY_COOLDOWN_MS, QUEUE_CONFIRMATION_MS, MAX_ATTEMPTS, createRepairNoticeJournal};

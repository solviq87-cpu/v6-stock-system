'use strict';

// Candidate archive tests use one temporary pushgov document and the original
// atomicWrite implementation. This harness is not production server wiring.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { withAccountLock } = require('../src/core/account-process-lock');
const { normalizeAssistantDispatchPolicy } = require('../src/server/investment-assistant-runtime');
const { normalizeRecord } = require('../src/server/assistant-dispatch-index');
const historyModule = require.resolve('../src/server/assistant-delivery-history');
const { SCOPE, MAX_HISTORY_ROWS, MAX_HISTORY_BYTES, normalizeAssistantDeliveryHistory: normalize,
  beginAssistantDeliveryHistory: begin, appendAssistantDeliveryHistory: append,
  readAssistantDeliveryHistory: read } = require(historyModule);
const DAY = '2026-11-30', AT = Date.parse(DAY + 'T08:50:00+08:00'), DAY_MS = 86400000;
const clone = value => JSON.parse(JSON.stringify(value));
const hash = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const index = (day = DAY, rows = []) => ({ version: 1, day, entries: Object.fromEntries(rows.map(row => [row.eventId, row])) });
function record({ day = DAY, reportKey = 'premarket', at = AT + 1, scoped = true } = {}) {
  const eventId = hash('investment-assistant:' + day + ':' + reportKey), messageId = hash('isolated-history:' + eventId);
  const expiresAt = at + 300000;
  const raw = { decision: 'allow', ruleVersion: 'isolated-history-v1', eventId, category: 'B', priority: 'P3',
    expiresAt, privacy: 'private', reasonCodes: [] };
  if (scoped) Object.assign(raw, { sourceKind: 'repository-rule-catalog', sourcePolicy: {
    schemaVersion: 1, messageId, category: 'B01', priority: 'P3', generatedAt: at, expiresAt,
    eventId, eventVersion: 1, phase: 'first', severity: 'info', privateChannel: true,
    sensitiveKind: 'private', bypassOrdinaryQuota: false, urgent: false, purpose: 'report' },
    deliveryScope: { schemaVersion: 1, userId: 'isolated-history-user', accountId: null, eventVersion: 1, change: 'first' } });
  const row = normalizeRecord({ schemaVersion: 1, eventId, messageId, reportKey, day, createdAt: at, at, expiresAt,
    sourceRefs: [], policy: normalizeAssistantDispatchPolicy(raw, eventId, at), gatewayAccepted: null,
    receiverConfirmed: false, sequence: 1, status: 'queued', reason: 'queued' });
  assert.ok(row); return row;
}
function transition(previous, status, at = previous.at + 1) {
  const map = { sending: ['dispatch-persisted', null], unknown: ['transport-unknown', null],
    'gateway-accepted': ['gateway-accepted', true], failed: ['gateway-rejected', false],
    revoked: ['dispatch-recheck-blocked', false], expired: ['dispatch-expired-before-send', false] };
  const [reason, gatewayAccepted] = map[status];
  return { ...previous, sequence: previous.sequence + 1, at, status, reason, gatewayAccepted };
}
function expected(value) { return { revision: value.revision, digest: value.digest }; }
function add(value, previousIndex, row, nextIndex = index(row.day, [row]), at = row.at) {
  return append(value, { previousIndex, nextIndex, record: row, at, expected: expected(value) });
}
function reseal(value) { const { digest, ...payload } = value; return { ...payload, digest: hash(payload) }; }
function temporary(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-assistant-history-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root;
}
const serverSource = fs.readFileSync(path.resolve(__dirname, '../server.js'), 'utf8');
const atomicStart = serverSource.indexOf('function atomicWrite(file, text, onFailure) {');
const atomicEnd = serverSource.indexOf('// ⛔ 落盘失败统一留痕', atomicStart);
assert.ok(atomicStart >= 0 && atomicEnd > atomicStart);
const atomicSource = serverSource.slice(atomicStart, atomicEnd);
function seed(root, initialIndex = index()) {
  const document = { day: DAY.replace(/-/g, ''), total: 3, codes: [], modDay: { day: DAY.replace(/-/g, ''), n: { pool: 3 } },
    fastin: [], messageQuota: { version: 1, day: DAY.replace(/-/g, ''), total: 2, by: { summary: 2 }, blocked: 0 },
    assistantMessages: initialIndex, retainedLegacy: { marker: 'keep-original-domain' } };
  fs.writeFileSync(path.join(root, 'pushgov.json'), JSON.stringify(document), { mode: 0o600 }); return document;
}
function writer(root) {
  const file = path.join(root, 'pushgov.json');
  let observed = fs.readFileSync(file, 'utf8'), blocked = false, fault = '', wrote = false;
  const io = { ...fs,
    writeFileSync(...args) { if (fault === 'write') throw Error('isolated write failure'); return fs.writeFileSync(...args); },
    renameSync(...args) { fs.renameSync(...args); wrote = true; if (fault === 'after-rename') throw Error('isolated rename acknowledgement failure'); },
    fsyncSync(fd) {
      if (fault === (fs.fstatSync(fd).isDirectory() ? 'directory-sync' : 'file-sync')) throw Error('isolated sync failure');
      return fs.fsyncSync(fd);
    },
    readFileSync(...args) { if (fault === 'readback' && wrote) return '{}'; return fs.readFileSync(...args); }
  };
  const atomic = new Function('fs', 'console', 'require', atomicSource + '\nreturn atomicWrite;')(io, { error() {} }, require('node:module').createRequire(require.resolve('../server.js')));
  return {
    file, document: () => JSON.parse(fs.readFileSync(file, 'utf8')),
    fault(value) { fault = value; wrote = false; },
    commit(candidate) {
      if (blocked || candidate?.ok !== true) return false;
      try {
        return withAccountLock(file, () => {
          const currentText = fs.readFileSync(file, 'utf8');
          if (currentText !== observed) throw Error('observed document changed');
          const current = JSON.parse(currentText), old = current.assistantHistory;
          if (candidate.expected.absent === true ? Object.hasOwn(current, 'assistantHistory') :
            !old || candidate.expected.revision !== old.revision || candidate.expected.digest !== old.digest)
            throw Error('archive CAS conflict');
          if (!normalize(candidate.history, { index: candidate.index })) throw Error('invalid candidate');
          const next = { ...current, assistantMessages: candidate.index, assistantHistory: candidate.history };
          const text = JSON.stringify(next);
          if (atomic(file, text) !== true) throw Error('unconfirmed atomic write');
          const fd = fs.openSync(file, 'r'); try { io.fsyncSync(fd); } finally { fs.closeSync(fd); }
          const dir = fs.openSync(root, 'r'); try { io.fsyncSync(dir); } finally { fs.closeSync(dir); }
          if (io.readFileSync(file, 'utf8') !== text) throw Error('unconfirmed readback');
          observed = text; return true;
        });
      } catch { blocked = true; return false; }
    }
  };
}
function capture(t, initialIndex = index()) {
  const root = temporary(t), original = seed(root, initialIndex), store = writer(root);
  const started = begin({ index: initialIndex, at: AT });
  assert.equal(started.ok, true); assert.equal(store.commit(started), true);
  return { root, original, store, started };
}
function capturedRead(store, fromAt = AT, throughAt) {
  const doc = store.document();
  return read(doc.assistantHistory, { index: doc.assistantMessages, fromAt,
    throughAt: throughAt ?? doc.assistantHistory.coverage.throughAt });
}

test('missing archives and incomplete legacy logs never become an empty complete history', () => {
  for (const raw of [undefined, null, [], { records: [] }, { pushLog: [] }]) {
    const result = read(raw, { index: index(), fromAt: AT, throughAt: AT });
    assert.equal(result.ok, false); assert.equal(result.rows, undefined); assert.equal(result.wholeHistoryComplete, false);
  }
  for (const source of [undefined, null, {}, { ...index(), entries: { damaged: true } }])
    assert.equal(begin({ index: source, at: AT }).ok, false);
});

test('explicit cutover establishes only a bounded observed range, with earlier history unknown', t => {
  const { store } = capture(t), result = capturedRead(store);
  assert.equal(result.ok, true); assert.deepEqual(result.rows, []);
  assert.equal(result.scope, SCOPE); assert.equal(result.wholeHistoryComplete, false);
  assert.equal(result.coverage.priorHistory, 'unknown'); assert.equal(result.completeForRequestedRange, true);
  assert.equal(capturedRead(store, AT - 1).reason, 'ASSISTANT_CAPTURE_RANGE_UNPROVEN');
  assert.equal(capturedRead(store, AT, AT + 1).reason, 'ASSISTANT_CAPTURE_RANGE_UNPROVEN');
  const doc = store.document();
  assert.equal(read(doc.assistantHistory, { index: doc.assistantMessages }).reason, 'ASSISTANT_CAPTURE_RANGE_REQUIRED');
  assert.equal(read(doc.assistantHistory, { fromAt: AT, throughAt: AT }).ok, false);
});

test('cross-day states survive atomic readback, a cleared UI log and an independent process', t => {
  const { store, original } = capture(t);
  let doc = store.document();
  for (const [day, at, outcome] of [[DAY, AT + 1, 'unknown'], ['2026-12-01', AT + DAY_MS + 1, 'gateway-accepted']]) {
    const queued = record({ day, at }), sending = transition(queued, 'sending'), final = transition(sending, outcome);
    for (const row of [queued, sending, final]) {
      const candidate = add(doc.assistantHistory, doc.assistantMessages, row);
      assert.equal(candidate.ok, true); assert.equal(store.commit(candidate), true); doc = store.document();
    }
  }
  fs.writeFileSync(path.join(path.dirname(store.file), 'pushlog.json'), '[]');
  assert.equal(doc.assistantHistory.records.length, 6); assert.equal(doc.assistantMessages.day, '2026-12-01');
  assert.deepEqual(doc.messageQuota, original.messageQuota); assert.deepEqual(doc.retainedLegacy, original.retainedLegacy);
  assert.equal(doc.total, original.total); assert.deepEqual(doc.modDay, original.modDay);
  const child = spawnSync(process.execPath, ['-e',
    `const fs=require('node:fs'),h=require(process.argv[1]),d=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));process.stdout.write(JSON.stringify(h.readAssistantDeliveryHistory(d.assistantHistory,{index:d.assistantMessages,fromAt:${AT},throughAt:d.assistantHistory.coverage.throughAt})));`,
    historyModule, store.file], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  const restored = JSON.parse(child.stdout);
  assert.equal(restored.ok, true); assert.deepEqual(restored.rows.map(row => row.status), ['unknown', 'accepted']);
  assert.equal(restored.wholeHistoryComplete, false);
});

test('legacy rows without ownership remain stored and readable as metadata but cannot provide rule history', t => {
  const legacy = record({ at: AT - 1, scoped: false }), originalIndex = index(DAY, [legacy]);
  const { store } = capture(t, originalIndex), doc = store.document();
  const normalized = normalize(doc.assistantHistory, { index: doc.assistantMessages });
  assert.ok(normalized); assert.deepEqual(normalized.legacyIndex, originalIndex);
  const result = capturedRead(store);
  assert.equal(result.ok, false); assert.equal(result.reason, 'ASSISTANT_DELIVERY_SCOPE_MISSING');
  assert.equal(result.rows, undefined); assert.equal(normalized.legacyIndex.entries[legacy.eventId].policy.deliveryScope, undefined);
});

for (const outcome of ['failed', 'revoked']) test('pre-cutover pending reservation stays unknown after ' + outcome, t => {
  const queued = record({ at: AT - 2 }), { store } = capture(t, index(DAY, [queued]));
  const sending = transition(queued, 'sending', AT + 1), final = transition(sending, outcome, AT + 2);
  for (const row of [sending, final]) {
    const doc = store.document(); assert.equal(store.commit(add(doc.assistantHistory, doc.assistantMessages, row)), true);
  }
  const doc = store.document(); assert.equal(doc.assistantHistory.records.at(-1).status, outcome);
  assert.equal(capturedRead(store).rows[0].status, 'unknown');
  assert.equal(capturedRead(store, AT, AT).rows[0].status, 'unknown');
});

test('an actual accepted receipt keeps its meaning while earlier queries retain the prior unknown', t => {
  const queued = record({ at: AT - 2 }), sending = transition(queued, 'sending', AT - 1);
  const { store } = capture(t, index(DAY, [sending])), accepted = transition(sending, 'gateway-accepted', AT + 1);
  const doc = store.document(); assert.equal(store.commit(add(doc.assistantHistory, doc.assistantMessages, accepted)), true);
  assert.equal(capturedRead(store).rows[0].status, 'accepted');
  assert.equal(capturedRead(store, AT, AT).rows[0].status, 'unknown');
  assert.equal(capturedRead(store).rows[0].status === 'receiver-confirmed', false);
});

test('a captured rejection chain remains rejected and does not keep its earlier queued phase', t => {
  const { store } = capture(t), queued = record(), sending = transition(queued, 'sending');
  for (const row of [queued, sending, transition(sending, 'failed')]) {
    const doc = store.document(); assert.equal(store.commit(add(doc.assistantHistory, doc.assistantMessages, row)), true);
  }
  assert.equal(capturedRead(store).rows[0].status, 'rejected');
});

test('a late historical receipt is retained without replacing the current-day index or quota', t => {
  const { store } = capture(t), first = record();
  for (const row of [first, transition(first, 'sending'), record({ day: '2026-12-01', at: AT + DAY_MS })]) {
    const doc = store.document(); assert.equal(store.commit(add(doc.assistantHistory, doc.assistantMessages, row)), true);
  }
  const doc = store.document(), late = transition(transition(first, 'sending'), 'gateway-accepted', AT + DAY_MS + 1);
  const candidate = add(doc.assistantHistory, doc.assistantMessages, late, doc.assistantMessages);
  assert.equal(store.commit(candidate), true);
  assert.deepEqual(store.document().assistantMessages, doc.assistantMessages);
  assert.deepEqual(store.document().messageQuota, doc.messageQuota);
  assert.deepEqual(capturedRead(store).rows.map(row => row.status), ['accepted', 'queued']);
});

test('only an explicit same-index checkpoint extends coverage; duplicate transitions are idempotent', () => {
  const started = begin({ index: index(), at: AT }), queued = record();
  const queuedState = add(started.history, started.index, queued);
  const duplicate = add(queuedState.history, queuedState.index, queued, queuedState.index, AT + 100);
  assert.equal(duplicate.ok, true); assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.history.digest, queuedState.history.digest);
  const checkpoint = append(queuedState.history, { previousIndex: queuedState.index, nextIndex: queuedState.index,
    record: null, at: AT + 100, expected: expected(queuedState.history) });
  assert.equal(checkpoint.ok, true); assert.equal(checkpoint.history.coverage.throughAt, AT + 100);
  assert.equal(checkpoint.history.records.length, 1);
  assert.equal(append(checkpoint.history, { previousIndex: checkpoint.index, nextIndex: index('2026-12-01'),
    record: null, at: AT + DAY_MS, expected: expected(checkpoint.history) }).ok, false);
});

test('stale CAS, clock rollback, missed transitions and changing an event owner all fail without modifying the archive', () => {
  const started = begin({ index: index(), at: AT }), queued = record(), saved = add(started.history, started.index, queued);
  const sending = transition(queued, 'sending'), before = JSON.stringify(saved.history);
  const changed = clone(sending); changed.policy.deliveryScope.userId = 'another-user';
  const cases = [
    { record: sending, nextIndex: index(DAY, [sending]), at: sending.at, expected: expected(started.history) },
    { record: null, nextIndex: saved.index, at: AT - 1, expected: expected(saved.history) },
    { record: { ...sending, sequence: 4 }, nextIndex: index(DAY, [{ ...sending, sequence: 4 }]), at: sending.at, expected: expected(saved.history) },
    { record: changed, nextIndex: index(DAY, [changed]), at: changed.at, expected: expected(saved.history) }
  ];
  for (const values of cases) assert.equal(append(saved.history, { previousIndex: saved.index, ...values }).ok, false);
  assert.equal(JSON.stringify(saved.history), before);
});

test('an old writer advancing only the daily index cannot silently resume complete coverage', t => {
  const { store } = capture(t), doc = store.document(), nextDay = record({ day: '2026-12-01', at: AT + DAY_MS });
  doc.assistantMessages = index('2026-12-01', [nextDay]); fs.writeFileSync(store.file, JSON.stringify(doc));
  assert.equal(normalize(doc.assistantHistory, { index: doc.assistantMessages }), null);
  const result = read(doc.assistantHistory, { index: doc.assistantMessages, fromAt: AT, throughAt: AT });
  assert.equal(result.ok, false); assert.equal(result.rows, undefined);
  assert.equal(append(doc.assistantHistory, { previousIndex: doc.assistantMessages, nextIndex: doc.assistantMessages,
    record: null, at: AT + DAY_MS, expected: expected(doc.assistantHistory) }).ok, false);
});

test('archive deletion, trimming, checksum damage and resealed illegal chains cannot certify an empty history', t => {
  const { store } = capture(t), queued = record(), sending = transition(queued, 'sending');
  for (const row of [queued, sending]) {
    const doc = store.document(); assert.equal(store.commit(add(doc.assistantHistory, doc.assistantMessages, row)), true);
  }
  const doc = store.document(), damaged = [];
  const trimmed = clone(doc.assistantHistory); trimmed.records.shift(); damaged.push(trimmed, reseal(trimmed));
  const empty = clone(doc.assistantHistory); empty.records = []; damaged.push(empty);
  const wrongDigest = clone(doc.assistantHistory); wrongDigest.digest = '0'.repeat(64); damaged.push(wrongDigest);
  const hidden = clone(doc.assistantHistory); hidden.privateBody = 'never accepted'; damaged.push(hidden);
  for (const raw of [undefined, ...damaged]) {
    const result = read(raw, { index: doc.assistantMessages, fromAt: AT, throughAt: sending.at });
    assert.equal(result.ok, false); assert.equal(result.rows, undefined);
  }
  const stale = writer(path.dirname(store.file));
  delete doc.assistantHistory; fs.writeFileSync(store.file, JSON.stringify(doc));
  assert.equal(stale.commit(begin({ index: doc.assistantMessages, at: sending.at })), false);
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(store.file, 'utf8')), 'assistantHistory'), false,
    'an observed deletion is not automatically overwritten with a new empty capture');
});

for (const fault of ['write', 'after-rename', 'file-sync', 'directory-sync', 'readback'])
  test('unconfirmed ' + fault + ' blocks acknowledgement and further writes while retaining recoverable metadata', t => {
    const { store } = capture(t), doc = store.document(), queued = record();
    const candidate = add(doc.assistantHistory, doc.assistantMessages, queued);
    store.fault(fault); assert.equal(store.commit(candidate), false);
    store.fault(''); assert.equal(store.commit(candidate), false);
    const restarted = writer(path.dirname(store.file)), restored = restarted.document();
    assert.ok(normalize(restored.assistantHistory, { index: restored.assistantMessages }));
    // A missed rename acknowledgement can leave a whole new record. Earlier
    // faults and failed sync/readback retain the previous verified version.
    assert.equal(restored.assistantHistory.records.length, fault === 'after-rename' ? 1 : 0);
    assert.deepEqual(restored.messageQuota, doc.messageQuota); assert.deepEqual(restored.retainedLegacy, doc.retainedLegacy);
    if (fault === 'after-rename') assert.equal(capturedRead(restarted).rows[0].status, 'queued');
  });

test('a second process cannot write while the existing stable guard is held', t => {
  const { store } = capture(t), saved = fs.readFileSync(store.file, 'utf8');
  withAccountLock(store.file, () => {
    const child = spawnSync(process.execPath, ['-e',
      `const fs=require('node:fs'),{withAccountLock}=require(process.argv[1]);try{withAccountLock(process.argv[2],()=>fs.writeFileSync(process.argv[2],'invalid'));process.exitCode=2;}catch{process.stdout.write('blocked');}`,
      require.resolve('../src/core/account-process-lock'), store.file], { encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, 'blocked');
  });
  assert.equal(fs.readFileSync(store.file, 'utf8'), saved);
});

test('a damaged original document is preserved without reconstructing history from an empty log', t => {
  const { store } = capture(t), doc = store.document();
  const candidate = append(doc.assistantHistory, { previousIndex: doc.assistantMessages,
    nextIndex: doc.assistantMessages, record: null, at: AT + 1, expected: expected(doc.assistantHistory) });
  fs.writeFileSync(store.file, '{damaged');
  fs.writeFileSync(path.join(path.dirname(store.file), 'pushlog.json'), '[]');
  assert.equal(store.commit(candidate), false);
  assert.equal(writer(path.dirname(store.file)).commit(candidate), false);
  assert.equal(fs.readFileSync(store.file, 'utf8'), '{damaged');
});

test('capacity exhaustion rejects new metadata without trimming any accepted or unknown reservation', () => {
  const reports = ['premarket', 'auction', 'noon', 'close', 'evening'], records = [];
  for (let n = 0; records.length < MAX_HISTORY_ROWS; n++) {
    const at = AT + Math.floor(n / reports.length) * DAY_MS + 1 + 3 * (n % reports.length);
    const day = new Date(at + 8 * 3600000).toISOString().slice(0, 10);
    const queued = record({ day, reportKey: reports[n % reports.length], at }); records.push(queued);
    if (n < 2) {
      const sending = transition(queued, 'sending');
      records.push(sending, transition(sending, n === 0 ? 'unknown' : 'gateway-accepted'));
    }
  }
  const last = records.at(-1), currentIndex = index(last.day, records.filter(row => row.day === last.day));
  const full = reseal({ schemaVersion: 1, scope: SCOPE, revision: records.length + 1,
    coverage: { fromAt: AT, throughAt: last.at, priorHistory: 'unknown' }, legacyIndex: index(),
    records, indexDigest: hash(currentIndex) });
  assert.ok(normalize(full, { index: currentIndex }));
  const before = full.digest, sending = transition(last, 'sending');
  const nextIndex = index(last.day, Object.values(currentIndex.entries).map(row => row.eventId === last.eventId ? sending : row));
  const result = add(full, currentIndex, sending, nextIndex);
  assert.equal(result.ok, false); assert.equal(result.reason, 'ASSISTANT_CAPTURE_CAPACITY_EXCEEDED');
  assert.equal(result.rows, undefined); assert.equal(full.records.length, MAX_HISTORY_ROWS); assert.equal(full.digest, before);
  assert.equal(full.records[2].status, 'unknown'); assert.equal(full.records[5].status, 'gateway-accepted');
});

test('bounded source metadata cannot exceed the byte budget before reaching the row budget', () => {
  const reports = ['premarket', 'auction', 'noon', 'close', 'evening'], sourceIds = Array.from({ length: 64 }, (_, n) => hash('isolated-source-' + n));
  const records = Array.from({ length: 2000 }, (_, n) => {
    const at = AT + Math.floor(n / reports.length) * DAY_MS + 1 + n % reports.length;
    const day = new Date(at + 8 * 3600000).toISOString().slice(0, 10);
    return { ...record({ day, reportKey: reports[n % reports.length], at }), sourceRefs: sourceIds.map(sourceId =>
      ({ kind: 'market', sourceId, sourceAt: at, receivedAt: at, tradeDate: day })) };
  });
  const snapshot = count => {
    const rows = records.slice(0, count), last = rows.at(-1), currentIndex = index(last.day, rows.filter(row => row.day === last.day));
    const value = reseal({ schemaVersion: 1, scope: SCOPE, revision: rows.length + 1,
      coverage: { fromAt: AT, throughAt: last.at, priorHistory: 'unknown' }, legacyIndex: index(),
      records: rows, indexDigest: hash(currentIndex) });
    return { value, currentIndex, bytes: Buffer.byteLength(JSON.stringify(value)) };
  };
  assert.ok(snapshot(records.length).bytes > MAX_HISTORY_BYTES);
  let low = 1, high = records.length;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (snapshot(middle).bytes <= MAX_HISTORY_BYTES) low = middle; else high = middle;
  }
  const prior = snapshot(low), over = snapshot(high);
  assert.ok(normalize(prior.value, { index: prior.currentIndex }));
  assert.equal(normalize(over.value, { index: over.currentIndex }), null);
  const result = add(prior.value, prior.currentIndex, records[low], over.currentIndex);
  assert.equal(result.ok, false); assert.equal(result.reason, 'ASSISTANT_CAPTURE_CAPACITY_EXCEEDED');
  assert.equal(prior.value.records.length, low); assert.equal(result.history, undefined);
});


test('scheduled rule history requires the entire original China day and an explicit durable checkpoint', t => {
  const {prepareScheduledRuleHistoryCheckpoint:checkpoint,readScheduledReportRuleHistory:readReport}=require(historyModule);
  const {store}=capture(t);
  const day='2026-12-01',now=AT+DAY_MS,report={key:'premarket',day,dueAt:now,expiresAt:now+300000,
    dedupeKey:'investment-assistant:'+day+':premarket'},eventId=hash(report.dedupeKey);
  const readStored=()=>{const doc=store.document();return readReport(doc.assistantHistory,{index:doc.assistantMessages,report,eventId,now});};
  assert.equal(readStored().ok,false,'no persisted daily coverage checkpoint');
  const original=store.document(),candidate=checkpoint(original.assistantHistory,{index:original.assistantMessages,report,eventId,now});
  assert.equal(candidate.ok,true);assert.equal(candidate.idempotent,undefined);
  assert.equal(candidate.history.records.length,0);
  assert.deepEqual(store.document(),original,'preparation is read-only until original writer commits');
  assert.equal(store.commit(candidate),true);
  const verified=readStored();assert.equal(verified.ok,true);assert.equal(verified.eventId,eventId);
  assert.equal(verified.reportDay,day);assert.equal(verified.readAt,now);
  assert.deepEqual(verified.rows,[]);assert.equal(verified.wholeHistoryComplete,false);
  const persisted=store.document(),again=checkpoint(persisted.assistantHistory,{index:persisted.assistantMessages,report,eventId,now:now+1});
  assert.equal(again.idempotent,true);assert.equal(again.history.digest,persisted.assistantHistory.digest);
  assert.deepEqual(store.document(),persisted);
  const first=record({day,at:now+1}),next=index(day,[first]);
  const appended=add(persisted.assistantHistory,persisted.assistantMessages,first,next);
  assert.equal(store.commit(appended),true);
  const after=store.document(),projected=readReport(after.assistantHistory,{index:after.assistantMessages,report,eventId,now:now+2});
  assert.equal(projected.ok,true);assert.equal(projected.rows.length,1);assert.equal(projected.rows[0].status,'queued');
  assert.equal(projected.requestedRange.throughAt,now+1,'read does not inflate captured cutoff');
  assert.equal(projected.readAt,now+2);assert.deepEqual(store.document(),after);
});

test('scheduled history never treats a midday cutover, mismatched event or damaged original index as complete', t => {
  const {prepareScheduledRuleHistoryCheckpoint:checkpoint,readScheduledReportRuleHistory:readReport}=require(historyModule);
  const {store}=capture(t),doc=store.document();
  const report={key:'premarket',day:DAY,dueAt:AT,expiresAt:AT+300000,dedupeKey:'investment-assistant:'+DAY+':premarket'};
  const eventId=hash(report.dedupeKey),args={index:doc.assistantMessages,report,eventId,now:AT};
  for(const run of [checkpoint,readReport]){
    assert.equal(run(doc.assistantHistory,args).ok,false,'midday cutover must not prove earlier shifted schedule');
    assert.equal(run(doc.assistantHistory,{...args,eventId:'a'.repeat(64)}).ok,false);
    assert.equal(run(doc.assistantHistory,{...args,now:report.expiresAt}).ok,false);
    assert.equal(run(doc.assistantHistory,{...args,index:{...doc.assistantMessages,day:'2026-12-01'}}).ok,false);
    assert.equal(run(doc.assistantHistory,{...args,index:undefined}).ok,false);
  }
  assert.deepEqual(store.document(),doc);
});


test('original server history adapter persists only an explicit scheduler checkpoint and rejects unconfirmed writes or clock rollback',t=>{
  const source=serverSource.slice(serverSource.indexOf('function readInvestmentAssistantRuleHistory('),
    serverSource.indexOf('function assistantDeliveryArchiveStatus()'));
  assert.ok(source.includes('function prepareInvestmentAssistantRuleHistory('));
  const day='2026-12-01',now=AT+DAY_MS,report={key:'premarket',day,dueAt:now,expiresAt:now+300000,
    dedupeKey:'investment-assistant:'+day+':premarket'},eventId=hash(report.dedupeKey);
  function actualHelpers(store,{replica=false,unconfirmed=false,clock=now}={}){
    const doc=store.document(),state={assistantHistory:doc.assistantHistory,document:doc};let writes=0;
    const readStored=()=>{
      if(state.assistantHistoryBlocked)throw Error('blocked');
      const saved=store.document();return {history:saved.assistantHistory,index:saved.assistantMessages};
    };
    const save=()=>{
      writes++;
      if(unconfirmed)return false;
      const candidate={ok:true,history:state.assistantHistory,index:state.document.assistantMessages,
        expected:expected(state.document.assistantHistory)};
      if(!store.commit(candidate))return false;
      state.document=store.document();return true;
    };
    const helpers=new Function('require','isReplica','storedAssistantDeliveryHistory','_pushGovPersistence','savePushGov','Date',
      source+'\nreturn {read:readInvestmentAssistantRuleHistory,prepare:prepareInvestmentAssistantRuleHistory};')(
        ()=>require(historyModule),()=>replica,readStored,state,save,{now:()=>clock});
    return {...helpers,state,writes:()=>writes};
  }
  const {store}=capture(t),h=actualHelpers(store);
  assert.equal(h.read({eventId},{report,now}).ok,false);assert.equal(h.writes(),0);
  assert.equal(h.prepare(report,eventId,now),true);assert.equal(h.writes(),1);
  assert.equal(h.read({eventId},{report,now}).ok,true);assert.equal(h.writes(),1);
  assert.equal(h.prepare(report,eventId,now),true);assert.equal(h.writes(),1);
  for(const options of [{replica:true},{clock:now-1},{unconfirmed:true}]){
    const isolated=capture(t).store,prior=isolated.document(),g=actualHelpers(isolated,options);
    assert.equal(g.prepare(report,eventId,now),false);assert.deepEqual(isolated.document(),prior);
    assert.equal(g.writes(),options.unconfirmed?1:0);
    if(options.unconfirmed){
      assert.equal(g.state.assistantHistory.digest,prior.assistantHistory.digest);
      assert.equal(g.state.assistantHistoryBlocked,'assistant-capture-checkpoint-unconfirmed');
      assert.equal(g.read({eventId},{report,now}).ok,false);
    }
  }
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {execFile, spawn} = require('node:child_process');
const {once} = require('node:events');
const {promisify} = require('node:util');
const {createRequire} = require('node:module');
const {createRepairNoticeJournal, DOMAIN} = require('../src/server/repair-pattern-delivery');
const store = require('../src/core/research-workspace-store');
const run = promisify(execFile);
const RETRY_COOLDOWN_MS=300000; // historical format only
const initialTime = Date.parse('2026-11-17T10:00:00+08:00');

function event(patch = {}) {
  const eventId = 'repair-event-' + 'a'.repeat(28), signalId = 'repair-' + 'b'.repeat(28);
  return {eventId, signalId, previousSignalId: null, code: '600000', kind: 'confirmed', at: initialTime,
    signal: {signalId, code: '600000', strategyVersion: 'fayo-repair-patterns-20261130-v1',
      evidenceFingerprint: 'c'.repeat(64), evaluatedAt: initialTime,
      state: 'repair_confirmed', lifecycle: 'active', validUntil: initialTime + 3 * 86400000}, ...patch};
}

function fixture(t) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-repair-notices-'));
  t.after(() => fs.rmSync(temporary, {recursive: true, force: true}));
  let now = initialTime, primary = true;
  const options = {root: path.join(temporary, 'notices'), clock: () => now, isPrimary: () => primary};
  const journal = createRepairNoticeJournal(options);
  return {temporary, options, journal, event: event(), now: () => now,
    advance: elapsed => { now += elapsed; }, setNow: value => { now = value; }, setPrimary: value => { primary = value; },
    directory: () => path.join(options.root, store.digest(event().eventId))};
}

test('a durable reservation survives restart and date change without treating enqueue as delivery', t => {
  const x = fixture(t), first = x.journal.reserve(x.event);
  assert.equal(first.reserved, true); assert.equal(first.status, 'queued');
  assert.equal(first.gatewayAccepted, undefined); assert.equal(first.receiverConfirmed, false);
  assert.equal(first.canNotify, false, 'a reservation is evidence, not independent send permission');
  assert.equal(fs.statSync(x.options.root).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(x.directory(), '000001.json')).mode & 0o777, 0o600);
  const again = createRepairNoticeJournal(x.options).reserve(x.event);
  assert.equal(again.reserved, false); assert.equal(again.deliveryId, first.deliveryId);
  x.advance(86400000);
  const restarted = createRepairNoticeJournal(x.options);
  assert.equal(restarted.read(x.event.eventId).status, 'unconfirmed');
  assert.equal(restarted.reserve(x.event).reserved, false);
  assert.equal(restarted.read(x.event.eventId).revision, 1);
});

function historicalReservation(x) {
  const view=x.journal.read(x.event.eventId),attempt=view.attemptCount+1;
  const deliveryId=store.digest([DOMAIN,view.eventId,view.eventFingerprint,attempt]);
  const payload={schemaVersion:1,domain:DOMAIN,action:'reserved',asOf:x.now(),
    event:view.event,eventFingerprint:view.eventFingerprint,attempt,deliveryId,queuedAt:x.now()};
  store.appendEvent(x.directory(),'diagnostic',payload,{requestId:'reserve-'+deliveryId,expectedRevision:view.revision,now:x.now()});
  return {...payload,eventId:view.eventId};
}
test('a definite refusal or a timeout never enables a second attempt after cooldown or cold start', t => {
 for (const outcome of [{notSent:true,msg:'isolated-secret-marker'},{status:'gateway-rejected'},{ok:false,msg:'ETIMEDOUT'}]){
  const x = fixture(t), first = x.journal.reserve(x.event);
  const receipt = x.journal.recordReceipt(first, outcome);
  assert.equal(receipt.status, outcome.msg==='ETIMEDOUT'?'unconfirmed':'gateway-rejected');
  assert.equal(receipt.retryAt,null);
  assert.equal(x.journal.reserve(x.event).reason,'original-delivery-not-safe-to-repeat');
  const stored = fs.readdirSync(x.directory()).filter(name => name.endsWith('.json'))
    .map(name => fs.readFileSync(path.join(x.directory(), name), 'utf8')).join('\n');
  assert.equal(stored.includes('isolated-secret-marker'), false);
  for(const elapsed of [RETRY_COOLDOWN_MS-1,1,RETRY_COOLDOWN_MS*10]){
   x.advance(elapsed);
   const second=createRepairNoticeJournal(x.options).reserve(x.event);
   assert.equal(second.reserved,false);assert.equal(second.deliveryId,first.deliveryId);
   assert.equal(second.attemptCount,1);assert.equal(second.revision,2);
  }
 }
});
test('historical three-attempt failures are readable and cannot restart a dispatch', t => {
  const x = fixture(t);
  for (let index = 1; index <= 3; index++) {
    const reservation = index===1 ? x.journal.reserve(x.event) : historicalReservation(x);
    assert.equal(reservation.attempt, index);
    x.journal.recordReceipt(reservation, {status: 'gateway-rejected'});
    x.advance(RETRY_COOLDOWN_MS);
  }
  const limit = x.journal.reserve(x.event);
  assert.equal(limit.reserved, false); assert.equal(limit.reason, 'original-delivery-not-safe-to-repeat');
  assert.equal(limit.attemptCount, 3); assert.equal(limit.revision, 6);
});
test('acceptance is not receiver confirmation; duplicate and conflicting callbacks preserve their evidence', t => {
  const x = fixture(t), first = x.journal.reserve(x.event);
  const accepted = x.journal.recordReceipt(first, {ok: true});
  assert.equal(accepted.status, 'gateway-accepted'); assert.equal(accepted.receiverConfirmed, false);
  assert.equal(accepted.hasGatewayAcceptance, true);
  x.advance(100);
  assert.equal(x.journal.recordReceipt(first, {status: 'gateway-accepted'}).recorded, false);
  assert.equal(x.journal.read(x.event.eventId).revision, 2);
  assert.equal(x.journal.recordReceipt(first, {status: 'unknown'}).status, 'gateway-accepted');
  assert.equal(x.journal.recordReceipt(first, {status: 'gateway-rejected'}).status, 'unconfirmed');
  x.advance(RETRY_COOLDOWN_MS * 2);
  assert.equal(x.journal.reserve(x.event).reserved, false);
  const read = createRepairNoticeJournal(x.options).read(x.event.eventId);
  assert.equal(read.latest.receipts.length, 3); assert.equal(read.revision, 4);
  assert.equal(read.hasGatewayAcceptance, true, 'a conflicting rejection cannot erase the retained acceptance fact');
});

test('an unknown receipt cannot be cleared by a later rejection, including after process restart', t => {
  const x = fixture(t), first = x.journal.reserve(x.event);
  x.journal.recordReceipt(first, {status: 'unknown'});
  x.advance(1);
  x.journal.recordReceipt(first, {notSent: true});
  x.advance(RETRY_COOLDOWN_MS);
  assert.equal(createRepairNoticeJournal(x.options).reserve(x.event).reserved, false);
  assert.equal(x.journal.read(x.event.eventId).status, 'unconfirmed');
});

test('late uncertainty for an earlier rejected attempt prevents further retries of the event', t => {
  const x = fixture(t), first = x.journal.reserve(x.event);
  x.journal.recordReceipt(first, {notSent: true});
  x.advance(RETRY_COOLDOWN_MS);
  const second = historicalReservation(x);
  x.journal.recordReceipt(second, {notSent: true});
  x.advance(1);
  x.journal.recordReceipt(first, {status: 'unknown'});
  x.advance(RETRY_COOLDOWN_MS);
  assert.equal(x.journal.reserve(x.event).reserved, false);
  assert.equal(x.journal.read(x.event.eventId).status, 'unconfirmed');
});

test('event identity conflicts, forged receipt references and rollback cannot release an old reservation', t => {
  const x = fixture(t), first = x.journal.reserve(x.event);
  assert.throws(() => x.journal.reserve({...x.event, signal: {...x.event.signal, evidenceFingerprint: 'd'.repeat(64)}}), /冲突/);
  assert.throws(() => x.journal.recordReceipt({...first, attempt: 2}, {notSent: true}), /原预留/);
  assert.throws(() => x.journal.recordReceipt({...first, queuedAt: initialTime + 1}, {ok: true}), /原预留/);
  x.advance(1000);
  x.journal.recordReceipt(first, {status: 'unknown'});
  x.setNow(initialTime + 500);
  assert.throws(() => x.journal.read(x.event.eventId), /时钟回退/);
  assert.throws(() => x.journal.reserve(x.event), /时钟回退/);
  assert.throws(() => x.journal.read(x.event.eventId, {asOf: x.now() + 1}), /时点无效/);
});

test('replicas and authority loss during fsync cannot create a reservation', t => {
  const x = fixture(t);
  x.setPrimary(false);
  assert.equal(x.journal.reserve(x.event).reserved, false);
  assert.equal(fs.existsSync(x.options.root), false);
  x.setPrimary(true);
  const original = fs.fsyncSync;
  fs.fsyncSync = fd => { original(fd); x.setPrimary(false); };
  try { assert.equal(x.journal.reserve(x.event).reserved, false); }
  finally { fs.fsyncSync = original; }
  x.setPrimary(true);
  assert.equal(x.journal.read(x.event.eventId).revision, 0);
  assert.equal(x.journal.reserve(x.event).reserved, true);
});

test('an uncommitted disk failure may retry, while archive corruption cannot reset deduplication', t => {
  const x = fixture(t), link = fs.linkSync;
  fs.linkSync = (from, to) => {
    if (to.startsWith(x.options.root)) throw Object.assign(Error('isolated ENOSPC'), {code: 'ENOSPC'});
    return link(from, to);
  };
  try { assert.throws(() => x.journal.reserve(x.event), /ENOSPC/); }
  finally { fs.linkSync = link; }
  assert.equal(x.journal.read(x.event.eventId).revision, 0);
  assert.equal(x.journal.reserve(x.event).reserved, true);
  const file = path.join(x.directory(), '000001.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('confirmed', 'candidate'));
  assert.throws(() => x.journal.reserve(x.event), /完整性/);
});

test('expired positive observations do not reserve, while their explicit withdrawal can be recorded', t => {
  const x = fixture(t);
  x.setNow(x.event.signal.validUntil);
  assert.equal(x.journal.reserve(x.event).reason, 'original-repair-signal-expired-or-inactive');
  const expired = event({kind: 'expired', at: x.now(), signal: {...x.event.signal, lifecycle: 'expired'}});
  assert.equal(x.journal.reserve(expired).reserved, true);
});

test('independent processes racing for one event obtain exactly one durable send reservation', async t => {
  const x = fixture(t), modulePath = path.resolve(__dirname, '../src/server/repair-pattern-delivery.js');
  const code = `const j = require(${JSON.stringify(modulePath)}).createRepairNoticeJournal({root:${JSON.stringify(x.options.root)},clock:()=>${initialTime},isPrimary:()=>true});
    const r = j.reserve(${JSON.stringify(x.event)}); process.stdout.write(JSON.stringify({reserved:r.reserved,deliveryId:r.deliveryId}));`;
  const outputs = await Promise.all(Array.from({length: 6}, () => run(process.execPath, ['-e', code], {maxBuffer: 2048})));
  const results = outputs.map(output => JSON.parse(output.stdout));
  assert.equal(results.filter(result => result.reserved).length, 1);
  assert.equal(new Set(results.map(result => result.deliveryId).filter(Boolean)).size, 1,
    'a lock-busy loser may have no committed ID yet, but cannot invent a second reservation');
  assert.equal(x.journal.read(x.event.eventId).revision, 1);
});

test('a brief shared reader releases the journal to the first private sender', async t => {
  const x = fixture(t);
  fs.mkdirSync(x.directory(), {recursive: true, mode: 0o700});
  const guard = path.join(x.directory(), 'workspace.guard');
  fs.closeSync(fs.openSync(guard, 'wx', 0o600));
  const reader = spawn('flock', ['-s', guard, 'sh', '-c', 'echo ready && sleep 0.09'], {stdio: ['ignore', 'pipe', 'ignore']});
  const closed = once(reader, 'close');
  t.after(() => reader.kill());
  await once(reader.stdout, 'data');
  assert.equal(x.journal.reserve(x.event).reserved, true);
  assert.equal((await closed)[0], 0);
  assert.equal(x.journal.reserve(x.event).reserved, false);
  assert.equal(x.journal.read(x.event.eventId).revision, 1);
});

test('concurrent contradictory transport receipts are both retained, and neither can enable a retry', async t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event);
  const modulePath = path.resolve(__dirname, '../src/server/repair-pattern-delivery.js');
  const receipts = [{status: 'gateway-accepted'}, {status: 'gateway-rejected'}, {status: 'unknown'}];
  const outputs = await Promise.all(receipts.map(receipt => {
    const code = `const j = require(${JSON.stringify(modulePath)}).createRepairNoticeJournal({root:${JSON.stringify(x.options.root)},clock:()=>${initialTime},isPrimary:()=>true});
      const r = j.recordReceipt(${JSON.stringify(reservation)},${JSON.stringify(receipt)}); process.stdout.write(JSON.stringify({recorded:r.recorded}));`;
    return run(process.execPath, ['-e', code], {maxBuffer: 2048});
  }));
  assert.ok(outputs.every(output => JSON.parse(output.stdout).recorded));
  const current = createRepairNoticeJournal(x.options).read(x.event.eventId);
  assert.equal(current.revision, 4); assert.equal(current.latest.receipts.length, 3);
  assert.equal(current.status, 'unconfirmed');
  x.advance(RETRY_COOLDOWN_MS);
  assert.equal(x.journal.reserve(x.event).reserved, false);
});

test('the actual pushAll/private sender/original queue preserve an isolated approved review and durable receipts', async t => {
  const x = fixture(t), file = path.resolve(__dirname, '../server.js'), source = fs.readFileSync(file, 'utf8');
  function originalFunction(name) {
    const start = source.indexOf('function ' + name + '('), end = source.indexOf('\n}', start);
    assert.ok(start >= 0 && end > start, 'execute the current production function: ' + name);
    return source.slice(start, end + 2);
  }
  const tasks = [], actualTransports = [], transportAuthorities = [], logs = [];
  const trace = {begin: () => ({run: callback => callback(), end() {}, mark() {}})};
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [x.now()])); } static now() { return x.now(); } }
  let current = true, quota = true, receipts = 0;
  const context = {require: createRequire(file), Date: Clock, Object, console: {log() {}, error() {}},
    process: {env: {}}, _pushLast: {}, MSG_STAT: {blocked: 0},
    // Supply only the isolated verified-config boundary; execute the real
    // authority reader and its real revocation-epoch dependency below.
    S: {config: {pushRole: 'primary'}}, userConfigStore: {verify: () => 1},
    prepareRecommendationDelivery: text => ({ok: true, text, kind: 'other-purpose', canRecommend: false}),
    redactSecrets: text => text, extractStockCodes: () => ['600000'],
    inManualPush: () => false, isReplica: () => false,
    msgGate: () => ({ok: quota, kind: 'ordinary', why: 'isolated daily limit', release() {}}),
    inQuietHours: () => false, sseSendEdit() {}, sseSend() {}, govReleaseAll() {}, modDayRelease() {},
    privReady: () => true, pushLog: (...args) => logs.push(args),
    feishuSecMask: () => 'isolated-private', feishuSecId: () => 'isolated-private',
    feishuChannel: () => ({id: 'isolated-private', secret: '', revision: 1}),
    // Run the production private-queue adapter, including its real reservation,
    // transport-start and persisted-receipt hooks. Provider I/O and timers use
    // fixtures; a successful callback alone must not manufacture acceptance.
    FSQ: {createQueue(sendOnce, options) {
      return require('../feishuq').createQueue((job, done) => {
        transportAuthorities.push(job.authority);return sendOnce(job, done);
      }, {...options, scheduleAttempt: undefined, minGap: 0, now: x.now, trace,
        sleep: (_delay, callback) => tasks.push(callback), setTimer: () => 1, clearTimer() {}});
    }},
    feishuProbeSend: async (_id, _secret, text) => {
      actualTransports.push(text);
      return require('../src/core/feishu-receipt').classifyFeishuReceipt(200, {code: 0, msg: 'success'});
    }};
  require('./helpers/notice-archive-fixture').createContext(context);
  const queueStart = source.indexOf('const _fsPrivateQueue = FSQ.createQueue(');
  const queueEnd = source.indexOf('\nfunction notificationArchiveAdmission(', queueStart);
  assert.ok(queueStart >= 0 && queueEnd > queueStart, 'execute the current production private queue adapter');
  vm.runInContext(originalFunction('feishuProbeAuthority') + '\n' + originalFunction('sendResultUnknown') + '\n' +
    source.slice(queueStart, queueEnd) + '\n' + originalFunction('feishuSendPrivate') + '\n' + originalFunction('pushAll'), context);
  const authority = context.feishuProbeAuthority();
  assert.equal(authority.revision, 1);
  assert.ok(Number.isSafeInteger(authority.epoch) && authority.epoch >= 0);
  function send(reservation) {
    return context.pushAll('修复研究 隔离样本(600000)', false, {private: true,
      beforeSend: () => ({ok: current, why: current ? '' : '原信号已撤回'}),
      onReceipt(receipt) { receipts++; x.journal.recordReceipt(reservation, receipt); }});
  }

  const first = x.journal.reserve(x.event);
  assert.equal(send(first), true, 'the original return value reports an enqueued attempt');
  assert.equal(x.journal.read(x.event.eventId).status, 'queued'); assert.equal(actualTransports.length, 0);
  current = false; tasks.shift()();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(actualTransports.length, 0, 'the original queue must block a thesis withdrawn after enqueue');
  assert.equal(x.journal.read(x.event.eventId).status, 'gateway-rejected'); assert.equal(receipts, 1);

  current = true; x.advance(RETRY_COOLDOWN_MS);
  assert.equal(x.journal.reserve(x.event).reserved,false);
  x.event={...x.event,eventId:'repair-event-'+'e'.repeat(28)};
  const second = x.journal.reserve(x.event);
  assert.equal(second.reserved, true); assert.equal(send(second), true);
  tasks.shift()(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(actualTransports.length, 1); assert.equal(receipts, 2);
  assert.equal(transportAuthorities[0].revision, authority.revision);
  assert.equal(transportAuthorities[0].epoch, authority.epoch);
  const accepted = createRepairNoticeJournal(x.options).read(x.event.eventId);
  assert.equal(accepted.status, 'gateway-accepted'); assert.equal(accepted.receiverConfirmed, false);
  assert.equal(createRepairNoticeJournal(x.options).reserve(x.event).reserved, false,
    'a process restart cannot re-send the accepted original event');

  const limitedEvent = {...x.event, eventId: 'repair-event-' + 'd'.repeat(28)};
  quota = false;
  const limited = x.journal.reserve(limitedEvent);
  assert.equal(send(limited), true, 'the legacy quota branch deliberately retains its original return contract');
  assert.equal(x.journal.read(limitedEvent.eventId).status, 'gateway-rejected',
    'the new onReceipt hook must distinguish definite quota rejection from gateway acceptance');
  assert.equal(actualTransports.length, 1); assert.equal(receipts, 3);
  assert.ok(logs.length > 0);
});

test('the original authority revocation epoch permanently cancels an old notice across rapid re-promotion', () => {
  const R = require('../src/strategy/repair-pattern-research');
  const Producer = require('../src/server/assistant-repair-pattern-producer');
  const {revokeNoticeAuthority} = require('../src/research/shortline-notice-scheduler');
  const sessions = require('../config/research-calendar-2026.json').sessions
    .filter(row => row.open && row.date <= '2026-11-17').map(row => row.date).slice(-60);
  const at = day => Date.parse(day + 'T15:20:00+08:00');
  const tail = [13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13, 13, 13.02, 13.05, 13.08, 13.1, 13.15, 13.2, 13.7];
  const rows = sessions.map((date, index) => {
    const close = index < 45 ? +(10 + index * .08).toFixed(4) : tail[index - 45];
    return {date, open: close - .06, close, high: close + .02, low: close - .12,
      volume: index === 59 ? 1500000 : index >= 45 ? 500000 : 1000000,
      amount: 8e7, knownAt: at(date), complete: true};
  });
  let now = at(sessions.at(-1)), primary = true;
  const signal = R.evaluateRepairPattern({code: '600000', name: '隔离撤权样本', rows,
    source: 'em', priceBasis: 'unadjusted', amountUnit: 'CNY', asOf: now});
  const original = R.reduceRepairSignal(R.emptyRepairState(), {signal, asOf: now}).events[0];
  const options = {event: original, clock: () => now, readSignal: () => signal,
    readSubscription: () => ({ok: true}), isAuthorized: () => primary};
  const queued = Producer.createRepairPatternNotice(options);
  assert.ok(queued); assert.equal(queued.beforeReview().ok, true);
  assert.equal(queued.beforeSend().reason, 'assistant-policy-integration-pending',
    'even a matching scope is insufficient without the original unified policy admission');
  assert.equal(queued.assistantHandoff.event.originalEventId, original.eventId);
  assert.match(queued.assistantHandoff.event.eventId, /^[a-f0-9]{64}$/);
  assert.equal(queued.assistantHandoff.event.signal.evidenceFingerprint, signal.evidenceFingerprint);
  assert.equal(queued.assistantHandoff.notificationExpiresAt, null, 'a notification TTL cannot be fabricated from the signal TTL');
  assert.equal(queued.assistantHandoff.approvedPriority, null);
  assert.ok(Object.isFrozen(queued.assistantHandoff.event.signal));
  primary = false; revokeNoticeAuthority(); primary = true; now += 1;
  assert.equal(queued.beforeReview().ok, false, 'an old queued notice must not revive after authority returns');
  const rebuilt = Producer.createRepairPatternNotice(options);
  assert.equal(rebuilt.beforeReview().ok, true);
  assert.equal(rebuilt.beforeSend().ok, false,
    'a separately created notice still needs the missing unified policy admission');
});

for (const phase of ['publish', 'unlink-stage']) test('a concurrent receipt during '+phase+' retains the complete verified notification history', async t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event);
  const guard = path.join(x.directory(), 'workspace.guard'), target = path.join(x.directory(), '000002.json');
  const ready = path.join(x.temporary, 'ready'), release = path.join(x.temporary, 'release'), done = path.join(x.temporary, 'done');
  function waitFor(file) {
    const sleeper = new Int32Array(new SharedArrayBuffer(4)), deadline = Date.now() + 5000;
    while (!fs.existsSync(file) && Date.now() < deadline) Atomics.wait(sleeper, 0, 0, 3);
    if (!fs.existsSync(file)) throw Error('isolated writer did not reach ' + path.basename(file));
  }
  const script = `
    const fs=require('node:fs'),path=require('node:path');
    const arg=JSON.parse(process.argv[1]),waitFor=(${waitFor.toString()});
    const journal=require(arg.module).createRepairNoticeJournal({root:arg.root,clock:()=>arg.at,isPrimary:()=>true});
    const link=fs.linkSync,unlink=fs.unlinkSync;
    function gate(){
      fs.writeFileSync(arg.ready+'.tmp',String(fs.existsSync(arg.target)?fs.statSync(arg.target).nlink:0));
      fs.renameSync(arg.ready+'.tmp',arg.ready);
      waitFor(arg.release);
    }
    fs.linkSync=(temp,file)=>{if(arg.phase==='publish'&&file===arg.target)gate();return link(temp,file);};
    fs.unlinkSync=file=>{if(arg.phase==='unlink-stage'&&path.basename(file).startsWith('.stage-'))gate();return unlink(file);};
    const receipt=journal.recordReceipt(arg.reservation,{status:'gateway-accepted'});
    if(!receipt.recorded)throw Error('receipt was not committed');
    fs.writeFileSync(arg.done,'complete');`;
  const writer = run(process.execPath, ['-e', script, JSON.stringify({module:require.resolve('../src/server/repair-pattern-delivery'),
    root:x.options.root, at:x.now(), reservation, phase, target, ready, release, done})]);
  try {
    waitFor(ready);
    assert.equal(fs.readFileSync(ready, 'utf8'), phase === 'publish' ? '0' : '2');
    let released = false;
    function resume(wait) {
      if (released) return;
      released = true; fs.writeFileSync(release, '');
      if (wait) waitFor(done);
    }
    // The old unguarded reader sees an append after listing its prefix, or
    // sees nlink/ctime change after obtaining the bytes of the new final row.
    const open = fs.openSync, list = fs.readdirSync, read = fs.readSync;
    t.mock.method(fs, 'openSync', (file, ...args) => {
      if (file === guard) resume(false);
      return open(file, ...args);
    });
    t.mock.method(fs, 'readdirSync', (dir, ...args) => {
      const names = list(dir, ...args);
      if (phase === 'publish' && dir === x.directory()) resume(true);
      return names;
    });
    t.mock.method(fs, 'readSync', (fd, ...args) => {
      const size = read(fd, ...args);
      if (!released && phase === 'unlink-stage' && size && fs.readlinkSync('/proc/self/fd/'+fd) === target) resume(true);
      return size;
    });
    const result = x.journal.recordReceipt(reservation, {status:'gateway-rejected'});
    assert.equal(result.recorded, true); assert.equal(result.revision, 3);
    assert.equal(result.status, 'unconfirmed'); assert.equal(result.retryAt, null);
  } finally {
    fs.writeFileSync(release, ''); await writer;
  }
});

test('read guard verifies legacy and first-publication histories without creating or replacing a guard', t => {
  const x = fixture(t), guard = path.join(x.directory(), 'workspace.guard');
  assert.equal(x.journal.read(x.event.eventId).revision, 0);
  assert.equal(fs.existsSync(x.options.root), false);
  x.journal.reserve(x.event); fs.unlinkSync(guard);
  const frozen = fs.readFileSync(path.join(x.directory(), '000001.json'));
  assert.equal(x.journal.read(x.event.eventId).revision, 1);
  assert.equal(fs.existsSync(guard), false);
  const open = fs.openSync; let pending = true;
  t.mock.method(fs, 'openSync', (name, ...args) => {
    if (pending && name === guard) {
      pending = false; fs.closeSync(open(guard,'wx',0o600));
      throw Object.assign(Error('guard created as first lookup completed'),{code:'ENOENT'});
    }
    return open(name, ...args);
  });
  assert.equal(x.journal.read(x.event.eventId).revision, 1);
  assert.deepEqual(fs.readFileSync(path.join(x.directory(),'000001.json')), frozen);
});

test('damaged, replaced, busy and unavailable notification read guards preserve the original archive', t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event), guard = path.join(x.directory(), 'workspace.guard');
  const file = path.join(x.directory(), '000001.json'), original = fs.readFileSync(file), read = () => x.journal.read(x.event.eventId);
  fs.writeFileSync(guard, 'damaged'); assert.throws(read,/读锁/); fs.truncateSync(guard);
  fs.chmodSync(guard,0o644); assert.throws(read,/读锁/); fs.chmodSync(guard,0o600);
  fs.unlinkSync(guard); fs.symlinkSync(file,guard); assert.throws(read,/ELOOP/);
  fs.unlinkSync(guard); fs.writeFileSync(guard,'',{mode:0o600});
  const fd = fs.openSync(guard,'r+');
  try {
    assert.equal(require('node:child_process').spawnSync('flock',['-x','3'],{stdio:['ignore','ignore','ignore',fd]}).status,0);
    assert.throws(() => x.journal.recordReceipt(reservation,{status:'unknown'}),/读锁/);
  } finally { fs.closeSync(fd); }
  const env = process.env.PATH;
  try { process.env.PATH = x.temporary; assert.throws(read,/读锁/); } finally { process.env.PATH = env; }
  const realRead = fs.readSync;
  const injection = t.mock.method(fs,'readSync',(fd,...args)=>{
    if(fs.readlinkSync('/proc/self/fd/'+fd)===file)throw Object.assign(Error('original receipt I/O failure'),{code:'EIO'});
    return realRead(fd,...args);
  });
  assert.throws(read,{code:'EIO'}); injection.mock.restore();
  const list = fs.readdirSync;
  const replacement = t.mock.method(fs,'readdirSync',(dir,...args)=>{
    if (dir===x.directory()) {fs.unlinkSync(guard);fs.writeFileSync(guard,'',{mode:0o600});}
    return list(dir,...args);
  });
  assert.throws(read,/读锁/);replacement.mock.restore();
  assert.deepEqual(fs.readFileSync(file), original);
  assert.equal(read().revision,1);
});

test('receipt persistence retries only temporary read contention before and after the durable append', t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event);
  const read = store.readEventsWithGuard, append = store.appendEvent;
  let remaining = 2, busyReads = 0, appends = 0;
  store.readEventsWithGuard = root => {
    if (root === x.directory() && remaining-- > 0) {
      busyReads++;
      throw Object.assign(Error('研究档案读锁暂忙'), {lockCode: 'ACCOUNT_BUSY'});
    }
    return read(root);
  };
  store.appendEvent = (root, ...args) => {
    const result = append(root, ...args);
    if (root === x.directory()) { appends++; remaining = 2; }
    return result;
  };
  try {
    const result = x.journal.recordReceipt(reservation, {status: 'gateway-accepted'});
    assert.equal(result.recorded, true); assert.equal(result.status, 'gateway-accepted');
    assert.equal(result.receiverConfirmed, false); assert.equal(result.revision, 2);
    assert.equal(busyReads, 4); assert.equal(appends, 1);
  } finally { store.readEventsWithGuard = read; store.appendEvent = append; }
  assert.equal(x.journal.recordReceipt(reservation, {status: 'gateway-accepted'}).recorded, false);
  assert.equal(x.journal.reserve(x.event).reserved, false);
});

test('persistent receipt read contention is bounded and does not replace original reservation', t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event), read = store.readEventsWithGuard;
  let calls = 0;
  store.readEventsWithGuard = () => {
    calls++;
    throw Object.assign(Error('研究档案读锁暂忙'), {lockCode: 'ACCOUNT_BUSY'});
  };
  try {
    assert.throws(() => x.journal.recordReceipt(reservation, {status: 'gateway-rejected'}), {lockCode: 'ACCOUNT_BUSY'});
    assert.equal(calls, 4);
  } finally { store.readEventsWithGuard = read; }
  assert.equal(x.journal.read(x.event.eventId).revision, 1);
  assert.equal(x.journal.reserve(x.event).reserved, false);
});

test('a busy read followed by an integrity error is not retried or replaced by a blank journal', t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event), read = store.readEventsWithGuard;
  let calls = 0;
  store.readEventsWithGuard = () => {
    if (++calls === 1) throw Object.assign(Error('研究档案读锁暂忙'), {lockCode: 'ACCOUNT_BUSY'});
    throw Error('研究历史完整性校验失败');
  };
  try {
    assert.throws(() => x.journal.recordReceipt(reservation, {status: 'gateway-rejected'}), /完整性/);
    assert.equal(calls, 2);
  } finally { store.readEventsWithGuard = read; }
  assert.equal(x.journal.read(x.event.eventId).revision, 1);
  assert.equal(x.journal.reserve(x.event).reserved, false);
});

test('exhausted readback contention cannot erase a committed receipt or permit duplicate sending', t => {
  const x = fixture(t), reservation = x.journal.reserve(x.event), read = store.readEventsWithGuard, append = store.appendEvent;
  let committed = false, calls = 0;
  store.readEventsWithGuard = root => {
    if (committed && root === x.directory()) {
      calls++;
      throw Object.assign(Error('研究档案读锁暂忙'), {lockCode: 'ACCOUNT_BUSY'});
    }
    return read(root);
  };
  store.appendEvent = (root, ...args) => {
    const result = append(root, ...args);
    if (root === x.directory()) committed = true;
    return result;
  };
  try {
    assert.throws(() => x.journal.recordReceipt(reservation, {status: 'gateway-accepted'}), {lockCode: 'ACCOUNT_BUSY'});
    assert.equal(calls, 4);
  } finally { store.readEventsWithGuard = read; store.appendEvent = append; }
  const result = x.journal.read(x.event.eventId);
  assert.equal(result.revision, 2); assert.equal(result.status, 'gateway-accepted');
  assert.equal(x.journal.recordReceipt(reservation, {status: 'gateway-accepted'}).recorded, false);
  assert.equal(x.journal.reserve(x.event).reserved, false);
});

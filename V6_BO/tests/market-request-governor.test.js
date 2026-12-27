'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {marketRequests, createMarketRequestGovernor, isMarketRestrictionError} = require('../src/core/market-request-governor');

const EM = 'https://push2.eastmoney.com/api/qt/stock/get?secret=not-for-status';
const EM_HISTORY = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const EM_NUMBERED = 'https://72.push2.eastmoney.com/api/qt/clist/get';
const TX = 'https://qt.gtimg.cn/q=sh600000';
const TX_HISTORY = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}
function fakeClock() {
  const epoch = Date.UTC(2026, 10, 13);
  let at = epoch, nextId = 1;
  const timers = new Map();
  const clock = {
    now: () => at,
    setTimeout: (fn, delay) => { const id = nextId++; timers.set(id, {fn, at: at + delay}); return id; },
    clearTimeout: id => { timers.delete(id); },
    elapsed: () => at - epoch,
    timerCount: () => timers.size,
    stall: ms => { at += ms; },
    async advance(ms) {
      const target = at + ms;
      for (;;) {
        await flush();
        const due = [...timers].filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        at = Math.max(at, due[1].at);
        timers.delete(due[0]);
        due[1].fn();
      }
      at = target;
      await flush();
    }
  };
  return clock;
}
const create = (clock, options = {}) => createMarketRequestGovernor({
  now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, ...options
});
const errorOf = promise => promise.then(() => { throw Error('Expected rejection'); }, error => error);

test('default singleton API is available without starting any request', () => {
  assert.equal(typeof marketRequests.run, 'function');
  assert.equal(typeof marketRequests.checkResponse, 'function');
  assert.equal(marketRequests.state(EM).active, 0);
});

test('supplier aliases share FIFO starts at least 1000ms apart, with only one active task', async () => {
  const clock = fakeClock(), governor = create(clock), first = deferred();
  const starts = []; let active = 0, peak = 0;
  const task = (name, wait = Promise.resolve()) => async () => {
    starts.push([name, clock.elapsed()]); peak = Math.max(peak, ++active);
    try { await wait; return name; } finally { active--; }
  };
  const promises = [governor.run(EM, task('first', first.promise)),
    governor.run(EM_HISTORY, task('second')), governor.run(EM_NUMBERED, task('third'))];
  assert.deepEqual(starts, [['first', 0]]);
  await clock.advance(500); first.resolve(); await flush();
  await clock.advance(499); assert.equal(starts.length, 1);
  await clock.advance(1); assert.deepEqual(starts[1], ['second', 1000]);
  await clock.advance(1000);
  assert.deepEqual(starts, [['first', 0], ['second', 1000], ['third', 2000]]);
  assert.deepEqual(await Promise.all(promises), ['first', 'second', 'third']);
  assert.equal(peak, 1); assert.equal(clock.timerCount(), 0);
});

test('a delay between dispatch and the native start cannot consume the supplier interval', async () => {
  const clock=fakeClock(),governor=create(clock),wire=[];
  const first=governor.run(EM,attempt=>{
    clock.stall(30);
    attempt.start('node-https');
    wire.push(clock.elapsed());
  });
  const second=governor.run(EM_HISTORY,attempt=>{
    attempt.start('node-https');
    wire.push(clock.elapsed());
  });
  await first;
  await clock.advance(970);
  assert.deepEqual(wire,[30],'the old reservation time is not physical start');
  await clock.advance(29);
  assert.deepEqual(wire,[30]);
  await clock.advance(1);
  await second;
  assert.deepEqual(wire,[30,1030]);
});

test('start reservations also prevent a burst when maxActive is greater than one', async () => {
  const clock = fakeClock(), governor = create(clock, {maxActive: 2}), one = deferred(), two = deferred();
  const starts = [];
  const a = governor.run(TX, () => { starts.push(clock.elapsed()); return one.promise; });
  const b = governor.run(TX_HISTORY, () => { starts.push(clock.elapsed()); return two.promise; });
  const c = governor.run('https://gu.qq.com/history', () => { starts.push(clock.elapsed()); return 3; });
  await clock.advance(1000); assert.deepEqual(starts, [0, 1000]);
  await clock.advance(1000); assert.deepEqual(starts, [0, 1000]);
  one.resolve(1); await flush();
  assert.deepEqual(starts, [0, 1000, 2000]);
  two.resolve(2); assert.deepEqual(await Promise.all([a, b, c]), [1, 2, 3]);
});

test('different supplier families have independent bounded queues', async () => {
  const clock = fakeClock(), governor = create(clock), starts = [];
  const result = await Promise.all([EM, TX, 'https://hq.sinajs.cn/list=a', 'https://d.10jqka.com.cn/line', 'https://example.org/data']
    .map(url => governor.run(url, () => { starts.push(clock.elapsed()); return governor.state(url).provider; })));
  assert.deepEqual(result, ['eastmoney', 'tencent', 'sina', 'ths', 'other']);
  assert.deepEqual(starts, [0, 0, 0, 0, 0]);
  assert.equal(governor.state('https://eastmoney.com.example.org/').provider, 'other');
  assert.equal(governor.state('https://evilgtimg.cn/').provider, 'other');
});

test('429 rejects queued and new requests across the supplier family, and never sends them after cooldown', async () => {
  const clock = fakeClock(), governor = create(clock), pending = deferred(), starts = [];
  const active = governor.run(EM, () => { starts.push('active'); return pending.promise; });
  const queued = errorOf(governor.run(EM_HISTORY, () => starts.push('queued')));
  let restriction;
  assert.throws(() => governor.checkResponse(EM_NUMBERED, 429, {'Retry-After': '90', Authorization: 'never-copy'}), error => {
    restriction = error;
    return isMarketRestrictionError(error) && error.resumeAt === clock.now() + 90000;
  });
  const rejected = await queued;
  assert.equal(rejected.code, 'MARKET_RESTRICTED'); assert.equal(rejected.status, 429);
  assert.equal(rejected.resumeAt, restriction.resumeAt);
  assert.equal((await errorOf(governor.run(EM_HISTORY, () => starts.push('during-cooldown')))).code, 'MARKET_RESTRICTED');
  pending.resolve('done'); await active;
  await clock.advance(90000);
  assert.deepEqual(starts, ['active']);
  assert.equal(await governor.run(EM_HISTORY, () => 'fresh'), 'fresh');
  assert.equal(clock.timerCount(), 0);
});

test('Retry-After supports seconds, HTTP dates, Headers objects, and minimum cooldowns', () => {
  for (const sample of [
    {status: 429, headers: {}, expected: 60000},
    {status: 429, headers: {'retry-after': 'bad-value'}, expected: 60000},
    {status: 429, headers: {'retry-after': '1'}, expected: 60000},
    {status: 429, headers: {'RETRY-AFTER': '120'}, expected: 120000},
    {status: 429, headers: {get: key => key === 'retry-after' ? '180' : null}, expected: 180000},
    {status: 403, headers: {}, expected: 900000},
    {status: 403, headers: {'retry-after': '10'}, expected: 900000},
    {status: 403, headers: {'retry-after': '1800'}, expected: 1800000}
  ]) {
    const clock = fakeClock(), governor = create(clock);
    assert.throws(() => governor.checkResponse(TX, sample.status, sample.headers), error => error.resumeAt === clock.now() + sample.expected);
    assert.equal(governor.state(TX_HISTORY).cooldownLeftMs, sample.expected);
  }
  const clock = fakeClock(), governor = create(clock);
  const until = clock.now() + 120000;
  assert.throws(() => governor.checkResponse(EM, 429, {'retry-after': new Date(until).toUTCString()}), error => error.resumeAt === until);
  assert.throws(() => governor.checkResponse(EM, 429, {'retry-after': '1'}), error => error.resumeAt === until);
  governor.checkResponse(EM, 200, {});
  assert.equal(governor.state(EM).cooldownUntil, until);
});

test('a restriction found inside an active task releases its slot but does not dispatch queued work', async () => {
  const clock = fakeClock(), governor = create(clock), response = deferred(); let calls = 0;
  const first = errorOf(governor.run(TX, async () => {
    calls++; await response.promise; governor.checkResponse(TX, 403, {});
  }));
  const second = errorOf(governor.run(TX_HISTORY, () => { calls++; }));
  response.resolve();
  assert.equal((await first).code, 'MARKET_RESTRICTED');
  assert.equal((await second).code, 'MARKET_RESTRICTED');
  assert.equal(governor.state(TX).active, 0);
  await clock.advance(900000); assert.equal(calls, 1);
});

test('queue capacity and the 30s deadline bound work even if the active request hangs', async () => {
  const clock = fakeClock(), governor = create(clock, {maxQueue: 2}), pending = deferred(); let calls = 0;
  const active = governor.run(EM, () => { calls++; return pending.promise; });
  const waiting = [errorOf(governor.run(EM, () => { calls++; })), errorOf(governor.run(EM_HISTORY, () => { calls++; }))];
  assert.equal((await errorOf(governor.run(EM, () => { calls++; }))).code, 'MARKET_QUEUE_FULL');
  assert.equal(governor.state(EM).queued, 2);
  await clock.advance(30000);
  assert.deepEqual((await Promise.all(waiting)).map(error => error.code), ['MARKET_QUEUE_TIMEOUT', 'MARKET_QUEUE_TIMEOUT']);
  assert.equal(governor.state(EM).active, 1); assert.equal(governor.state(EM).queued, 0);
  pending.resolve(); await active; await clock.advance(60000);
  assert.equal(calls, 1); assert.equal(clock.timerCount(), 0);
});

test('default queue admits 100 waiting tasks and rejects task 101', async () => {
  const clock = fakeClock(), governor = create(clock), pending = deferred();
  const active = governor.run(EM, () => pending.promise);
  const waiting = Array.from({length: 100}, () => errorOf(governor.run(EM_HISTORY, () => { throw Error('Must expire'); })));
  assert.equal(governor.state(EM).queued, 100);
  assert.equal((await errorOf(governor.run(EM, () => {}))).code, 'MARKET_QUEUE_FULL');
  await clock.advance(30000);
  assert.ok((await Promise.all(waiting)).every(error => error.code === 'MARKET_QUEUE_TIMEOUT'));
  pending.resolve(); await active;
});

test('an overdue dispatch timer discards expired work after an event-loop stall', async () => {
  const clock = fakeClock(), governor = create(clock); let calls = 0;
  await governor.run(EM, () => { calls++; });
  const queued = errorOf(governor.run(EM_HISTORY, () => { calls++; }));
  clock.stall(40000); await clock.advance(0);
  assert.equal((await queued).code, 'MARKET_QUEUE_TIMEOUT');
  assert.equal(calls, 1); assert.equal(clock.timerCount(), 0);
});

test('task errors free capacity without bypassing the start interval', async () => {
  const clock = fakeClock(), governor = create(clock), original = Error('fixture failure');
  const first = errorOf(governor.run(EM, () => { throw original; }));
  const starts = [];
  const second = governor.run(EM_HISTORY, () => { starts.push(clock.elapsed()); return 2; });
  assert.equal(await first, original);
  await clock.advance(999); assert.deepEqual(starts, []);
  await clock.advance(1); assert.equal(await second, 2); assert.deepEqual(starts, [1000]);
});

test('state is a detached read-only snapshot without raw URLs or response headers', async () => {
  const clock = fakeClock(), governor = create(clock), before = governor.state(EM);
  assert.equal(before.lastStartAt, null); assert.equal(clock.timerCount(), 0);
  await governor.run(EM, () => {});
  assert.equal(before.lastStartAt, null);
  assert.throws(() => { before.queued = 100; }, TypeError);
  const snapshot = governor.state(EM);
  assert.deepEqual(Object.keys(snapshot).sort(), ['active', 'cooldownLeftMs', 'cooldownUntil', 'lastStartAt', 'provider', 'queued', 'responses403', 'responses429', 'restrictionOrigin', 'restrictionStatus', 'stateUnavailable']);
  assert.throws(() => governor.checkResponse(EM, 429, {}));
  assert.throws(() => governor.checkResponse(EM, 403, {}));
  assert.equal(governor.state(EM).responses429, 1);
  assert.equal(governor.state(EM).responses403, 1);
  assert.equal(governor.state(EM).restrictionStatus, 403);
  assert.ok(!JSON.stringify(snapshot).includes('secret'));
  assert.ok(!JSON.stringify(snapshot).includes('eastmoney.com'));
  assert.equal(isMarketRestrictionError(Error('429')), false);
});

test('invalid inputs cannot call a task or create a timer', async () => {
  const clock = fakeClock(), governor = create(clock); let calls = 0;
  await assert.rejects(governor.run('not-a-url', () => { calls++; }), /Invalid market request URL/);
  await assert.rejects(governor.run(EM, null), /must be a function/);
  assert.equal(calls, 0); assert.equal(clock.timerCount(), 0);
  assert.throws(() => create(clock, {maxActive: 0}), /maxActive/);
  assert.throws(() => create(clock, {cooldown429Ms: 1}), /cooldown429Ms/);
});

function privateFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-request-state-test-'));
  fs.chmodSync(root, 0o700);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  return {root, directory: path.join(root, 'private'), stateFile: path.join(root, 'private', 'cooldown.json')};
}
function storedState(stateFile, providers) {
  fs.mkdirSync(path.dirname(stateFile), {recursive: true, mode: 0o700});
  fs.writeFileSync(stateFile, JSON.stringify({schemaVersion: 1, providers}), {mode: 0o600});
  fs.chmodSync(stateFile, 0o600);
}
async function assertStopped(governor, target = EM) {
  let calls = 0;
  const error = await errorOf(governor.run(target, () => { calls++; }));
  assert.equal(error.code, 'MARKET_RESTRICTED');
  assert.equal(error.stateUnavailable, true);
  assert.equal(error.resumeAt, Number.MAX_SAFE_INTEGER);
  assert.equal(isMarketRestrictionError(error), true);
  assert.equal(calls, 0);
  assert.equal(governor.state(target).stateUnavailable, true);
  assert.ok(!error.message.includes('cooldown.json'));
}

for (const status of [429, 403]) test(`HTTP ${status} cooldown survives a new governor and expires without rewriting state`, async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  const governor = create(clock, {stateFile: fixture.stateFile});
  assert.equal(fs.existsSync(fixture.directory), false);
  let resumeAt;
  assert.throws(() => governor.checkResponse(EM, status, {}), error => {
    resumeAt = error.resumeAt; return error.code === 'MARKET_RESTRICTED';
  });
  assert.equal(fs.statSync(fixture.directory).mode & 0o777, 0o700);
  assert.equal(fs.statSync(fixture.stateFile).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(fixture.directory), ['cooldown.json']);
  const bytes = fs.readFileSync(fixture.stateFile, 'utf8'), modified = fs.statSync(fixture.stateFile).mtimeMs;
  assert.deepEqual(JSON.parse(bytes), {schemaVersion: 2, providers: {eastmoney: {blockedUntil: resumeAt, status}}, legacyOther: null});
  const restarted = create(clock, {stateFile: fixture.stateFile});
  const error = await errorOf(restarted.run(EM_HISTORY, () => assert.fail('must not send during persisted cooldown')));
  assert.equal(error.resumeAt, resumeAt); assert.equal(error.status, status);
  await clock.advance(resumeAt - clock.now());
  assert.equal(await restarted.run(EM_NUMBERED, () => 'allowed after expiry'), 'allowed after expiry');
  assert.equal(fs.readFileSync(fixture.stateFile, 'utf8'), bytes);
  assert.equal(fs.statSync(fixture.stateFile).mtimeMs, modified);
});

test('long Retry-After survives restart, and writers merge both other families and longer cooldowns', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  const first = create(clock, {stateFile: fixture.stateFile}), second = create(clock, {stateFile: fixture.stateFile});
  assert.throws(() => first.checkResponse(EM, 429, {'retry-after': '7200'}));
  const longest = first.state(EM).cooldownUntil;
  assert.throws(() => second.checkResponse(TX, 403, {}));
  assert.throws(() => second.checkResponse(EM_HISTORY, 429, {'retry-after': '60'}), error => error.resumeAt === longest);
  const restarted = create(clock, {stateFile: fixture.stateFile});
  assert.equal((await errorOf(restarted.run(EM, () => {}))).resumeAt, longest);
  assert.equal((await errorOf(restarted.run(TX_HISTORY, () => {}))).status, 403);
  const stored = JSON.parse(fs.readFileSync(fixture.stateFile, 'utf8'));
  assert.equal(stored.providers.eastmoney.blockedUntil, longest);
  assert.equal(stored.providers.tencent.status, 403);
});

test('queued physical dispatch reloads a restriction written by another instance', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  const reader = create(clock, {stateFile: fixture.stateFile}), writer = create(clock, {stateFile: fixture.stateFile});
  let calls = 0;
  await reader.run(EM, () => { calls++; });
  const pending = errorOf(reader.run(EM_HISTORY, () => { calls++; }));
  assert.throws(() => writer.checkResponse(EM_NUMBERED, 429, {}));
  await clock.advance(1000);
  assert.equal((await pending).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 1); assert.equal(reader.state(EM).queued, 0);
});

test('successful and failed ordinary requests never create or rewrite persistent files', async t => {
  const fixture = privateFixture(t), clock = fakeClock(), governor = create(clock, {stateFile: fixture.stateFile});
  const sourceFile = path.join(fixture.root, '.universe_cache.json');
  fs.writeFileSync(sourceFile, '["000001"]', {mode: 0o600});
  assert.equal(await governor.run(EM, () => 'success'), 'success');
  const failure = errorOf(governor.run(TX, () => { throw Error('ordinary failure'); }));
  assert.match((await failure).message, /ordinary failure/);
  governor.checkResponse(EM, 200, {'retry-after': '99999', Authorization: 'never-persist'});
  assert.equal(fs.existsSync(fixture.directory), false);
  assert.equal(fs.readFileSync(sourceFile, 'utf8'), '["000001"]');
  const pure = create(clock, {stateFile: null});
  assert.throws(() => pure.checkResponse(EM, 429, {}));
  assert.equal(fs.existsSync(fixture.directory), false);
});

test('restriction-only persistence does not alter source caches or serialize URLs and headers', t => {
  const fixture = privateFixture(t), clock = fakeClock(), governor = create(clock, {stateFile: fixture.stateFile});
  const sourceFile = path.join(fixture.root, 'stocks_snapshot.json');
  fs.writeFileSync(sourceFile, '{"retained":"source data"}', {mode: 0o600});
  assert.throws(() => governor.checkResponse(EM, 429, {'Retry-After': '120', Cookie: 'private-token', Authorization: 'secret-token'}));
  const bytes = fs.readFileSync(fixture.stateFile, 'utf8');
  for (const secret of ['secret', 'not-for-status', 'http', 'token', 'Cookie', 'Authorization', 'Retry']) assert.ok(!bytes.includes(secret));
  assert.equal(fs.readFileSync(sourceFile, 'utf8'), '{"retained":"source data"}');
});

test('corrupt, unknown-schema, oversized and unexpected-family state fail closed', async t => {
  for (const body of [
    '{broken', JSON.stringify({schemaVersion: 2, providers: {}}),
    JSON.stringify({schemaVersion: 99, providers: {}, legacyOther: null}), ' '.repeat(17000),
    JSON.stringify({schemaVersion: 1, providers: {eastmoney: {blockedUntil: -1, status: 429}}}),
    JSON.stringify({schemaVersion: 1, providers: {'url-secret.example': {blockedUntil: 42, status: 403}}}),
    JSON.stringify({schemaVersion: 1, providers: {}, credential: 'not-supported'})
  ]) {
    const fixture = privateFixture(t), clock = fakeClock();
    fs.mkdirSync(fixture.directory, {mode: 0o700});
    fs.writeFileSync(fixture.stateFile, body, {mode: 0o600});
    await assertStopped(create(clock, {stateFile: fixture.stateFile}));
  }
});

test('insecure directory/file permission bits fail closed even for a root process', async t => {
  for (const mode of ['directory', 'file']) {
    const fixture = privateFixture(t), clock = fakeClock();
    storedState(fixture.stateFile, {});
    fs.chmodSync(mode === 'directory' ? fixture.directory : fixture.stateFile, mode === 'directory' ? 0o755 : 0o644);
    await assertStopped(create(clock, {stateFile: fixture.stateFile}));
  }
});

test('symlinked private files and parent directories are rejected without altering their targets', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  storedState(fixture.stateFile, {});
  const before = fs.readFileSync(fixture.stateFile, 'utf8');
  const aliasDirectory = path.join(fixture.root, 'alias');
  fs.symlinkSync(fixture.directory, aliasDirectory);
  await assertStopped(create(clock, {stateFile: path.join(aliasDirectory, 'cooldown.json')}));
  const aliasFile = path.join(fixture.directory, 'alias.json');
  fs.symlinkSync(fixture.stateFile, aliasFile);
  await assertStopped(create(clock, {stateFile: aliasFile}));
  assert.equal(fs.readFileSync(fixture.stateFile, 'utf8'), before);
});

test('a state file changed to corrupt after startup blocks the very next physical request', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  storedState(fixture.stateFile, {});
  const governor = create(clock, {stateFile: fixture.stateFile});
  fs.writeFileSync(fixture.stateFile, 'corrupt-after-startup');
  await assertStopped(governor);
  fs.writeFileSync(fixture.stateFile, JSON.stringify({schemaVersion: 1, providers: {}}));
  await assertStopped(governor); // An availability failure is sticky until operator recovery/restart.
});

test('an exclusive restriction-write lock prevents stale writers from overwriting state', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  storedState(fixture.stateFile, {eastmoney: {blockedUntil: clock.now() + 7200000, status: 429}});
  const before = fs.readFileSync(fixture.stateFile, 'utf8');
  const lockFile = fixture.stateFile + '.lock';
  fs.writeFileSync(lockFile, '', {mode: 0o600});
  const governor = create(clock, {stateFile: fixture.stateFile});
  assert.throws(() => governor.checkResponse(TX, 403, {}), error => error.code === 'MARKET_RESTRICTED' && error.stateUnavailable === true);
  await assertStopped(governor, TX_HISTORY);
  assert.equal(fs.readFileSync(fixture.stateFile, 'utf8'), before);
  assert.equal(fs.existsSync(lockFile), true); // Never remove another process's or a stale lock.
});

test('a crash lock without a published state file fails closed on restart and dispatch', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  fs.mkdirSync(fixture.directory, {mode: 0o700});
  const beforeCrash = create(clock, {stateFile: fixture.stateFile});
  fs.writeFileSync(fixture.stateFile + '.lock', '', {mode: 0o600});
  assert.equal(fs.existsSync(fixture.stateFile), false);
  await assertStopped(create(clock, {stateFile: fixture.stateFile}));
  await assertStopped(beforeCrash);
  assert.equal(fs.existsSync(fixture.stateFile + '.lock'), true);
  assert.equal(fs.existsSync(fixture.stateFile), false);
});

test('atomic rename failure fails closed and removes only this writer temporary and lock files', async t => {
  const fixture = privateFixture(t), clock = fakeClock(), governor = create(clock, {stateFile: fixture.stateFile});
  const original = fs.renameSync;
  fs.renameSync = (...args) => { if (args[1] === fixture.stateFile) throw Error('fixture denied rename'); return original(...args); };
  try {
    assert.throws(() => governor.checkResponse(EM, 429, {}), error => error.code === 'MARKET_RESTRICTED' && error.stateUnavailable === true);
  } finally { fs.renameSync = original; }
  await assertStopped(governor);
  assert.deepEqual(fs.readdirSync(fixture.directory), []);
});

test('invalid persistence locations fail closed rather than falling back to another directory', async t => {
  const clock = fakeClock();
  await assertStopped(create(clock, {stateFile: 'https://example.org/private'}));
  await assertStopped(create(clock, {stateFile: 42}));
  await assertStopped(create(clock, {stateFile: '/cooldown.json'}));
});

test('official iFinD route shares the Tonghuashun request restrictions',()=>{
 const clock=fakeClock(),g=create(clock);
 assert.equal(g.state('https://quantapi.51ifind.com/api/v1/real_time_quotation').provider,'ths');
 assert.equal(g.state('https://quantapi.51ifind.com.example.org/').provider,'other');
 assert.throws(()=>g.checkResponse('https://d.10jqka.com.cn/line',429,{}),isMarketRestrictionError);
 assert.equal(g.state('https://quantapi.51ifind.com/api/v1/real_time_quotation').cooldownLeftMs,60000);
});


// Intelligent Linkage 1.4 — shared transport restriction boundary.
test('only HTTP(S) targets without embedded credentials enter the request governor', async () => {
  const clock = fakeClock(), governor = create(clock); let calls = 0;
  for (const target of ['file:///tmp/market.json', 'ftp://push2.eastmoney.com/data',
    'https://user:password@push2.eastmoney.com/data', 'javascript:alert(1)']) {
    await assert.rejects(governor.run(target, () => { calls++; }), /Invalid market request URL/);
  }
  assert.equal(calls, 0);
  assert.equal(clock.timerCount(), 0);
  assert.equal(await governor.run('http://qt.gtimg.cn/q=sh600000', () => 'ok'), 'ok');
});

test('unreadable Retry-After still applies the mandatory restriction and rejects queued work', async () => {
  const clock = fakeClock(), governor = create(clock), pending = deferred();
  const active = governor.run(EM, () => pending.promise);
  const queued = errorOf(governor.run(EM_HISTORY, () => 'must not start'));
  const headers = {get() { throw Error('header adapter failed'); }};
  assert.throws(() => governor.checkResponse(EM, 429, headers),
    e => isMarketRestrictionError(e) && e.resumeAt === clock.now() + 60000);
  assert.equal((await queued).status, 429);
  pending.resolve('finished'); assert.equal(await active, 'finished');
  assert.equal(governor.state(EM).queued, 0);
});

test('Retry-After rejects non HTTP date syntax but preserves supported date formats', () => {
  const clock = fakeClock();
  for (const value of ['2099-01-01', '2099/01/01', '-12']) {
    const g = create(clock);
    assert.throws(() => g.checkResponse(EM, 429, {'Retry-After':value}),
      e => isMarketRestrictionError(e) && e.resumeAt === clock.now() + 60000);
  }
  const g = create(clock);
  const until = clock.now() + 180000;
  assert.throws(() => g.checkResponse(EM, 429, {'Retry-After':new Date(until).toUTCString()}),
    e => isMarketRestrictionError(e) && e.resumeAt === until);
});

test('a shorter restriction never changes the cause of the effective longer cooldown', async () => {
  const clock = fakeClock(), g = create(clock);
  assert.throws(() => g.checkResponse(EM, 429, {'Retry-After':'7200'}));
  const until = g.state(EM).cooldownUntil;
  assert.throws(() => g.checkResponse(EM_HISTORY, 403, {}),
    e => e.status === 403 && e.resumeAt === until); // Actual HTTP response remains observable.
  assert.equal(g.state(EM).restrictionStatus, 429);
  assert.equal((await errorOf(g.run(EM_NUMBERED, () => {}))).status, 429);
  assert.throws(() => g.checkResponse(EM, 403, {'Retry-After':'7200'}));
  assert.equal(g.state(EM).restrictionStatus, 403);
});

test('equal persisted deadlines converge to 403 without shortening or rewriting state', t => {
  const fixture = privateFixture(t), clock = fakeClock(), until = clock.now() + 900000;
  storedState(fixture.stateFile, {eastmoney:{blockedUntil:until,status:429}});
  const reader = create(clock,{stateFile:fixture.stateFile});
  assert.equal(reader.state(EM).restrictionStatus,429);
  storedState(fixture.stateFile, {eastmoney:{blockedUntil:until,status:403}});
  const before = fs.readFileSync(fixture.stateFile,'utf8');
  assert.equal(reader.state(EM).restrictionStatus,403);
  assert.equal(reader.state(EM).cooldownUntil,until);
  assert.equal(fs.readFileSync(fixture.stateFile,'utf8'),before);
});

test('a late ordinary transport failure after clock regression is fail-closed', async () => {
  const clock = fakeClock(), g = create(clock), pending = deferred();
  const error = errorOf(g.run(EM, () => pending.promise));
  const queued = errorOf(g.run(EM_HISTORY, () => 'must not start'));
  clock.stall(-1);
  pending.reject(Error('ordinary transport failure'));
  assert.equal((await error).stateUnavailable,true);
  assert.equal((await queued).stateUnavailable,true);
  assert.equal(g.state(EM).active,0);
  assert.equal((await errorOf(g.run(TX, () => {}))).stateUnavailable,true);
});

test('late ordinary transport failure cannot bypass a newly restricted family; others remain independent', async () => {
  const clock = fakeClock(), g = create(clock), pending = deferred(), other = deferred();
  const first = errorOf(g.run(EM, () => pending.promise));
  const second = errorOf(g.run(TX, () => other.promise));
  assert.throws(() => g.checkResponse(EM_HISTORY, 429, {}),isMarketRestrictionError);
  const transportError = Error('ordinary transport failure');
  pending.reject(transportError); other.reject(transportError);
  assert.equal((await first).status,429);
  assert.equal(await second,transportError);
  assert.equal(g.state(EM).active,0);
  assert.equal(g.state(TX).active,0);
});

test('late ordinary failure observes a restriction persisted by a different instance', async t => {
  const fixture = privateFixture(t), clock = fakeClock(), pending = deferred();
  const reader = create(clock,{stateFile:fixture.stateFile}), writer = create(clock,{stateFile:fixture.stateFile});
  const failure = errorOf(reader.run(EM, () => pending.promise));
  assert.throws(() => writer.checkResponse(EM_HISTORY,403,{}),isMarketRestrictionError);
  pending.reject(Error('ordinary transport failure'));
  const restricted = await failure;
  assert.equal(restricted.status,403);
  assert.equal(restricted.resumeAt,writer.state(EM).cooldownUntil);
});

test('corrupt persisted state cannot turn a late transport failure into a retry signal', async t => {
  const fixture = privateFixture(t), clock = fakeClock(), pending = deferred();
  storedState(fixture.stateFile,{});
  const g = create(clock,{stateFile:fixture.stateFile});
  const failure = errorOf(g.run(EM, () => pending.promise));
  fs.writeFileSync(fixture.stateFile,'corrupt-after-start');
  pending.reject(Error('ordinary transport failure'));
  assert.equal((await failure).stateUnavailable,true);
  await assertStopped(g,TX);
});

test('unrepresentable Retry-After never shortens an upstream restriction to the local minimum', async () => {
  for (const delay of ['999999999999999999999999999999999999', '9'.repeat(400), '9007199254741']) {
    const clock = fakeClock(), governor = create(clock);
    assert.throws(() => governor.checkResponse(EM, 429, {'Retry-After': delay}),
      error => isMarketRestrictionError(error) && error.stateUnavailable === true);
    await clock.advance(60001);
    const error = await errorOf(governor.run(EM_HISTORY, () => assert.fail('overflow must not authorize a request')));
    assert.equal(error.stateUnavailable, true);
    assert.equal(governor.state(EM).stateUnavailable, true);
  }
});

// Synthetic filesystem races only: no supplier or production requests.
test('cooldown state replacement during read fails closed instead of admitting a fresh state', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  storedState(fixture.stateFile, {});
  const original = fs.openSync;
  let replaced = false;
  fs.openSync = function(file, ...args) {
    if (file === fixture.stateFile && !replaced) {
      replaced = true;
      fs.renameSync(file, file + '.original');
      storedState(file, {});
    }
    return original.call(this, file, ...args);
  };
  let governor;
  try { governor = create(clock, {stateFile: fixture.stateFile}); }
  finally { fs.openSync = original; }
  assert.equal(replaced, true);
  await assertStopped(governor);
});

test('cooldown state growth is bounded before parsing and blocks request dispatch', async t => {
  const fixture = privateFixture(t), clock = fakeClock();
  storedState(fixture.stateFile, {});
  const originalRead = fs.readSync, originalReadFile = fs.readFileSync;
  let grown = false, bytes = 0;
  const size = fs.statSync(fixture.stateFile).size;
  const grow = () => {
    if (!grown) { grown = true; fs.appendFileSync(fixture.stateFile, ' '.repeat(65536)); }
  };
  // The old reader uses readFileSync(fd); the shared reader uses readSync.
  // Inject at the actual first read in both implementations.
  fs.readFileSync = function(file, ...args) {
    if (typeof file === 'number') {
      grow(); const result = originalReadFile.call(this, file, ...args);
      bytes += Buffer.byteLength(result); return result;
    }
    return originalReadFile.call(this, file, ...args);
  };
  fs.readSync = function(...args) {
    grow();
    const n = originalRead.apply(this, args); bytes += n; return n;
  };
  let governor;
  try { governor = create(clock, {stateFile: fixture.stateFile}); }
  finally { fs.readSync = originalRead; fs.readFileSync = originalReadFile; }
  assert.equal(grown, true);
  assert.ok(bytes > 0 && bytes <= size + 1, 'must read only the bounded window: ' + bytes);
  await assertStopped(governor);
});

test('cooldown state swapped to FIFO cannot block the request event loop', t => {
  const fixture = privateFixture(t);
  storedState(fixture.stateFile, {});
  const {spawnSync} = require('node:child_process');
  const script = `
    const fs=require('node:fs'),cp=require('node:child_process');
    const {createMarketRequestGovernor}=require(${JSON.stringify(require.resolve('../src/core/market-request-governor'))});
    const file=process.argv[1],open=fs.openSync;let swapped=false;
    fs.openSync=function(name,...args){
      if(name===file&&!swapped){swapped=true;fs.unlinkSync(file);
        const r=cp.spawnSync('mkfifo',['-m','600',file]);if(r.status!==0)throw Error('mkfifo failed');}
      return open.call(this,name,...args);
    };
    const g=createMarketRequestGovernor({stateFile:file});
    if(!swapped||!g.state('https://qt.gtimg.cn/q=sh600000').stateUnavailable)process.exitCode=3;
  `;
  const result = spawnSync(process.execPath, ['-e', script, fixture.stateFile], {timeout:3000, encoding:'utf8'});
  assert.equal(result.error, undefined, 'reader must return without blocking: ' + result.error?.code);
  assert.equal(result.status, 0, result.stderr);
});

test('transport quality windows are bounded per provider and do not count refusals or unobserved tasks as successful data',async()=>{
 const g=createMarketRequestGovernor({minIntervalMs:1,now:(()=>{let t=1750000000000;return ()=>++t})()});
 assert.equal(g.measure(EM).recent.completionPct,null);
 const ok=receipt=>{receipt.start('node-https');receipt.response(200)};
 const failed=receipt=>{receipt.start('curl');throw Error('timeout')};
 await g.run(EM,()=>true);
 assert.equal(g.measure(EM).recent.count,0);
 for(let i=0;i<129;i++)await g.run(EM,ok);
 for(let i=0;i<2;i++)await assert.rejects(g.run(EM,failed),/timeout/);
 const r=g.measure(EM).recent;
 assert.equal(r.count,128);assert.equal(r.completed,126);assert.equal(r.completionPct,98.44);
 assert.equal(r.consecutiveFailures,2);assert.ok(r.queueP95Ms>=0&&r.transportP95Ms>=0);
 assert.equal(g.measure(TX).recent.count,0);assert.equal(g.measure(EM).businessSuccessObserved,false);
 assert.equal(JSON.stringify(g.measure(EM)).includes('secret'),false);
 await g.run(EM,ok);assert.equal(g.measure(EM).recent.consecutiveFailures,0);
});

test('three observed upstream errors open a local breaker, shed queued work and allow a single ordinary recovery read',async()=>{
 const clock=fakeClock(),g=create(clock,{minIntervalMs:0,maxActive:2});
 const bad=r=>{r.start('node-https');r.response(503);throw Error('HTTP 503');};
 const good=r=>{r.start('curl');r.response(200);return 1;};
 const blocked=e=>isMarketRestrictionError(e)&&e.restrictionOrigin==='transport-circuit'&&e.status===null;
 for(let i=0;i<2;i++)await assert.rejects(g.run(EM,bad),/HTTP 503/);
 const old=deferred(),held=g.run(EM_HISTORY,async r=>{r.start('curl');await old.promise;r.response(200);});
 const trigger=g.run(EM,bad);
 let sends=0;
 const queued=g.run(EM_NUMBERED,()=>sends++);
 await Promise.all([assert.rejects(trigger,/HTTP 503/),assert.rejects(queued,blocked)]);
 old.resolve();await held;
 assert.equal(g.measure(EM).circuit.openings,1);
 assert.equal(await g.run(TX,good),1);
 await clock.advance(29999);
 await assert.rejects(g.run(EM,()=>sends++),blocked);
 await clock.advance(1);
 const pause=deferred();
 const probe=g.run(EM,async r=>{r.start('curl');await pause.promise;r.response(502);throw Error('bad gateway');});
 assert.equal(g.measure(EM).circuit.probing,true);
 await assert.rejects(g.run(EM_HISTORY,()=>sends++),blocked);
 pause.resolve();await assert.rejects(probe,/bad gateway/);
 assert.equal(g.measure(EM).circuit.openings,2);
 await clock.advance(30000);
 assert.equal(await g.run(EM,good),1);
 assert.equal(g.measure(EM).circuit.resumeAt,null);
 assert.equal(g.measure(EM).circuit.recoveries,1);
 assert.equal(sends,0);
 assert.equal(g.measure(EM).businessSuccessObserved,false);
});

test('transport outage cannot shorten a mandatory cooldown or transfer to a different supplier',async()=>{
 const clock=fakeClock(),g=create(clock,{minIntervalMs:0});
 const failed=r=>{r.start('node-https');throw Error('socket timeout');};
 for(let i=0;i<3;i++)await assert.rejects(g.run(TX,failed),/socket timeout/);
 assert.equal(g.measure(TX).circuit.openings,1);
 assert.throws(()=>g.checkResponse(TX_HISTORY,429,{'Retry-After':'120'}),isMarketRestrictionError);
 await clock.advance(30000);
 await assert.rejects(g.run(TX,()=>assert.fail('provider cooldown')),e=>e.status===429);
 assert.equal(g.measure(TX).circuit.probing,false);
 assert.equal(g.measure(EM).circuit.openings,0);
 await clock.advance(90000);
 await g.run(TX,r=>{r.start('curl');r.response(200);});
 assert.equal(g.measure(TX).circuit.recoveries,1);
});

test('a native fetch outage trips the same breaker without creating synthetic curl or node-https measurements',async()=>{
 const clock=fakeClock(),g=create(clock,{minIntervalMs:0});
 for(let i=0;i<3;i++)await assert.rejects(g.run(TX,r=>{r.fetchStart();throw Error('offline');}),/offline/);
 assert.equal(g.measure(TX).recent.count,0);
 await assert.rejects(g.run(TX,()=>assert.fail()),isMarketRestrictionError);
 await clock.advance(30000);
 await g.run(TX,r=>{r.fetchStart();r.fetchStatus(503);return 'HTTP error status read';});
 assert.equal(g.measure(TX).circuit.openings,2);
 await clock.advance(30000);
 await g.run(TX,r=>{r.fetchStart();r.fetchStatus(200);});
 assert.equal(g.measure(TX).circuit.recoveries,1);
 assert.equal(g.measure(TX).recent.count,0);
});

test('persistent transport outage backs off ordinary probes beyond a slow sweep and resets without delaying a separate supplier',async()=>{
 const clock=fakeClock(),g=create(clock,{minIntervalMs:0});
 let sends=0;
 const fail=r=>{sends++;r.start('curl');r.response(503);throw Error('transport 503');};
 const success=r=>{r.start('node-https');r.response(200);return true;};
 const blocked=e=>isMarketRestrictionError(e)&&e.restrictionOrigin==='transport-circuit';
 for(let i=0;i<3;i++)await assert.rejects(g.run(EM,fail),/transport 503/);
 for(const delay of [30000,30000,60000,120000,240000,480000,900000,900000]){
  const c=g.measure(EM).circuit;
  assert.equal(c.recoveryDelay,delay);
  assert.equal(c.resumeAt,clock.now()+delay);
  assert.equal(c.lastFailureStatus,503);
  const before=sends;
  await clock.advance(delay-1);
  await assert.rejects(g.run(EM_HISTORY,fail),blocked);
  assert.equal(sends,before);
  assert.equal(await g.run(TX,success),true);
  await clock.advance(1);
  assert.equal(sends,before,'no scheduled requests');
  await assert.rejects(g.run(EM,fail),/transport 503/);
 }
 const c=g.measure(EM).circuit;
 assert.equal(c.recoveryDelay,900000);assert.equal(c.refused,8);
 assert.throws(()=>g.checkResponse(EM,429,{'Retry-After':'1200'}),e=>e.status===429);
 await clock.advance(900000);await assert.rejects(g.run(EM,success),e=>e.status===429);
 await clock.advance(300000);assert.equal(await g.run(EM,success),true);
 const reset=g.measure(EM).circuit;
 assert.equal(reset.resumeAt,null);assert.equal(reset.recoveryDelay,30000);assert.equal(reset.lastFailureStatus,null);
 assert.equal(reset.recoveries,1);assert.equal(reset.failures,0);
 for(let i=0;i<3;i++)await assert.rejects(g.run(EM,r=>{r.start('curl');throw Error('offline');}),/offline/);
 assert.equal(g.measure(EM).circuit.resumeAt,clock.now()+30000);
 assert.equal(g.measure(EM).circuit.lastFailureStatus,null);
});

test('physical starts count in-flight calls, excluding native fetch and local postprocessing',async()=>{
 const g=createMarketRequestGovernor({minIntervalMs:0});
 const hold=deferred();
 const task=g.run(TX,async r=>{
  r.start('curl');r.endWire();
  await hold.promise;
  r.endWire();r.response(200);
 });
 await flush();
 assert.equal(g.measure(TX).starts.count,1);
 assert.equal(g.measure(TX).recent.count,0);
 assert.equal(g.measure(EM).starts.count,0);
 await new Promise(resolve=>setTimeout(resolve,20));
 hold.resolve();await task;
 await g.run(TX,r=>{r.fetchStart();r.fetchStatus(200);});
 const m=g.measure(TX);
 assert.equal(m.starts.count,1);
 assert.ok(m.starts.complete&&Object.isFrozen(m.starts));
 assert.equal(m.recent.transferSamples,1);
 assert.ok(m.recent.transportP95Ms-m.recent.transferP95Ms>=10);
 await g.run(TX,r=>{r.start('node-https');r.response(200);});
 assert.equal(g.measure(TX).recent.transferP95Ms,null);
 assert.equal(g.measure(TX).recent.transferSamples,1);
 for(let i=0;i<127;i++)await g.run(TX,r=>{r.start('curl');r.endWire();});
 assert.equal(g.measure(TX).starts.complete,false);
 assert.equal(g.measure(TX).starts.count,null);
});

test('cancelling queued reads frees capacity without consuming a start or cancelling the active transport',async()=>{
 const clock=fakeClock(),governor=create(clock,{maxQueue:1}),gate=deferred(),starts=[];
 const active=governor.run(TX,()=>{starts.push(clock.elapsed());return gate.promise;});
 const controller=new AbortController();
 const queued=errorOf(governor.run(TX_HISTORY,()=>assert.fail(),{signal:controller.signal}));
 controller.abort('not for supplier diagnostics');
 const err=await queued;
 assert.equal(err.code,'MARKET_QUEUE_ABORTED');
 assert.equal(err.rejectedBeforeStart,true);
 assert.equal(governor.state(TX).active,1);
 assert.equal(clock.timerCount(),0);
 const next=governor.run(TX,()=>{starts.push(clock.elapsed());return 'next';});
 gate.resolve('active');
 assert.equal(await active,'active');
 await clock.advance(1000);
 assert.equal(await next,'next');
 assert.deepEqual(starts,[0,1000]);
 assert.equal((await errorOf(governor.run(TX,()=>assert.fail(),{signal:controller.signal}))).name,'AbortError');
 assert.equal(governor.state(TX).active,0);
});

test('provider cooldown removes queued cancellation listeners without releasing in-flight work',async()=>{
 const clock=fakeClock(),g=create(clock),gate=deferred(),a=new AbortController();
 const task=g.run(EM,()=>gate.promise);
 const waiting=errorOf(g.run(EM_HISTORY,()=>assert.fail(),{signal:a.signal}));
 assert.throws(()=>g.checkResponse(EM,429,{}),isMarketRestrictionError);
 assert.ok(isMarketRestrictionError(await waiting));
 assert.equal(require('node:events').getEventListeners(a.signal,'abort').length,0);
 a.abort();
 assert.equal(g.state(EM).active,1);
 gate.resolve(true);await task;
});

test('future shared start refuses impossible jobs immediately, keeps the marker and recovers only at the allowed time',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shared-start-skew-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stateFile=path.join(dir,'cooldown.json'),file=stateFile+'.eastmoney.start';
 const clock=fakeClock(),future=clock.now()+7200000;
 fs.writeFileSync(file,String(future),{mode:0o600});
 const governor=create(clock,{stateFile,sharedStarts:true});
 let calls=0;
 for(const target of [EM,EM_HISTORY]){
  const error=await errorOf(governor.run(target,()=>++calls));
  assert.equal(error.code,'MARKET_QUEUE_TIMEOUT');
  assert.equal(error.reason,'shared-start-in-future');
  assert.equal(error.rejectedBeforeStart,true);
  assert.equal(error.earliestStartAt,future+1000);
  const status=governor.state(target);
  assert.equal(status.sharedStartDeferredUntil,error.earliestStartAt);
  assert.equal(status.sharedStartWaitMs,7201000);
  assert.equal(status.cooldownLeftMs,0);
  assert.equal(governor.state(TX).sharedStartWaitMs,undefined);
 }
 assert.equal(clock.timerCount(),0);assert.equal(calls,0);
 assert.equal(fs.readFileSync(file,'utf8'),String(future));
 assert.equal(await governor.run(TX,()=>42),42);
 await clock.advance(7200000);
 const next=governor.run(EM,()=>++calls);
 await clock.advance(999);assert.equal(calls,0);
 assert.equal(governor.state(EM).sharedStartWaitMs,1);
 await clock.advance(1);assert.equal(await next,1);
 assert.equal(governor.state(EM).sharedStartWaitMs,undefined);
});

test('focus backup can use the next free start but cannot starve queued history',async()=>{
  const clock=fakeClock(),g=create(clock),starts=[];
  const request=(label,focus=false)=>g.run(focus?TX:TX_HISTORY,()=>{
    starts.push([label,clock.elapsed()]);
  },{focus});
  const work=[request('active'),request('h1'),request('h2'),request('f1',true),request('f2',true)];
  await clock.advance(5000);
  await Promise.all(work);
  assert.deepEqual(starts,[['active',0],['f1',1000],['h1',2000],['f2',3000],['h2',4000]]);
});

test('a pending focus read shares the ordinary supplier restriction and never starts after 429',async()=>{
  const clock=fakeClock(),g=create(clock),starts=[];
  await g.run(TX_HISTORY,()=>starts.push('active'));
  const work=[errorOf(g.run(TX_HISTORY,()=>starts.push('history'))),
    errorOf(g.run(TX,()=>starts.push('focus'),{focus:true}))];
  assert.throws(()=>g.checkResponse(TX_HISTORY,429,{}),isMarketRestrictionError);
  await clock.advance(5000);
  for(const err of await Promise.all(work))assert.equal(err.code,'MARKET_RESTRICTED');
  assert.deepEqual(starts,['active']);
});

test('historical HTTP failures cannot shed queued quotes or be reset by a healthy quote',async()=>{
 for(const [history,quote,status] of [[TX_HISTORY,TX,501],[EM_HISTORY,EM,503]]){
  const clock=fakeClock(),g=create(clock);
  const denied=e=>e.restrictionOrigin==='transport-circuit'&&e.rejectedBeforeStart;
  const fail=r=>{r.start('curl');r.response(status);throw Error('history failed');};
  const ok=r=>{r.start('node-https');r.response(200);return 'ok';};
  const jobs=[g.run(history,fail),g.run(history,fail),g.run(quote,ok),g.run(history,fail),
    g.run(history,ok),g.run(quote,ok)].map(x=>x.catch(e=>e));
  await clock.advance(5000);
  const results=await Promise.all(jobs);
  assert.equal(results[2],'ok');
  assert.equal(results[5],'ok');
  assert.equal(denied(results[4]),true);
  assert.equal(g.measure(quote).circuit.openings,0);
  assert.equal(g.measure(quote).historyCircuit.lastFailureStatus,status);
  await assert.rejects(g.run(history+'?code=another',ok),denied);
  await clock.advance(30000);
  assert.equal(await g.run(history,ok),'ok');
  assert.equal(g.measure(quote).historyCircuit.recoveries,1);
 }
});

test('a history probe is single-flight and never overrides a shared rate restriction',async()=>{
 const clock=fakeClock(),g=create(clock,{minIntervalMs:0,maxActive:2});
 const bad=r=>{r.start('curl');r.response(503);throw Error('history');};
 for(let i=0;i<3;i++)await assert.rejects(g.run(TX_HISTORY,bad),/history/);
 await clock.advance(30000);
 const pause=deferred();
 const probe=g.run(TX_HISTORY,async r=>{r.start('curl');await pause.promise;r.response(200);});
 await assert.rejects(g.run(TX_HISTORY,()=>assert.fail()),isMarketRestrictionError);
 await g.run(TX,r=>{r.start('node-https');r.response(200);});
 pause.resolve();await probe;
 assert.throws(()=>g.checkResponse(TX_HISTORY,429,{'Retry-After':'120'}),isMarketRestrictionError);
 for(const target of [TX,TX_HISTORY])await assert.rejects(g.run(target,()=>assert.fail()),e=>e.status===429);
});

test('unattributed transport loss still opens the family circuit on a history request',async()=>{
 const clock=fakeClock(),g=create(clock,{minIntervalMs:0});
 for(let i=0;i<3;i++)await assert.rejects(g.run(EM_HISTORY,r=>{r.start('curl');throw Error('offline');}),/offline/);
 await assert.rejects(g.run(EM,()=>assert.fail()),isMarketRestrictionError);
});

test('a healthy history receipt interrupts a network-loss streak, without clearing quote HTTP failures',async()=>{
 const g=create(fakeClock(),{minIntervalMs:0});
 const success=r=>{r.start('curl');r.response(200);};
 for(const status of [null,502]){
  const fail=r=>{r.start('curl');if(status)r.response(status);throw Error('failed');};
  for(let i=0;i<2;i++)await assert.rejects(g.run(EM,fail),/failed/);
  await g.run(EM_HISTORY,success);
  await assert.rejects(g.run(EM,fail),/failed/);
  assert.equal(g.measure(EM).circuit.openings,status?1:0);
  if(!status)await g.run(EM,success);
 }
});

test('local read-only desktop refuses every supplier before acquiring a budget or dispatching a transport',async t=>{
 const previous=process.env.V6_LOCAL_READONLY_MARKET;
 t.after(()=>{if(previous===undefined)delete process.env.V6_LOCAL_READONLY_MARKET;else process.env.V6_LOCAL_READONLY_MARKET=previous;});
 const g=createMarketRequestGovernor({minIntervalMs:0});
 let dispatched=0;
 const task=async()=>++dispatched;
 process.env.V6_LOCAL_READONLY_MARKET='1';
 for(const target of [EM,EM_HISTORY,TX,TX_HISTORY,'https://hq.sinajs.cn/','https://www.10jqka.com.cn/','https://www.cls.cn/']){
  await assert.rejects(g.run(target,task),e=>isMarketRestrictionError(e)&&
    e.rejectedBeforeStart===true&&e.status===null&&e.restrictionOrigin==='local-readonly');
 }
 assert.equal(dispatched,0);
 delete process.env.V6_LOCAL_READONLY_MARKET;
 assert.equal(await g.run(TX,task),1);
});

test('suspension between wire observation and synchronous transport invocation cannot shorten the start interval',async()=>{
 for(const kind of ['node-https','curl','fetch']){
  const clock=fakeClock(),governor=create(clock,{maxActive:2}),wire=[],held=deferred();
  function send(attempt){
   if(kind==='fetch')attempt.fetchStart();
   else attempt.start(kind);
   if(!wire.length)clock.stall(45);
   wire.push(clock.elapsed());
   return held.promise;
  }
  const jobs=[governor.run(EM,send),governor.run(EM_HISTORY,send)];
  await clock.advance(999);
  assert.deepEqual(wire,[45],kind);
  await clock.advance(1);
  assert.deepEqual(wire,[45,1045],kind);
  held.resolve();
  await Promise.all(jobs);
  assert.equal(clock.timerCount(),0);
 }
});

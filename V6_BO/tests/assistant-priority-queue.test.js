'use strict';

// Deterministic queue/transport fixtures only. These tests do not connect to
// Feishu or establish gateway acceptance or receipt on a user's device.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createQueue } = require('../feishuq');

function fixture(transport = (_text, done) => done(true, 'fixture response'), options = {}) {
  let time = 1000, sequence = 0;
  const timers = new Map(), calls = [], receipts = [];
  function later(delay, run) {
    const id = ++sequence;
    timers.set(id, { at: time + delay, run });
    return id;
  }
  const queue = createQueue((text, done) => {
    calls.push({ text, at: time });
    transport(text, done);
  }, {
    minGap: 10, guardMs: 5000, now: () => time, sleep: later,
    setTimer: (run, delay) => later(delay, run), clearTimer: id => timers.delete(id),
    ...options
  });
  function step() {
    const next = [...timers].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
    if (!next) return false;
    timers.delete(next[0]);
    time = next[1].at;
    next[1].run();
    return true;
  }
  return {
    queue, calls, receipts, later, step,
    submit(text, opts) { return queue.send(text, (ok, info) => receipts.push({ text, ok, info }), opts); },
    run() {
      for (let count = 0; timers.size; count++) {
        assert.ok(count < 1000, 'fixture must settle without an unbounded timer/retry loop');
        step();
      }
    }
  };
}

test('all four priorities dispatch in order, preserving FIFO within each priority', () => {
  const f = fixture();
  f.submit('active', { priority: 'P3' });
  for (const priority of ['P3', 'P1', 'P2', 'P0', 'P2', 'P0', 'P3', 'P1']) {
    const suffix = f.queue.size < 4 ? 'first' : 'second';
    f.submit(priority + '-' + suffix, { priority });
  }
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), [
    'active', 'P0-first', 'P0-second', 'P1-first', 'P1-second',
    'P2-first', 'P2-second', 'P3-first', 'P3-second'
  ]);
  assert.equal(f.receipts.length, 9);
  assert.ok(f.receipts.every(x => x.ok === true));
  assert.equal(f.queue.size, 0);
  assert.equal(f.queue.running, false);
});

test('legacy booleans remain urgent/ordinary and unknown priority values never gain urgency', () => {
  const f = fixture();
  let coerced = false;
  f.submit('active');
  f.submit('legacy-false', { priority: false });
  f.submit('legacy-absent');
  const unknown = ['P9', 'p0', 'P0 ', 'true', 1, 0, null, [],
    { toString() { coerced = true; return 'P0'; } }];
  unknown.forEach((value, i) => f.submit('unknown-' + i, { priority: value }));
  f.submit('legacy-true', { priority: true });
  f.submit('exact-P0', { priority: 'P0' });
  f.submit('exact-P1', { priority: 'P1' });
  f.submit('exact-P2', { priority: 'P2' });
  f.submit('exact-P3', { priority: 'P3' });
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), [
    'active', 'legacy-true', 'exact-P0', 'exact-P1',
    'legacy-false', 'legacy-absent', 'exact-P2',
    ...unknown.map((_value, i) => 'unknown-' + i), 'exact-P3'
  ]);
  assert.equal(coerced, false, 'priority parsing must not coerce an arbitrary object');
  assert.equal(f.receipts.length, 17);
});

test('overflow evicts the oldest message in the lowest eligible priority, not the next higher-priority message', () => {
  const f = fixture(undefined, { maxQ: 5 });
  f.submit('active');
  for (const [text, priority] of [
    ['P1-keep', 'P1'], ['P3-oldest', 'P3'], ['P2-keep', 'P2'], ['P3-next', 'P3'], ['P0-keep', 'P0']
  ]) f.submit(text, { priority });
  f.submit('P1-new', { priority: 'P1' });
  assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['P3-oldest', false]]);
  f.submit('P2-new', { priority: 'P2' });
  assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['P3-oldest', false], ['P3-next', false]]);
  assert.equal(f.queue.size, 5);
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), ['active', 'P0-keep', 'P1-keep', 'P1-new', 'P2-keep', 'P2-new']);
  assert.equal(f.queue.stats().dropped, 2);
  assert.equal(f.receipts.length, 8, 'each evicted or dispatched job settles exactly once');
});

test('a full queue never evicts a higher-priority message for a lower-priority arrival', () => {
  for (const [waiting, incoming] of [['P0', 'P1'], ['P1', 'P2'], ['P2', 'P3']]) {
    const f = fixture(undefined, { maxQ: 2 });
    f.submit('active');
    f.submit('kept-first', { priority: waiting });
    f.submit('kept-second', { priority: waiting });
    f.submit('rejected', { priority: incoming });
    assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['rejected', false]]);
    assert.match(f.receipts[0].info, /未发送/);
    assert.equal(f.queue.size, 2);
    f.run();
    assert.deepEqual(f.calls.map(x => x.text), ['active', 'kept-first', 'kept-second']);
    assert.equal(f.receipts.filter(x => x.text === 'rejected').length, 1);
    assert.equal(f.queue.stats().dropped, 1);
  }
});

test('pending P0 and legacy urgent messages are never evicted, including by another P0', () => {
  const f = fixture(undefined, { maxQ: 2 });
  f.submit('active');
  f.submit('P0-first', { priority: 'P0' });
  f.submit('legacy-urgent', { priority: true });
  f.submit('P0-excess', { priority: 'P0' });
  f.submit('legacy-excess', { priority: true });
  f.submit('ordinary-excess', { priority: false });
  assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [
    ['P0-excess', false], ['legacy-excess', false], ['ordinary-excess', false]
  ]);
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), ['active', 'P0-first', 'legacy-urgent']);
  assert.equal(f.queue.stats().dropped, 3);
  assert.equal(f.receipts.length, 6);
});

test('equal ordinary priorities retain the original explicit oldest-drop behavior when full', () => {
  for (const priority of ['P1', 'P2', 'P3', false, undefined]) {
    const f = fixture(undefined, { maxQ: 2 });
    f.submit('active');
    f.submit('oldest', { priority });
    f.submit('next', { priority });
    f.submit('new', { priority });
    assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['oldest', false]]);
    assert.match(f.receipts[0].info, /被丢弃/);
    f.run();
    assert.deepEqual(f.calls.map(x => x.text), ['active', 'next', 'new']);
    assert.equal(f.receipts.length, 4);
  }
});

test('reentrant eviction callbacks keep the queue bounded and cannot hide a later callback failure', () => {
  const f = fixture(undefined, { maxQ: 2 });
  const observedSizes = [], callbacks = [];
  f.submit('active');
  f.queue.send('P3-old', (ok, info) => {
    callbacks.push(['P3-old', ok, info]);
    observedSizes.push(f.queue.size);
    f.submit('P0-reentrant', { priority: 'P0' });
    observedSizes.push(f.queue.size);
  }, { priority: 'P3' });
  f.queue.send('P2-old', (ok, info) => {
    callbacks.push(['P2-old', ok, info]);
    throw Error('isolated callback failure');
  }, { priority: 'P2' });
  f.submit('P1-new', { priority: 'P1' });
  assert.deepEqual(observedSizes, [2, 2]);
  assert.deepEqual(callbacks.map(x => x.slice(0, 2)), [['P3-old', false], ['P2-old', false]]);
  assert.equal(f.queue.stats().callbackErrors, 1);
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), ['active', 'P0-reentrant', 'P1-new']);
  assert.equal(f.queue.stats().dropped, 2);
  assert.equal(f.receipts.length + callbacks.length, 5);
});

test('priority never bypasses the original minimum interval after the previous attempt settles', () => {
  let f;
  f = fixture((_text, done) => f.later(7, () => done(true, 'fixture response')), { minGap: 1200 });
  f.submit('active', { priority: 'P3' });
  f.submit('P3', { priority: 'P3' });
  f.submit('P1', { priority: 'P1' });
  f.submit('P0', { priority: 'P0' });
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), ['active', 'P0', 'P1', 'P3']);
  assert.deepEqual(f.calls.map(x => x.at), [1000, 2207, 3414, 4621]);
  assert.equal(f.receipts.length, 4);
});

test('a confirmed rate-limit retry preserves its active job, rechecks approval, and settles once', () => {
  let attempts = 0, reviews = 0;
  const f = fixture((text, done) => {
    if (text === 'active-retry' && ++attempts === 1) done(false, 'HTTP 429');
    else done(true, 'fixture response');
  }, { minGap: 1200 });
  f.submit('active-retry', { priority: 'P2', beforeSend: () => { reviews++; return { ok: true }; } });
  f.submit('P3', { priority: 'P3' });
  f.submit('P0', { priority: 'P0' });
  f.run();
  // DTL 62.f: ordinary retry defers behind the waiting P0 risk alert.
  assert.deepEqual(f.calls.map(x => x.text), ['active-retry', 'P0', 'active-retry', 'P3']);
  assert.deepEqual(f.calls.map(x => x.at), [1000, 2200, 3400, 4600]);
  assert.equal(reviews, 2);
  assert.equal(f.queue.stats().retried, 1);
  assert.equal(f.receipts.length, 3);
  assert.ok(f.receipts.every(x => x.ok === true));
});

test('revocation while waiting for a retry blocks transport even if the review reason contains HTTP 429', () => {
  let reviews = 0;
  const f = fixture((text, done) => done(text !== 'revoked', text === 'revoked' ? 'HTTP 429' : 'fixture response'));
  f.submit('revoked', { priority: 'P0', beforeSend: () =>
    ++reviews === 1 ? true : { ok: false, why: 'revoked after HTTP 429' } });
  f.submit('next', { priority: 'P1' });
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), ['revoked', 'next']);
  assert.equal(reviews, 2);
  assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['revoked', false], ['next', true]]);
  assert.equal(f.receipts[0].info, 'revoked after HTTP 429');
  assert.equal(f.queue.stats().retried, 1);
});

test('unknown transport outcomes do not retry despite rate-limit words or a P0 priority', () => {
  for (const info of ['结果未知：HTTP 429', 'ETIMEDOUT HTTP 429', 'HTTP 503 too many requests']) {
    const f = fixture((text, done) => done(text !== 'unknown', text === 'unknown' ? info : 'fixture response'));
    f.submit('unknown', { priority: 'P0' });
    f.submit('next', { priority: 'P1' });
    f.run();
    assert.deepEqual(f.calls.map(x => x.text), ['unknown', 'next']);
    assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['unknown', false], ['next', true]]);
    assert.equal(f.receipts[0].info, info);
    assert.equal(f.queue.stats().retried, 0);
  }
});

test('a watchdog releases the queue as unknown and late callbacks cannot resettle or retry the message', () => {
  let late;
  const f = fixture((text, done) => {
    if (text === 'unknown') late = done;
    else done(true, 'fixture response');
  }, { guardMs: 25 });
  f.submit('unknown', { priority: 'P1' });
  f.submit('P3', { priority: 'P3' });
  f.submit('P0', { priority: 'P0' });
  f.run();
  assert.deepEqual(f.calls.map(x => x.text), ['unknown', 'P0', 'P3']);
  assert.deepEqual(f.receipts.map(x => [x.text, x.ok]), [['unknown', false], ['P0', true], ['P3', true]]);
  assert.match(f.receipts[0].info, /结果未知/);
  late(true, 'late fixture response');
  late(false, 'HTTP 429');
  f.run();
  assert.equal(f.calls.length, 3);
  assert.equal(f.receipts.length, 3);
  assert.equal(f.queue.stats().retried, 0);
  assert.equal(f.queue.stats().guarded, 1);
  assert.equal(f.queue.running, false);
});

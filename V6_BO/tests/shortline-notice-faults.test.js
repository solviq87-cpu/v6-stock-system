'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createShortlineNoticeScheduler} = require('../src/research/shortline-notice-scheduler');

const start = Date.parse('2026-11-20T16:10:00+08:00');
const names = ['main', 'book-0000000000000001', 'book-0000000000000002'];

function harness(books, {probe = () => true, run = () => ({ok: true})} = {}) {
  let at = start;
  const calls = [];
  const clock = {
    read: () => at,
    move: ms => { at += ms; }
  };
  const tick = createShortlineNoticeScheduler({
    root: '/unused', isPrimary: () => true, clock: clock.read,
    getMarketSession(time) {
      const local = new Date(time + 8 * 3600000);
      return {day: local.toISOString().slice(0, 10), minute: local.getUTCHours() * 60 + local.getUTCMinutes(), openDay: true};
    },
    listBooks: () => books.map(book => ({book, dir: book})),
    hasDue: ({dir}) => probe(dir, clock),
    async runJob(payload) {
      calls.push({book: payload.book, dispatchedAt: at, payloadAt: payload.now});
      return run(payload.book, clock, tick);
    }
  });
  return {tick, clock, calls};
}

test('failed workspace retry starts its cooldown when the asynchronous failure is observed', async () => {
  const f = harness(['main'], {run(_book, clock) { clock.move(30000); return {ok: false, httpStatus: 503}; }});
  assert.equal((await f.tick()).scheduled, 1);
  f.clock.move(30000);
  assert.equal((await f.tick()).scheduled, 0, 'only 30 seconds have passed since the last failure');
  f.clock.move(30000);
  assert.equal((await f.tick()).scheduled, 1);
});

test('a slow due-file read yields the scan and lets the next book lead the next turn', async () => {
  const f = harness(names, {probe(book, clock) { if (book === 'main') clock.move(15000); return true; }});
  assert.equal((await f.tick()).scheduled, 0, 'the due-file read exhausted the launch budget');
  f.clock.move(15000);
  await f.tick();
  assert.deepEqual(f.calls.map(call => call.book), names.slice(1));
});

test('regression of the wall clock during a due-file read ends this scan', async () => {
  let first = true;
  const f = harness(names, {probe(_book, clock) {
    if (first) { first = false; clock.move(-1); }
    return true;
  }});
  assert.equal((await f.tick()).scheduled, 0);
  f.clock.move(30001);
  assert.equal((await f.tick()).scheduled, 3);
});

function random(seed) {
  let value = seed;
  return bound => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return Math.floor(value / 0x100000000 * bound);
  };
}

test('seeded recovery schedules obey per-book backoff, real dispatch time and single flight', async t => {
  for (const seed of [17, 661, 20261201, 0xfeed1e]) {
    await t.test('seed ' + seed, async () => {
      const pick = random(seed), retryAt = new Map(), failures = new Map(), probes = new Map();
      for (const book of names) probes.set(book, 0);
      // Draw the complete input before execution: admissions or failures in
      // one implementation cannot change the later inputs to the other.
      const turns = Array.from({length: 48}, () => ({
        advance: [1000, 15000, 30000, 60000][pick(4)],
        jobs: Object.fromEntries(names.map(book => [book, {
          probeMs: [0, 77, 1000, 15000][pick(4)], due: pick(5) !== 0,
          elapsedMs: [0, 1000, 15000, 30000, 55000][pick(5)], outcome: pick(4)
        }]))
      }));
      let active = 0, input;
      const events = [];
      const f = harness(names, {
        probe(book, clock) {
          probes.set(book, probes.get(book) + 1);
          clock.move(input.jobs[book].probeMs);
          return input.jobs[book].due;
        },
        async run(book, clock, nestedTick) {
          const event = {book, at: clock.read(), nextEligible: retryAt.get(book) || 0, alreadyRunning: active};
          events.push(event);
          active++;
          event.nested = (await nestedTick()).scheduled;
          clock.move(input.jobs[book].elapsedMs);
          active--;
          const result = input.jobs[book].outcome;
          if (result === 0) {
            failures.delete(book); retryAt.delete(book);
            return {ok: true};
          }
          const consecutive = (failures.get(book) || 0) + 1;
          failures.set(book, consecutive);
          retryAt.set(book, clock.read() + Math.min(300000, 30000 * 2 ** Math.min(consecutive, 4)));
          if (result === 1) throw Error('synthetic worker exit');
          return {ok: false, httpStatus: result === 2 ? 503 : 422};
        }
      });
      // The scheduler catches worker exceptions. Inspect observations outside
      // the callback so an assertion can never be mistaken for a failed job.
      for (const [turn, next] of turns.entries()) {
        input = next;
        f.clock.move(input.advance);
        const scanAt = f.clock.read(), before = events.length;
        const result = await f.tick();
        const launched = events.slice(before);
        assert.equal(result.scheduled, launched.length);
        assert.ok(result.scheduled <= 8);
        for (const [i, event] of launched.entries()) {
          const label = JSON.stringify({seed, turn, scanAt, input, event});
          assert.equal(event.alreadyRunning, 0, label);
          assert.equal(event.nested, 0, label);
          assert.ok(event.at >= event.nextEligible, label);
          assert.ok(event.at >= scanAt && event.at - scanAt < 15000, label);
          assert.equal(f.calls[before + i].payloadAt, event.at, label);
        }
      }
      assert.ok(events.length > 5);
      assert.ok([...probes.values()].every(n => n > 0));
    });
  }
});

'use strict';

// Independent second review: a provider-wide loss of reported amount must be
// archived for the whole 128-stock scan, including every withdrawn old thesis.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const R = require('../src/strategy/repair-pattern-research');
const Runtime = require('../src/server/repair-pattern-runtime');

const sessions = require('../config/research-calendar-2026.json').sessions
  .filter(row => row.open && row.date <= '2026-11-17').map(row => row.date).slice(-70);
const at = day => Date.parse(day + 'T15:20:00+08:00');
function bars() {
  const tail = [13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13, 13, 13.02, 13.05, 13.08, 13.1, 13.15, 13.2, 13.7];
  return Array.from({length: 60}, (_, index) => {
    const close = index < 45 ? +(10 + index * .08).toFixed(4) : tail[index - 45];
    return {date: sessions[index], open: close - .06, close, high: close + .02, low: close - .12,
      volume: index === 59 ? 1500000 : index >= 45 ? 500000 : 1000000,
      amount: 8e7, knownAt: at(sessions[index]), complete: true};
  });
}

test('128 confirmations can be withdrawn together without exceeding the original 2 MiB event cap', t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-repair-second-review-'));
  t.after(() => fs.rmSync(temporary, {recursive: true, force: true}));
  let now = at(sessions[59]);
  const options = {root: path.join(temporary, 'journal'), clock: () => now, isPrimary: () => true};
  const runtime = Runtime.createRepairPatternRuntime(options);
  const common = {name: '第二轮隔离检查', rows: bars(), source: 'em', priceBasis: 'unadjusted',
    amountUnit: 'CNY', volumeUnit: 'shares', tradeDates: sessions, asOf: now};
  const initial = Array.from({length: 128}, (_, index) => R.evaluateRepairPattern({...common,
    code: String(600000 + index)}));
  assert.ok(initial.every(signal => signal.state === 'repair_confirmed'));
  const scan = {codes: initial.map(signal => signal.code)};
  const started = performance.now();
  const first = runtime.capture({signals: initial, scan, asOf: now});
  assert.equal(first.sampleCount, 128);
  now += 600000;
  const missingAmount = initial.map(previous => R.evaluateRepairPattern({...common, code: previous.code,
    previousSignal: previous, asOf: now, amountUnit: null,
    rows: common.rows.map(row => ({...row, amount: null}))}));
  assert.ok(missingAmount.every(signal => signal.state === 'insufficient_evidence'));
  let result;
  assert.doesNotThrow(() => { result = runtime.capture({signals: missingAmount, scan, asOf: now}); },
    'a large batch must not leave 128 obsolete confirmations active when current amount evidence disappears');
  assert.equal(result.sampleCount, 128);
  assert.equal(result.changes.filter(event => event.kind === 'withdrawn').length, 128);
  const restored = Runtime.createRepairPatternRuntime(options).read();
  assert.equal(restored.signals.length, 128);
  assert.ok(restored.signals.every(signal => signal.state === 'insufficient_evidence' && signal.lifecycle === 'invalidated'));
  assert.equal(restored.changes.filter(event => event.kind === 'confirmed').length, 128,
    'the successful original hypotheses remain in history after withdrawal');
  for (const day of fs.readdirSync(options.root)) {
    for (const file of fs.readdirSync(path.join(options.root, day)).filter(name => name.endsWith('.json'))) {
      assert.ok(fs.statSync(path.join(options.root, day, file)).size <= 2 * 1024 * 1024,
        'keep the original storage bound; do not solve the failure by weakening it');
    }
  }
  t.diagnostic('128 initial + 128 withdrawal capture and restart: ' + Math.round(performance.now() - started) + ' ms');
});

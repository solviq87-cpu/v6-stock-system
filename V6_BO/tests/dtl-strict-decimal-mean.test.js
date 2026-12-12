'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compareDecimalMean, strictlyAboveMeans } = require('../docs/validation/digital-twin-20261211/strict-decimal-mean.cjs');

const windows = value => [5, 10, 20].map(n => Array(n).fill(value));

test('strict equality is not admitted by an inexact floating mean', () => {
  const prices = ['1.02', '1.03', '1.04', '1.05', '1.06'];
  const floatingMean = prices.map(Number).reduce((sum, n) => sum + n, 0) / 5;
  assert.equal(Number('1.04') > floatingMean, true, 'reproduce the old arithmetic boundary');
  assert.equal(compareDecimalMean('1.04', prices), 0);
  assert.equal(strictlyAboveMeans('1.04', [prices, Array(10).fill('1'), Array(20).fill('1')]), false);
});

test('all 5/10/20 means must be strictly below the close', () => {
  assert.equal(strictlyAboveMeans('1.01', windows('1')), true);
  assert.equal(strictlyAboveMeans('1.00', windows('1')), false);
  assert.equal(strictlyAboveMeans('0.99', windows('1')), false);
  assert.equal(strictlyAboveMeans('1.01', [Array(5).fill('1'), Array(10).fill('1.02'), Array(20).fill('1')]), false);
});

test('decimal scale and trailing zeroes preserve exact equality and order', () => {
  assert.equal(compareDecimalMean('01.0400', ['1.02', '1.0300', '1.04', '1.050', '1.060']), 0);
  assert.equal(compareDecimalMean('0.100000000000000001', ['0.1']), 1);
  assert.equal(compareDecimalMean('0.1', ['0.100000000000000001']), -1);
  assert.equal(compareDecimalMean('1.5', ['1', '2']), 0);
});

test('prices beyond the Number integer range retain their exact decimal value', () => {
  assert.equal(compareDecimalMean('9007199254740993', ['9007199254740992', '9007199254740994']), 0);
  assert.equal(compareDecimalMean('9007199254740993.01', ['9007199254740993.00']), 1);
  assert.equal(compareDecimalMean('9007199254740993.00', ['9007199254740993.01']), -1);
});

test('invalid or missing prices remain unknown, with no conversion to zero', () => {
  for (const value of [null, undefined, '', ' ', '1 ', ' 1', '1\n', '1\r', '\n1', 'NaN', 'Infinity', '1e-2', '.5', '1.', '-1', '+1', '0', '0.000', 1, NaN, Infinity]) {
    assert.equal(compareDecimalMean(value, ['1']), null);
    assert.equal(compareDecimalMean('1', [value]), null);
  }
  assert.equal(compareDecimalMean('1', []), null);
  assert.equal(compareDecimalMean('1', null), null);
});

test('unknown input takes precedence over an otherwise failing mean', () => {
  const input = [Array(5).fill('2'), Array(10).fill('1'), Array(20).fill('1')];
  input[2][0] = null;
  assert.equal(strictlyAboveMeans('1', input), null);
});

test('missing, sparse, reordered or incomplete periods cannot authorize a result', () => {
  for (const input of [null, [], Array(3), [Array(5), Array(10), Array(20)], [Array(5).fill('1'), Array(10).fill('1')],
    [Array(10).fill('1'), Array(5).fill('1'), Array(20).fill('1')]]) {
    assert.equal(strictlyAboveMeans('2', input), null);
  }
  const sparse = Array(5).fill('1'); delete sparse[1];
  assert.equal(compareDecimalMean('2', sparse), null);
});

test('supported precision and window bounds reject rather than round or truncate', () => {
  assert.equal(compareDecimalMean('0.000000000000000001', ['0.000000000000000001']), 0);
  assert.equal(compareDecimalMean('0.0000000000000000001', ['1']), null);
  assert.equal(compareDecimalMean('1'.repeat(65), ['1']), null);
  assert.equal(compareDecimalMean('1', Array(21).fill('1')), null);
});

test('independent integer-cent oracle agrees across complete deterministic windows', () => {
  // A different oracle: small whole-cent integer sums, with no decimal parser,
  // scaled BigInt, market data, price labels or original strategy invocation.
  const text = cents => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
  for (let seed = 1; seed <= 100; seed++) {
    const close = seed * 37 + 83;
    const inputs = [5, 10, 20].map(n => Array.from({ length: n }, (_, i) => (seed * 131 + i * 73) % 5000 + 1));
    const relations = inputs.map(values => Math.sign(close * values.length - values.reduce((sum, n) => sum + n, 0)));
    inputs.forEach((values, i) => assert.equal(compareDecimalMean(text(close), values.map(text)), relations[i]));
    assert.equal(strictlyAboveMeans(text(close), inputs.map(values => values.map(text))), relations.every(n => n > 0));
  }
});

test('repeated calls preserve frozen input and have no clock or random input', () => {
  const input = Object.freeze(windows('1').map(Object.freeze));
  const original = JSON.stringify(input);
  assert.equal(strictlyAboveMeans('1.01', input), true);
  assert.equal(strictlyAboveMeans('1.01', input), true);
  assert.equal(JSON.stringify(input), original);
});

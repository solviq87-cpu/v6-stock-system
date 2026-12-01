'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {continueRepairCandidates} = require('../src/server/repair-pattern-runtime');

const quotes = count => Array.from({length: count}, (_, i) => ({code: String(600000 + i), price: 10, name: '预算样本'}));
const tracked = (quote, state = 'observing', lifecycle = 'active', dataAt = 1000) => ({code: quote.code, state, lifecycle, dataAt});

test('128 old observations or terminal signals cannot starve a new initial candidate', () => {
  const stocks = quotes(129), entrant = stocks[128];
  for (const lifecycle of ['active', 'expired', 'invalidated']) {
    const signals = stocks.slice(0, 128).map(quote => tracked(quote, 'observing', lifecycle));
    const result = continueRepairCandidates(stocks, [entrant], signals);
    assert.equal(result.length, 128);
    assert.equal(result[0], entrant);
    assert.equal(result.includes(entrant), true);
    assert.equal(new Set(result.map(quote => quote.code)).size, 128);
  }
});

test('active confirmed and candidate signals retain continuity before new names and ordinary observations', () => {
  const stocks = quotes(6);
  const signals = [tracked(stocks[0]), tracked(stocks[1], 'repair_confirmed', 'expired'),
    tracked(stocks[2], 'repair_candidate'), tracked(stocks[3], 'repair_confirmed')];
  const result = continueRepairCandidates(stocks, [stocks[4], stocks[5]], signals, {limit: 5});
  assert.deepEqual(result.map(quote => quote.code), [stocks[3], stocks[2], stocks[4], stocks[5], stocks[0]].map(quote => quote.code));
  const continuityOnly = continueRepairCandidates(stocks, [stocks[4]], signals, {limit: 1});
  assert.deepEqual(continuityOnly, [stocks[3]]);
});

test('new candidates still require an unambiguous original quote and share the same bounded deduplication budget', () => {
  const stocks = quotes(4), duplicate = {...stocks[0]}, sameCodeCopy = {...stocks[1]};
  const signals = [tracked(stocks[0], 'repair_confirmed'), tracked(stocks[1], 'repair_candidate'),
    tracked(stocks[1], 'repair_candidate'), tracked(stocks[2], 'observing')];
  const result = continueRepairCandidates([...stocks, duplicate], [stocks[0], sameCodeCopy, stocks[1], stocks[3], stocks[3]], signals, {limit: 3});
  assert.deepEqual(result, [stocks[1], stocks[3], stocks[2]]);
  assert.throws(() => continueRepairCandidates(stocks, [], [], {limit: 129}), /预算/);
  assert.throws(() => continueRepairCandidates(stocks, [], [], {limit: 0}), /预算/);
});

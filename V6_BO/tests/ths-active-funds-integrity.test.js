'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../em.js'), 'utf8');
const retrievedAt = Date.parse('2026-11-13T02:00:00Z');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}
function api(records, market = {cooldownUntil: 0, cooldownLeftMs: 0, stateUnavailable: false}) {
  const calls = [];
  const ctx = vm.createContext({THS_HEAD: 'https://ths.invalid/', Date: {now: () => retrievedAt},
    marketRequests: {state: () => market}, dedup:(_, get)=>get(), require:name=>{
      assert.equal(name,'./src/core/ths-snapshot-evidence');return require('../src/core/ths-snapshot-evidence');
    },
    thsGet: async url => {
      const code = url.match(/\/(\d{6})\/last\.js$/)[1];
      calls.push(code);
      return `quotebridge_v6_realhead_hs_${code}_last(${JSON.stringify({items: records[code]})})`;
    },
    pool: async (items, worker) => Promise.all(items.map(worker))});
  vm.runInContext(section('function observedFlowNumber(', 'function flowProvenance(') +
    section('const thsActiveObservations', '// mj：全 A 官方行业拉取') +
    '\nthis.api = {fetchThsActive, fetchThsActiveBatch, readThsActiveObservation};', ctx);
  return {...ctx.api, calls};
}
const valid = () => ({'14': 70, '15': 30, '13': 100, '19': 1000, '10': 10});

test('THS active-flow missing inputs stay unknown instead of inventing a net direction', async () => {
  for (const field of ['14', '15', '13', '19']) {
    for (const value of [null, undefined, '', ' ', '-', 'NaN', Infinity, false, [], {}, '0x10', -1]) {
      const row = await api({'000001': {...valid(), [field]: value}}).fetchThsActive('000001');
      assert.equal(row.netAmt, null, `${field}=${String(value)}`);
      assert.equal(row.activePct, null, `${field}=${String(value)}`);
    }
  }
});

test('THS observed equal active sides preserve genuine zero in single and deduplicated batch reads', async () => {
  const input = api({'000001': {...valid(), '14': '50', '15': '50'}});
  const row = await input.fetchThsActive('000001');
  assert.equal(row.netAmt, 0);
  assert.equal(row.activePct, 0);
  const result = await input.fetchThsActiveBatch(['000001', '000001']);
  assert.equal(result.size, 1);
  assert.equal(result.get('000001').netAmt, 0);
  assert.equal(input.calls.length, 2, 'one direct call and one unique batch call');
});

test('THS explicit zero activity is known zero but a zero-denominator percentage stays unknown', async () => {
  const input = api({'000001': {'14': 0, '15': '0', '13': 0, '19': '0', '10': 0}});
  const row = await input.fetchThsActive('000001');
  assert.equal(row.netAmt, 0);
  assert.equal(row.activePct, null);
  assert.equal(row.price, 0);
  assert.equal((await input.fetchThsActiveBatch(['000001'])).size, 1);
  const missing = await api({'000001': {'14': 0, '15': 0, '19': 0}}).fetchThsActive('000001');
  assert.equal(missing.netAmt, null);
});

test('THS uses observed amount and volume rather than last price to manufacture a missing average', async () => {
  for (const price of [0, null, undefined, 999]) {
    const row = await api({'000001': {...valid(), '10': price}}).fetchThsActive('000001');
    assert.equal(row.netAmt, 400);
    assert.equal(row.activePct, 40);
  }
  for (const patch of [{'13': 0}, {'19': 0}, {'13': 0, '19': 0}]) {
    const row = await api({'000001': {...valid(), ...patch}}).fetchThsActive('000001');
    assert.equal(row.netAmt, null);
    assert.equal(row.activePct, null);
  }
  const overflow = await api({'000001': {...valid(), '14': 1000, '15': 0, '13': 1, '19': 1e308}}).fetchThsActive('000001');
  assert.equal(overflow.netAmt, null);
  assert.equal(overflow.activePct, null);
});

test('THS batch retains observed zero and signed estimates while excluding unknown calculations', async () => {
  const input = api({'000001': {...valid(), '14': 50, '15': 50},
    '000002': {...valid(), '14': 30, '15': 70},
    '000003': {...valid(), '14': null}});
  const result = await input.fetchThsActiveBatch(['000001', '000002', '000003']);
  assert.equal(result.size, 2);
  assert.equal(result.get('000001').netAmt, 0);
  assert.equal(result.get('000002').netAmt, -400);
  assert.equal(result.has('000003'), false);
});

test('THS estimate provenance never treats receipt time or price as a supplier funds timestamp', async () => {
  const row = await api({'000001': valid()}).fetchThsActive('000001');
  assert.equal(row.source, 'ths');
  assert.equal(row.upstream, 'ths');
  assert.equal(row.fundsMethod, 'vendor-active-order-estimate');
  assert.equal(row.retrievedAt, retrievedAt);
  assert.equal(row.sourceTimestamp, null);
  assert.equal(row.quoteAt, undefined);
});

test('THS uses the original updateTime for same-session routing, separate from the service clock', async () => {
  const {currentThsSnapshot}=require('../src/core/ths-snapshot-evidence');
  const row=await api({'000001': {...valid(), time:'2026-11-13 10:00:00 北京时间',updateTime:'2026-11-12 15:30'}}).fetchThsActive('000001');
  assert.equal(row.providerTradeDate,'2026-11-12');
  assert.equal(row.sourceTimestamp,null);
  assert.equal(currentThsSnapshot(row,retrievedAt),false);
  const current=await api({'000001': {...valid(),updateTime:'2026-11-13 09:59'}}).fetchThsActive('000001');
  assert.equal(currentThsSnapshot(current,retrievedAt),true);
  assert.equal(currentThsSnapshot(current,retrievedAt+180000),false);
  const future=await api({'000001': {...valid(),updateTime:'2026-11-13 10:01'}}).fetchThsActive('000001');
  assert.equal(future.providerUpdatedAt,null);
});

test('THS read-only observation reuses a recent same-stock receipt without requesting suppliers', async () => {
  const records = {'000001': {...valid(), updateTime: '2026-11-13 09:59'},
    '000002': {...valid(), updateTime: '2026-11-12 15:30'}};
  const input = api(records);
  assert.equal(input.readThsActiveObservation('000001'), null);
  await input.fetchThsActiveBatch(Object.keys(records));
  const row = input.readThsActiveObservation('000001');
  assert.equal(row.netAmt, 400);
  assert.equal(row.sourceTimestamp, null);
  assert.equal(row.retrievedAt, retrievedAt);
  assert.equal(Object.isFrozen(row), true);
  assert.equal(input.readThsActiveObservation('000001', retrievedAt + 120000).netAmt, 400);
  assert.equal(input.readThsActiveObservation('000001', retrievedAt + 120001), null);
  assert.equal(input.readThsActiveObservation('000001', retrievedAt - 1), null);
  assert.equal(input.readThsActiveObservation('000002'), null);
  assert.equal(input.readThsActiveObservation('000003'), null);
  assert.equal(input.calls.length, 2);
  records['000001'] = {...records['000001'], '14': null};
  await input.fetchThsActive('000001');
  assert.equal(input.readThsActiveObservation('000001'), null);
  assert.equal(input.calls.length, 3);
});

test('THS read-only observation discards a later receipt carrying an earlier provider time', async () => {
  const records = {'000001': {...valid(), updateTime: '2026-11-13 10:00'}};
  const input = api(records);
  await input.fetchThsActive('000001');
  assert.equal(input.readThsActiveObservation('000001').netAmt, 400);
  records['000001'].updateTime = '2026-11-13 09:59';
  await input.fetchThsActive('000001');
  assert.equal(input.readThsActiveObservation('000001'), null);
  await input.fetchThsActive('000001');
  assert.equal(input.readThsActiveObservation('000001'), null);
  records['000001'].updateTime = '2026-11-13 10:00';
  await input.fetchThsActive('000001');
  assert.equal(input.readThsActiveObservation('000001').netAmt, 400);
});

test('THS read-only observation respects provider lockdown and does not restore pre-lock evidence', async () => {
  const market = {cooldownUntil: 0, cooldownLeftMs: 0, stateUnavailable: false};
  const input = api({'000001': {...valid(), updateTime: '2026-11-13 09:59'}}, market);
  await input.fetchThsActive('000001');
  assert.equal(input.readThsActiveObservation('000001').netAmt, 400);
  market.stateUnavailable = true;
  assert.equal(input.readThsActiveObservation('000001'), null);
  market.stateUnavailable = false;
  market.cooldownUntil = retrievedAt + 1000;
  market.cooldownLeftMs = 1000;
  assert.equal(input.readThsActiveObservation('000001'), null);
  market.cooldownLeftMs = 0;
  assert.equal(input.readThsActiveObservation('000001', retrievedAt + 1001), null);
  assert.equal(input.calls.length, 1);
});

test('THS observation cache retains bounded recent receipts', async () => {
  const codes = Array.from({length: 51}, (_, index) => String(index + 1).padStart(6, '0'));
  const records = Object.fromEntries(codes.map(code => [code, {...valid(), updateTime: '2026-11-13 10:00'}]));
  const input = api(records);
  assert.equal((await input.fetchThsActiveBatch(codes)).size, 51);
  assert.equal(input.readThsActiveObservation(codes[0]), null);
  assert.equal(codes.slice(1).filter(code => input.readThsActiveObservation(code)).length, 50);
  assert.equal(input.calls.length, 51);
});

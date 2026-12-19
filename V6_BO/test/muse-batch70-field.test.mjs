import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateFieldValue,
  validateFieldValues,
  validateFieldSet,
  semanticFieldView,
  payloadTerminalState
} from '../public/nova/muse-wiring-field-semantics.mjs';
import { MODULE03_FIELDS } from '../public/nova/muse-wiring-batch13.mjs';

const byId = id => MODULE03_FIELDS.find(f => f.id === id);
const quoteIds = ['FD182', 'FD191', 'FD200', 'FD209', 'FD229', 'FD238'];
const intradayPost = MODULE03_FIELDS.filter(
  f => f.route === '/api/intraday-strong' && f.method === 'POST'
);
const rowById = (rows, id) =>
  rows.find(row => (row.id ?? row.field?.id ?? row.spec?.id) === id);

test('FD182/191/200/209/229/238：quote 合法值与 null、missing', () => {
  for (const id of quoteIds) {
    const spec = byId(id);
    assert.ok(spec, id);

    for (const value of [
      { price: 10, at: 1797600000000, source: 'tencent' },
      { price: 10 },
      { at: 1797600000000 },
      { source: 'tencent' }
    ]) {
      assert.equal(validateFieldValue(spec, value).state, 'ok', id);
    }

    const missing = validateFieldValue(spec, undefined);
    assert.equal(missing.state, 'missing');
    assert.equal(missing.valid, false);
    assert.equal(missing.present, false);
    assert.equal(missing.nullValue, false);

    const nullable = validateFieldValue(spec, null);
    assert.equal(nullable.state, 'ok-null');
    assert.equal(nullable.valid, true);
    assert.equal(nullable.present, false);
    assert.equal(nullable.nullValue, true);
  }
});

test('FD182/191/200/209/229/238：quote 坏对象均 invalid，空数组聚合为 missing', () => {
  const badValues = [
    {}, { foo: 1 }, { price: '10' }, { price: 0 }, { price: -1 },
    { price: null }, { at: 'bad' }, { at: 0 }, { source: '' },
    { source: 123 }, { price: 10, at: 'bad' }, 10, 'x'
  ];

  for (const id of quoteIds) {
    const spec = byId(id);
    for (const value of badValues) {
      assert.equal(validateFieldValue(spec, value).state, 'invalid', `${id}: ${JSON.stringify(value)}`);
    }
    assert.equal(validateFieldValue(spec, []).state, 'missing');
  }
});

test('FD238：quote 时间 stale/future；FD235 普通数值不受 now 影响', () => {
  const now = 1797600000000;
  assert.equal(
    validateFieldValue(byId('FD238'), { at: now - 60000 }, { now }).state,
    'stale'
  );
  assert.equal(
    validateFieldValue(byId('FD238'), { at: now + 1000 }, { now }).state,
    'future'
  );
  assert.equal(validateFieldValue(byId('FD235'), 1, { now }).state, 'ok');
});

test('FD235/FD242：非 nullable null 与 nullable snapshotDay', () => {
  const countNull = validateFieldValue(byId('FD235'), null);
  assert.equal(countNull.state, 'missing');
  assert.equal(countNull.nullValue, true);
  assert.equal(countNull.valid, false);

  const countUndefined = validateFieldValue(byId('FD235'), undefined);
  assert.equal(countUndefined.state, 'missing');
  assert.equal(countUndefined.nullValue, false);

  assert.equal(validateFieldValue(byId('FD242'), null).state, 'ok-null');
  assert.equal(validateFieldValue(byId('FD242'), '20261219').state, 'ok');
});

test('FD238：validateFieldValues 数组聚合三态', () => {
  const spec = byId('FD238');

  const onlyMissing = validateFieldValues(spec, [undefined]);
  assert.equal(onlyMissing.state, 'missing');
  assert.equal(onlyMissing.present, false);
  assert.equal(onlyMissing.valid, false);
  assert.equal(onlyMissing.counts.missing, 1);

  const onlyNull = validateFieldValues(spec, [null]);
  assert.equal(onlyNull.state, 'ok-null');
  assert.equal(onlyNull.present, false);
  assert.equal(onlyNull.nullValue, true);

  const mixedMissing = validateFieldValues(spec, [{ price: 1 }, undefined]);
  assert.equal(mixedMissing.state, 'missing');
  assert.equal(mixedMissing.present, true);
  assert.equal(mixedMissing.valid, false);

  const mixedNull = validateFieldValues(spec, [{ price: 1 }, null]);
  assert.equal(mixedNull.state, 'ok');
  assert.equal(mixedNull.valid, true);
  assert.equal(mixedNull.counts.okNull, 1);

  assert.equal(validateFieldValues(spec, []).state, 'missing');
  assert.equal(validateFieldValues(spec, [{ price: 'x' }]).state, 'invalid');
  assert.equal(validateFieldValue(spec, [undefined]).state, 'missing');
  assert.equal(validateFieldValue(spec, [{ price: 1 }]).state, 'ok');
});

test('FD234/FD235/FD238：count 与 items 矛盾传播到字段视图', () => {
  const payload = {
    items: [{ code: '600000' }],
    count: 99,
    boardFallback: false,
    note: 'x',
    marketFrozen: false,
    freezeUnavailable: false,
    snapshotRetained: false,
    snapshotDay: '20261219'
  };
  const result = validateFieldSet(payload, intradayPost);
  assert.equal(result.ok, false);
  assert.equal(result.valid, false);
  assert.equal(result.state, 'invalid');
  assert.equal(result.success, false);
  assert.ok(result.issues.some(issue =>
    issue.rule === 'count=items.length' && issue.fields.includes('count')
  ));

  const rows = semanticFieldView(payload, intradayPost);
  for (const id of ['FD234', 'FD235']) {
    const row = rowById(rows, id);
    assert.equal(row.state, 'invalid');
    assert.equal(row.valid, false);
    assert.equal(row.success, false);
  }

  const quote = rowById(rows, 'FD238');
  assert.equal(quote.state, 'missing');
  assert.equal(quote.present, false);
  for (const row of rows) assert.equal(row.success, false);
});

test('FD238：count 一致且 quote 完整时整包成功', () => {
  const payload = {
    items: [{
      code: '600000',
      currentCardObservation: { quote: { price: 10 } }
    }],
    count: 1,
    boardFallback: false,
    note: 'x',
    marketFrozen: false,
    freezeUnavailable: false,
    snapshotRetained: false,
    snapshotDay: '20261219'
  };
  const result = validateFieldSet(payload, intradayPost);
  assert.equal(result.ok, true);
  assert.equal(result.valid, true);
  assert.equal(result.success, true);
  assert.equal(result.terminal.state, 'ok');

  const quote = rowById(semanticFieldView(payload, intradayPost), 'FD238');
  assert.equal(quote.state, 'ok');
  assert.equal(quote.present, true);
  assert.equal(quote.success, true);
});

test('FD238：semanticFieldView 默认 getPath 展开 items[] quote 三态', () => {
  const cases = [
    {
      payload: { items: [{ code: '600000', currentCardObservation: { quote: null } }] },
      state: 'ok-null',
      nullValue: true,
      text: /null/i
    },
    { payload: { items: [{ code: '600000' }] }, state: 'missing', text: /^—$/ },
    { payload: { items: [] }, state: 'missing' },
    { payload: {}, state: 'missing' }
  ];

  for (const entry of cases) {
    const row = rowById(semanticFieldView(entry.payload, intradayPost), 'FD238');
    assert.equal(row.state, entry.state);
    assert.equal(row.present, false);
    if ('nullValue' in entry) assert.equal(row.nullValue, entry.nullValue);
    if (entry.text) assert.match(row.text, entry.text);
  }
});

test('终态：locked、freeze、fallback 与 snapshot retained', () => {
  const check = (payload, state, success) => {
    const result = payloadTerminalState(payload, { tradeDay: '20261219' });
    assert.equal(result.state, state);
    assert.equal(result.success, success);
    return result;
  };

  const locked = check({ locked: true }, 'locked', false);
  assert.equal(locked.degraded, true);
  check({ freezeUnavailable: true }, 'freeze-unavailable', false);
  check({ boardFallback: true }, 'board-fallback', false);
  check(
    { snapshotRetained: true, snapshotDay: '20261218' },
    'snapshot-retained-stale',
    false
  );
  check(
    { snapshotRetained: true, snapshotDay: '20261219' },
    'ok',
    true
  );
  check({ snapshotRetained: true }, 'snapshot-retained-stale', false);

  const noReference = payloadTerminalState({
    snapshotRetained: true,
    snapshotDay: '20261219'
  });
  assert.equal(noReference.state, 'snapshot-retained-stale');

  const combined = check({
    locked: true,
    freezeUnavailable: true,
    snapshotRetained: true,
    snapshotDay: '20261218',
    boardFallback: true
  }, 'locked', false);
  assert.ok(combined.reasons.length >= 4);

  check({}, 'ok', true);
});

test('终态整包：locked 与 board-fallback 抑制 success', () => {
  const lockedPayload = {
    locked: true,
    items: [],
    count: 0,
    boardFallback: false,
    note: 'x',
    marketFrozen: true,
    freezeUnavailable: true,
    snapshotRetained: true,
    snapshotDay: '20261218'
  };
  const locked = validateFieldSet(lockedPayload, intradayPost, { tradeDay: '20261219' });
  assert.equal(locked.ok, false);
  assert.equal(locked.success, false);
  assert.equal(locked.state, 'locked');
  assert.equal(locked.terminal.success, false);

  const fallbackPayload = {
    items: [],
    count: 0,
    boardFallback: true,
    note: 'x',
    marketFrozen: false,
    freezeUnavailable: false,
    snapshotRetained: false,
    snapshotDay: '20261219'
  };
  const fallback = validateFieldSet(fallbackPayload, intradayPost, { tradeDay: '20261219' });
  assert.equal(fallback.valid, true);
  assert.equal(fallback.ok, false);
  assert.equal(fallback.success, false);
  assert.equal(fallback.state, 'board-fallback');

  const row = rowById(
    semanticFieldView(fallbackPayload, intradayPost, { tradeDay: '20261219' }),
    'FD236'
  );
  assert.equal(row.state, 'ok');
  assert.equal(row.success, false);
  assert.equal(row.terminalState, 'board-fallback');
});

test('四池 POST 字段现状登记：wash 无 quote，其余三池含 quote', () => {
  // 仅登记当前生成结果，不据此认定四池 POST 契约设计正确。
  const postByRoute = new Map();
  for (const field of MODULE03_FIELDS.filter(f => f.method === 'POST' &&
      ['/api/quant-picks', '/api/auction-resonance', '/api/intraday-strong', '/api/wash-trend'].includes(f.route))) {
    if (!postByRoute.has(field.route)) postByRoute.set(field.route, []);
    postByRoute.get(field.route).push(field);
  }
  assert.equal(postByRoute.size, 4);

  const wash = postByRoute.get('/api/wash-trend');
  assert.equal(wash.length, 8);
  assert.equal(wash.some(field => quoteIds.includes(field.id)), false);

  for (const [route, specs] of postByRoute) {
    if (route === '/api/wash-trend') continue;
    assert.equal(specs.length, 9);
    assert.equal(specs.some(field => quoteIds.includes(field.id)), true);
  }
});
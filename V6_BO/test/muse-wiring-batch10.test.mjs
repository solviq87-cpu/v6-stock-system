import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagView, poolGenericState, fourteenView, strategy36View, evidenceUrl, paperView, scalarRows } from '../public/nova/muse-wiring-batch10.mjs';

test('diag ok=false financial分区不吞错', () => {
  const v = diagView({ ok: false, financial: { error: { message: 'x' } }, backoff: { a: 1 } });
  assert.equal(v.state, 'partial');
  assert.ok(v.financialError);
  assert.equal(v.sections.find(s => s.key === 'backoff').present, true);
  assert.equal(v.sections.find(s => s.key === 'dayGuard').present, false);
  assert.equal(diagView({ ok: true }).state, 'ready');
  assert.equal(diagView(null).state, 'missing');
});

test('poolGenericState 缺档不计0真实空才0', () => {
  assert.equal(poolGenericState({ freezeUnavailable: true, rows: [] }).count, null);
  assert.equal(poolGenericState({ locked: true }).state, 'locked');
  assert.equal(poolGenericState({ ready: false }).count, null);
  assert.deepEqual(poolGenericState({ rows: [] }), { state: 'empty', label: '真实空池', count: 0 });
  assert.equal(poolGenericState({ candidates: [1, 2] }).count, 2);
  assert.equal(poolGenericState(null).count, null);
});

test('fourteenView unknown优先', () => {
  const v = fourteenView({ fourteenReview: { status: 'available', tradeDate: '2026-12-18', items: [
    { i: 1, name: 'a', val: 1, ok: true }, { i: 2, name: 'b', val: null, ok: true }, { i: 3, name: 'c', unknown: true, val: 9 },
  ] } });
  assert.equal(v.judged, 1);
  assert.equal(v.items[1].label, '未判定');
  assert.equal(v.items[2].val, null);
  assert.equal(fourteenView({}).state, 'missing');
});

test('strategy36View insufficient未判定', () => {
  const v = strategy36View({ catalog: { strategies: [{ id: 's1', name: 'x' }] },
    result: { code: '600000', evaluations: [{ id: 's1', status: 'insufficient_data', checks: [{ field: 'volumeRatio', value: null, pass: null }] }] } });
  assert.equal(v.catalogCount, 1);
  assert.match(v.evaluations[0].label, /未判定/);
  assert.equal(v.evaluations[0].checks[0].pass, null);
});

test('evidenceUrl mode/date契约', () => {
  assert.equal(evidenceUrl('templates', '600000').url, '/api/research/evidence-workbench?mode=templates');
  assert.match(evidenceUrl('evidence-gaps', '000586').url, /symbol=000586/);
  assert.equal(evidenceUrl('signals', '000586', '2026-12-18').url, '/api/signals/evidence?code=000586&date=2026-12-18');
  assert.equal(evidenceUrl('signals', '000586', '').ok, false);
  assert.equal(evidenceUrl('evidence-gaps', '586').ok, false);
});

test('paperView 对账不一致金额留空', () => {
  const paper = { paper: { pool: { name: 'A', accountId: 'a1', equity: 100, positions: [] }, pre: null } };
  const bad = paperView(paper, { paper: { pool: { accounting: { status: 'reconciled', accountId: 'zz', availableCash: 5 } } } });
  assert.equal(bad[0].availableCash, null);
  assert.equal(bad[1].state, 'missing');
  const good = paperView(paper, { paper: { pool: { accounting: { status: 'reconciled', accountId: 'a1', availableCash: 5, reservedCash: 0, checkedAt: 't' }, eventCount: 3 } } });
  assert.equal(good[0].availableCash, 5);
  assert.equal(good[0].reservedCash, 0);
});

test('scalarRows 缺失显—数组报行数', () => {
  const rows = scalarRows({ a: 0, b: null, c: [1, 2], d: { x: 1, y: null } });
  assert.equal(rows.find(r => r.field === 'a').display, '0');
  assert.equal(rows.find(r => r.field === 'b').missing, true);
  assert.match(rows.find(r => r.field === 'c').display, /2 行/);
});

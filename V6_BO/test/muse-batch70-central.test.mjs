import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatchBinding } from '../public/nova/muse-wiring-runtime.mjs';
import { fieldView } from '../public/nova/muse-wiring-batch13.mjs';

// batch70 中央集成：信封窄豁免 + batch13 fieldView 整包传播
test('合法拒绝证据经 dispatch 不被信封误拒', () => {
  assert.equal(dispatchBinding('SYS26', { deviceA: 'a', deviceB: 'b', decision: 'denied' }).state, 'executed');
  assert.equal(dispatchBinding('SYS07', { recordId: 'rec-1', version: '1', firstKnownAt: 1 }).state, 'executed');
  assert.equal(dispatchBinding('REPORT13', { items: [{ id: 'x1', status: 'blocked', plan: 'p', nextWindow: '2026-12-19' }] }).state, 'partial');
  assert.equal(dispatchBinding('STATE03', { injectedState: 'stale', ageMs: 20000, ttlMs: 15000, labeledRealtime: false, trace: [{ stage: 'quote', state: 'stale' }, { stage: 'signal', state: 'stale' }] }).state, 'partial');
  // 豁免不传染：模拟标记仍拒
  assert.equal(dispatchBinding('SYS26', { deviceA: 'a', deviceB: 'b', decision: 'denied', simulated: true }).state, 'rejected');
});
test('batch13 fieldView quote 缺失不假 present，count 矛盾提升 invalid', () => {
  const miss = fieldView({ items: [{}] }, [{ id: 'FD191', path: 'items[].quote' }])[0];
  assert.equal(miss.present, false); assert.equal(miss.state, 'missing'); assert.equal(miss.success, false);
  const rows = fieldView({ count: 99, items: [{ quote: { price: 10, at: Date.now(), source: 'x' } }] },
    [{ id: 'FD188', path: 'count' }, { id: 'FD191', path: 'items[].quote' }]);
  assert.equal(rows[0].state, 'invalid'); assert.equal(rows[0].valid, false); assert.equal(rows[0].setOk, false);
  const locked = fieldView({ locked: true, count: 0, items: [] }, [{ id: 'FD188', path: 'count' }])[0];
  assert.equal(locked.success, false); assert.equal(locked.terminalState, 'locked');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recheckFourteen } from '../public/nova/muse-fourteen-recheck.mjs';
import { strategy36View } from '../public/nova/muse-wiring-batch10.mjs';

test('05十四:垃圾/无时区时点不得判hit', () => {
  const items = Array.from({ length: 14 }, (_, k) => ({ i: k + 1, name: 'c' + k,
    val: 2, threshold: 1, op: '>=', ok: true, at: 'garbage' }));
  const v = recheckFourteen({ code: '600000', fourteenReview: { code: '600000',
    tradeDate: '2026-12-18', status: 'available', items } }, { code: '600000' });
  assert.equal(v.hit, 0); assert.equal(v.unknown, 14); assert.notEqual(v.status, 'ok');
});

test('05-36:constructor运算符/缺code/非法日/状态冲突不得ready', () => {
  const ev = [{ id: 'r1', status: 'research_candidate',
    checks: [{ field: 'x', op: 'constructor', value: 1, threshold: 999 }] }];
  const v = strategy36View({ result: { code: '600000', tradeDate: '2026-12-18', evaluations: ev } },
    { code: '600000' });
  assert.equal(v.evaluations[0].checks[0].pass, null);
  assert.equal(strategy36View({ result: { tradeDate: '2026-12-18', evaluations: ev } },
    { code: '600000' }).state, 'identity_mismatch');
  assert.notEqual(strategy36View({ result: { code: '600000', tradeDate: '2026-02-30', evaluations: ev } },
    { code: '600000', date: '2026-02-30' }).state, 'ready');
  const conflict = strategy36View({ result: { code: '600000', tradeDate: '2026-12-18',
    evaluations: [{ id: 'r1', status: 'research_candidate',
      checks: [{ field: 'x', op: '>=', value: 0, threshold: 999 }] }] } }, { code: '600000' });
  assert.equal(conflict.state, 'partial');
  assert.equal(conflict.evaluations[0].conflict, true);
  assert.match(conflict.evaluations[0].label, /未判定/);
});

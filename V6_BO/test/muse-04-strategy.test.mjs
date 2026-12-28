// 04形态策略: 十四条件时点不可解析不得判 hit/miss 永久回归
import test from 'node:test';
import assert from 'node:assert/strict';
import { recheckFourteen } from '../public/nova/muse-fourteen-recheck.mjs';
import { deriveCoreInputs } from '../public/nova/muse-core-chain.mjs';
const CODE = '600000', DAY = '2026-12-18';
const mk = at => ({ code: CODE, fourteenReview: { code: CODE, tradeDate: DAY,
  status: 'available', items: Array.from({ length: 14 }, (_, i) => ({
    i: i + 1, name: 'c' + (i + 1), val: 2, threshold: 1, op: '>=',
    ok: true, at, source: 'analyze', reason: 'r' })) } });
test('04 十四无时区/垃圾时点降unknown不判hit', () => {
  for (const at of ['2026-12-18 10:00:00', '2026-12-18T10:00:00', 'garbage', {}]) {
    const r = recheckFourteen(mk(at), { code: CODE });
    assert.equal(r.hit, 0, String(at));
    assert.equal(r.judged, 0, String(at));
    assert.equal(r.unknown, 14, String(at));
    assert.notEqual(r.status, 'ok', String(at));
  }
});
test('04 十四无时区时点经core-chain不进pipeline数值', () => {
  const d = deriveCoreInputs({ code: CODE,
    analyzePayload: mk('2026-12-18 10:00:00'), analyzeCode: CODE });
  assert.equal(d.fourteen.length, 14);
  assert.ok(d.fourteen.every(x => x.value === null));
});
test('04 十四带时区正常时点仍可判', () => {
  const r = recheckFourteen(mk(DAY + 'T10:00:00+08:00'), { code: CODE });
  assert.equal(r.status, 'ok'); assert.equal(r.hit, 14);
});

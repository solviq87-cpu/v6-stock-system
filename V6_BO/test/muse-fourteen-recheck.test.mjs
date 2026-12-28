// 并行线G：十四条件离线复算核对永久回归
import test from 'node:test';
import assert from 'node:assert/strict';
import { recheckFourteen } from '../public/nova/muse-fourteen-recheck.mjs';

const good = () => Array.from({ length: 14 }, (_, k) => ({
  i: k + 1, name: 'cond-' + (k + 1), val: 2, op: '>=', threshold: 1,
  ok: true, source: 'analyze', at: '2026-12-18T15:00:00+08:00',
}));
const mk = (items, extra = {}) => ({
  code: '600000',
  fourteenReview: { code: '600000', tradeDate: '2026-12-18', status: 'available', items, ...extra },
});
const run = p => recheckFourteen(p, { code: '600000' });

test('十四复算: 完整14条全过 ok, 与view一致不过报', () => {
  const r = run(mk(good()));
  assert.equal(r.status, 'ok'); assert.equal(r.hit, 14); assert.equal(r.judged, 14);
  assert.equal(r.viewState, 'ready'); assert.equal(r.viewOverclaims, false);
});

test('十四复算: i重复/错位 invalid 且 view过报被抓', () => {
  const dup = run(mk(good().map(x => ({ ...x, i: 1 }))));
  assert.equal(dup.status, 'invalid');
  assert.ok(dup.issues.some(s => s.startsWith('i-duplicate')));
  assert.equal(dup.viewState, 'ready'); assert.equal(dup.viewOverclaims, true);
  const shifted = run(mk(good().map((x, k) => ({ ...x, i: k }))));
  assert.equal(shifted.status, 'invalid'); assert.equal(shifted.viewOverclaims, true);
});

test('十四复算: 非法日历日期/未来时点/无名 invalid或降unknown', () => {
  const badDate = run(mk(good(), { tradeDate: '2026-13-45' }));
  assert.equal(badDate.status, 'invalid'); assert.equal(badDate.viewOverclaims, true);
  const future = run(mk(good().map(x => ({ ...x, at: '2026-12-25T15:00:00+08:00' }))));
  assert.equal(future.judged, 0); assert.equal(future.unknown, 14);
  assert.ok(future.issues.some(s => s.includes('lookahead')));
  const stale = run(mk(good().map(x => ({ ...x, at: '2026-12-17T15:00:00+08:00' }))));
  assert.equal(stale.judged, 0);
  const noName = run(mk(good().map(x => ({ ...x, name: null }))));
  assert.equal(noName.status, 'invalid'); assert.equal(noName.viewOverclaims, true);
});

test('十四复算: ok冲突/字符串数值/不支持op 降unknown不猜', () => {
  const conflict = run(mk(good().map(x => ({ ...x, ok: false }))));
  assert.equal(conflict.judged, 0);
  assert.ok(conflict.items.every(x => x.conflict));
  const str = run(mk(good().map(x => ({ ...x, val: '2' }))));
  assert.equal(str.status, 'partial'); assert.equal(str.judged, 0);
  const neq = run(mk(good().map(x => ({ ...x, op: '!=' }))));
  assert.equal(neq.judged, 0);
  // 登记缺陷：ok:false 全 miss 被冻结守卫 payloadRejection 当拒绝
  // 标记误杀（fourteenView 同样 error），复算如实 invalid 不冒充，
  // 是否放行合法 miss 须主工程裁决，不在本线改冻结守卫。
  const miss = run(mk(good().map(x => ({ ...x, val: 0, ok: false }))));
  assert.equal(miss.status, 'invalid');
  assert.ok(miss.issues.includes('payload-rejected'));
  const missNoOk = run(mk(good().map(x => ({ ...x, val: 0, ok: undefined }))));
  assert.equal(missNoOk.status, 'ok'); assert.equal(missNoOk.miss, 14);
});

test('十四复算: 条数不足/串股/模拟/缺失 如实', () => {
  assert.equal(run(mk(good().slice(0, 13))).status, 'invalid');
  assert.equal(run(mk(good(), { code: '000001' })).status, 'invalid');
  assert.equal(run({ code: '600000' }).status, 'missing');
  assert.equal(run(null).status, 'missing');
  const sim = run({ ...mk(good()), simulated: true });
  assert.equal(sim.status, 'simulated');
  // 红方反例：零宽字符伪装同名、字符串 i、op 带空格
  const zw = good(); zw[1] = { ...zw[1], name: zw[0].name + '\u200B' };
  assert.equal(run(mk(zw)).status, 'invalid');
  assert.equal(run(mk(good().map(x => ({ ...x, i: String(x.i) })))).status, 'invalid');
  assert.equal(run(mk(good().map(x => ({ ...x, op: '>= ' })))).judged, 0);
});

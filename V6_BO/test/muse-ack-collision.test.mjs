// ack/回读碰撞契约判定层专项（FN100/FD064/FD086）：全隔离样本，
// 零真实请求；未确认契约不报成功，确认后仍不计真实/签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACK_COLLISION_IDS, ACK_COLLISION_CONTRACT, sanitizeAckCollision,
  judgeAckCollision, judgeFN100, judgeFD064, judgeFD086,
  ackCollisionSummary } from '../public/nova/muse-ack-collision.mjs';
import { semanticsEntryGate } from '../public/nova/muse-wiring-envelope.mjs';
import { payloadRejection } from '../public/nova/muse-wiring-state.mjs';

const CONFIRMED = { contractConfirmed: true };
const fd064 = () => ({ body: { req: 'r1', allow: true },
  ack: { ok: true, req: 'r1', allow: true, name: 'dev-a', state: 'approved' },
  readback: { ok: true, list: [{ req: 'r2' }], recent: [{ req: 'r1' }],
    stats: { pending: 1 } } });
const fd086 = () => ({ body: { id: 'd1' },
  ack: { ok: true, id: 'd1', removed: true, revoked: true },
  readback: { ok: true, items: [{ id: 'd2' }] } });

test('ack-collision-1 契约表三条/路由/碰撞路径齐全且默认待确认', () => {
  assert.deepEqual(ACK_COLLISION_IDS, ['FN100', 'FD064', 'FD086']);
  assert.equal(ACK_COLLISION_CONTRACT.FD064.retired, true);
  assert.equal(ACK_COLLISION_CONTRACT.FD064.readbackRoute, undefined);
  assert.equal(ACK_COLLISION_CONTRACT.FD086.route, '/api/lock/revoke');
  const s = ackCollisionSummary();
  assert.equal(s.total, 3);
  assert.deepEqual(s.retiredIds, ['FD064']);
  assert.deepEqual(s.collisionPaths, ['conditions[].ok', 'ack.revoked']);
  assert.equal(s.defaultState, 'pending-backend-contract');
  assert.equal(s.countsAsReal, false);
  assert.equal(s.formallyAcceptedNew, 0);
});

test('ack-collision-2 FN100 就绪/未就绪/冲突三态，ok=false 非信封 error', () => {
  const ready = { ok: true, runtimeReady: true,
    conditions: [{ name: 'data', ok: true }, { key: 'quota', met: true }] };
  assert.equal(judgeFN100(ready).state, 'pending-backend-contract');
  assert.equal(judgeFN100(ready).ok, false);
  const r = judgeFN100(ready, CONFIRMED);
  assert.equal(r.ok, true); assert.equal(r.state, 'ready');
  assert.equal(r.countsAsReal, false); assert.equal(r.formallyAcceptedNew, 0);
  const notReady = { ok: true, runtimeReady: false,
    conditions: [{ name: 'data', ok: false }] };
  assert.equal(payloadRejection(notReady), 'rejected'); // 原判定确实误杀
  const nr = judgeFN100(notReady, CONFIRMED);
  assert.equal(nr.state, 'not-ready'); assert.equal(nr.ok, false);
  assert.deepEqual(nr.unmet, ['data']);
  assert.deepEqual(nr.collision, ['conditions[].ok']);
  const conflict = judgeFN100({ runtimeReady: true,
    conditions: [{ name: 'data', ok: false }] }, CONFIRMED);
  assert.equal(conflict.state, 'conflict'); assert.equal(conflict.ok, false);
  assert.equal(judgeFN100({ runtimeReady: false,
    conditions: [{ name: 'data', met: true }] }, CONFIRMED).state, 'conflict');
});

test('ack-collision-3 FN100 反例全 fail-closed 不洗白', () => {
  const bad = [
    [{ ok: false, runtimeReady: false, conditions: [{ name: 'a', ok: false }] }, 'rejected'],
    [{ runtimeReady: true, conditions: [] }, 'invalid'],
    [{ runtimeReady: true, conditions: [{ ok: true }] }, 'invalid'],
    [{ runtimeReady: true, conditions: [{ name: 'a', ok: true, met: false }] }, 'invalid'],
    [{ runtimeReady: true, conditions: [{ name: 'a', ok: 'yes' }] }, 'invalid'],
    [{ runtimeReady: false, conditions: [{ name: 'a', ok: false },
      { name: 'a', ok: true }] }, 'invalid'],
    // 条件行内藏强拒绝/模拟标记：只剔 ok 叶字段，余部扫描必须抓住
    [{ runtimeReady: false, conditions: [{ name: 'a', ok: false, revoked: true }] }, 'rejected'],
    [{ runtimeReady: true, conditions: [{ name: 'a', ok: true }],
      source: 'simulated' }, 'rejected'],
    [{ result: { runtimeReady: true, conditions: [{ name: 'a', ok: true }] } }, 'invalid'],
    [null, 'invalid'], [[], 'invalid'],
  ];
  for (const [p, state] of bad) {
    const r = judgeFN100(p, CONFIRMED);
    assert.equal(r.ok, false, JSON.stringify(p));
    assert.equal(r.state, state, JSON.stringify(p) + JSON.stringify(r));
  }
  let touched = false;
  const evil = { runtimeReady: true, conditions: [{ name: 'a', ok: true }] };
  Object.defineProperty(evil, 'hidden', { enumerable: false,
    get() { touched = true; return 1; } });
  assert.equal(judgeFN100(evil, CONFIRMED).state, 'invalid');
  assert.equal(touched, false); // getter 不被触发
});

test('ack-collision-4 FD064 旧审批原样保留，声明契约确认也不得批准', () => {
  const input = fd064();
  for (const result of [judgeFD064(input), judgeFD064(input, CONFIRMED)]) {
    assert.equal(result.state, 'retired');
    assert.equal(result.ok, false);
    assert.equal(result.contractConfirmed, false);
    assert.equal(result.contractShape, 'mismatch');
    assert.deepEqual(result.collision, []);
    assert.equal(result.countsAsReal, false);
    assert.equal(result.formallyAcceptedNew, 0);
  }
  let reads = 0;
  const stale = { get ack() { reads++; return input.ack; } };
  assert.equal(judgeFD064(stale, CONFIRMED).state, 'retired');
  assert.equal(reads, 0, '旧审批不读取回执');
  // 已取消的条件不再解析原回读或剥离历史字段。
  assert.equal(semanticsEntryGate('FD064', input.readback).ok, false);
  const clean = sanitizeAckCollision('FD064', 'readback', input.readback);
  assert.deepEqual(clean, {payload:null,stripped:[],invalid:['retired']});
  assert.equal(semanticsEntryGate('FD064', clean.payload).ok, false);
  assert.equal(input.readback.stats.pending, 1); // 原载荷不修改
});

test('ack-collision-5 FD064 反例：绑定/值域/回读/计数/额外拒绝', () => {
  const cases = [
    [(x) => { x.ack.req = 'rX'; }, 'invalid'],
    [(x) => { x.ack.allow = false; }, 'invalid'],
    [(x) => { delete x.ack.state; }, 'invalid'],
    [(x) => { x.ack.state = 'rejected'; }, 'invalid'],
    [(x) => { x.body.allow = false; x.ack.allow = false; }, 'invalid'],
    [(x) => { x.readback.list = [{ req: 'r1' }]; }, 'postcondition-failed'],
    [(x) => { x.readback.stats.pending = 2; }, 'invalid'],
    [(x) => { x.readback.stats.pending = '1'; }, 'invalid'],
    [(x) => { x.readback.list = [{ req: 'r2' }, { req: 'r2' }];
      x.readback.stats.pending = 2; }, 'invalid'],
    [(x) => { x.ack.error = 'boom'; }, 'rejected'],
    [(x) => { x.readback.nested = { revoked: true }; }, 'rejected'],
    [(x) => { x.readback.list = [{ req: 'r2', state: 'failed' }]; }, 'rejected'],
    [(x) => { x.body.extra = 1; }, 'invalid'],
    [(x) => { x.ack.ok = false; }, 'rejected'],
  ];
  for (const [mutate, state] of cases) {
    const x = fd064(); mutate(x);
    const r = judgeFD064(x, CONFIRMED);
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(r.state, 'retired', '历史反例 ' + state);
    assert.equal(r.formallyAcceptedNew, 0);
  }
  // allow=false 且 state 非 approved：即使声称已确认也不再执行
  const deny = fd064();
  deny.body.allow = false; deny.ack.allow = false; deny.ack.state = 'denied';
  assert.equal(judgeFD064(deny, CONFIRMED).state, 'retired');
});

test('ack-collision-6 FD086 形态匹配与反例', () => {
  const input = fd086();
  assert.equal(payloadRejection(input.ack), 'rejected'); // 强负标志误杀
  assert.equal(judgeFD086(input).state, 'pending-backend-contract');
  assert.equal(judgeFD086(input).ok, false);
  const r = judgeFD086(input, CONFIRMED);
  assert.equal(r.ok, true); assert.equal(r.state, 'revoked');
  assert.deepEqual(r.collision, ['ack.revoked']);
  const cases = [
    [(x) => { x.ack.id = 'dX'; }, 'invalid'],
    [(x) => { x.ack.removed = false; }, 'invalid'],
    [(x) => { x.ack.revoked = false; }, 'invalid'],
    [(x) => { x.ack.revoked = 'true'; }, 'invalid'],
    [(x) => { delete x.ack.revoked; }, 'invalid'],
    [(x) => { x.readback.items = [{ id: 'd1' }]; }, 'postcondition-failed'],
    [(x) => { x.readback.items = [{ id: 'd2' }, { id: 'd2' }]; }, 'invalid'],
    [(x) => { x.ack.Revoked = true; }, 'rejected'], // 变体键不豁免
    [(x) => { x.ack.nested = { revoked: true }; }, 'rejected'],
    [(x) => { x.readback.source = 'mock'; }, 'rejected'],
    [(x) => { x.readback.items = [{ id: 'd2', revoked: true }]; }, 'rejected'],
  ];
  for (const [mutate, state] of cases) {
    const x = fd086(); mutate(x);
    const v = judgeFD086(x, CONFIRMED);
    assert.equal(v.ok, false, JSON.stringify(v));
    assert.equal(v.state, state, JSON.stringify(v));
  }
});

test('ack-collision-7 sanitize 只剔精确叶字段，余部不干净不发副本', () => {
  const fn = { ok: true, runtimeReady: false,
    conditions: [{ name: 'a', ok: false, met: false }] };
  const c1 = sanitizeAckCollision('FN100', 'payload', fn);
  assert.deepEqual(c1.stripped, ['conditions[].ok']);
  assert.equal(c1.payload.conditions[0].met, false); // 业务证据保留
  assert.equal(fn.conditions[0].ok, false);
  assert.equal(semanticsEntryGate('FN100', c1.payload).ok, true);
  assert.equal(sanitizeAckCollision('FN100', 'payload',
    { conditions: [{ name: 'a', ok: false, revoked: true }] }).payload, null);
  assert.equal(sanitizeAckCollision('FD086', 'ack',
    { ok: true, id: 'd1', removed: false, revoked: true }).payload, null);
  assert.equal(sanitizeAckCollision('FD064', 'ack',
    { ok: true, allow: false, state: 'approved' }).payload, null);
  assert.equal(sanitizeAckCollision('FD064', 'readback',
    { ok: true, list: [], stats: { pending: 3 } }).payload, null);
  // 其他编号/阶段同名字段不豁免
  assert.equal(sanitizeAckCollision('FD065', 'ack', { revoked: true }).payload, null);
  assert.equal(sanitizeAckCollision('FD086', 'readback', { revoked: true }).payload, null);
});

test('ack-collision-8 统一入口未知编号/空输入 fail-closed', () => {
  for (const [id, input] of [['XX99', {}], ['FD064', null], ['FD086', {}],
      [null, {}], ['FN100', 'x']]) {
    const r = judgeAckCollision(id, input, CONFIRMED);
    assert.equal(r.ok, false);
    assert.equal(r.countsAsReal, false);
    assert.equal(r.formallyAcceptedNew, 0);
  }
  assert.equal(judgeAckCollision('FD064', fd064(), CONFIRMED).state, 'retired');
});

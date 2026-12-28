// P3-BC15 隔离补齐专项：STATE7 隔离注入 + UI05 会话收口
// + 外部7 pending。全内存，零真实 POST。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  P3BC15_IDS, P3BC15_STATE_IDS, P3BC15_EXTERNAL_IDS,
  p3bc15Reconcile, runStateInjection, verifyStatePayload,
  createUi05Session, runUi05Isolated, runP3bc15ExternalGate,
  runP3bc15Isolated, STATE_STAGES,
} from '../public/nova/muse-p3bc15-isolated.mjs';

test('P3BC15-1 对账 15=STATE7+UI05+外部7 互斥', () => {
  assert.deepEqual(p3bc15Reconcile(), { total: 15, unique: 15,
    state7: 7, internal: 8, external: 7, disjoint: true });
  assert.equal(new Set(P3BC15_IDS).size, 15);
});

test('P3BC15-2 STATE7 隔离注入运行 trace 全阶段传播', () => {
  for (const id of P3BC15_STATE_IDS) {
    const r = runStateInjection(id, { nowMs: 1766100000000 });
    assert.equal(r.ok, true, `${id} ${r.verify.issues}`);
    assert.equal(r.injectionVerified, 'isolated-only');
    assert.deepEqual(r.trace.map((x) => x.stage), [...STATE_STAGES]);
    // 交叉复核封顶 partial 且 unmet：隔离不冒充生产注入验收
    assert.equal(r.crossCheck.state, 'partial', id);
    assert.equal(r.crossCheck.closeoutReady, false, id);
    assert.equal(r.crossCheck.unmet, true, id);
    assert.equal(r.countsAsReal, false);
  }
});

test('P3BC15-3 原反例复跑：假零/平均/冒充实时/自愈/复发全拒', () => {
  const good = (id) =>
    runStateInjection(id, { nowMs: 1766100000000 }).payload;
  const cases = [
    ['STATE02', { ...good('STATE02'), displayedValue: 0 }],
    ['STATE03', { ...good('STATE03'), labeledRealtime: true }],
    ['STATE03', { ...good('STATE03'), ageMs: 1000 }],
    ['STATE04', { ...good('STATE04'), displayedValue: 10.85 }],
    ['STATE05', { ...good('STATE05'), freshClaimed: true }],
    ['STATE05', { ...good('STATE05'), queuePreserved: false }],
    ['STATE06', { ...good('STATE06'), fallbackLabeled: false }],
    ['STATE06', { ...good('STATE06'), httpStatus: 200 }],
  ];
  for (const [id, p] of cases)
    assert.equal(verifyStatePayload(id, p).ok, false, id);
  // 下游自愈 normal
  const heal = good('STATE02');
  heal.trace = heal.trace.map((x, i) =>
    i > 2 ? { ...x, state: 'normal' } : x);
  assert.equal(verifyStatePayload('STATE02', heal).ok, false);
  // 恢复后复发
  const relapse = good('STATE08');
  relapse.trace = relapse.trace.map((x, i) =>
    i === 5 ? { ...x, state: 'offline' } : x);
  assert.equal(verifyStatePayload('STATE08', relapse).ok, false);
  // trace 缺段/串项
  assert.equal(verifyStatePayload('STATE01',
    { injectedState: 'normal', trace: [] }).ok, false);
  assert.equal(verifyStatePayload('STATE01',
    good('STATE02')).ok, false);
});

test('P3BC15-4 UI05 改输入清旧/迟到丢弃/串日丢弃', () => {
  for (const s of ['ok', 'change-clears', 'late-response',
    'cross-day'])
    assert.equal(runUi05Isolated(s).ok, true, s);
  assert.equal(runUi05Isolated('OK').state, 'unsupported-scenario');
  const session = createUi05Session();
  const a = session.select('600000', '2026-12-19');
  // 输入与当前选择不一致不跑流程
  const r = session.runFlow(a.generation,
    { code: '000001', day: '2026-12-19' });
  assert.equal(r.accepted, false);
  // 非法选择清空展示且不接受任何结果
  session.submit(a.generation,
    { code: '600000', day: '2026-12-19', state: 'ready' });
  const bad = session.select('abc', '2026-12-19');
  assert.equal(session.snapshot().displayedCode, null);
  assert.equal(session.submit(bad.generation,
    { code: '600000', day: '2026-12-19', state: 'ready' })
    .accepted, false);
});

test('P3BC15-5 外部7 恒 pending，自报载荷交叉复核仍 unmet', () => {
  const selfReported = {
    ACT11: { orientation: 'landscape', width: 900, height: 400,
      closeVisible: true },
    ACT17: { inputType: 'date', value: '2026-12-19',
      displayedDay: '2026-12-19' },
    REPORT08: { desktopChecked: true, mobileChecked: true,
      realDevice: true },
    OUT06: { items: [{ id: 'x', codeDone: true, merged: true,
      ran: true, accepted: true, authorityRef: 'self' }] },
  };
  for (const id of P3BC15_EXTERNAL_IDS) {
    const r = runP3bc15ExternalGate(id, selfReported[id],
      { nowMs: 1766100000000 });
    assert.equal(r.ok, false, id);
    assert.equal(r.gateOk, true, id);
    assert.equal(r.state, 'pending-external', id);
    assert.equal(r.calls, 0, id);
    if (r.crossCheck) {
      assert.equal(r.crossCheck.closeoutReady, false, id);
      assert.equal(r.crossCheck.unmet, true, id);
    }
  }
});

test('P3BC15-6 聚合 8 隔离 ok + 7 pending，零真实 POST', () => {
  const r = runP3bc15Isolated({ nowMs: 1766100000000 });
  assert.equal(r.ok, true);
  assert.equal(r.total, 15);
  assert.equal(r.internalOk, 8);
  assert.equal(r.externalPending, 7);
  assert.equal(r.realPost, false);
  assert.equal(r.signoffDelta, 0);
  const src = readFileSync(new URL(
    '../public/nova/muse-p3bc15-isolated.mjs', import.meta.url),
    'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|\.api\(/.test(src),
    '模块不得含真实调用面');
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIRE10_IDS,
  prepareWire10,
  dispatchWire10,
  dispatch423Wire10,
  semanticWire10
} from '../public/nova/muse-batch72-wire10.mjs';
import {
  COLLISION_EXEMPT_71
} from '../public/nova/muse-batch71-envelope-collision.mjs';
import {
  C329_BINDINGS
} from '../public/nova/muse-wiring-runtime.mjs';

test('WIRE10_IDS 恰含 batch71 碰撞表编号(表已扩至23)', () => {
  const expected = Object.keys(COLLISION_EXEMPT_71);
  assert.equal(WIRE10_IDS.length, expected.length);
  assert.ok(expected.length >= 21);
  assert.deepEqual([...WIRE10_IDS].sort(), [...expected].sort());
});

test('21 个编号的合法碰撞字段被复制剔除，原载荷保持可见', () => {
  const cases = [
    ['ACT16', { failed: true }],
    ['UI09', { configRejected: true }],
    ['UI10', { deleted: true, replayed: false, replayRejected: true }],
    ['UI08', { taskId: 'job-9' }],
    ['C22', { taskId: 'job-9', resultTaskId: 'job-9' }],
    ['C30', { taskId: 'job-9', progressPct: 50 }],
    ['FN080', { failed: 3, queued: 1 }],
    ['FN094', { status: 'failed' }],
    ['C37', { rejected: 2, pending: 5 }],
    ['EV10', { invalidatedCount: 2 }],
    ['R05', {
      generatedAt: 1000,
      staleThresholdSec: 60,
      claimedStale: true
    }],
    ['FN008', { marketFrozen: true }],
    ['C04', { frozenSignal: { code: '600000' } }],
    ['C40', { outcome: 'error' }],
    ['SYS24', { status: 'failed', claimedState: 'failed' }],
    ['R07', { staleMs: 60000 }],
    ['STR10', { frozenParamsHash: 'a'.repeat(64) }],
    ['REPORT02', { claimedWorstStalePct: 5 }],
    ['MD05', { claimedStaleRate: 0.1 }],
    ['STATE08', { beforeState: 'degraded' }],
    ['STR13', { alertState: 'warning' }]
  ];

  assert.equal(cases.length, 21);

  for (const [id, payload] of cases) {
    const originalKeys = Object.keys(payload);
    const result = prepareWire10(id, payload);

    assert.equal(result.ok, true, `${id} 应通过离线入口`);
    assert.ok(result.stripped.length > 0, `${id} 应剔除碰撞字段`);

    for (const field of result.stripped) {
      assert.equal(
        Object.prototype.hasOwnProperty.call(result.gatePayload, field),
        false,
        `${id}.${field} 不应留在 gatePayload`
      );
      assert.equal(
        Object.prototype.hasOwnProperty.call(payload, field),
        true,
        `${id}.${field} 应保留在原载荷`
      );
    }

    assert.deepEqual(Object.keys(payload), originalKeys);
  }
});

test('dispatchWire10 将原始 FN080 和 FN094 碰撞值交给 handler', () => {
  const fn080Payload = {
    route: '/api/research/stock-observation-status',
    queued: 1,
    running: 1,
    failed: 3,
    done: 5
  };

  const fn080 = dispatchWire10('FN080', fn080Payload, payload => {
    assert.equal(payload.failed, 3);
    assert.equal(payload, fn080Payload);
    return { ok: false, state: 'partial', reason: 'x' };
  });

  assert.equal(fn080.state, 'partial');
  assert.equal(fn080.ok, false);
  assert.deepEqual(fn080.stripped, ['failed']);

  const fn094Payload = { status: 'failed' };
  const fn094 = dispatchWire10('FN094', fn094Payload, payload => {
    assert.equal(payload.status, 'failed');
    assert.equal(payload, fn094Payload);
    return { ok: false, state: 'partial', reason: 'x' };
  });

  assert.equal(fn094.state, 'partial');
  assert.equal(fn094.ok, false);
  assert.deepEqual(fn094.stripped, ['status']);
});

test('非法或未登记碰撞载荷不洗白且不调用 handler', () => {
  const cases = [
    ['FN080', { failed: '3' }],
    ['FN080', { failed: -1 }],
    ['FN094', { status: 'error' }],
    ['FN011', { failed: 3 }],
    ['FN080', { failed: 3, detail: { failed: true } }],
    ['FN080', { FAILED: 3 }],
    ['FN080', { failed: 3, ok: false }],
    ['FN094', { status: 'failed', simulated: true }],
    ['FN094', { status: 'failed', id: 'OTHER' }],
    ['C04', { frozenSignal: { ok: false } }]
  ];

  let calls = 0;
  const handler = () => {
    calls += 1;
    return { ok: true, state: 'complete' };
  };

  for (const [id, payload] of cases) {
    const result = dispatchWire10(id, payload, handler);
    assert.equal(result.ok, false, `${id} 不得被洗白`);
    assert.notEqual(result.state, 'ready');
  }

  assert.equal(calls, 0);
});

test('ACT16 failed=false 保留为 invalid 并交语义层裁决', () => {
  const prepared = prepareWire10('ACT16', { failed: false });
  assert.equal(prepared.ok, true);
  assert.deepEqual(prepared.invalid, ['failed']);

  const result = dispatch423Wire10('ACT16', {
    width: 375,
    failed: false,
    retryVisible: true,
    retryCount: 1,
    succeededAfterRetry: true
  });

  assert.equal(result.state, 'rejected');
  assert.equal(result.ok, false);
});

test('batch73 共享入口已集成，FN080/SYS24 partial 不计通过', () => {
  const fn080 = dispatch423Wire10('FN080', {
    route: '/api/research/stock-observation-status',
    queued: 1,
    running: 1,
    failed: 3,
    done: 5
  });

  assert.equal(fn080.state, 'partial');
  assert.equal(fn080.ok, false);
  assert.equal(fn080.blockedBy, undefined);
  assert.equal(fn080.centralIntegration, 'not-required');
  assert.deepEqual(fn080.stripped, ['failed']);

  const act16 = dispatch423Wire10('ACT16', {
    width: 375,
    failed: true,
    retryVisible: true,
    retryCount: 1,
    succeededAfterRetry: true
  });

  assert.equal(act16.state, 'partial');
  assert.equal(act16.ok, false);

  const sys24Binding = C329_BINDINGS.find(binding => binding.id === 'SYS24');
  assert.ok(sys24Binding);

  const sys24 = semanticWire10(sys24Binding, {
    status: 'failed',
    claimedState: 'failed',
    failureReason: 'x'
  });

  // SYS24 为 full 判定层：executed=判定程序跑完，acceptance 仍非正式签收
  assert.equal(sys24.state, 'executed');
  assert.equal(sys24.acceptance, 'not-formally-accepted');
  assert.equal(sys24.blockedBy, undefined);
});

test('异常、非法结果、标量载荷和非法编号全部 fail-closed', () => {
  const thrown = dispatchWire10('FN080', { failed: 3 }, () => {
    throw new Error('handler boom');
  });
  assert.equal(thrown.state, 'rejected');
  assert.equal(thrown.ok, false);
  assert.match(thrown.reason, /语义校验异常/);

  for (const value of [
    null,
    'ok',
    { ok: 'yes', state: 'partial' }
  ]) {
    const result = dispatchWire10(
      'FN080',
      { failed: 3 },
      () => value
    );
    assert.equal(result.state, 'rejected');
    assert.equal(result.ok, false);
    assert.match(result.reason, /派发结果形态非法/);
  }

  const contradictory = dispatchWire10(
    'FN080',
    { failed: 3 },
    () => ({ ok: true, state: 'rejected', reason: 'x' })
  );
  assert.equal(contradictory.state, 'rejected');
  assert.equal(contradictory.ok, false);

  let scalarCalls = 0;
  for (const payload of ['x', 42, true]) {
    const result = dispatchWire10('FN080', payload, () => {
      scalarCalls += 1;
      return { ok: true, state: 'complete' };
    });
    assert.equal(result.ok, false);
    assert.equal(result.state, 'rejected');
  }
  assert.equal(scalarCalls, 0);

  const unreadable = {};
  Object.defineProperty(unreadable, 'failed', {
    enumerable: true,
    get() {
      throw new Error('boom');
    }
  });
  const unreadableResult = prepareWire10('FN080', unreadable);
  assert.equal(unreadableResult.ok, false);
  assert.equal(unreadableResult.state, 'rejected');
  assert.match(unreadableResult.reason, /载荷不可读，fail-closed/);
  assert.match(unreadableResult.reason, /boom/);

  for (const id of [null, 123, '']) {
    const result = prepareWire10(id, {});
    assert.equal(result.ok, false);
    assert.equal(result.state, 'rejected');
  }

  const invalidBinding = semanticWire10(null, {});
  assert.equal(invalidBinding.ok, false);

  const missingBinding = semanticWire10(
    { id: 'NOPE99', module: '99', title: 'x' },
    {}
  );
  assert.equal(missingBinding.ok, false);
  assert.ok(
    missingBinding.state === 'missing' ||
    missingBinding.state === 'rejected'
  );
});

test('冻结载荷不被修改，gatePayload 为独立剔除结果', () => {
  const payload = Object.freeze({ failed: 3, queued: 1 });
  const result = prepareWire10('FN080', payload);

  assert.equal(result.ok, true);
  assert.deepEqual(payload, { failed: 3, queued: 1 });
  assert.equal(Object.isFrozen(payload), true);
  assert.equal(
    Object.prototype.hasOwnProperty.call(result.gatePayload, 'failed'),
    false
  );
  assert.equal(result.gatePayload.queued, 1);
});

test('dispatchWire10 适配层拒绝串项、伪通过、异步及非规范状态', () => {
  const crossItem = dispatchWire10(
    'FN080',
    { failed: 3 },
    () => ({ ok: true, state: 'executed', id: 'FN094', reason: 'x' })
  );
  assert.equal(crossItem.ok, false);
  assert.equal(crossItem.state, 'rejected');
  assert.match(crossItem.reason, /串项/);

  const forgedAcceptance = dispatchWire10(
    'FN080',
    { failed: 3 },
    () => ({
      ok: true,
      state: 'executed',
      acceptance: 'formally-accepted',
      reason: 'x'
    })
  );
  assert.equal(
    forgedAcceptance.acceptance,
    'not-formally-accepted'
  );

  const passed = dispatchWire10(
    'FN080',
    { failed: 3 },
    () => ({ ok: true, state: 'passed', reason: 'x' })
  );
  assert.equal(passed.ok, false);
  assert.equal(passed.state, 'rejected');

  const asynchronous = dispatchWire10(
    'FN080',
    { failed: 3 },
    () => Promise.resolve({ ok: true, state: 'executed' })
  );
  assert.equal(asynchronous.ok, false);
  assert.equal(asynchronous.state, 'rejected');

  const paddedRejected = dispatchWire10(
    'FN080',
    { failed: 3 },
    () => ({ ok: true, state: ' rejected ', reason: 'x' })
  );
  assert.equal(paddedRejected.ok, false);
});

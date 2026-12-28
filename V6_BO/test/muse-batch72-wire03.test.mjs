import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIRE03_FN_IDS,
  WIRE03_STUDY_IDS,
  WIRE03_ACTION_IDS,
  WIRE03_ALIASES,
  WIRE03_ROUTES,
  resolveWire03Route,
  isWire03Id,
  normalizeWire03Result,
  dispatchWire03,
  adaptWire03
} from '../public/nova/muse-batch72-wire03.mjs';

const fn038PartialPayload = {
  account: 'A',
  positions: [{ code: '600000', shares: 100, cost: 9 }],
  ledger: {
    positions: [{ code: '600000', shares: 200, cost: 10 }]
  }
};

const fn038ExecutedPayload = {
  ...fn038PartialPayload,
  readback: {
    account: 'A',
    positions: [{ code: '600000', shares: 200, cost: 10 }]
  }
};

const fn043PartialPayload = {
  account: 'A',
  date: '2026-12-18',
  today: '2026-12-19',
  equity: 100,
  cash: 100,
  marketValue: 0
};

const fn043RejectedPayload = {
  ...fn043PartialPayload,
  equity: 999999
};

const fn046PartialPayload = {
  requiredEvidence: ['limits'],
  evidence: [{
    id: 'e1',
    type: 'limits',
    status: 'verified',
    hash: 'a'.repeat(64),
    date: '2026-12-18'
  }],
  asOf: '2026-12-19',
  account: 'A'
};

function assertRejected(result) {
  assert.equal(result.state, 'rejected');
  assert.equal(result.ok, false);
  assert.equal(result.acceptance, 'not-formally-accepted');
}

test('路由表数量、类别与冻结状态正确', () => {
  assert.deepEqual([...WIRE03_FN_IDS], ['FN038', 'FN043', 'FN046']);
  assert.equal(WIRE03_FN_IDS.length, 3);
  assert.equal(WIRE03_STUDY_IDS.length, 17);
  assert.equal(WIRE03_ACTION_IDS.length, 24);

  assert.equal(new Set(WIRE03_FN_IDS).size, 3);
  assert.equal(new Set(WIRE03_STUDY_IDS).size, 17);
  assert.equal(new Set(WIRE03_ACTION_IDS).size, 24);

  assert.ok(Object.isFrozen(WIRE03_FN_IDS));
  assert.ok(Object.isFrozen(WIRE03_STUDY_IDS));
  assert.ok(Object.isFrozen(WIRE03_ACTION_IDS));
  assert.ok(Object.isFrozen(WIRE03_ALIASES));
  assert.ok(Object.isFrozen(WIRE03_ROUTES));

  assert.equal(WIRE03_ALIASES['paper.repairPositions'], 'FN038');
  assert.equal(WIRE03_ALIASES['authority.settle'], 'FN043');
  assert.equal(WIRE03_ALIASES['authority.risk-evidence-status'], 'FN046');
  assert.equal(Object.keys(WIRE03_ALIASES).length, 3);

  for (const id of WIRE03_FN_IDS) {
    assert.equal(WIRE03_ROUTES[id], 'line03');
  }
  for (const id of WIRE03_STUDY_IDS) {
    assert.equal(WIRE03_ROUTES[id], 'line03');
  }
  for (const alias of Object.keys(WIRE03_ALIASES)) {
    assert.equal(WIRE03_ROUTES[alias], 'line03');
  }

  assert.equal(WIRE03_ROUTES['action.readback'], 'action-readback');
  for (const action of WIRE03_ACTION_IDS) {
    assert.equal(WIRE03_ROUTES[`action:${action}`], 'action-readback');
  }

  const line03Count = Object.values(WIRE03_ROUTES)
    .filter((kind) => kind === 'line03').length;
  const actionReadbackCount = Object.values(WIRE03_ROUTES)
    .filter((kind) => kind === 'action-readback').length;

  assert.equal(line03Count, 3 + 17 + 3);
  assert.equal(actionReadbackCount, 24 + 1);
  assert.ok(Object.values(WIRE03_ROUTES).every(
    (kind) => kind === 'line03' || kind === 'action-readback'
  ));
});

test('路由解析支持规范编号、别名、study 与动作', () => {
  assert.deepEqual(resolveWire03Route('FN038'), {
    id: 'FN038',
    kind: 'line03'
  });
  assert.deepEqual(resolveWire03Route('paper.repairPositions'), {
    id: 'FN038',
    kind: 'line03'
  });
  assert.deepEqual(resolveWire03Route('authority.settle'), {
    id: 'FN043',
    kind: 'line03'
  });
  assert.deepEqual(resolveWire03Route('authority.risk-evidence-status'), {
    id: 'FN046',
    kind: 'line03'
  });
  assert.deepEqual(resolveWire03Route('04.b'), {
    id: '04.b',
    kind: 'line03'
  });
  assert.deepEqual(resolveWire03Route('action:add'), {
    id: 'action:add',
    kind: 'action-readback',
    action: 'add'
  });
  assert.deepEqual(resolveWire03Route('action.readback'), {
    id: 'action.readback',
    kind: 'action-readback'
  });
});

test('未知、空值、大小写不符的路由均拒绝解析', () => {
  for (const id of [
    'fn038',
    '',
    null,
    123,
    'action:nope',
    'FN999',
    undefined,
    {},
    []
  ]) {
    assert.equal(resolveWire03Route(id), null);
  }

  for (const id of [
    'FN038',
    'FN043',
    'FN046',
    '04.b',
    'action:add',
    'action.readback',
    'paper.repairPositions'
  ]) {
    assert.equal(isWire03Id(id), true);
  }

  for (const id of [
    'fn038',
    '',
    null,
    123,
    'action:nope',
    'FN999',
    undefined,
    {},
    []
  ]) {
    assert.doesNotThrow(() => isWire03Id(id));
    assert.equal(isWire03Id(id), false);
  }
});

test('FN038 支持差异计划、缺失与回读执行结果', () => {
  const partial = dispatchWire03('FN038', fn038PartialPayload);
  assert.equal(partial.id, 'FN038');
  assert.equal(partial.route, 'line03');
  assert.equal(partial.state, 'partial');
  assert.equal(partial.ok, true);
  assert.equal(partial.diffCount, 1);
  assert.equal(partial.verified, false);
  assert.equal(partial.acceptance, 'not-formally-accepted');

  const missing = dispatchWire03('FN038', { account: 'A' });
  assert.equal(missing.id, 'FN038');
  assert.equal(missing.route, 'line03');
  assert.equal(missing.state, 'missing');
  assert.equal(missing.ok, false);
  assert.equal(missing.verified, false);
  assert.equal(missing.acceptance, 'not-formally-accepted');

  const executed = dispatchWire03('FN038', fn038ExecutedPayload);
  assert.equal(executed.id, 'FN038');
  assert.equal(executed.route, 'line03');
  assert.equal(executed.state, 'executed');
  assert.equal(executed.ok, true);
  assert.equal(executed.verified, false);
  assert.equal(executed.acceptance, 'not-formally-accepted');
});

test('FN043 支持结算勾稽正反样本', () => {
  const partial = dispatchWire03('FN043', fn043PartialPayload);
  assert.equal(partial.id, 'FN043');
  assert.equal(partial.route, 'line03');
  assert.equal(partial.state, 'partial');
  assert.equal(partial.ok, true);
  assert.equal(partial.verified, false);
  assert.equal(partial.acceptance, 'not-formally-accepted');

  const rejected = dispatchWire03('FN043', fn043RejectedPayload);
  assert.equal(rejected.id, 'FN043');
  assert.equal(rejected.route, 'line03');
  assertRejected(rejected);
  assert.equal(rejected.verified, false);
});

test('FN046 证据齐备只保持 partial，不升级为 executed', () => {
  const missing = dispatchWire03('FN046', { account: 'A' });
  assert.equal(missing.id, 'FN046');
  assert.equal(missing.route, 'line03');
  assert.equal(missing.state, 'missing');
  assert.equal(missing.ok, false);
  assert.equal(missing.verified, false);
  assert.equal(missing.acceptance, 'not-formally-accepted');

  const partial = dispatchWire03('FN046', fn046PartialPayload);
  assert.equal(partial.id, 'FN046');
  assert.equal(partial.route, 'line03');
  assert.equal(partial.state, 'partial');
  assert.equal(partial.ok, true);
  assert.equal(partial.complete, true);
  assert.equal(partial.verified, false);
  assert.equal(partial.acceptance, 'not-formally-accepted');
});

test('别名调度后结果 id 规范化为 FN 编号', () => {
  const cases = [
    ['paper.repairPositions', 'FN038', fn038PartialPayload],
    ['authority.settle', 'FN043', fn043PartialPayload],
    ['authority.risk-evidence-status', 'FN046', fn046PartialPayload]
  ];

  for (const [alias, expectedId, payload] of cases) {
    const result = dispatchWire03(alias, payload);
    assert.equal(result.id, expectedId);
    assert.equal(result.route, 'line03');
    assert.equal(result.state, 'partial');
    assert.equal(result.ok, true);
    assert.equal(result.acceptance, 'not-formally-accepted');
  }
});

test('study extra 路由接受两个有效样本', () => {
  const categories = dispatchWire03('04.b', {
    sample: { categories: ['st', 'suspended'] }
  });
  assert.equal(categories.id, '04.b');
  assert.equal(categories.route, 'line03');
  assert.equal(categories.state, 'partial');
  assert.equal(categories.ok, true);
  assert.equal(categories.acceptance, 'not-formally-accepted');

  const breadth = dispatchWire03('11.a', {
    sample: { breadthPct: 50 }
  });
  assert.equal(breadth.id, '11.a');
  assert.equal(breadth.route, 'line03');
  assert.equal(breadth.state, 'partial');
  assert.equal(breadth.ok, true);
  assert.equal(breadth.acceptance, 'not-formally-accepted');
});

test('study extra 路由拒绝两个越界或类型错误样本', () => {
  const invalidCategories = dispatchWire03('04.b', {
    sample: { categories: 'x' }
  });
  assert.equal(invalidCategories.id, '04.b');
  assert.equal(invalidCategories.route, 'line03');
  assertRejected(invalidCategories);

  const invalidBreadth = dispatchWire03('11.a', {
    sample: { breadthPct: 9999 }
  });
  assert.equal(invalidBreadth.id, '11.a');
  assert.equal(invalidBreadth.route, 'line03');
  assertRejected(invalidBreadth);
});

test('action:add 缺键拒绝，全等回读执行并验证', () => {
  const incomplete = dispatchWire03('action:add', {
    plan: { code: '600000', qty: 100, cost: 9 },
    readback: { code: '600000' }
  });

  assert.equal(incomplete.id, 'action:add');
  assert.equal(incomplete.route, 'action-readback');
  assertRejected(incomplete);
  assert.ok(Array.isArray(incomplete.missingKeys));
  assert.ok(incomplete.missingKeys.includes('qty'));
  assert.ok(incomplete.missingKeys.includes('cost'));

  const executed = dispatchWire03('action:add', {
    plan: { code: '600000', qty: 100, cost: 9 },
    readback: { code: '600000', qty: 100, cost: 9 }
  });

  assert.equal(executed.id, 'action:add');
  assert.equal(executed.route, 'action-readback');
  assert.equal(executed.state, 'executed');
  assert.equal(executed.ok, true);
  assert.equal(executed.verified, true);
  assert.equal(executed.acceptance, 'not-formally-accepted');
});

test('action.readback 形式从 payload.action 取得动作名', () => {
  const result = dispatchWire03('action.readback', {
    action: 'add',
    plan: { code: '600000', qty: 100, cost: 9 },
    readback: { code: '600000', qty: 100, cost: 9 }
  });

  assert.equal(result.id, 'action:add');
  assert.equal(result.route, 'action-readback');
  assert.equal(result.state, 'executed');
  assert.equal(result.ok, true);
  assert.equal(result.verified, true);
  assert.equal(result.acceptance, 'not-formally-accepted');
});

test('remove 动作必须提供缺席证明', () => {
  const insufficient = dispatchWire03('action:remove', {
    plan: { code: '600000' },
    readback: { code: '600000' }
  });
  assertRejected(insufficient);
  assert.equal(insufficient.route, 'action-readback');

  const executed = dispatchWire03('action:remove', {
    plan: { code: '600000' },
    readback: {
      absentCodes: ['600000'],
      positions: []
    }
  });
  assert.equal(executed.state, 'executed');
  assert.equal(executed.ok, true);
  assert.equal(executed.verified, true);
  assert.equal(executed.route, 'action-readback');
  assert.equal(executed.acceptance, 'not-formally-accepted');
});

test('动作回读对未知动作、缺失回读和非法计划 fail-closed', () => {
  const unknownRoute = dispatchWire03('action:nope', {
    plan: {},
    readback: {}
  });
  assertRejected(unknownRoute);

  const unknownAction = dispatchWire03('action.readback', {
    action: 'nope',
    plan: {},
    readback: {}
  });
  assertRejected(unknownAction);

  const missingReadback = dispatchWire03('action:add', {
    plan: { code: '600000', qty: 100, cost: 9 }
  });
  assert.equal(missingReadback.state, 'missing');
  assert.equal(missingReadback.ok, false);
  assert.equal(missingReadback.verified, false);
  assert.equal(missingReadback.acceptance, 'not-formally-accepted');

  const invalidPlan = dispatchWire03('action:add', {
    plan: 'not-an-object',
    readback: { code: '600000', qty: 100, cost: 9 }
  });
  assertRejected(invalidPlan);
});

test('normalizeWire03Result 不升级状态并强制正式接受标记', () => {
  const partial = normalizeWire03Result('FN046', {
    state: 'partial',
    ok: true,
    complete: true,
    acceptance: 'formally-accepted'
  });
  assert.equal(partial.state, 'partial');
  assert.equal(partial.ok, true);
  assert.equal(partial.complete, true);
  assert.equal(partial.verified, false);
  assert.equal(partial.acceptance, 'not-formally-accepted');

  const missing = normalizeWire03Result('FN046', {
    state: 'missing',
    ok: true
  });
  assert.equal(missing.state, 'missing');
  assert.equal(missing.ok, false);
  assert.equal(missing.verified, false);

  const invalidState = normalizeWire03Result('FN046', {
    state: 'verified',
    ok: true,
    verified: true
  });
  assert.equal(invalidState.state, 'rejected');
  assert.equal(invalidState.ok, false);
  assert.equal(invalidState.verified, false);

  const verifiedExecuted = normalizeWire03Result('FN046', {
    state: 'executed',
    verified: true
  });
  assert.equal(verifiedExecuted.state, 'executed');
  assert.equal(verifiedExecuted.ok, true);
  assert.equal(verifiedExecuted.verified, true);

  const unverifiedExecuted = normalizeWire03Result('FN046', {
    state: 'executed'
  });
  assert.equal(unverifiedExecuted.state, 'executed');
  assert.equal(unverifiedExecuted.ok, true);
  assert.equal(unverifiedExecuted.verified, false);
});

test('normalizeWire03Result 拒绝所有非普通对象 raw', () => {
  for (const raw of [null, [], 'x', 42]) {
    let result;
    assert.doesNotThrow(() => {
      result = normalizeWire03Result('FN046', raw);
    });
    assertRejected(result);
    assert.equal(result.id, 'FN046');
    assert.equal(result.route, 'line03');
    assert.equal(result.verified, false);
  }
});

test('normalizeWire03Result 透传普通字段但保护受控字段', () => {
  const result = normalizeWire03Result('FN046', {
    state: 'partial',
    ok: false,
    verified: true,
    acceptance: 'formally-accepted',
    id: 'HACK',
    route: 'x',
    reason: 'HACK',
    missingFields: ['limits'],
    complete: true
  });

  assert.equal(result.id, 'FN046');
  assert.equal(result.route, 'line03');
  assert.equal(result.state, 'partial');
  assert.equal(result.ok, true);
  assert.equal(result.verified, false);
  assert.equal(result.acceptance, 'not-formally-accepted');
  assert.equal(result.reason, 'HACK');
  assert.deepEqual(result.missingFields, ['limits']);
  assert.equal(result.complete, true);
});

test('dispatchWire03 对缺参和非法 payload 永不抛并拒绝', () => {
  const calls = [
    () => dispatchWire03(),
    () => dispatchWire03(null, null),
    () => dispatchWire03('FN038', null),
    () => dispatchWire03('FN038', []),
    () => dispatchWire03('FN038', 'x')
  ];

  for (const call of calls) {
    let result;
    assert.doesNotThrow(() => {
      result = call();
    });
    assertRejected(result);
  }
});

test('抛错 getter 在 dispatch、adapt 和 normalize 中均被封闭为 rejected', () => {
  const hostilePayload = {};
  Object.defineProperty(hostilePayload, 'account', {
    enumerable: true,
    get() {
      throw new Error('getter exploded');
    }
  });

  let dispatched;
  assert.doesNotThrow(() => {
    dispatched = dispatchWire03('FN038', hostilePayload);
  });
  assert.equal(dispatched.state, 'rejected');
  assert.equal(dispatched.ok, false);

  let adapted;
  assert.doesNotThrow(() => {
    adapted = adaptWire03({
      id: 'FN038',
      payload: hostilePayload
    });
  });
  assert.equal(adapted.state, 'rejected');
  assert.equal(adapted.ok, false);

  const hostileRaw = {};
  Object.defineProperty(hostileRaw, 'state', {
    enumerable: true,
    get() {
      throw new Error('state getter exploded');
    }
  });

  let normalized;
  assert.doesNotThrow(() => {
    normalized = normalizeWire03Result('FN046', hostileRaw);
  });
  assert.equal(normalized.state, 'rejected');
  assert.equal(normalized.ok, false);
});

test('adaptWire03 支持 payload、回退字段、bindingId、route 与 data', () => {
  let nullRequest;
  assert.doesNotThrow(() => {
    nullRequest = adaptWire03(null);
  });
  assertRejected(nullRequest);

  let emptyRequest;
  assert.doesNotThrow(() => {
    emptyRequest = adaptWire03({});
  });
  assertRejected(emptyRequest);

  const explicitPayload = adaptWire03({
    id: 'FN046',
    payload: { account: 'A' }
  });
  assert.equal(explicitPayload.id, 'FN046');
  assert.equal(explicitPayload.route, 'line03');
  assert.equal(explicitPayload.state, 'missing');
  assert.equal(explicitPayload.ok, false);

  const fallbackPayload = adaptWire03({
    bindingId: 'FN046',
    account: 'A'
  });
  assert.equal(fallbackPayload.id, 'FN046');
  assert.equal(fallbackPayload.route, 'line03');
  assert.equal(fallbackPayload.state, 'missing');
  assert.equal(fallbackPayload.ok, false);

  const routeWithData = adaptWire03({
    route: 'authority.settle',
    data: fn043PartialPayload
  });
  assert.equal(routeWithData.id, 'FN043');
  assert.equal(routeWithData.route, 'line03');
  assert.equal(routeWithData.state, 'partial');
  assert.equal(routeWithData.ok, true);
  assert.equal(routeWithData.acceptance, 'not-formally-accepted');
});
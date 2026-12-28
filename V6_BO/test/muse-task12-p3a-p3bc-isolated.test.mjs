import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  TASK12_SENSITIVE15_IDS,
  TASK12_INTERNAL8_IDS,
  TASK12_IDS,
  TASK12_EXTERNAL_IDS,
  task12Reconcile,
  runTask12Item,
  runTask12Adversarial,
  runTask12Isolated
} from '../public/nova/muse-task12-p3a-p3bc-isolated.mjs';

const edit = { role: 'edit', nowMs: 1_700_000_000_000 };

test('reconciles 23 internal and 15 external identifiers', () => {
  const r = task12Reconcile();
  assert.equal(TASK12_SENSITIVE15_IDS.length, 15);
  assert.equal(TASK12_INTERNAL8_IDS.length, 8);
  assert.equal(TASK12_IDS.length, 23);
  assert.equal(TASK12_EXTERNAL_IDS.length, 15);
  assert.equal(r.total23, 23);
  assert.equal(r.external15, 15);
  assert.equal(r.disjoint, true);
  assert.equal(new Set(TASK12_IDS).size, 23);
  assert.equal(new Set(TASK12_EXTERNAL_IDS).size, 15);
  for (const id of TASK12_IDS) assert.equal(TASK12_EXTERNAL_IDS.includes(id), false);
  assert.equal(Object.isFrozen(TASK12_IDS), true);
});

test('each internal item succeeds with isolated flags', () => {
  for (const id of TASK12_IDS) {
    const r = runTask12Item(id, edit);
    assert.equal(r.id, id);
    assert.equal(r.ok, true, `${id}: ${r.state}`);
    assert.equal(r.proof, 'isolated');
    assert.equal(r.countsAsReal, false);
    assert.equal(r.realPost, false);
    assert.equal(r.signoffDelta, 0);
    assert.equal(r.calls, 0);
  }
});

test('all 23 adversarial cases are contained', () => {
  for (const id of TASK12_IDS) {
    const r = runTask12Adversarial(id, edit);
    assert.equal(r.ok, true, `${id}: ${JSON.stringify(r.evidence)}`);
    assert.equal(r.contained, true);
    assert.equal(r.calls, 0);
  }
});

test('role and embedded-id gates apply to both groups and UI05', () => {
  for (const id of [TASK12_SENSITIVE15_IDS[0], 'STATE01', 'UI05']) {
    assert.equal(runTask12Item(id).state, 'rejected');
    assert.equal(runTask12Item(id, { role: 'view' }).state, 'rejected');
    assert.equal(runTask12Item(id, { role: 'edit', id: 'OTHER' }).state, 'rejected');
    assert.equal(runTask12Adversarial(id, { role: 'edit', id: 'OTHER' }).state, 'rejected');
  }
  assert.equal(runTask12Isolated().state, 'rejected');
  assert.equal(runTask12Isolated({ role: 'view' }).state, 'rejected');
  assert.equal(runTask12Isolated({ role: 'edit', id: 'STATE01' }).state, 'rejected');
});

test('external identifiers remain pending and outside total', () => {
  for (const id of TASK12_EXTERNAL_IDS) {
    const r = runTask12Item(id, edit);
    assert.equal(r.ok, false);
    assert.equal(r.gateOk, true);
    assert.match(r.state, /^pending-external/);
  }
  const all = runTask12Isolated(edit);
  assert.equal(all.total, 23);
  assert.equal(all.external.length, 15);
  assert.equal(all.externalPending, 15);
  assert.equal(all.results.length, 23);
});

test('unknown identifier is rejected as non-internal', () => {
  const r = runTask12Item('UNKNOWN', edit);
  assert.equal(r.ok, false);
  assert.equal(r.state, 'not-task12-internal');
  assert.equal(r.calls, 0);
});

test('returned values cannot poison later runs', () => {
  const sensitiveId = TASK12_SENSITIVE15_IDS[0];
  const first = runTask12Item(sensitiveId, edit);
  const originalAck = JSON.stringify(first.ack);
  if (first.ack && typeof first.ack === 'object') first.ack.poison = true;
  else first.ack = 'poison';
  const second = runTask12Item(sensitiveId, edit);
  assert.equal(JSON.stringify(second.ack), originalAck);

  const stateFirst = runTask12Item('STATE02', edit);
  const originalPayload = JSON.stringify(stateFirst.payload);
  stateFirst.payload.displayedValue = 'poison';
  const stateSecond = runTask12Item('STATE02', edit);
  assert.equal(JSON.stringify(stateSecond.payload), originalPayload);
  assert.equal(stateSecond.ok, true);
});

test('aggregate reports complete isolated acceptance evidence', () => {
  const r = runTask12Isolated(edit);
  assert.equal(r.ok, true);
  assert.equal(r.total, 23);
  assert.equal(r.sensitiveOk, 15);
  assert.equal(r.internal8Ok, 8);
  assert.equal(r.adversarialContained, 23);
  assert.equal(r.externalPending, 15);
  assert.equal(r.secretLeak, false);
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.signoffDelta, 0);
});

test('state tampering produces verification issues', () => {
  for (const id of ['STATE01', 'STATE02', 'STATE03', 'STATE04', 'STATE05', 'STATE06', 'STATE08']) {
    const r = runTask12Adversarial(id, edit);
    assert.equal(r.contained, true, id);
    assert.ok(r.evidence.issues.length > 0, id);
  }
});

test('module source contains no network primitives', async () => {
  const source = await readFile(new URL('../public/nova/muse-task12-p3a-p3bc-isolated.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('fetch'), false);
  assert.equal(source.includes('XMLHttpRequest'), false);
  assert.equal(source.includes('.api('), false);
});

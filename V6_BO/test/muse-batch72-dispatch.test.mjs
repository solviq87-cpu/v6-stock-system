import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchBatch72, batch72RouteFor } from '../public/nova/muse-batch72-dispatch.mjs';

test('路由精确匹配五路', () => {
  assert.equal(batch72RouteFor('FN110'), 'wire01');
  assert.equal(batch72RouteFor('EV01'), 'wire02');
  assert.equal(batch72RouteFor('FN038'), 'wire03');
  assert.equal(batch72RouteFor('16.a'), 'wire05');
  assert.equal(batch72RouteFor('EV08'), 'wire07');
  assert.equal(batch72RouteFor('NOPE'), null);
  assert.equal(batch72RouteFor(123), null);
});

test('未知编号 fail-closed 不抛', () => {
  for (const id of ['NOPE', '', null, 42, 'fn110']) {
    const r = dispatchBatch72(id, {});
    assert.equal(r.status, 'rejected');
    assert.equal(r.evidence.ok, false);
  }
});

test('已知编号空载荷不升级不抛', () => {
  for (const id of ['FN110', 'EV01', 'FN038', '16.a', 'EV08']) {
    const r = dispatchBatch72(id, null);
    assert.ok(r && typeof r === 'object', id);
    assert.notEqual(r.status, 'executed', id);
    assert.notEqual(r.state, 'executed', id);
  }
});

test('异常 getter 不抛', () => {
  const evil = {}; Object.defineProperty(evil, 'x', { get() { throw new Error('boom'); } });
  assert.ok(dispatchBatch72('FN110', evil));
});

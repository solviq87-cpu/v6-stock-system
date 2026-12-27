import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
// P3-A19+ 写链定性专项：身份/落库/ack 契约逐条、隔离闭环补全、
// 零真实 POST。ok 只表隔离证据，契约恒待主工程确认、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { P3A19_IDS, P3A19_LOCK_IDS, P3A19_QUERY_IDS, P3A19_CONTRACT,
  classifyP3a19, judgeP3a19Ack, p3a19FieldIndependence,
  runP3a19Isolated, p3a19Summary }
  from '../public/nova/muse-p3a19-write-contract.mjs';
import { P3A_GROUPS } from '../public/nova/muse-p3a-write-classify.mjs';
import { runLockWriteLoop, runQueryRepeatLoop }
  from '../public/nova/muse-p3a77-write-loop.mjs';
import { QUERY_CASES } from '../public/nova/muse-p3a-write-closeout.mjs';

test('P3A19-1 19条=medium19=lock4+query15零重叠，逐条契约齐全', () => {
  assert.deepEqual([...P3A19_IDS], P3A_GROUPS.medium);
  assert.equal(new Set(P3A19_IDS).size, 19);
  assert.equal(P3A19_LOCK_IDS.length + P3A19_QUERY_IDS.length, 19);
  assert.ok(!P3A19_LOCK_IDS.some((id) => P3A19_QUERY_IDS.includes(id)));
  for (const id of P3A19_IDS) {
    const c = classifyP3a19(id);
    assert.equal(c.id, id);
    if(retiredOwnerItem(id)){
      assert.equal(c.state,'retired');assert.equal(c.route,null);assert.equal(c.method,null);continue;
    }
    assert.ok(c.route.startsWith('/api/'), id);
    assert.ok(c.field && c.ack.binding && c.ack.fields.length, id);
    assert.equal(c.ack.contractConfirmed, false, id);
    assert.equal(c.identity.required, 'server-session-verified', id);
    assert.equal(c.identity.selfAssertedRoleSufficient, false, id);
    assert.equal(c.identity.realEnablement,
      'blocked-pending-backend-contract', id);
    assert.equal(c.persistence.confirmed, false, id);
  }
  assert.equal(classifyP3a19('FD999'), null);
  assert.equal(classifyP3a19(null), null);
  assert.equal(p3a19Summary().matchesMedium19, true);
});

test('P3A19-2 落库定性分档：lock真写/pending身份查询/计算扫描未确认', () => {
  for (const id of P3A19_LOCK_IDS) {
    if(retiredOwnerItem(id)){assert.equal(P3A19_CONTRACT[id].state,'retired');continue;}
    const c = P3A19_CONTRACT[id];
    assert.equal(c.persistence.kind, 'state-changing-write', id);
    assert.equal(c.persistence.idempotencyKeyRequired, true, id);
    assert.ok(c.persistence.readbackRoute, id);
    assert.match(c.identity.ownership, /own/, id);
  }
  const kinds = {};
  for (const id of P3A19_QUERY_IDS)
    kinds[id] = P3A19_CONTRACT[id].persistence.kind;
  assert.equal(Object.values(kinds)
    .filter((k) => k === 'retired').length, 6);
  assert.equal(kinds.FN108, 'scan-unconfirmed');
  assert.equal(kinds.FN105, 'scan-unconfirmed');
  assert.equal(kinds.FN101, 'probe-unconfirmed');
  for (const id of P3A19_QUERY_IDS) {
    if(retiredOwnerItem(id)){assert.equal(kinds[id],'retired');continue;}
    assert.equal(P3A19_CONTRACT[id].persistence.idempotencyKeyRequired,
      null, id); // 未确认落库不预设幂等口径
    assert.match(P3A19_CONTRACT[id].persistence.note, /不得按纯只读/, id);
  }
  assert.equal(P3A19_CONTRACT.FD064.route,null);
  assert.deepEqual(P3A19_CONTRACT.FD086.ack.collisionPaths, ['ack.revoked']);
});

test('P3A19-3 ack形态匹配只报pending契约，自报确认不采信', () => {
  const probes = [
    ['FD064', { body: { req: 'r1', allow: true },
      ack: { ok: true, req: 'r1', allow: true, state: 'approved' },
      readback: { ok: true, list: [], stats: { pending: 0 } } }],
    ['FD065', { body: { req: 'r1', allow: true },
      ack: { ok: true, req: 'r1', allow: true, name: 'dev-a' },
      readback: { ok: true, list: [] } }],
    ['FD085', { body: { action: 'prune' },
      ack: { ok: true, prunedIds: ['d-old'], prunedCount: 1,
        remainingCount: 1, removed: true },
      readback: { ok: true, items: [{ id: 'd1' }] } }],
    ['FD086', { body: { id: 'd1' },
      ack: { ok: true, id: 'd1', removed: true, revoked: true },
      readback: { ok: true, items: [{ id: 'd2' }] } }],
    ...P3A19_QUERY_IDS.map((id) => [id, { resp: QUERY_CASES[id].resp }]),
  ];
  assert.equal(probes.length, 19);
  for (const [id, input] of probes) {
    const r = judgeP3a19Ack(id, input);
    if(retiredOwnerItem(id)){
      assert.equal(r.state,'retired');assert.equal(r.contractShape,'mismatch');
      assert.equal(r.ok,false);assert.equal(r.realPost,false);continue;
    }
    assert.equal(r.contractShape,'match',id+JSON.stringify(r));
    assert.equal(r.state, 'pending-backend-contract', id);
    assert.equal(r.ok, false, id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.realPost, false, id);
  }
  // 调用方自报 contractConfirmed 不得把形态匹配洗成成功
  const r = judgeP3a19Ack('FD065', { ...probes[1][1],
    contractConfirmed: true });
  assert.equal(r.ok, false);
  assert.equal(r.contractConfirmed, false);
});

test('P3A19-4 ack反例逐条不放行：串绑/残留/漂移/拒绝信封', () => {
  const bad = [
    ['FD064', { body: { req: 'r1', allow: true },
      ack: { ok: true, req: 'r2', allow: true, state: 'approved' },
      readback: { ok: true, list: [], stats: { pending: 0 } } }],
    ['FD065', { body: { req: 'r1', allow: true },
      ack: { ok: true, req: 'r1', allow: true, name: 'dev-a' },
      readback: { ok: true, list: [{ req: 'r1' }] } }],
    ['FD085', { body: { action: 'prune' },
      ack: { ok: true, prunedIds: ['d-old'], prunedCount: 1,
        remainingCount: 2, removed: true },
      readback: { ok: true, items: [{ id: 'd1' }] } }],
    ['FD086', { body: { id: 'd1' },
      ack: { ok: true, id: 'd1', removed: true, revoked: true },
      readback: { ok: true, items: [{ id: 'd1' }] } }],
    ['FN055', { resp: { ok: true, list: [{ req: 'r1' }],
      stats: { pending: 5 } } }],
    ['FD094', { resp: { ok: true, result: {} } }],
    ['FD095', { resp: { ok: true, result: { templates: [{}] } } }],
    ['FN086', { body: { code: '600000' },
      resp: { ok: true, code: '000001',
        publicContext: { sector: '银行' } } }],
    ['FD093', { resp: { ok: false, result: { templates: [] } } }],
  ];
  for (const [id, input] of bad) {
    const r = judgeP3a19Ack(id, input);
    assert.equal(r.ok, false, id);
    assert.notEqual(r.state, 'pending-backend-contract', id);
  }
  assert.equal(judgeP3a19Ack('XX', {}).state, 'invalid');
  assert.equal(judgeP3a19Ack('FD065', null).state, 'retired');
});

test('P3A19-5 字段独立性：064/065、094/095、086 revoked直核', () => {
  const r = p3a19FieldIndependence();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(QUERY_CASES.FD094.field, 'result');
  assert.equal(QUERY_CASES.FD095.field, 'result.templates');
});

test('P3A19-6 FD085 conflict全链补全：非法异载荷POST前拒+仓层冲突', async () => {
  const r = await runLockWriteLoop('FD085', 'conflict', { role: 'edit' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.state, 'conflict');
  assert.equal(r.fullChainState, 'invalid');
  assert.equal(r.fullChainZeroExtraCalls, true);
  assert.equal(r.storeConflict, true);
  assert.equal(r.applyCount, 1);
  assert.equal(r.calls.length, 2); // 仅首写 POST+GET，异载荷零新增调用
});

test('P3A19-7 query计数诚实：3调用=2一致+1漂移探针，同一证据单元', async () => {
  for (const id of P3A19_QUERY_IDS) {
    const r = await runQueryRepeatLoop(id, { role: 'edit', scenario: 'ok' });
    if(retiredOwnerItem(id)){assert.equal(r.state,'retired');assert.equal(r.calls,0);continue;}
    assert.equal(r.ok, true, id);
    assert.equal(r.scenario, 'ok', id);
    assert.equal(r.calls, 3, id);
    assert.deepEqual(r.callBreakdown, { consistent: 2, driftProbe: 1 }, id);
    assert.equal(r.evidenceUnits, 1, id);
    assert.notEqual(r.state, 'done', id);
  }
  const bad = await runQueryRepeatLoop('FN086',
    { role: 'edit', scenario: 'conflict' });
  assert.equal(bad.state, 'unsupported-scenario');
  assert.equal(bad.calls, 0);
});

test('P3A19-8 隔离执行11项，撤销8项+零真实POST（fetch/XHR计数桩）', async () => {
  let fetchCalls = 0;
  const origFetch = globalThis.fetch;
  const origXHR = globalThis.XMLHttpRequest;
  globalThis.fetch = () => { fetchCalls++; throw new Error('real fetch'); };
  globalThis.XMLHttpRequest = class { constructor() { fetchCalls++; } };
  try {
    const r = await runP3a19Isolated({ role: 'edit' });
    assert.equal(r.total, 19);
    assert.equal(r.unique, 19);
    assert.equal(r.okCount, 11, JSON.stringify(r.results.filter((x) => !x.ok)));
    assert.equal(r.ok,false);assert.equal(r.retiredCount,8);assert.equal(r.state,'partial-with-retired-items');
    assert.equal(r.independence.ok, true);
    assert.equal(r.transport, 'in-memory-mock-only');
    assert.equal(r.realPost, false);
    assert.equal(r.countsAsReal, false);
    assert.equal(r.contractConfirmed, false);
    assert.equal(r.formallyAcceptedNew, 0);
    assert.equal(r.formalSignoff, '453/1229');
    for (const x of r.results) {
      if(retiredOwnerItem(x.id)){assert.equal(x.ok,false);assert.equal(x.calls,0);assert.equal(x.state,'retired');continue;}
      assert.equal(x.ackShape, 'match', x.id);
      assert.equal(x.contractState, 'pending-backend-contract', x.id);
      if (x.tier === 'queryRead') assert.notEqual(x.state, 'done', x.id);
    }
  } finally {
    globalThis.fetch = origFetch;
    if (origXHR === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXHR;
  }
  assert.equal(fetchCalls, 0);
  // 源码无真实传输调用（注释提及不算，查调用形态）
  const src = readFileSync(new URL(
    '../public/nova/muse-p3a19-write-contract.mjs', import.meta.url), 'utf8');
  assert.ok(!/\bfetch\s*\(|new\s+XMLHttpRequest|https?:\/\//.test(src));
});

test('P3A19-9 role门：无角色/view/串项零结果拒绝', async () => {
  for (const opts of [undefined, {}, { role: 'view' },
      { role: 'edit', id: 'FD064' }]) {
    const r = await runP3a19Isolated(opts);
    assert.equal(r.ok, false, JSON.stringify(opts));
    assert.equal(r.state, 'rejected');
    assert.equal(r.results.length, 0);
    assert.equal(r.realPost, false);
  }
});

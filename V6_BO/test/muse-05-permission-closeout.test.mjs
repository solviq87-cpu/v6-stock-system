// 05闭环：权限组 B2 51 + C4 7 经正式入口组装派发。
// 身份只认宿主会话（role+authenticated），载荷自报不提权；
// route29 edit 会话 partial（后端真实回包未验，最高 partial），
// 无 authenticated 供给全组 missing 列最后一步，不冒充完整。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { P2B_ENTRY_SPECS }
  from '../public/nova/muse-p2b69-contract-wiring.mjs';
import { permissionFor }
  from '../public/nova/muse-wiring-permissions.mjs';

const mount = (role, auth) => createLiveEntryMount({
  getSessionRole: () => role,
  getSessionAuthenticated: () => auth,
  getCtx: () => ({ now: Date.now() }),
});
const runAll = (m, manualText = '{}') => P2B_ENTRY_SPECS.map(s => ({
  spec: s, r: m.dispatchLive(s.id, { manualText }),
}));
const count = rows => rows.reduce((c, { r }) => {
  const st = r.countingVerdict || r.state;
  c[st] = (c[st] || 0) + 1; return c;
}, {});

test('05权限闭环 edit宿主会话 route29 partial 其余29 missing列字段', () => {
  const rows = runAll(mount('edit', true));
  assert.deepEqual(count(rows), { partial: 29, missing: 29 });
  for (const { spec, r } of rows.filter(x => x.spec.kind === 'route'))
    assert.equal(r.countingVerdict, 'partial', spec.id);
  for (const { spec, r } of rows.filter(x => x.spec.kind !== 'route')) {
    assert.equal(r.countingVerdict, 'missing', spec.id);
    assert.ok(r.ownerResult?.entry?.missingFields?.length,
      `${spec.id} 须逐号列缺失业务字段`);
  }
});

test('05权限闭环 view宿主会话 edit-only路由拒绝 M字母3条partial', () => {
  const rows = runAll(mount('view', true));
  assert.deepEqual(count(rows),
    { rejected: 26, partial: 3, missing: 29 });
});

test('05权限闭环 无authenticated供给全组missing不推断认证', () => {
  for (const role of ['view', 'unknown']) {
    const rows = runAll(mount(role, null));
    assert.deepEqual(count(rows), { missing: 58 }, role);
  }
  const r = mount('edit', null).dispatchLive('RT073',
    { manualText: '{}' });
  assert.equal(r.countingVerdict, 'missing');
  assert.ok(r.ownerResult.entry.missingFields
    .includes('session.authenticated'));
});

test('05权限闭环 载荷自报edit/authenticated不提权', () => {
  const m = mount('view', true);
  const r = m.dispatchLive('RT073', { manualText:
    '{"role":"edit","sessionRole":"edit","authenticated":true}' });
  assert.equal(r.countingVerdict, 'rejected');
  assert.ok(r.ownerResult.entry.strippedKeys.includes('role'));
});

test('05权限闭环 预认证7字段齐备仍前端阻断 FN091缺真实回包missing', () => {
  const m = mount('edit', true);
  const pre = m.dispatchLive('FN068',
    { manualText: '{"purpose":"unlock"}' });
  assert.equal(pre.countingVerdict, 'rejected');
  const fn091 = m.dispatchLive('FN091', { manualText: '{}' });
  assert.equal(fn091.countingVerdict, 'missing');
  assert.equal(permissionFor('view', 'GET',
    '/api/research/risk-center').allow, false);
  assert.equal(permissionFor('edit', 'GET',
    '/api/research/risk-center').allow, true);
  assert.equal(permissionFor('unknown', 'GET',
    '/api/research/risk-center').allow, false);
});

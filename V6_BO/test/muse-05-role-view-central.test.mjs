// 05再下一波：apiGet探活/UI05/核心链 role view 中央裁决统一。
// 原缺陷：sessionRole 未知时双页三处传 'view' 冒充查看者——
// apiGet 可读全部非编辑查看路由（非仅探活）、核心链 role='view'
// 使 pipeline rolePermission('read') 放行（unknown 本应默认拒绝
// 阻断 guard），未知身份可产核心链裁决。UI05 行为等价但标注失真。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { rolePermission } from '../public/nova/takeover-06.mjs';
import { runMarketPoolStockFlow }
  from '../public/nova/muse-flow-market-pool-stock.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pages = ['muse-live.html', 'muse-candidate.html'].map(f =>
  [f, readFileSync(join(here, '../public/nova', f), 'utf8')]);

test('双页统一：原查看条件已取消，首读状态核验本人且拒绝旧会话', () => {
  for (const [f, html] of pages) {
    assert.doesNotMatch(html, /sessionRole \?\? 'view'/, f);
    assert.doesNotMatch(html, /roleSnap \?\? 'view'/, f);
    // 首次业务快照前必须由同源服务确认所有者，并拦截身份切换后的旧回包。
    assert.match(html, /if \(route !== '\/api\/state'\) throw new Error\('owner-session-required'\)/, f);
    assert.match(html, /const status = await clientApi\('\/api\/lock\/status'/, f);
    assert.match(html, /if \(requestIdentity !== gen\.identity\) throw new Error\('session-changed'\)/, f);
    assert.match(html, /status\?\.role !== 'edit' \|\| status.local !== false \|\| status.hasPassword !== true/, f);
    assert.match(html, /data\?\.sessionRole !== 'edit' \|\| data.authenticated !== true/, f);
    assert.match(html, /clearAll\('401'\);location.replace\('\/nova\/index.html'\)/, f);
    assert.match(html, /role: roleSnap \?\? 'unknown'/, f); // UI05
    assert.match(html, /role: sessionRole \?\? 'unknown',/, f); // 核心链
    assert.doesNotMatch(html, /createCandidateChain\(\{ role: 'view',/, f);
    assert.match(html, /createCandidateChain\(\{ role: 'edit',[\s\S]*?fetchers: \{ simulated: true,/, f);
  }
});

test('行为依据：原查看角色和未知身份均无动作权限或读取权限', () => {
  for (const role of ['unknown','view']) {
    for (const action of ['read','write','confirm'])
      assert.equal(rolePermission(role, action).allowed, false);
    for (const route of ['/api/search','/api/state','/api/paper'])
      assert.equal(permissionFor(role, 'GET', route).allow, false);
  }
  assert.equal(rolePermission('edit', 'read').allowed, true);
  assert.equal(permissionFor('edit', 'GET', '/api/search').allow, true);
  assert.equal(permissionFor('edit', 'GET', '/api/state').allow, true);
});

test('UI05 缺省 role=unknown 与显式 unknown/view 步骤等价不回退', () => {
  const inp = { code: '600000', day: '2026-12-19', at: Date.now(),
    market: { dashboard: { indices: [{ code: '000001', price: 3000 }],
      date: '2026-12-19' } }, poolPayload: {} };
  const states = r => r.steps.map(s => s.step + ':' + s.state).join(',');
  assert.equal(states(runMarketPoolStockFlow(inp)),
    states(runMarketPoolStockFlow({ ...inp, role: 'unknown' })));
  assert.equal(states(runMarketPoolStockFlow({ ...inp, role: 'view' })),
    states(runMarketPoolStockFlow({ ...inp, role: 'unknown' })));
});

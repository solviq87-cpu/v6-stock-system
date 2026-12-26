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

test('双页统一：未知角色不再冒充 view（仅模拟链显式 view 保留）', () => {
  for (const [f, html] of pages) {
    assert.doesNotMatch(html, /sessionRole \?\? 'view'/, f);
    assert.doesNotMatch(html, /roleSnap \?\? 'view'/, f);
    // apiGet：未知只探 /api/state，其余 unknown-role-probe-only 拒绝
    assert.match(html, /probePath === '\/api\/state'/, f);
    assert.match(html, /unknown-role-probe-only/, f);
    // 双页分叉统一：401 清理带身份代际守卫，旧请求不清新身份
    assert.match(html, /requestIdentity === gen\.identity\) clearAll\('401'\)/, f);
    assert.match(html, /role: roleSnap \?\? 'unknown'/, f); // UI05
    assert.match(html, /role: sessionRole \?\? 'unknown',/, f); // 核心链
    // 模拟链显式 view 为标注模拟数据（simulated:true），不冒充身份
    assert.match(html, /createCandidateChain\(\{ role: 'view',/, f);
  }
});

test('行为依据：view 与 unknown 在核心链/apiGet 不等价，须 fail-closed', () => {
  // pipeline 入口守卫：view 放行 read，unknown 默认拒绝
  assert.equal(rolePermission('view', 'read').allowed, true);
  assert.equal(rolePermission('unknown', 'read').allowed, false);
  // apiGet 旧口径未知可读查看路由；新口径仅 /api/state 探活
  assert.equal(permissionFor('view', 'GET', '/api/search').allow, true);
  assert.equal(permissionFor('unknown', 'GET', '/api/state').allow, false,
    'unknown 直传会连探活都拒致身份无法发现，故探活单列');
  assert.equal(permissionFor('view', 'GET', '/api/state').allow, true);
  assert.equal(permissionFor('view', 'GET', '/api/paper').allow, false,
    '探活口径仍不放编辑路由');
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

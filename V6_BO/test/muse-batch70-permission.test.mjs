// batch70 权限语义回归：原反例复跑（line01 D2/D3/D4、line02 F1/F2/F3、
// line03 C14/C34/C35/FN051/FN052、line04 SYS07/11/25/26/35）。
// 口径：矩阵审计至多 partial；签收新增 0，acceptance 恒 not-formally-accepted。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchBinding, C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import { semanticHandlerFor } from '../public/nova/muse-wiring-semantics.mjs';
import { routeGuard, RT_ROUTES } from '../public/nova/muse-wiring-batch13.mjs';
import { readFileSync } from 'node:fs';

const d = (id, p) => dispatchBinding(id, p);
const handler = id => semanticHandlerFor(C329_BINDINGS.find(b => b.id === id));

test('三份 routeCheck: audit/矩阵核对不产 executed/ok,标注仅矩阵审计', () => {
  for (const id of ['RT017', 'RT018', 'RT091', 'RT092', 'RT016', 'RT072', 'RT094']) {
    const r = d(id, { audit: true });
    assert.equal(r.state, 'partial', id);
    assert.equal(r.ok, false, id);
    assert.match(r.reason, /仅矩阵审计/, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
  }
  assert.equal(d('RT017', { role: 'edit', method: 'GET' }).state, 'partial');
  assert.equal(d('RT016', { role: 'edit', method: 'POST' }).state, 'partial');
});

test('三份 routeCheck: route 串项/method 非字符串拒绝,空格口径 trim 后大写', () => {
  for (const id of ['RT017', 'RT016', 'RT072']) {
    assert.equal(d(id, { role: 'edit', route: '/api/state' }).state, 'rejected', id);
    assert.equal(d(id, { role: 'edit', method: ['GET'] }).state, 'rejected', id);
    assert.equal(d(id, { role: 'edit', method: { toString: () => 'GET' } }).state, 'rejected', id);
  }
  assert.equal(d('RT017', { role: 'edit', method: ' get ' }).state, 'partial');
  assert.equal(d('RT017', { role: 'view', method: 'GET' }).state, 'rejected');
});

test('身份矛盾字段拒绝: sessionRole 与自报 role 不符 / 未认证自报', () => {
  assert.equal(d('RT017', { role: 'edit', sessionRole: 'view' }).state, 'rejected');
  assert.equal(d('RT016', { role: 'edit', authenticated: false }).state, 'rejected');
  assert.equal(d('RT072', { role: 'edit', sessionRole: 'view' }).state, 'rejected');
  assert.equal(d('FN051', { action: 'source', role: 'edit', sessionRole: 'view', path: '/V6_BO/x.mjs' }).state, 'rejected');
  assert.equal(d('FN051', { action: 'source', role: 'edit', method: 'POST', path: '/V6_BO/x.mjs' }).state, 'rejected');
});

test('batch13 routeGuard: 只认 id 查真源,自定义对象/未知路由自报 V 拒绝,M 仅本人可达', () => {
  assert.equal(routeGuard('RT015', 'view', 'GET').allowed, false);
  assert.equal(routeGuard('RT015', 'edit', 'GET').allowed, true); // M
  assert.equal(routeGuard({ id: 'RT076', path: '/api/research/news-evidence', method: 'GET', requiredRole: 'V' }, 'view', 'GET').allowed, false);
  assert.equal(routeGuard({ path: '/api/holdings', requiredRole: 'V' }, 'view', 'GET').allowed, false);
  assert.equal(routeGuard('/api/kline', 'view', 'GET').allowed, false); // 裸 path 不接受
  assert.equal(routeGuard('RT999', 'edit', 'GET').allowed, false);
  for (const alias of ['v', 'e', 'm', 'EDIT', ' edit '])
    assert.equal(routeGuard('RT022', alias, 'GET').allowed, false, alias);
  assert.equal(routeGuard('RT022', 'view', ['GET']).allowed, false);
  assert.equal(routeGuard('RT022', 'view', ' get ').allowed, false);
  assert.equal(routeGuard('RT022', 'edit', ' get ').allowed, true);
  assert.equal(routeGuard('RT095', 'view', 'GET').allowed, false); // 不擅自放开
  assert.equal(routeGuard(RT_ROUTES[0], 'view', 'GET').allowed, false);
  assert.equal(routeGuard(RT_ROUTES[0], 'edit', 'GET').allowed, true); // 与真源逐字段一致的对象按 id 解析
});

test('C14: edit + steps 非空完整顺序才 partial,空 steps/owner 不通过', () => {
  assert.equal(d('C14', { role: 'edit', steps: [] }).state, 'rejected');
  assert.equal(d('C14', { steps: ['verify-current', 'otp', 'change'] }).state, 'rejected');
  assert.equal(d('C14', { role: 'owner', steps: ['verify-current', 'otp', 'change'] }).state, 'rejected');
  assert.equal(d('C14', { role: 'view', steps: ['verify-current', 'otp', 'change'] }).state, 'rejected');
  const r = d('C14', { role: 'edit', steps: ['verify-current', 'otp', 'change'] });
  assert.equal(r.state, 'partial'); assert.equal(r.ok, false);
});

test('C35: edit + requests 非空且每项含 command 字符串才 partial', () => {
  assert.equal(d('C35', { role: 'view', requests: [{ command: 'x' }] }).state, 'rejected');
  assert.equal(d('C35', { requests: [{ command: 'x' }] }).state, 'rejected');
  assert.equal(d('C35', { role: 'edit', requests: [] }).state, 'rejected');
  assert.equal(d('C35', { role: 'edit', requests: [{}] }).state, 'rejected');
  assert.equal(d('C35', { role: 'edit', requests: [{ command: 1 }] }).state, 'rejected');
  assert.equal(d('C35', { role: 'edit', requests: [{ command: 'deploy' }] }).state, 'partial');
});

test('C34/FN051/FN052: edit + 解码后白名单前缀,GET 也查 edit', () => {
  for (const bad of ['/etc/passwd', '/%2e%2e/secret', '/V6_BO/%2e%2e/secret',
    '/V6_BO/../secret', '\\V6_BO\\x', '/V6_BO//x', '/V6_BO/%252e%252e/secret', 'V6_BO/x'])
    assert.equal(d('C34', { role: 'edit', path: bad }).state, 'rejected', bad);
  assert.equal(d('C34', { role: 'view', path: '/V6_BO/x.mjs' }).state, 'rejected');
  assert.equal(d('C34', { role: 'edit', path: '/V6_BO/public/nova/x.mjs' }).state, 'partial');
  assert.equal(d('FN051', { action: 'source', role: 'view', path: '/V6_BO/x.mjs' }).state, 'rejected');
  assert.equal(d('FN051', { action: 'source', path: '/V6_BO/x.mjs' }).state, 'rejected');
  assert.equal(d('FN051', { action: 'source', role: 'edit', path: '/etc/passwd' }).state, 'rejected');
  assert.equal(d('FN051', { action: 'source', role: 'edit', path: '/docs/a.md' }).state, 'partial');
  assert.equal(d('FN052', { action: 'sourceAll', role: 'view', confirm: true }).state, 'rejected');
  assert.equal(d('FN052', { action: 'sourceAll', role: 'owner', confirm: true }).state, 'rejected');
  assert.equal(d('FN052', { action: 'sourceAll', role: 'edit', confirm: true }).state, 'partial');
  assert.equal(d('FN052', { action: 'sourceAll', role: 'edit', confirm: true, path: '/etc/passwd' }).state, 'rejected');
});

test('SYS07/35 身份门改值域,SYS11/25/26 实质检查(handler 层)', () => {
  // 注: dispatchBinding 的信封 gate(runtime/envelope,不在本批可改范围)
  // 仍误拒 SYS07/35/26 合法证据,已汇报中央;此处验 handler 层口径。
  assert.equal(handler('SYS07')({ recordId: 'rec-1', version: 2, firstKnownAt: 1 }).state, 'executed');
  assert.equal(handler('SYS07')({ recordId: 123, version: 2, firstKnownAt: 1 }).state, 'rejected');
  assert.equal(handler('SYS35')({ bindingId: 'bind-1', templateReadback: true }).state, 'executed');
  assert.equal(handler('SYS35')({ bindingId: '  ', templateReadback: true }).state, 'rejected');
  assert.notEqual(d('SYS11', { backgroundRunning: false, lastScanAt: 1 }).state, 'executed');
  assert.equal(d('SYS11', { backgroundRunning: false, lastScanAt: 1 }).state, 'rejected');
  for (const [editSession, viewSession] of [['s1', 's1'], ['expired', 'expired'], ['s1', 's2']]) {
    assert.equal(d('SYS25', { editSession, viewSession }).state, 'missing');
    assert.equal(d('SYS25', { editSession, viewSession, sessionIsolationVerified: true }).state, 'rejected');
  }
  assert.equal(d('SYS25', { editSession: 'expired', sessionIsolationVerified: true }).state, 'rejected');
  assert.equal(d('SYS25', { editSession: 's1', sessionIsolationVerified: false }).state, 'rejected');
  assert.equal(d('SYS25', { editSession: 's1', sessionIsolationVerified: true }).state, 'executed');
  const denied = handler('SYS26')({ deviceA: 'a', deviceB: 'b', decision: 'denied' });
  assert.equal(denied.state, 'executed'); // denied 为合法证据,不误杀
  assert.equal(handler('SYS26')({ deviceA: 'a', deviceB: 'a', decision: 'denied' }).state, 'rejected');
  assert.equal(handler('SYS26')({ deviceA: 'a', deviceB: 'b', decision: 'pending' }).state, 'rejected');
});

test('候选页 btn423: role 以会话为准忽略载荷 role(源码核对)', () => {
  const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  // 唯一真源定版：role 覆盖收口在 muse-live-entry，候选页只传会话 provider
  assert.match(html, /getSessionRole: \(\) => sessionRole \?\? 'unknown'/);
  const live = readFileSync(new URL('../public/nova/muse-live-entry.mjs', import.meta.url), 'utf8');
  assert.match(live, /payload = \{ \.\.\.payload, role \}/);
});

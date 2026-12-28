// P2-B 权限契约复核永久回归：原反例此前假通过，守卫后如实拒绝/降级。
import test from 'node:test';
import assert from 'node:assert/strict';
const g = await import('../public/nova/muse-p2b-permission-guard.mjs');
const { dispatch423 } = await import('../public/nova/muse-semantics-423.mjs');
const rt = await import('../public/nova/muse-wiring-runtime.mjs');

test('分类 134 条互斥全覆盖：简单65/中等61/复杂8', () => {
  assert.deepEqual(g.P2B_COUNTS, { simple: 65, medium: 61, complex: 8, total: 134 });
  assert.equal(Object.keys(g.P2B_CLASSIFICATION).length, 134);
  assert.equal(g.P2B_CLASSIFICATION.RT095, 'complex');
  assert.equal(g.P2B_GUARD_IDS.length, 65);
});

test('423 路由权限：错 method/数组/authenticated=false/会话不一致/自报 executed 拒绝', () => {
  const route = '/api/reference-strategy-stats';
  // 保留原编号：RT052 的观看条件已取消，错误方法也不再可达。
  assert.equal(dispatch423('RT052', { role: 'edit', route, method: 'DELETE' }).state, 'rejected');
  for (const p of [
    { role: 'edit', route, method: 'DELETE' },
    { role: 'edit', route, method: ['GET'] },
    { role: 'edit', route, method: 123 },
    { role: 'edit', route, method: 'GET', authenticated: false },
    { role: 'edit', sessionRole: 'view', route, method: 'GET' },
    { role: 'edit', route, method: 'GET', executed: true },
    { role: 'edit', route: '/api/state', method: 'GET' },
    { role: 'unknown', route, method: 'GET' },
  ]) assert.equal(g.p2bGuard('RT052', p).state, 'rejected', JSON.stringify(p));
  assert.equal(g.p2bGuard('RT052', { role: 'view', route, method: 'GET' }).state, 'rejected');
  assert.equal(g.p2bGuard('RT052', { role: 'edit', route, method: 'GET' }).state, 'partial');
  // E 类 view 拒绝、edit partial
  assert.equal(g.p2bGuard('RT076', { role: 'view', route: '/api/research/news-evidence', method: 'GET' }).state, 'rejected');
  assert.equal(g.p2bGuard('RT076', { role: 'edit', route: '/api/research/news-evidence', method: 'GET' }).state, 'partial');
  // RT095 不在守卫表，不擅自放开
  assert.equal(g.p2bGuard('RT095', { role: 'edit', route: '/api/shortline', method: 'GET' }).state, 'rejected');
});

test('mod0912 路由类 14 条：错路由/数组 method 拒绝，对载荷如实 partial 未入白名单', () => {
  for (const id of 'RT025 RT075 RT083 RT089'.split(' ')) {
    assert.equal(rt.dispatchBinding(id, { role: 'edit', route: '/api/state', method: 'GET', audit: true }).state, 'partial', id + ' 原反例');
    assert.equal(g.p2bGuard(id, { role: 'edit', route: '/api/state', method: 'GET' }).state, 'rejected', id);
    assert.equal(g.p2bGuard(id, { role: 'edit', route: '/api/state', method: ['GET'] }).state, 'rejected', id);
  }
  for (const id of 'RT051 RT058 RT061 RT062 RT064 RT068 RT069 RT070 RT074 RT080'.split(' '))
    assert.equal(g.p2bGuard(id, { role: 'edit', route: '/api/state', method: 'POST' }).state, 'rejected', id);
  const ok = g.p2bGuard('RT025', { role: 'edit', route: '/api/learn-status', method: 'GET' });
  assert.equal(ok.state, 'partial'); assert.equal(ok.ok, false);
  assert.equal(g.p2bGuard('RT025', { role: 'view', route: '/api/learn-status', method: 'GET' }).state, 'rejected');
});

test('C13：仅 role/垃圾 action 不再 executed，证据齐全最高 partial', () => {
  assert.equal(rt.dispatchBinding('C13', { role: 'view' }).state, 'rejected');
  assert.equal(g.p2bGuard('C13', { role: 'view' }).state, 'rejected');
  assert.equal(g.p2bGuard('C13', { role: 'edit', action: 'delete-everything' }).state, 'rejected');
  assert.equal(g.p2bGuard('C13', { role: 'edit', action: 'logout' }).state, 'rejected');
  const ok = g.p2bGuard('C13', { role: 'edit', action: 'logout', clearedProtectedState: true, staleResponseRestored: false });
  assert.equal(ok.state, 'partial'); assert.equal(ok.ok, false);
});

test('SYS 值域：垃圾值拒绝，合法值最高 partial', () => {
  const bad = {
    SYS07: { recordId: 'x', version: 'garbage', firstKnownAt: 'garbage' },
    SYS10: { checkpointId: 'a', resumedFrom: 'a', stateHash: 'x' },
    SYS12: { backlog: 'x', scanLatencyMs: 'y', starved: 'maybe' },
    SYS16: { schemaVersion: 'x', slowQueries: 'y' },
    SYS17: { archiveCount: 99, capacityLimit: 10, deduped: true },
    SYS19: { restoredAccount: 'x', restoredDevices: 'y' },
    SYS20: { restoredRecords: 'x', restoredStrategies: 'y' },
    SYS22: { writeConsistent: 'maybe', recoveredAt: 'garbage' },
    SYS28: { realAccountIsolated: 'yes', paperIsolated: 1, notifyIsolated: {} },
    SYS30: { cpuPct: 9999, memMb: -1, diskMb: 0, uptimeMs: -5 },
    SYS34: { version: 'x', rollbackAvailable: 'maybe' },
    SYS35: { bindingId: 'b1', templateReadback: 'yes' },
    SYS36: { archiveBusy: false, homeBudgetMs: -100 },
    SYS44: { oldPackageMb: -5, pathsChecked: -1, secretsSeparated: true },
  };
  for (const [id, p] of Object.entries(bad))
    assert.equal(g.p2bGuard(id, p).state, 'rejected', id);
  const good = {
    SYS07: { recordId: 'rec-1', version: 2, firstKnownAt: '2026-12-19T09:30:00+08:00' },
    SYS30: { cpuPct: 40, memMb: 512, diskMb: 1024, uptimeMs: 60000 },
    SYS36: { archiveBusy: false, homeBudgetMs: 800 },
  };
  for (const [id, p] of Object.entries(good)) {
    const r = g.p2bGuard(id, p);
    assert.equal(r.state, 'partial', id); assert.equal(r.ok, false, id);
  }
});

test('FD 敏感字段：view 拒绝、edit partial、原值不回显', () => {
  for (const [id, f] of [['FD057', 'token'], ['FD066', 'ticket'], ['FD071', 'otpToken'], ['FD072', 'resetToken']]) {
    const p = { role: 'view' }; p[f] = 'SECRET-CANARY-123';
    assert.equal(g.p2bGuard(id, p).state, 'rejected', id);
    p.role = 'edit';
    const r = g.p2bGuard(id, p);
    assert.equal(r.state, 'partial', id);
    assert.ok(!JSON.stringify(r).includes('SECRET-CANARY-123'), id);
  }
  assert.equal(g.p2bGuard('FD087', { role: 'view', code: '123456' }).state, 'rejected');
  assert.equal(g.p2bGuard('FD087', { role: 'edit', code: '123456' }).state, 'partial');
  assert.equal(g.p2bGuard('FD087', { role: 'edit', code: 'abc' }).state, 'rejected');
});

test('所有者权限映射逐条拒绝旧身份，原共享编号保留但不得重新组装',async()=>{
  const {buildP2bEntryPayload}=await import('../public/nova/muse-p2b69-contract-wiring.mjs');
  const {permissionFor,READ_ONLY_ROUTES,WRITE_ROUTES}=rt;
  for(const [method,paths] of [['GET',READ_ONLY_ROUTES],['POST',WRITE_ROUTES]])for(const route of paths){
    assert.equal(permissionFor('edit',method,route).allow,true,route);
    for(const role of ['view','guest','unknown','auto',null])assert.equal(permissionFor(role,method,route).allow,false,route);
  }
  for(const id of ['FN056','FN060','SYS25','RT032','RT033']){
    const spec=g.P2B51_TRUTH_SPEC_BY_ID[id];
    assert.equal(spec.kind,'retired');assert.deepEqual(spec.pairs,[]);assert.deepEqual(spec.maxRoles,[]);
    assert.equal(buildP2bEntryPayload(id,{session:{role:'edit',authenticated:true}}).state,'rejected');
    assert.equal(g.p2bContract(id,{role:'edit',authenticated:true}).state,'rejected');
  }
  for(const route of ['/api/lock/pending-approve','/api/lock/pending-list','/api/lock/pending-status','/api/test-push'])
    for(const method of ['GET','POST'])assert.equal(permissionFor('edit',method,route).allow,false);
  const owner={role:'edit',action:'authCode',targetRole:'edit',confirm:true};
  assert.equal(g.p2bContract('FN058',owner).state,'partial');
  for(const patch of [{targetRole:'view'},{confirm:false}])
    assert.equal(g.p2bContract('FN058',{...owner,...patch}).state,'rejected');
  const probe={role:'edit',channelKind:'public',channelId:'original-only',confirm:true,idempotencyKey:'not-for-send'};
  assert.equal(g.p2bContract('RT103',probe).state,'rejected');
});

import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
// P3-A69 本地后端写执行专项（任务G）：69=19+pool35+sensitive15
// 在同一隔离账号本地后端真执行+回读+权限校验，零真实 POST。
// 原反例：同步只分类/异步只展示 mock、无持久状态、view/冒充
// edit/跨账号串读、敏感明文回显、同键异载荷绕过。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createP3a69LocalBackend, P3A69_LOCAL_WIRING }
  from '../public/nova/muse-p3a69-local-backend.mjs';
import { dispatchP3a69LocalBackend, P3A69_LOCAL_WIRING as HUB_WIRING }
  from '../public/nova/muse-integration-hub.mjs';

const OWNER = { accountId: 'isolated-owner', role: 'edit' };
const VIEWER = { accountId: 'isolated-viewer', role: 'view' };

test('G1 原69条中61条本地执行和回读，8条取消,分档状态如实,零真实', () => {
  const b = createP3a69LocalBackend();
  const s = b.summary(OWNER);
  assert.equal(s.total, 69);
  assert.equal(s.okCount, 61);
  assert.equal(s.applyCount, 61);
  assert.deepEqual(s.byTier, { lockDryRun: 4, queryRead: 15,
    poolResponse: 35, sensitive15: 15 });
  assert.deepEqual(s.byState, { retired:8,done:2,'isolated-query-ok':9,
    'response-ok': 35, 'isolated-ok': 15 });
  assert.equal(s.realPost, false);
  assert.equal(s.countsAsReal, false);
  assert.equal(s.signoffDelta, 0);
  assert.equal(P3A69_LOCAL_WIRING.convertibleToComplete,
    'isolated-layer-only');
  for (const r of s.results) {
    if(retiredOwnerItem(r.id)){
      assert.equal(r.ok,false,r.id);assert.equal(r.state,'retired',r.id);
      assert.equal(r.applyCount,0);assert.equal(b.readback(r.id,OWNER).state,'retired');continue;
    }
    assert.equal(r.ok, true, r.id);
    assert.equal(r.execution, 'local-backend', r.id);
    assert.equal(r.writeState, 'local-isolated-executed', r.id);
    assert.equal(r.permission.checked, true, r.id);
    assert.equal(r.verification.ok, true, r.id);
    assert.notEqual(r.fieldValue, undefined, r.id);
    // 执行后独立回读现取本地状态仍成立
    const back = b.readback(r.id, OWNER);
    assert.equal(back.ok, true, `${r.id} readback`);
    assert.equal(back.state, 'readback-ok', r.id);
  }
  assert.deepEqual(b.accountIds,['isolated-owner']);
  assert.throws(()=>createP3a69LocalBackend({accounts:[VIEWER]}),/注册非法/);
});

test('G2 幂等重放零重复apply,同键异载荷conflict,缺省重提重放', () => {
  const b = createP3a69LocalBackend();
  const s1 = b.summary(OWNER);
  const s2 = b.summary(OWNER);
  assert.equal(s2.okCount, 61);
  assert.equal(s2.applyCount, 0);
  assert.ok(s2.results.every(r=>retiredOwnerItem(r.id)?!r.replayed:r.replayed));
  assert.equal(b.stats()['isolated-owner'].applyTotal, 61);
  const conflict = b.execute('FD187', { tradeDay: '20261218' }, OWNER);
  assert.equal(conflict.state, 'conflict');
  assert.equal(conflict.applyCount, 0);
  const badKey = b.execute('FD188', undefined, OWNER,
    { idempotencyKey: 'bad key!' });
  assert.equal(badKey.state, 'invalid');
  assert.equal(s1.applyCount, 61);
});

test('G3 权限校验:view/未注册/冒充edit/正文自报身份全拒零落库', () => {
  const b = createP3a69LocalBackend();
  for (const ctx of [VIEWER,
      { accountId: 'isolated-viewer', role: 'edit' },
      { accountId: 'nobody', role: 'edit' },
      { accountId: 'isolated-owner' }, null, 'edit']) {
    const r = b.execute('FD085', undefined, ctx);
    assert.equal(r.ok, false, JSON.stringify(ctx));
    assert.equal(r.state, 'forbidden', JSON.stringify(ctx));
    assert.equal(r.applyCount, 0);
  }
  assert.equal(b.stats()['isolated-owner'].applyTotal, 0);
  // 正文自报账号/串项 id 拒绝；FD086 设备 id 为业务字段放行
  assert.equal(b.execute('FD085',
    { action:'prune', accountId: 'isolated-owner' },
    OWNER).state, 'rejected');
  assert.equal(b.execute('FD085',
    { action:'prune', id:'FD999' }, OWNER).state,
    'rejected');
  assert.equal(b.execute('FD086', { id: 'd1' }, OWNER).ok, true);
  // 访问器 ctx 拒绝不触发 getter
  let touched = false;
  const evil = {};
  Object.defineProperty(evil, 'accountId',
    { get() { touched = true; return 'isolated-owner'; } });
  evil.role = 'edit';
  assert.equal(b.execute('FD086', undefined, evil).state,
    'forbidden');
  assert.equal(touched, false);
});

test('G4 跨账号隔离:同键各自apply,串读forbidden,sensitive回读须edit', () => {
  const b = createP3a69LocalBackend({ accounts: [
    { accountId: 'a1', role: 'edit' },
    { accountId: 'a2', role: 'edit' },
  ] });
  const c1 = { accountId: 'a1', role: 'edit' };
  const c2 = { accountId: 'a2', role: 'edit' };
  assert.equal(b.execute('FD187', undefined, c1).ok, true);
  assert.equal(b.execute('FD187', undefined, c2).ok, true);
  assert.equal(b.readback('FD187', c2,
    { ownerAccountId: 'a1' }).state, 'forbidden');
  assert.equal(b.readback('FD187', c1).ok, true);
  // a2 未执行 FD054：回读缺失不冒充；a1 执行后 a3(view) 不可读敏感
  assert.equal(b.execute('FD054', undefined, c1).ok, true);
  assert.equal(b.readback('FD054', c2).state, 'readback-missing');
  assert.equal(b.readback('FD054',
    { accountId: 'a3', role: 'view' }).state, 'forbidden');
  // 未知编号/外部8 不在本后端
  assert.equal(b.execute('FD074', undefined, c1).state, 'not-p3a69');
  assert.equal(b.execute('FD999', undefined, c1).state, 'not-p3a69');
});

test('G5 敏感值不回显:改锁明文/授权码secret不进结果', () => {
  const b = createP3a69LocalBackend();
  const lock = b.execute('FD054',
    { currentLock: 'isolated-initial-lock',
      newLock: 'my-secret-lock-9', purpose: 'rotate' }, OWNER);
  assert.equal(lock.ok, true);
  assert.equal(JSON.stringify(lock).includes('my-secret-lock-9'),
    false);
  assert.equal(JSON.stringify(lock)
    .includes('isolated-initial-lock'), false);
  const code = b.execute('FD088', undefined, OWNER);
  assert.equal(code.ok, true);
  assert.equal('_isolatedSecret' in code.ack, false);
  assert.equal(code.readback.redeemed, true);
  // 配置 stale revision 冲突不落库
  const cfg = b.execute('FD264', { revision: 99, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 30 },
    cfgRange: { maxPosPct: { min: 0, max: 100 } } }, OWNER,
    { idempotencyKey: 'g5-cfg-stale' });
  assert.equal(cfg.state, 'conflict');
  assert.equal(cfg.applyCount, 0);
});

test('G6 hub入口:宿主注入后端+ctx才执行,只出白名单标量', () => {
  const b = createP3a69LocalBackend();
  assert.equal(HUB_WIRING.total, 69);
  const noHost = dispatchP3a69LocalBackend('FD187', {});
  assert.equal(noHost.state, 'rejected');
  assert.equal(noHost.applyCount, 0);
  const r = dispatchP3a69LocalBackend('FD187',
    { backend: b, ctx: OWNER });
  assert.equal(r.ok, true);
  assert.equal(r.state, 'response-ok');
  assert.equal(r.route, 'p3a69-local-backend');
  assert.equal('ack' in r, false);
  assert.equal('readback' in r, false);
  const view = dispatchP3a69LocalBackend('FD188',
    { backend: b, ctx: VIEWER });
  assert.equal(view.state, 'forbidden');
  assert.equal(dispatchP3a69LocalBackend('FD074',
    { backend: b, ctx: OWNER }).state, 'undecided');
  // 候选页入口已接本地后端行（role 只认 sessionRole）
  const cand = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.match(cand, /createP3a69LocalBackend\(\)/);
  assert.match(cand, /dispatchP3a69LocalBackend\(id/);
  assert.match(cand, /outP3a69Local/);
  assert.match(cand, /accountId: 'isolated-owner', role: sessionRole/);
  // 本地后端模块零真实 POST 通道
  const src = readFileSync(new URL(
    '../public/nova/muse-p3a69-local-backend.mjs',
    import.meta.url), 'utf8');
  const code = src.split('\n')
    .filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/
    .test(code), false);
});

// ---- wave07 B5 19 逐条：本地写+回读+账号隔离（隔离不计真实）----
const B5 = ['FD064', 'FD065', 'FD085', 'FD086', 'FN055', 'FD059',
  'FD060', 'FD061', 'FD062', 'FD063', 'FN086', 'FN087', 'FD093',
  'FD094', 'FD095', 'FN093', 'FN108', 'FN101', 'FN105'];

test('W07-1 B5 原19条中现行11条逐条本地执行+独立回读,跨账号/未执行/view全拒', () => {
  const b = createP3a69LocalBackend({ accounts: [
    { accountId: 'w7-a', role: 'edit' },
    { accountId: 'w7-b', role: 'edit' },
  ] });
  const A = { accountId: 'w7-a', role: 'edit' };
  const B = { accountId: 'w7-b', role: 'edit' };
  const V = { accountId: 'w7-v', role: 'view' };
  for (const id of B5) {
    const r = b.execute(id, undefined, A);
    if(retiredOwnerItem(id)){
      assert.equal(r.state,'retired');assert.equal(r.applyCount,0);
      assert.equal(b.readback(id,A).state,'retired');continue;
    }
    assert.equal(r.ok, true, id);
    assert.equal(r.applyCount, 1, id);
    assert.equal(r.proof, 'isolated', id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.realPost, false, id);
    assert.equal(r.signoffDelta, 0, id);
    assert.equal(r.permission.accountId, 'w7-a', id);
    const back = b.readback(id, A);
    assert.equal(back.ok, true, `${id} readback`);
    assert.equal(back.state, 'readback-ok', id);
    // 账号隔离：B 未执行不得读到 A 的记录，指定 owner 串读拒
    assert.equal(b.readback(id, B).state, 'readback-missing', id);
    assert.equal(b.readback(id, B,
      { ownerAccountId: 'w7-a' }).state, 'forbidden', id);
    assert.equal(b.execute(id, undefined, V).state, 'forbidden', id);
  }
  assert.equal(b.stats()['w7-a'].applyTotal, 11);
  assert.equal(b.stats()['w7-b'].applyTotal, 0);
  assert.equal(Object.hasOwn(b.stats(),'w7-v'),false);
  // B 独立执行同 11 条各自落状态（同缺省键不串账），互不影响
  for (const id of B5)
    assert.equal(b.execute(id, undefined, B).ok,!retiredOwnerItem(id), `B ${id}`);
  assert.equal(b.stats()['w7-b'].applyTotal, 11);
  assert.equal(b.readback('FD086', A).ok, true);
  assert.equal(b.readback('FD086', B).ok, true);
});

test('W07-2 query正文严格校验:原反例不崩溃不造值零落库可重试', () => {
  const b = createP3a69LocalBackend();
  const cases = [
    ['FN093', { factorIds: 'f1', day: '2026-12-19' }, 'invalid'],
    ['FN093', { factorIds: [123], day: 123 }, 'invalid'],
    ['FN093', { factorIds: [], day: '2026-12-19' }, 'invalid'],
    ['FN093', { factorIds: ['f1', 'f1'], day: '2026-13-99' },
      'invalid'],
    ['FN093', {}, 'invalid'],
    ['FN086', {}, 'invalid'],
    ['FN086', { code: '' }, 'invalid'],
    ['FN086', { code: ' 600000 ' }, 'invalid'],
    ['FN086', { code: '999999' }, 'not-found'],
    ['FN087', { code: '999999' }, 'not-found'],
    ['FN101', {}, 'invalid'],
    ['FN101', { modelId: '' }, 'invalid'],
    ['FN101', { modelId: 'nope' }, 'not-found'],
    ['FD059', { evil: 1 }, 'retired'],
  ];
  cases.forEach(([id, body, state], i) => {
    const r = b.execute(id, body, OWNER,
      { idempotencyKey: `w07-bad-${i}-key` });
    assert.equal(r.ok, false, `${id} ${JSON.stringify(body)}`);
    assert.equal(r.state, state, `${id} ${JSON.stringify(body)}`);
    assert.equal(r.applyCount, 0, id);
  });
  assert.equal(b.stats()['isolated-owner'].applyTotal, 0);
  assert.equal(b.stats()['isolated-owner'].ledgerSize, 0);
  // 失败不占幂等键：同键改合法正文可重试成功
  const retry = b.execute('FN086', { code: '600000' }, OWNER,
    { idempotencyKey: 'w07-bad-8-key' });
  assert.equal(retry.ok, true);
  assert.equal(retry.fieldValue, '银行');
});

test('withdrawn approval bodies, decisions and pending queries are inert and cannot create an idempotency entry',()=>{
  const b=createP3a69LocalBackend();
  for(const id of B5.filter(retiredOwnerItem)){
    for(const body of [undefined,{}, {req:'r1',allow:true},{req:'r1',allow:false}]){
      const response=b.execute(id,body,OWNER,{idempotencyKey:'no-approval-write'});
      assert.equal(response.state,'retired');assert.equal(response.ok,false);
      assert.equal(response.applyCount,0);assert.equal(response.ack,undefined);
      assert.equal(b.readback(id,OWNER).state,'retired');
    }
  }
  assert.equal(b.stats()['isolated-owner'].ledgerSize,0);
  assert.equal(b.stats()['isolated-owner'].applyTotal,0);
  assert.equal(b.execute('FD086',{id:'d1'},OWNER,{idempotencyKey:'no-approval-write'}).ok,true);
});

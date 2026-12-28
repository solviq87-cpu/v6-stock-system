// P2-B51 后端权限真值/白名单定版/step-up 账本隔离回归：
// 51 真值上限不扩权、阻断 18（含 RT095）不入表不放行、未定版
// 恒拒绝、身份只认服务端会话、step-up 单次消费/串绑不烧票/
// 重放过期拒绝、账本篡改与容量 fail-closed。
import test from 'node:test';
import assert from 'node:assert/strict';
const perm = await import('../server/muse-server-permission.mjs');
const guard = await import('../public/nova/muse-p2b-permission-guard.mjs');
const { createServerAuth } = await import('../server/muse-server-auth.mjs');

const SECRET = 'test-secret-0123456789-abcdefghij-KLMNOP';
function makeAuth(now) {
  return createServerAuth({ ownerSubject: 'u1', secret: SECRET, ...(now ? { now } : {}) });
}
function headersFor(auth, role, sub = 'u1') {
  if (role === 'view') {
    assert.throws(() => auth.createSession({ sub, role }), /role/);
    return { authorization: 'Bearer retired-view' };
  }
  const { token } = auth.createSession({ sub, role });
  return { authorization: `Bearer ${token}` };
}
// 定版表：模板全拒绝骨架上逐条填 roles（测试定版，非生产表）。
function finalizedEntries(fill) {
  return perm.whitelistTemplate().map(e => fill({ ...e }) ?? e);
}
const allowAllWithinTruth = e => {
  const spec = guard.P2B51_TRUTH_SPEC_BY_ID[e.id];
  const pair = spec.pairs.find(p => p.route === e.route &&
    p.method === e.method);
  e.roles = [...(pair ? pair.maxRoles : spec.maxRoles)];
  return e;
};
function makeGate({ entries, auth = makeAuth(), ...rest } = {}) {
  const whitelist = entries === null ? undefined
    : { entries: entries ?? finalizedEntries(allowAllWithinTruth),
        version: 'test-v1' };
  return { auth, gate: perm.createBackendPermission(
    { auth, whitelist, ...rest }) };
}

test('真值契约：51=路由27+专用2+动作9+自定义3+证据5+退役5，63 条目，step-up 10', () => {
  const specs = guard.P2B51_TRUTH_SPECS;
  assert.equal(specs.length, 51);
  const kinds = {};
  for (const s of specs) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
  assert.deepEqual(kinds,
    { route: 27, 'special-route': 2, action: 9, custom: 3, evidence: 5, retired: 5 });
  assert.equal(perm.P2B51_EXPECTED_ENTRY_COUNT, 63);
  assert.deepEqual(specs.filter(s => s.kind === 'retired').map(s => s.id).sort(),
    ['FN056','FN060','RT032','RT033','SYS25']);
  assert.deepEqual(specs.filter(s => s.stepUpRequired).map(s => s.id).sort(),
    ['C14', 'FN051', 'FN052', 'FN054', 'FN057', 'FN058',
     'FN059', 'FN061', 'FN062', 'FN064'].sort());
  for (const id of guard.P2B_BLOCKED_IDS)
    assert.ok(!Object.hasOwn(guard.P2B51_TRUTH_SPEC_BY_ID, id), id);
  // M 期望三条 GET，与其他 pair 同为 edit
  const mPairs = specs.flatMap(s => s.pairs.filter(p => p.letter === 'M'));
  assert.equal(mPairs.length, 3);
  for (const s of specs) for (const p of s.pairs)
    assert.deepEqual(p.maxRoles, ['edit']);
});

test('定版表校验：模板全拒绝完整有效，指纹与顺序无关，篡改原表不影响真值', () => {
  const tpl = perm.whitelistTemplate();
  assert.equal(tpl.length, 63);
  assert.ok(tpl.every(e => e.roles.length === 0));
  const v = perm.validateWhitelistEntries(tpl);
  assert.equal(v.valid, true); assert.equal(v.complete, true);
  const reversed = [...tpl].reverse();
  assert.equal(perm.validateWhitelistEntries(reversed).fingerprint,
    v.fingerprint);
  const truth = perm.createWhitelistTruth(
    { entries: tpl, version: 'v-deny-all' });
  assert.equal(truth.finalized, true);
  tpl[0].roles.push('edit'); // 构造后篡改原表
  assert.deepEqual(
    truth.lookup(tpl[0].id, tpl[0].route, tpl[0].method).roles, []);
  // 全拒绝表：edit 亦拒绝（定版拒绝≠未定版）
  const { auth, gate } = makeGate({ entries: perm.whitelistTemplate() });
  const r = gate.authorize({ headers: headersFor(auth, 'edit'),
    id: 'RT003', route: '/api/auction-resonance', method: 'GET' });
  assert.equal(r.allow, false); assert.equal(r.reason, 'forbidden');
  assert.equal(r.whitelist.finalized, true);
});

test('定版表扩权/串项整表无效：RT095/阻断/未知/E给view/step-up降级/重复/访问器', () => {
  const base = () => finalizedEntries(allowAllWithinTruth);
  const cases = [
    ['rt095-pending-ruling', es => es.push(
      { id: 'RT095', route: '/api/shortline', method: 'GET', roles: ['view'] })],
    ['blocked-id', es => es.push(
      { id: 'RT094', route: '/api/settings/feishu', method: 'GET', roles: ['edit'] })],
    ['blocked-id', es => es.push(
      { id: 'FN068', route: '/api/lock/unlock', method: 'POST', roles: ['edit'] })],
    ['unknown-id', es => es.push(
      { id: 'RT999', route: '/api/x', method: 'GET', roles: ['edit'] })],
    ['roles-invalid', es => {
      es.find(e => e.id === 'RT017' && e.method === 'GET').roles = ['view', 'edit'];
    }],
    ['roles-widen-beyond-truth', es => {
      es.find(e => e.id === 'RT003' && e.method === 'GET').roles = ['admin'];
    }],
    ['stepup-downgrade', es => {
      es.find(e => e.id === 'FN057').stepUp = false;
    }],
    ['duplicate-entry', es => es.push({ ...es[0] })],
    ['route-method-mismatch', es => {
      es.find(e => e.id === 'RT003' && e.method === 'GET').method = 'get';
    }],
    ['route-method-mismatch', es => {
      es.find(e => e.id === 'C14').route = '/api/lock/change';
    }],
    ['unknown-entry-key', es => { es[0].allowAll = true; }],
    ['roles-invalid', es => { es[0].roles = ['edit', 'edit']; }],
  ];
  for (const [code, mutate] of cases) {
    const es = base(); mutate(es);
    const v = perm.validateWhitelistEntries(es);
    assert.equal(v.valid, false, code);
    assert.ok(v.errors.some(e => e.code === code),
      code + ' got ' + JSON.stringify(v.errors));
    assert.equal(v.fingerprint, null, code);
    assert.throws(() => perm.createWhitelistTruth(
      { entries: es, version: 'v1' }), /无效/, code);
  }
  // roles 数组 getter 翻转：校验时 edit、落表时 view 不得绕过
  const flip = base();
  const flipEntry = flip.find(e => e.id === 'RT017' && e.method === 'GET');
  let reads = 0;
  const flipRoles = ['edit'];
  Object.defineProperty(flipRoles, '0',
    { enumerable: true, get: () => (++reads === 1 ? 'edit' : 'view') });
  flipEntry.roles = flipRoles;
  const flipV = perm.validateWhitelistEntries(flip);
  if (flipV.valid) {
    // 落表角色以单次快照为准，view 不得被换入；二次构造校验
    // 读到 view 整表拒绝同样是 fail-closed。
    assert.ok(!flipV.entriesByKey.get('RT017|/api/holdings|GET')
      .roles.includes('view'));
    assert.throws(() => perm.createWhitelistTruth(
      { entries: flip, version: 'v-flip' }), /无效/);
  }
  const accessor = base();
  Object.defineProperty(accessor[0], 'roles',
    { enumerable: true, get: () => ['edit'] });
  assert.equal(perm.validateWhitelistEntries(accessor).valid, false);
  assert.throws(() => perm.createWhitelistTruth(
    { entries: base(), version: 'bad version' }), /version/);
});

test('不完整表默认拒绝构造；显式部分表未覆盖拒绝且 finalized=false', () => {
  const partial = finalizedEntries(allowAllWithinTruth)
    .filter(e => e.id !== 'RT102');
  const v = perm.validateWhitelistEntries(partial);
  assert.equal(v.valid, true); assert.equal(v.complete, false);
  assert.deepEqual(v.missing, ['RT102|/api/system/readiness|GET']);
  assert.throws(() => perm.createWhitelistTruth(
    { entries: partial, version: 'v1' }), /不完整/);
  const auth = makeAuth();
  const gate = perm.createBackendPermission({ auth,
    whitelist: { entries: partial, version: 'v-partial',
      requireComplete: false } });
  const h = headersFor(auth, 'edit');
  const miss = gate.authorize({ headers: h, id: 'RT102',
    route: '/api/system/readiness', method: 'GET' });
  assert.equal(miss.allow, false);
  assert.equal(miss.reason, 'whitelist-entry-missing');
  assert.equal(miss.whitelist.finalized, false);
  const hit = gate.authorize({ headers: h, id: 'RT003',
    route: '/api/auction-resonance', method: 'GET' });
  assert.equal(hit.allow, true);
  assert.equal(hit.whitelist.finalized, false); // 不冒充定版
});

test('未注入白名单恒 501 拒绝；RT095/未知/错路由恒拒绝（edit/view 均然）', () => {
  const { auth, gate } = makeGate({ entries: null });
  for (const role of ['edit', 'view']) {
    const r = gate.authorize({ headers: headersFor(auth, role),
      id: 'RT003', route: '/api/auction-resonance', method: 'GET' });
    assert.equal(r.allow, false);
    if (role === 'view') { assert.equal(r.status, 401); continue; }
    assert.equal(r.status, 501);
    assert.equal(r.reason, 'whitelist-not-finalized');
  }
  const full = makeGate();
  for (const role of ['edit', 'view']) {
    const r = full.gate.authorize(
      { headers: headersFor(full.auth, role), id: 'RT095',
        route: '/api/shortline', method: 'GET' });
    assert.equal(r.allow, false, role);
    if (role === 'view') { assert.equal(r.status, 401); continue; }
    assert.equal(r.reason, 'rt095-pending-ruling', role);
    assert.equal(r.pending, 'rt095-ruling', role);
  }
  const h = headersFor(full.auth, 'edit');
  for (const args of [
    { id: 'RT999', route: '/api/x', method: 'GET' },
    { id: 'rt003', route: '/api/auction-resonance', method: 'GET' },
    { id: 'RT003', route: '/api/quant-picks', method: 'GET' },
    { id: 'RT003', route: '/api/auction-resonance', method: 'DELETE' },
    { id: 'RT003', route: '/api/auction-resonance?x=1', method: 'GET' },
    { id: 'C34', route: '/api/source', method: 'GET' },
  ]) {
    const r = full.gate.authorize({ headers: h, ...args });
    assert.equal(r.allow, false, JSON.stringify(args));
  }
  // 未认证先 401，不给编号预言机
  const anon = full.gate.authorize({ headers: {}, id: 'RT095',
    route: '/api/shortline', method: 'GET' });
  assert.equal(anon.status, 401);
});

test('身份真源：服务端会话角色判定，x-role 自报无效，后端表可放前端未收路由', () => {
  const { auth, gate } = makeGate();
  const viewH = { ...headersFor(auth, 'view'), 'x-role': 'edit' };
  // 旧角色的 GET、POST 均拒绝，x-role 自报不放行
  assert.equal(gate.authorize({ headers: viewH, id: 'RT003',
    route: '/api/auction-resonance', method: 'GET' }).allow, false);
  const denied = gate.authorize({ headers: viewH, id: 'RT003',
    route: '/api/auction-resonance', method: 'POST' });
  assert.equal(denied.allow, false); assert.equal(denied.reason, 'unauthenticated');
  assert.equal(denied.status, 401);
  // POST /api/config 前端白名单未收，后端定版表 edit 放行、view 拒绝
  const editH = headersFor(auth, 'edit');
  const r = gate.authorize({ headers: editH, id: 'RT009',
    route: '/api/config', method: 'POST' });
  assert.equal(r.allow, true);
  assert.equal(r.whitelist.finalized, true);
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(gate.authorize({ headers: viewH, id: 'RT009',
    route: '/api/config', method: 'POST' }).allow, false);
  // 伪造 token / 无 token 拒绝
  assert.equal(gate.authorize(
    { headers: { authorization: 'Bearer forged.token.value' },
      id: 'RT009', route: '/api/config', method: 'POST' }).status, 401);
  // 会话吊销后下一请求拒绝
  const { token, session } = auth.createSession({ sub: 'u1', role: 'edit' });
  const h2 = { authorization: `Bearer ${token}` };
  assert.equal(gate.authorize({ headers: h2, id: 'RT009',
    route: '/api/config', method: 'POST' }).allow, true);
  auth.revokeSession(session.sid);
  assert.equal(gate.authorize({ headers: h2, id: 'RT009',
    route: '/api/config', method: 'POST' }).allow, false);
});

test('step-up 闭环：签票→单次消费→重放拒绝；无票/串会话不烧票', () => {
  const { auth, gate } = makeGate();
  const editH = headersFor(auth, 'edit');
  const args = { id: 'FN057', route: '/api/lock/revoke', method: 'POST' };
  assert.equal(gate.authorize({ headers: editH, ...args }).reason,
    'step-up-required');
  const issued = gate.issueStepUp({ headers: editH, ...args });
  assert.equal(issued.ok, true);
  assert.equal(issued.purpose, 'revoke');
  // 同主体另一会话（sid 不同）串用拒绝且不烧票
  const otherH = headersFor(auth, 'edit');
  const cross = gate.authorize({ headers: otherH, ...args,
    stepUpTicket: issued.ticket });
  assert.equal(cross.allow, false);
  assert.equal(cross.reason, 'step-up-denied');
  // view 会话不能签票
  assert.equal(gate.issueStepUp(
    { headers: headersFor(auth, 'view'), ...args }).ok, false);
  // 合法消费一次
  const ok = gate.authorize({ headers: editH, ...args,
    stepUpTicket: issued.ticket });
  assert.equal(ok.allow, true);
  assert.equal(ok.stepUp.consumed, true);
  // 重放拒绝
  const replay = gate.authorize({ headers: editH, ...args,
    stepUpTicket: issued.ticket });
  assert.equal(replay.allow, false);
  assert.equal(replay.reason, 'step-up-denied');
  // 票据呈给非 step-up 路由拒绝且不烧票
  const issued2 = gate.issueStepUp({ headers: editH, ...args });
  assert.equal(gate.authorize({ headers: editH, id: 'RT003',
    route: '/api/auction-resonance', method: 'GET',
    stepUpTicket: issued2.ticket }).reason, 'step-up-not-required');
  assert.equal(gate.authorize({ headers: editH, ...args,
    stepUpTicket: issued2.ticket }).allow, true);
  // 非 step-up 条目不签票
  assert.equal(gate.issueStepUp({ headers: editH, id: 'RT003',
    route: '/api/auction-resonance', method: 'GET' }).reason,
    'step-up-not-required');
});

test('step-up 白名单升级与非路由 C14：confirm 用途绑定、route 须空', () => {
  const entries = finalizedEntries(e => {
    allowAllWithinTruth(e);
    if (e.id === 'RT009' && e.method === 'POST') e.stepUp = true;
    return e;
  });
  const { auth, gate } = makeGate({ entries });
  const editH = headersFor(auth, 'edit');
  const args = { id: 'RT009', route: '/api/config', method: 'POST' };
  assert.equal(gate.authorize({ headers: editH, ...args }).reason,
    'step-up-required');
  const issued = gate.issueStepUp({ headers: editH, ...args });
  assert.equal(issued.purpose, 'confirm:RT009');
  assert.equal(gate.authorize({ headers: editH, ...args,
    stepUpTicket: issued.ticket }).allow, true);
  // C14 非路由 step-up
  const c14 = gate.issueStepUp({ headers: editH, id: 'C14' });
  assert.equal(c14.ok, true); assert.equal(c14.purpose, 'change-password');
  assert.equal(gate.authorize({ headers: editH, id: 'C14',
    route: '/api/lock/change', method: 'POST',
    stepUpTicket: c14.ticket }).allow, false); // 错路由不烧票
  assert.equal(gate.authorize({ headers: editH, id: 'C14',
    stepUpTicket: c14.ticket }).allow, true);
  assert.equal(gate.authorize({ headers: editH, id: 'C14',
    stepUpTicket: c14.ticket }).allow, false); // 重放
});

test('账本隔离：实例隔离、持久化共享单次、篡改/异步/容量 fail-closed、只存哈希', () => {
  let t = 1766100000000;
  const now = () => t;
  const binding = { sub: 'u1', sid: 's1', purpose: 'revoke',
    id: 'FN057', route: '/api/lock/revoke', method: 'POST' };
  const a = perm.createStepUpLedger({ now });
  const b = perm.createStepUpLedger({ now });
  const issued = a.issue(binding);
  assert.equal(issued.ok, true);
  assert.equal(b.consume({ ticket: issued.ticket, ...binding }).ok, false);
  // 跨用途/跨路由/跨主体拒绝且不烧票
  for (const wrong of [
    { ...binding, purpose: 'confirm:FN057' },
    { ...binding, sub: 'u2' }, { ...binding, sid: 's2' },
  ]) assert.equal(a.consume({ ticket: issued.ticket, ...wrong }).ok, false);
  assert.equal(a.consume({ ticket: issued.ticket, ...binding }).ok, true);
  assert.equal(a.consume({ ticket: issued.ticket, ...binding }).reason,
    'step-up-replayed');
  // RT095/阻断项不可签票
  assert.equal(a.issue({ ...binding, id: 'RT095',
    purpose: 'confirm:RT095', route: '/api/shortline',
    method: 'GET' }).ok, false);
  // 过期拒绝
  const exp = a.issue(binding, { ttlMs: 1000 });
  t += 1001;
  assert.equal(a.consume({ ticket: exp.ticket, ...binding }).reason,
    'step-up-expired');
  t -= 1001;
  // 注入 store 无固定密钥构造期抛错；共享 store+密钥跨实例单次
  const store = perm.createMemoryStepUpStore();
  assert.throws(() => perm.createStepUpLedger({ store }), /recordSecret/);
  const l1 = perm.createStepUpLedger(
    { store, recordSecret: SECRET, now });
  const l2 = perm.createStepUpLedger(
    { store, recordSecret: SECRET, now });
  const shared = l1.issue(binding);
  assert.equal(shared.ok, true);
  // 账本不存明文票据
  assert.ok(!JSON.stringify(store.entries()).includes(shared.ticket));
  assert.equal(l2.consume({ ticket: shared.ticket, ...binding }).ok, true);
  assert.equal(l1.consume({ ticket: shared.ticket, ...binding }).ok, false);
  // 篡改记录（改 sub 冒充）MAC 拒绝
  const victim = l1.issue(binding);
  const [[key, rec]] = store.entries()
    .filter(([, r]) => r.consumedAt === null);
  store.set(key, { ...rec, sub: 'attacker' });
  assert.equal(l1.consume({ ticket: victim.ticket,
    ...binding, sub: 'attacker' }).ok, false);
  // 异步 store 恒拒绝
  const asyncStore = { get: async () => null, set: () => {},
    delete: () => {}, size: () => 0 };
  assert.throws(() => perm.createStepUpLedger(
    { store: asyncStore, recordSecret: SECRET, now }), /compareAndSet/);
  const la = perm.createStepUpLedger(
    { store: asyncStore, recordSecret: SECRET, now,
      allowNonAtomicStore: true });
  assert.equal(la.issue(binding).ok, false);
  // 容量满不淘汰已消费记录，过期+保留期 prune 后才可再签
  const cap = perm.createStepUpLedger({ now, maxEntries: 1 });
  const first = cap.issue(binding, { ttlMs: 1000 });
  assert.equal(cap.consume({ ticket: first.ticket, ...binding }).ok, true);
  assert.equal(cap.issue(binding).reason, 'step-up-capacity');
  t += 16 * 60 * 1000;
  assert.equal(cap.issue(binding).ok, true);
});

test('账本原子消费：CAS 输竞态拒绝不放行，mode 如实标注', () => {
  const binding = { sub: 'u1', sid: 's1', purpose: 'revoke',
    id: 'FN057', route: '/api/lock/revoke', method: 'POST' };
  const inner = perm.createMemoryStepUpStore();
  let casCalls = 0;
  const raceStore = { ...inner,
    compareAndSet: (k, mac, r) =>
      (++casCalls === 1 ? false : inner.compareAndSet(k, mac, r)) };
  const ledger = perm.createStepUpLedger(
    { store: raceStore, recordSecret: SECRET });
  assert.equal(ledger.mode, 'persistent-store-atomic');
  const issued = ledger.issue(binding);
  assert.equal(issued.ok, true);
  // 模拟并发进程先消费：CAS 失败恒拒绝，不冒充消费成功
  assert.equal(ledger.consume({ ticket: issued.ticket, ...binding }).ok,
    false);
  // 记录仍未消费（竞态模拟未真写），重试 CAS 成功才放行一次
  assert.equal(ledger.consume({ ticket: issued.ticket, ...binding }).ok,
    true);
  assert.equal(ledger.consume({ ticket: issued.ticket, ...binding }).ok,
    false);
});

test('账本显式关闭时 step-up 条目 501；describe 如实标注', () => {
  const { auth, gate } = makeGate({ stepUpLedger: null });
  const editH = headersFor(auth, 'edit');
  const r = gate.authorize({ headers: editH, id: 'FN057',
    route: '/api/lock/revoke', method: 'POST', stepUpTicket: 'x'.repeat(43) });
  assert.equal(r.allow, false); assert.equal(r.status, 501);
  assert.equal(r.reason, 'step-up-ledger-not-configured');
  const d = gate.describe();
  assert.equal(d.ids, 51); assert.equal(d.expectedEntries, 63);
  assert.equal(d.whitelist.finalized, true);
  assert.equal(d.rt095, 'blocked-pending-ruling');
  assert.equal(d.stepUpLedgerMode, 'not-configured');
  assert.equal(d.acceptance, 'not-formally-accepted');
  assert.throws(() => perm.createBackendPermission({}), /createServerAuth/);
});

test('wave03 品牌校验：伪造真值/账本/门面自报恒拒绝，合法品牌对象可用', () => {
  const auth = makeAuth();
  const viewH = headersFor(auth, 'view');
  // 鸭子类型伪造真值：lookup 恒给 view+edit 且 stepUp 降级
  const fakeTruth = { version: 'fake', fingerprint: 'f'.repeat(64),
    finalized: true, entryCount: 63,
    lookup: (id, route, method) =>
      ({ id, route, method, roles: ['view', 'edit'], stepUp: false }) };
  assert.throws(() => perm.createBackendPermission(
    { auth, whitelist: fakeTruth }), /伪造真值/);
  // 伪造账本：consume 恒 ok
  const entries = finalizedEntries(allowAllWithinTruth);
  assert.throws(() => perm.createBackendPermission({ auth,
    whitelist: { entries, version: 'v1' },
    stepUpLedger: { issue: () => ({ ok: true }),
      consume: () => ({ ok: true, consumedAt: 1 }),
      mode: 'persistent-store-atomic' } }), /伪造账本/);
  // 合法品牌真值+账本闭环不受影响
  const truth = perm.createWhitelistTruth({ entries, version: 'v1' });
  const gate = perm.createBackendPermission({ auth, whitelist: truth,
    stepUpLedger: perm.createStepUpLedger() });
  assert.equal(gate.authorize({ headers: viewH, id: 'RT009',
    route: '/api/config', method: 'POST' }).allow, false);
  // 承接报告不采信未品牌门面 describe 自报，preauth 模式未知列缺口
  const fakeGate = { describe: () => ({ ids: 51, expectedEntries: 63,
    rt095: 'blocked-pending-ruling',
    whitelist: { finalized: true, version: 'v',
      fingerprint: 'f'.repeat(64) },
    whitelistEntryCount: 63,
    stepUpLedgerMode: 'persistent-store-atomic' }) };
  const fakePre = { describe: () => ({
    ids: ['FN068', 'FN069', 'FN070', 'FN071', 'FN073', 'FN074', 'FN075'],
    rt095: 'blocked-pending-ruling',
    handlersConfigured:
      ['FN068', 'FN069', 'FN070', 'FN071', 'FN073', 'FN074', 'FN075'],
    mode: 'whatever' }) };
  const r = perm.backendAcceptanceReport(
    { permission: fakeGate, preauth: fakePre });
  assert.equal(r.structureReady, false);
  assert.ok(r.gaps.includes('backend-permission-unbranded'));
  assert.ok(r.gaps.includes('preauth-gate-unbranded')); // 07:伪造 describe 不采信
  assert.equal(r.preauth7.configured, false);
  assert.equal(r.contract51.configured, false);
});

test('wave03 身份真源品牌：伪造 authenticate 自报 edit 构造期拒绝', () => {
  const entries = finalizedEntries(e => {
    if (e.id === 'RT073') e.roles = ['edit'];
    return e;
  });
  const fakeAuth = { authenticate: () => ({ ok: true,
    session: { sub: 'attacker', sid: 'sid-1', role: 'edit' } }) };
  assert.throws(() => perm.createBackendPermission(
    { auth: fakeAuth, whitelist: { entries, version: 'v1' } }),
  /伪造 authenticate/);
  // 合法 createServerAuth 产物仍可构造并按真实会话判定。
  const { auth, gate } = makeGate({ entries });
  assert.equal(gate.authorize({ headers: headersFor(auth, 'edit'),
    id: 'RT073', route: '/api/research/history-refresh',
    method: 'POST' }).allow, true);
});

test('wave03 逐条核对：63 条目 view/edit/step-up 矩阵与定版拒绝全覆盖', () => {
  const { auth, gate } = makeGate();
  const denyAll = makeGate({ entries: perm.whitelistTemplate() });
  const editH = headersFor(auth, 'edit');
  const viewH = headersFor(auth, 'view');
  const denyEditH = headersFor(denyAll.auth, 'edit');
  let checked = 0, stepUpChecked = 0;
  for (const e of perm.whitelistTemplate()) {
    const spec = guard.P2B51_TRUTH_SPEC_BY_ID[e.id];
    const pair = spec.pairs.find(p => p.route === e.route &&
      p.method === e.method);
    const maxRoles = pair ? pair.maxRoles : spec.maxRoles;
    const args = { id: e.id, route: e.route, method: e.method };
    // 定版全拒绝：edit 亦 forbidden（守卫/契约过≠后端放行）
    const denied = denyAll.gate.authorize({ headers: denyEditH, ...args });
    assert.equal(denied.allow, false, e.id);
    const retired = spec.kind === 'retired';
    assert.equal(denied.reason, retired ? 'retired' : 'forbidden', e.id);
    assert.equal(maxRoles.includes('view'), false, e.id);
    const view = gate.authorize({ headers: viewH, ...args });
    assert.equal(view.allow, false, e.id);
    assert.equal(view.reason, 'unauthenticated', e.id);
    if (retired) {
      assert.deepEqual(maxRoles, []);
      assert.equal(gate.authorize({ headers: editH, ...args }).reason, 'retired', e.id);
      assert.equal(gate.issueStepUp({ headers: editH, ...args }).ok, false, e.id);
      checked++;
      continue;
    }
    // edit：step-up 条目无票拒绝→签票→单次放行→重放拒绝
    const edit = gate.authorize({ headers: editH, ...args });
    if (spec.stepUpRequired) {
      assert.equal(edit.reason, 'step-up-required', e.id);
      const issued = gate.issueStepUp({ headers: editH, ...args });
      assert.equal(issued.ok, true, e.id);
      assert.equal(issued.purpose, spec.stepUpPurpose, e.id);
      assert.equal(gate.authorize({ headers: editH, ...args,
        stepUpTicket: issued.ticket }).allow, true, e.id);
      assert.equal(gate.authorize({ headers: editH, ...args,
        stepUpTicket: issued.ticket }).allow, false, e.id);
      stepUpChecked++;
    } else {
      assert.equal(edit.allow, true, e.id);
      assert.equal(edit.stepUp.required, false, e.id);
    }
    checked++;
  }
  assert.equal(checked, 63);
  assert.equal(stepUpChecked, 10);
});

test('wave03 账本故障面：NaN 时钟不烧票、毒化 then 不外抛、绑定翻转快照', () => {
  const binding = { sub: 'u1', sid: 's1', purpose: 'revoke',
    id: 'FN057', route: '/api/lock/revoke', method: 'POST' };
  let t = 1766100000000;
  const ledger = perm.createStepUpLedger({ now: () => t });
  const issued = ledger.issue(binding, { ttlMs: 1000 });
  t = NaN;
  assert.equal(ledger.consume({ ticket: issued.ticket, ...binding }).ok,
    false);
  assert.equal(ledger.issue(binding).reason, 'clock-unavailable');
  t = 1766100000500; // 时钟恢复后原票未烧、仍可单次消费
  assert.equal(ledger.consume({ ticket: issued.ticket, ...binding }).ok,
    true);
  // 毒化记录 then 访问器抛错：恒拒绝不外抛
  const store = perm.createMemoryStepUpStore();
  const l2 = perm.createStepUpLedger({ store, recordSecret: SECRET });
  const victim = l2.issue(binding);
  const [[key, rec]] = store.entries();
  const poison = { ...rec };
  Object.defineProperty(poison, 'then',
    { get() { throw new Error('boom'); } });
  store.set(key, poison);
  assert.equal(l2.consume({ ticket: victim.ticket, ...binding }).ok,
    false);
  // 绑定 getter 翻转：快照值校验并落账，票据按快照绑定可用
  let reads = 0;
  const flip = { ...binding };
  Object.defineProperty(flip, 'id',
    { enumerable: true, get: () => (++reads === 1 ? 'FN057' : 'RT095') });
  const l3 = perm.createStepUpLedger();
  const flipped = l3.issue(flip);
  assert.equal(flipped.ok, true);
  assert.equal(flipped.id, 'FN057');
  assert.equal(l3.consume({ ticket: flipped.ticket, ...binding }).ok,
    true);
});

// 中央集成路4 P2-B：51 已接 + 7 内部权限契约入口载荷/后端承接
// 核查回归。原反例（wave20-05 G1/G2/G4）：默认路由表整表喂逐条
// 契约恒 missing、authenticated/sessionRole 自报或缺失亦 partial、
// 后端两模块零消费者无机器可读承接清单。本批只改自有模块
// （p2b69 入口适配 + server-permission 承接报告），不改共享
// candidate/hub，RT095 不放开，最高 partial、不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';
const w = await import('../public/nova/muse-p2b69-contract-wiring.mjs');
const g = await import('../public/nova/muse-p2b-permission-guard.mjs');
const perm = await import('../server/muse-server-permission.mjs');
const pre = await import('../server/muse-server-preauth.mjs');
const { createServerAuth } = await import('../server/muse-server-auth.mjs');
const NOW = 1766100060000;
const EDIT = { role: 'edit', authenticated: true };
const VIEW = { role: 'view', authenticated: true };
// 冻结的入口 ID 及 45+6 分组不变。取消的条件不得派发或计为通过。
const retired = new Set(['RT032','RT033','FN056','FN060','SYS25']);
const entry = (id, e, opts = {}) =>
  w.dispatchP2bEntry(id, e, { now: NOW, ...opts });

const FIELDS = {
  RT077: { code: '600000', source: 'probe', observedAt: 1766100000000 },
  RT103: { channelId: 'ch1', channelKind: 'private', confirm: true, idempotencyKey: 'k1' },
  C14: { steps: ['verify-current', 'otp', 'change'], purpose: 'change-password' },
  C34: { path: '/V6_BO/public/nova/x.mjs' },
  C35: { requests: [{ command: 'deploy-check' }] },
  FN051: { path: '/docs/a.md' },
  FN052: { confirm: true },
  FN054: { confirm: true },
  FN056: { req: 'r1', decision: 'denied', confirm: true },
  FN057: { deviceId: 'device-123', confirm: true },
  FN058: { targetRole: 'edit', confirm: true },
  FN059: { purpose: 'change-password', ticket: 'ticket-123' },
  FN060: { purpose: 'change-password', targetRole: 'view', ticket: 'ticket-123' },
  FN061: { masked: '138****0000' },
  FN062: { revision: 1, cfg: { riskPct: 10 } },
  FN064: { path: '/V6_BO/a.mjs', hash: 'a'.repeat(64) },
  SYS11: { backgroundRunning: true, lastScanAt: 1766100000000 },
  SYS25: { editSession: 'edit-sess-1', viewSession: 'view-sess-1' },
  SYS26: { deviceA: 'dev-a', deviceB: 'dev-b', decision: 'denied' },
  SYS27: { deviceId: 'device-123', actorRole: 'edit' },
  REPORT09: { checks: ['security', 'permission', 'risk', 'recovery']
    .map(area => ({ area, passed: true, evidenceRef: 'ev-' + area, at: 1766100000000 })) },
  STATE07: { injectedState: 'permission-denied', role: 'unknown',
    route: '/api/config', method: 'GET', denied: true, leakedFields: [],
    trace: [{ stage: 'a', state: 'permission-denied' },
      { stage: 'b', state: 'isolated' }] },
};
const PRE_FIELDS = {
  FN068: { purpose: 'unlock' },
  FN069: { purpose: 'trust', deviceId: 'device-123' },
  FN070: { purpose: 'setup', confirm: true },
  FN071: { purpose: 'redeem' },
  FN073: { purpose: 'forgot', masked: '138****0000' },
  FN074: { purpose: 'forgot', ticket: 'ticket-123' },
  FN075: { purpose: 'reset-password', ticket: 'ticket-123' },
};

test('计数与真源对齐：58=51+7，身份绑定45+证据6，路由/method取真源', () => {
  assert.deepEqual(w.P2B_ENTRY_COUNTS, {
    contract51: 51, preauth7: 7, total: 58,
    hostSession: 45, evidence: 6, acceptance: 'not-formally-accepted',
  });
  assert.deepEqual(w.P2B_ENTRY_SPECS.filter(s => s.group === 'contract51')
    .map(s => s.id), [...g.P2B_CONTRACT_IDS]);
  assert.deepEqual(w.P2B_ENTRY_SPECS.filter(s => s.group === 'preauth7')
    .map(s => s.id), [...g.P2B_PREAUTH_IDS]);
  for (const s of w.P2B_ENTRY_SPECS) {
    if (s.group === 'contract51') {
      const truth = g.P2B51_TRUTH_SPEC_BY_ID[s.id];
      assert.equal(s.route, truth.pairs[0]?.route ?? null, s.id);
      assert.deepEqual([...s.methods], truth.pairs.map(p => p.method), s.id);
      assert.equal(s.stepUpRequired, truth.stepUpRequired, s.id);
    } else {
      const backend = pre.PREAUTH_SPEC_BY_ID[s.id];
      assert.deepEqual(
        { route: s.route, method: s.methods[0], action: s.action },
        { route: backend.route, method: backend.method,
          action: backend.action }, s.id);
    }
  }
});

test('51 入口组装：原5项已取消且拒绝，余46项最高 partial，ok/签收不冒充', () => {
  for (const s of w.P2B_ENTRY_SPECS.filter(x => x.group === 'contract51')) {
    const r = entry(s.id, { session: EDIT, fields: FIELDS[s.id] ?? {} });
    assert.equal(r.state, retired.has(s.id) ? 'rejected' : 'partial', s.id + ' ' + r.reason);
    assert.equal(r.ok, false, s.id);
    assert.equal(r.acceptance, 'not-formally-accepted', s.id);
    assert.equal(r.entry.state, retired.has(s.id) ? 'rejected' : 'ready', s.id);
    if (retired.has(s.id)) assert.equal(r.entry.assembled, false);
  }
});

test('G1 原反例：路由表不整表透传，业务字段缺失如实 missing', () => {
  // 路由类：路由表被剥离登记，route/method/身份由真源+宿主组装
  const r = entry('RT073', { session: EDIT,
    fields: { '/api/state': { sessionRole: 'view' } } });
  assert.equal(r.state, 'partial');
  assert.deepEqual(r.entry.strippedKeys, ['/api/state']);
  assert.equal(r.computed.route, '/api/research/history-refresh');
  assert.equal(r.computed.role, 'edit');
  // 业务字段类：路由表不能冒充业务字段
  const m = entry('FN062', { session: EDIT,
    fields: { '/api/config': { revision: 1, cfg: { riskPct: 1 } } } });
  assert.equal(m.state, 'missing');
  assert.deepEqual(m.entry.missingFields, ['revision', 'cfg']);
  assert.deepEqual(m.entry.strippedKeys, ['/api/config']);
  // 空 fields 逐条核：无业务字段的路由条 ready，其余 missing 列字段
  for (const s of w.P2B_ENTRY_SPECS.filter(x => x.group === 'contract51')) {
    const b = w.buildP2bEntryPayload(s.id, { session: EDIT, fields: {} });
    if (retired.has(s.id)) {
      assert.equal(b.state, 'rejected', s.id);
      assert.equal(b.assembled, false, s.id);
    } else if (s.businessFields.length) {
      assert.equal(b.state, 'missing', s.id);
      assert.deepEqual(b.missingFields, [...s.businessFields], s.id);
    } else assert.equal(b.state, 'ready', s.id);
  }
});

test('G2 原反例：身份只认宿主会话，自报覆盖/缺失/未认证不 partial', () => {
  // view 宿主 + 自报 edit 三字段：剥离后按 view 拒绝，不提权
  const r = entry('RT073', { session: VIEW, fields: {
    role: 'edit', sessionRole: 'edit', authenticated: true,
    route: '/api/research/history-refresh', method: 'POST' } });
  assert.equal(r.state, 'rejected');
  assert.ok(r.entry.strippedKeys.includes('role'));
  // 无宿主会话、仅自报身份：missing 不组装（此前直调 partial）
  const noSess = entry('RT073', { fields: {
    role: 'edit', sessionRole: 'edit', authenticated: true } });
  assert.equal(noSess.state, 'missing');
  assert.equal(noSess.entry.assembled, false);
  // 宿主未认证/角色未知/矛盾/字符串 authenticated：rejected
  for (const session of [
    { role: 'edit', authenticated: false },
    { role: 'admin', authenticated: true },
    { role: 'edit', sessionRole: 'view', authenticated: true },
    { role: 'edit', authenticated: 'true' },
  ]) assert.equal(entry('RT073', { session, fields: {} }).state,
    'rejected', JSON.stringify(session));
  // 45 条身份绑定逐条：无会话均不 partial
  for (const s of w.P2B_ENTRY_SPECS.filter(x => x.identity === 'host-session'))
    assert.notEqual(entry(s.id, { fields: FIELDS[s.id] ?? {} }).state,
      'partial', s.id);
  // 原查看身份不可再读写，所有者须按方法核验
  assert.equal(entry('RT003', { session: VIEW, fields: {} }).state, 'rejected');
  assert.equal(entry('RT003', { session: EDIT, fields: {} }).state, 'partial');
  assert.equal(entry('RT003', { session: VIEW, fields: {} },
    { method: 'POST' }).state, 'rejected');
  assert.equal(entry('RT003', { session: EDIT, fields: {} },
    { method: 'DELETE' }).state, 'rejected');
});

test('证据6不注入宿主身份：STATE07 证据 role 保留，executed 自报剥离', () => {
  const b = w.buildP2bEntryPayload('STATE07',
    { session: EDIT, fields: { ...FIELDS.STATE07, executed: true } });
  assert.equal(b.state, 'ready');
  assert.equal(b.payload.role, 'unknown'); // 证据主体非宿主 edit
  assert.equal(b.payload.authenticated, undefined);
  assert.ok(b.strippedKeys.includes('executed'));
  assert.equal(entry('STATE07', { session: EDIT, fields: FIELDS.STATE07 }).state,
    'partial');
});

test('7 内部预认证：组装后端窄入口形状，前端派发仍恒阻断', () => {
  for (const id of g.P2B_PREAUTH_IDS) {
    const b = w.buildP2bEntryPayload(id,
      { session: EDIT, fields: { ...PRE_FIELDS[id], role: 'edit' } });
    assert.equal(b.state, 'ready', id);
    assert.equal(b.payload.authenticated, false, id);
    assert.equal(b.payload.role, undefined, id); // 不借 edit 门控
    assert.equal(b.payload.route, pre.PREAUTH_SPEC_BY_ID[id].route, id);
    const r = entry(id, { fields: PRE_FIELDS[id] });
    assert.equal(r.state, 'rejected', id);
    assert.equal(r.route, 'p2b69-blocked', id);
    assert.equal(r.computed.pending, 'preauth-entry', id);
    assert.equal(r.ok, false, id);
  }
});

test('RT095/T/A/未知不组装不放开（view/edit 均拒）', () => {
  for (const session of [VIEW, EDIT]) {
    const r = entry('RT095', { session, fields: {} });
    assert.equal(r.state, 'rejected');
    assert.equal(r.entry.pending, 'rt095-ruling');
  }
  for (const id of ['RT094', 'RT027', 'RT028', 'RT030', 'RT039', 'RT999'])
    assert.equal(entry(id, { session: EDIT, fields: {} }).state,
      'rejected', id);
  // 访问器 fields 拒绝不触发 getter
  let touched = false;
  const fields = {};
  Object.defineProperty(fields, 'confirm', { enumerable: true,
    get: () => { touched = true; return true; } });
  assert.equal(entry('FN054', { session: EDIT, fields }).state, 'rejected');
  assert.equal(touched, false);
});

// ---- 后端承接 ----
const SECRET = 'test-secret-0123456789-abcdefghij-KLMNOP';
function finalizedGate() {
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const entries = perm.whitelistTemplate().map(e => {
    const spec = g.P2B51_TRUTH_SPEC_BY_ID[e.id];
    const pair = spec.pairs.find(p => p.route === e.route &&
      p.method === e.method);
    return { ...e, roles: [...(pair ? pair.maxRoles : spec.maxRoles)] };
  });
  return { auth, gate: perm.createBackendPermission(
    { auth, whitelist: { entries, version: 'test-v1' } }) };
}
const allHandlers = () => Object.fromEntries(
  g.P2B_PREAUTH_IDS.map(id => [id, async () => ({ ok: false })]));

test('G4 后端承接报告：未配置逐项列缺口，不冒充就绪', () => {
  const none = perm.backendAcceptanceReport();
  assert.equal(none.structureReady, false);
  assert.deepEqual(none.gaps,
    ['backend-permission-not-configured', 'preauth-gate-not-configured']);
  assert.equal(none.contract51.ids, 51);
  assert.equal(none.contract51.expectedEntries, 63);
  assert.deepEqual(none.preauth7.handlersMissing, [...g.P2B_PREAUTH_IDS]);
  assert.equal(none.templateClean, true);
  assert.equal(none.rt095, 'blocked-pending-ruling');
  assert.equal(none.signoffDelta, 0);
  // 未定版白名单 + 无 handler：缺口如实分列
  const auth = createServerAuth({ ownerSubject: 'u1', secret: SECRET });
  const gate = perm.createBackendPermission({ auth });
  const r = perm.backendAcceptanceReport(
    { permission: gate, preauth: pre.createPreauthGate() });
  assert.equal(r.structureReady, false);
  assert.ok(r.gaps.includes('whitelist-not-finalized'));
  assert.ok(r.gaps.includes('stepup-ledger-memory-isolated'));
  assert.ok(r.gaps.some(x => x.startsWith('preauth-handlers-missing:')));
  assert.ok(r.gaps.includes('preauth-store-memory-isolated'));
});

test('后端承接：定版+全 handler 后仅剩内存账本缺口，RT095 后端恒拒', () => {
  const { auth, gate } = finalizedGate();
  const r = perm.backendAcceptanceReport({ permission: gate,
    preauth: pre.createPreauthGate({ handlers: allHandlers() }) });
  assert.equal(r.contract51.whitelistFinalized, true);
  assert.equal(r.contract51.whitelistEntryCount, 63);
  assert.deepEqual(r.preauth7.handlersMissing, []);
  assert.deepEqual(r.gaps.sort(),
    ['preauth-store-memory-isolated', 'stepup-ledger-memory-isolated']);
  assert.equal(r.structureReady, false); // 内存账本非生产承接
  assert.equal(r.acceptance, 'not-formally-accepted');
  // 入口组装 route/method 与后端 authorize 口径一致（RT073 edit 放行、
  // view 拒绝）；step-up 条无票拒绝；RT095 edit 亦恒拒
  const headers = role => ({ authorization:
    `Bearer ${auth.createSession({ sub: 'u1', role }).token}` });
  const built = w.buildP2bEntryPayload('RT073',
    { session: EDIT, fields: {} }).payload;
  assert.equal(gate.authorize({ headers: headers('edit'), id: 'RT073',
    route: built.route, method: built.method }).allow, true);
  assert.throws(() => headers('view'));
  assert.equal(gate.authorize({ headers: { authorization:'Bearer retired-view-session' }, id: 'RT073',
    route: built.route, method: built.method }).allow, false);
  const fn = w.buildP2bEntryPayload('FN054',
    { session: EDIT, fields: { confirm: true } }).payload;
  const step = gate.authorize({ headers: headers('edit'), id: 'FN054',
    route: fn.route, method: fn.method });
  assert.equal(step.allow, false);
  assert.equal(step.reason, 'step-up-required');
  const rt = gate.authorize({ headers: headers('edit'), id: 'RT095',
    route: '/api/shortline', method: 'GET' });
  assert.equal(rt.allow, false);
  assert.equal(rt.reason, 'rt095-pending-ruling');
});

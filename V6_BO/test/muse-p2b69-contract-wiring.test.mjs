// P2-B69 fail-closed 接线层回归：51 契约合法最高 partial、18 阻断
// （含 RT095 不放开）、身份声明变体/自报时钟/口令变体键/nonce 重放/
// 继承属性等原反例逐组复跑。合法载荷口径同 muse-integration-hub-p2b。
import test from 'node:test';
import assert from 'node:assert/strict';
const w = await import('../public/nova/muse-p2b69-contract-wiring.mjs');
const g = await import('../public/nova/muse-p2b-permission-guard.mjs');
const rt = await import('../public/nova/muse-wiring-runtime.mjs');
const NOW = 1766100060000; // 可信时钟注入（历史回放口径）
const at = (id, p, opts = { now: NOW }) => w.dispatchP2b69(id, p, opts);

test('计数：69=契约51+阻断18（T3/预认证7/复杂8），守卫65分开计', () => {
  assert.deepEqual(w.P2B69_WIRING, {
    total: 69, contract: 51, blockedRemaining: 18,
    blockedBreakdown: { tLetter: 3, preauth: 7, complex: 8 },
    guardAlsoCovered: 65, acceptance: 'not-formally-accepted',
  });
  assert.equal(w.P2B69_IDS.length, 69);
  assert.ok(w.P2B69_BLOCKED_IDS.includes('RT095'));
  assert.equal(new Set(w.P2B69_IDS).size, 69);
});

const SPECIAL = {
  RT077: { role: 'edit', route: '/api/research/observe-stock', method: 'POST', code: '600000', source: 'probe', observedAt: 1766100000000 },
  RT103: { role: 'edit', route: '/api/test-push', method: 'POST', channelId: 'ch1', channelKind: 'private', confirm: true, idempotencyKey: 'k1' },
  C14: { role: 'edit', steps: ['verify-current', 'otp', 'change'], purpose: 'change-password' },
  C34: { role: 'edit', path: '/V6_BO/public/nova/x.mjs' },
  C35: { role: 'edit', requests: [{ command: 'deploy-check' }] },
  FN051: { role: 'edit', action: 'source', path: '/docs/a.md' },
  FN052: { role: 'edit', action: 'sourceAll', confirm: true },
  FN054: { role: 'edit', action: 'devicePrune', confirm: true },
  FN056: { role: 'edit', action: 'pendingApprove', req: 'r1', decision: 'denied', confirm: true },
  FN057: { role: 'edit', action: 'revoke', deviceId: 'device-123', confirm: true },
  FN058: { role: 'edit', action: 'authCode', targetRole: 'edit', confirm: true },
  FN059: { role: 'edit', action: 'password', purpose: 'change-password', ticket: 'ticket-123' },
  FN060: { role: 'edit', action: 'viewPassword', purpose: 'change-password', targetRole: 'view', ticket: 'ticket-123' },
  FN061: { role: 'edit', action: 'bindPhone', masked: '138****0000' },
  FN062: { role: 'edit', action: 'config', revision: 1, cfg: { riskPct: 10 } },
  FN064: { role: 'edit', action: 'sourceSave', path: '/V6_BO/a.mjs', hash: 'a'.repeat(64) },
  SYS11: { backgroundRunning: true, lastScanAt: 1766100000000 },
  SYS25: { editSession: 'edit-sess-1', viewSession: 'view-sess-1' },
  SYS26: { deviceA: 'dev-a', deviceB: 'dev-b', decision: 'denied' },
  SYS27: { deviceId: 'device-123', actorRole: 'edit' },
  REPORT09: { checks: ['security', 'permission', 'risk', 'recovery'].map(area => ({ area, passed: true, evidenceRef: 'ev-' + area, at: 1766100000000 })) },
  STATE07: { injectedState: 'permission-denied', role: 'unknown', route: '/api/config', method: 'GET', denied: true, leakedFields: [], trace: [{ stage: 'a', state: 'permission-denied' }, { stage: 'b', state: 'isolated' }] },
};
test('原51项中5个共享条件已取消并拒绝，余46项最高 partial（不冒充签收）', () => {
  const retired = new Set(['RT032','RT033','FN056','FN060','SYS25']);
  assert.equal(at('FN058', { ...SPECIAL.FN058, targetRole: 'view' }).state, 'rejected');
  const byId = new Map(rt.C329_BINDINGS.map(b => [b.id, b.title]));
  for (const id of w.P2B69_CONTRACT_IDS) {
    let p = SPECIAL[id];
    if (!p) {
      const m = (byId.get(id) || '').match(/^(\/api\/\S+) 路由权限.*?(GET|POST) [A-Z]/);
      assert.ok(m, id + ' 台账标题应含路由/方法');
      p = { role: 'edit', route: m[1], method: m[2] };
    }
    const r = at(id, p);
    assert.equal(r.state, retired.has(id) ? 'rejected' : 'partial', id + ' ' + r.reason);
    assert.equal(r.route, 'p2b69-contract', id);
    assert.equal(r.ok, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
  }
});

test('阻断18 fail-closed：RT095 view/edit/变体均不放开，T/预认证/A类不放行', () => {
  for (const id of w.P2B69_BLOCKED_IDS) {
    const r = at(id, { role: 'edit', executed: 'true' });
    assert.equal(r.state, 'rejected', id);
    assert.equal(r.route, 'p2b69-blocked', id);
    assert.equal(r.ok, false, id);
  }
  for (const role of ['view', 'edit'])
    assert.equal(at('RT095', { role, route: '/api/shortline', method: 'GET' }).state,
      'rejected', role);
  assert.equal(at('RT095', { role: 'edit', route: '/api/shortline', method: 'GET' })
    .computed.pending, 'rt095-ruling');
  // T 类 edit 合法路由仍拦截（不把 T 等同 edit）
  const t = at('RT094', { role: 'edit', route: '/api/settings/feishu', method: 'GET' });
  assert.equal(t.state, 'rejected');
  assert.equal(t.computed.pending, 'letter-definition');
  // 预认证参数域对也不放行
  const pre = at('FN068', { purpose: 'unlock', authenticated: false });
  assert.equal(pre.state, 'rejected');
  assert.equal(pre.computed.pending, 'preauth-entry');
  // 未知/全角/原型链编号拒绝不崩
  for (const id of ['__proto__', 'constructor', 'ＲＴ095', 'RT999', null, 42, ['RT003']])
    assert.equal(at(id, { role: 'edit' }).state, 'rejected', String(id));
});

test('身份声明变体绕过原反例：executed/authenticated/state 非严格布尔全拒', () => {
  const base = { route: '/api/auction-resonance', role: 'edit', method: 'GET' };
  assert.equal(at('RT003', { ...base, role: 'view' }).state, 'rejected');
  assert.equal(at('RT003', base).state, 'partial'); // 对照：合法仍 partial
  const variants = [
    { executed: 'true' }, { executed: 1 }, { executed: new Boolean(true) },
    { executed: 'false' }, { state: new String('executed') },
    { state: ' Executed ' }, { state: 'ｅｘｅｃｕｔｅｄ' },
    { authenticated: 'false' }, { authenticated: 0 },
    { authenticated: new Boolean(false) }, { authenticated: 'true' },
  ];
  for (const v of variants)
    assert.equal(at('RT003', { ...base, ...v }).state, 'rejected',
      JSON.stringify(Object.keys(v)));
  // 守卫 65 同口径（RT052 此前 executed:'true'/authenticated:0 均 partial）
  const guardBase = { role: 'edit', route: '/api/reference-strategy-stats', method: 'GET' };
  assert.equal(at('RT052', guardBase).state, 'partial');
  assert.equal(at('RT052', { ...guardBase, executed: 'true' }).state, 'rejected');
  assert.equal(at('RT052', { ...guardBase, authenticated: 0 }).state, 'rejected');
  // 严格布尔合法形态不误杀
  assert.equal(at('RT003', { ...base, executed: false, authenticated: true }).state,
    'partial');
  // 嵌套 executed 声明同口径（此前 meta.executed partial）
  assert.equal(at('RT003', { ...base, meta: { executed: true } }).state, 'rejected');
  assert.equal(at('RT003', { ...base, meta: { executed: false } }).state, 'partial');
});

test('可信时钟：自报 now 伪造/未来时点/过期 confirm 全拒，opts.now 垃圾拒绝', () => {
  // 过期 confirm + 伪造 now=0（此前 partial）
  assert.equal(at('FN054', { role: 'edit', confirm: true,
    confirmNonce: 'n-clock-1', confirmExpiresAt: 1000, now: 0 }).state, 'rejected');
  // 未来时点未带 now（此前 partial）：按可信时钟判定
  assert.equal(at('SYS11', { backgroundRunning: true, lastScanAt: NOW + 86400000 }).state,
    'rejected');
  assert.equal(at('RT077', { role: 'edit', code: '600000', source: 'x',
    observedAt: NOW + 86400000 }).state, 'rejected');
  assert.equal(at('REPORT09', { checks: ['security', 'permission', 'risk', 'recovery']
    .map(area => ({ area, passed: true, evidenceRef: 'ev', at: NOW + 86400000 })) }).state,
    'rejected');
  // 载荷 now 偏差过大/垃圾时钟
  assert.equal(at('RT003', { route: '/api/auction-resonance', role: 'edit',
    method: 'GET', now: NOW - 86400000 }).state, 'rejected');
  assert.equal(at('RT003', { route: '/api/auction-resonance', role: 'edit',
    method: 'GET', now: 'garbage' }).state, 'rejected');
  // opts.now 垃圾不静默回退
  assert.equal(w.dispatchP2b69('RT003',
    { route: '/api/auction-resonance', role: 'edit', method: 'GET' },
    { now: 'garbage' }).state, 'rejected');
  assert.equal(w.dispatchP2b69('RT003',
    { route: '/api/auction-resonance', role: 'edit', method: 'GET' },
    []).state, 'rejected');
});

test('明文口令变体键/嵌套原反例全拒且不回显', () => {
  const canary = 'SECRET-CANARY-69';
  const cases = [
    ['FN059', { role: 'edit', purpose: 'change-password', ticket: 'ticket-123', passWord: canary }],
    ['FN059', { role: 'edit', purpose: 'change-password', ticket: 'ticket-123', new_password: canary }],
    ['FN059', { role: 'edit', purpose: 'change-password', ticket: 'ticket-123', pwd: canary }],
    ['FN059', { role: 'edit', purpose: 'change-password', ticket: 'ticket-123', 'pässword': canary }],
    ['FN062', { role: 'edit', revision: 1, cfg: { password: canary } }],
    ['C35', { role: 'edit', requests: [{ command: 'x', password: canary }] }],
    ['C14', { role: 'edit', steps: ['verify-current', 'otp', 'change'], nested: { passcode: canary } }],
  ];
  for (const [id, p] of cases) {
    const r = at(id, p);
    assert.equal(r.state, 'rejected', id);
    assert.ok(!JSON.stringify(r).includes(canary), id + ' 不得回显口令');
  }
});

test('confirmNonce 成对+单次使用：重放拒绝，失败尝试不烧号，实例隔离', () => {
  const d = w.createP2b69Dispatcher();
  const p = { role: 'edit', confirm: true, confirmNonce: 'nonce-69-a',
    confirmExpiresAt: NOW + 60000 };
  assert.equal(d.dispatch('FN054', p, { now: NOW }).state, 'partial');
  assert.equal(d.dispatch('FN054', p, { now: NOW }).state, 'rejected'); // 重放
  // 过期后换新过期时间重放同 nonce 仍拒绝（不按过期清退）
  assert.equal(d.dispatch('FN054',
    { ...p, confirmExpiresAt: NOW + 86400000 }, { now: NOW + 3600000 }).state,
    'rejected');
  assert.equal(d.nonceLedgerSize(), 1);
  // 单缺成对拒绝
  assert.equal(d.dispatch('FN054', { role: 'edit', confirm: true,
    confirmNonce: 'nonce-69-b' }, { now: NOW }).state, 'rejected');
  assert.equal(d.dispatch('FN054', { role: 'edit', confirm: true,
    confirmExpiresAt: NOW + 60000 }, { now: NOW }).state, 'rejected');
  // 其他原因拒绝不烧号：view 角色失败后 edit 合法仍可判
  const p2 = { role: 'view', confirm: true, confirmNonce: 'nonce-69-c',
    confirmExpiresAt: NOW + 60000 };
  assert.equal(d.dispatch('FN054', p2, { now: NOW }).state, 'rejected');
  assert.equal(d.dispatch('FN054', { ...p2, role: 'edit' }, { now: NOW }).state,
    'partial');
  // 新实例账本隔离（多租户口径）
  assert.equal(w.createP2b69Dispatcher().dispatch('FN054', p, { now: NOW }).state,
    'partial');
});

test('快照与值域：继承/__proto__/访问器/循环拒绝，deviceId填充/会话trim/嵌套Pct拒绝', () => {
  const base = { route: '/api/auction-resonance', method: 'GET' };
  // 继承 role（此前 partial）
  assert.notEqual(at('RT003',
    Object.assign(Object.create({ role: 'edit' }), base)).state, 'partial');
  // __proto__ 键继承 role（JSON 载荷形态）
  const protoPayload = JSON.parse(
    '{"__proto__":{"role":"edit"},"route":"/api/auction-resonance","method":"GET"}');
  assert.notEqual(at('RT003', protoPayload).state, 'partial');
  assert.equal({}.role, undefined); // 未污染全局原型
  // 访问器属性
  const accessor = { ...base };
  Object.defineProperty(accessor, 'role', { enumerable: true, get: () => 'view' });
  assert.equal(at('RT003', accessor).state, 'rejected');
  // 循环引用不崩
  const cyclic = { ...base, role: 'view' };
  cyclic.self = cyclic;
  assert.equal(at('RT003', cyclic).state, 'rejected');
  // 非对象载荷不崩、不 partial
  for (const p of [[], 'x', 42, null, undefined])
    assert.notEqual(at('RT003', p).state, 'partial');
  // 稀疏大数组/超大对象快照限额拒绝不挂死
  const sparse = []; sparse.length = 200000000;
  assert.equal(at('RT003', { ...base, role: 'view', arr: sparse }).state, 'rejected');
  const huge = { ...base, role: 'view' };
  for (let i = 0; i < 6000; i++) huge['k' + i] = i;
  assert.equal(at('RT003', huge).state, 'rejected');
  // deviceId 空格填充凑长（此前 partial）
  assert.equal(at('FN057', { role: 'edit', deviceId: '  abc   ', confirm: true }).state,
    'rejected');
  assert.equal(at('FN057', { role: 'edit', deviceId: 'device-123', confirm: true }).state,
    'partial');
  // SYS25 会话 trim 后相同（此前 partial）
  assert.equal(at('SYS25', { editSession: ' a ', viewSession: 'a' }).state, 'rejected');
  // FN062 嵌套 *Pct 超域（此前 partial）
  assert.equal(at('FN062', { role: 'edit', revision: 1,
    cfg: { nested: { riskPct: 999 } } }).state, 'rejected');
  assert.equal(at('FN062', { role: 'edit', revision: 1,
    cfg: { nested: { riskPct: 50 } } }).state, 'partial');
});

test('全量134自报 executed 变体经本层均不 partial，ok/签收恒不冒充', () => {
  for (const id of Object.keys(g.P2B_CLASSIFICATION)) {
    const r = at(id, { role: 'edit', executed: 'true' });
    assert.equal(r.state, 'rejected', id);
    assert.equal(r.ok, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.equal(r.p2bClass, g.P2B_CLASSIFICATION[id], id);
  }
});

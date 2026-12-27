// P2-B134 守卫+契约接共享派发回归：134 全覆盖、65 守卫、51 中等契约、
// 18 fail-closed 剩余（T类3+预认证7+复杂8，含 RT095 不放开）。
// 中央集成1：hub P2-B 分支统一经 muse-p2b69-contract-wiring 加固层
// （route=p2b69-*），不再直调守卫/契约判定，防双路绕过。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const hub = await import('../public/nova/muse-integration-hub.mjs');
const g = await import('../public/nova/muse-p2b-permission-guard.mjs');
const w69 = await import('../public/nova/muse-p2b69-contract-wiring.mjs');
const rt = await import('../public/nova/muse-wiring-runtime.mjs');
const NOW = 1766100060000; // 可信时钟注入（与 p2b69 测试同口径）

test('接线条数：134/134 入共享派发，守卫65+契约51，剩余18', () => {
  assert.deepEqual(hub.P2B_WIRING, { total: 134, guard: 65, contract: 51, medium: 61, complex: 8, blockedRemaining: 18, acceptance: 'not-formally-accepted' });
  assert.equal(hub.P2B_IDS.length, 134);
  assert.equal(hub.INTEGRATION_WIRED.p2bGuard, 65);
  assert.equal(hub.INTEGRATION_WIRED.p2bContract, 51);
  assert.equal(hub.INTEGRATION_WIRED.p2bBlockedRemaining, 18);
  assert.deepEqual(g.P2B_CONTRACT_COUNTS.blockedBreakdown,
    { tLetter: 3, preauth: 7, complex: 8 });
  let guard = 0, contract = 0, blocked = 0;
  for (const id of hub.P2B_IDS) {
    const r = hub.dispatchIntegrated(id, { role: 'edit', executed: true });
    if (['FN056','FN060','RT032','RT033'].includes(id)) {
      assert.equal(r.wired, false); assert.equal(r.state, 'retired');
      assert.equal(r.executed, false); assert.equal(r.calls, 0);
      assert.equal(r.acceptance, 'not-formally-accepted'); continue;
    }
    assert.equal(r.wired, true, id);
    assert.equal(r.authoritative, true, id);
    assert.equal(r.p2bClass, g.P2B_CLASSIFICATION[id], id);
    assert.equal(r.ok, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.ok(['rejected', 'missing'].includes(r.state),
      id + ' 自报 executed 不得 partial/executed，实际 ' + r.state);
    if (r.route === 'p2b69-guard') guard++;
    else if (r.route === 'p2b69-contract') contract++;
    else { assert.equal(r.route, 'p2b69-blocked', id); blocked++; }
  }
  assert.equal(guard, 65); assert.equal(contract, 47); assert.equal(blocked, 18);
});

test('原反例经共享派发拒绝，不落回 dispatch423 假通过', () => {
  const route = '/api/reference-strategy-stats';
  assert.equal(hub.dispatchIntegrated('RT052', { role: 'edit', route, method: 'DELETE' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('RT052', { role: 'view', route, method: 'GET' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('RT052', { role: 'edit', route, method: 'GET' }).state, 'partial');
  assert.equal(hub.dispatchIntegrated('RT025', { role: 'edit', route: '/api/state', method: 'GET' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('C13', { role: 'view' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('SYS30', { cpuPct: 9999, memMb: -1, diskMb: 0, uptimeMs: -5 }).state, 'rejected');
  const fd = hub.dispatchIntegrated('FD057', { role: 'view', token: 'SECRET-CANARY-123' });
  assert.equal(fd.state, 'rejected'); assert.ok(!JSON.stringify(fd).includes('SECRET-CANARY-123'));
});

// 51 条契约合法载荷（路由类由台账标题派生，其余逐条参数域）。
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
  assert.equal(hub.dispatchIntegrated('FN058', { ...SPECIAL.FN058, targetRole: 'view' }, { now: NOW }).state, 'rejected');
  const byId = new Map(rt.C329_BINDINGS.map(b => [b.id, b.title]));
  for (const id of g.P2B_CONTRACT_IDS) {
    let p = SPECIAL[id];
    if (!p) {
      const m = (byId.get(id) || '').match(/^(\/api\/\S+) 路由权限.*?(GET|POST) [A-Z]/);
      assert.ok(m, id + ' 台账标题应含路由/方法');
      p = { role: 'edit', route: m[1], method: m[2] };
    }
    const r = hub.dispatchIntegrated(id, p, { now: NOW });
    if (retired.has(id) && id !== 'SYS25') {
      assert.equal(r.state, 'retired', id); assert.equal(r.calls, 0);
      assert.equal(r.ok, false); assert.equal(r.signoffDelta, 0); continue;
    }
    assert.equal(r.state, id === 'SYS25' ? 'rejected' : 'partial', id + ' ' + r.reason);
    assert.equal(r.route, 'p2b69-contract', id);
    assert.equal(r.clock, 'trusted', id);
    assert.equal(r.ok, false, id);
  }
});

test('中等契约反例 fail-closed：越权/串项/自报/过期确认/明文敏感', () => {
  const cases = [
    ['RT073', { role: 'view', route: '/api/research/history-refresh', method: 'POST' }],
    ['RT073', { role: 'edit', route: '/api/state', method: 'POST' }],
    ['RT073', { role: 'edit', route: '/api/research/history-refresh', method: ['POST'] }],
    ['RT003', { role: 'view', route: '/api/auction-resonance', method: 'POST' }], // 原共享读取和写入均不可达
    ['RT054', { role: 'edit', sessionRole: 'view', route: '/api/release/publish', method: 'POST' }],
    ['RT097', { role: 'edit', route: '/api/source', method: 'GET', authenticated: false }],
    ['RT077', { role: 'edit', code: '600000', source: 'x', observedAt: 9999999999999, now: 1766100000000 }],
    ['RT103', { role: 'edit', channelId: 'ch1', channelKind: 'private', confirm: true, idempotencyKey: 'k1', claimSent: true }],
    ['C14', { role: 'edit', steps: ['verify-current', 'otp'] }],
    ['C14', { role: 'view', steps: ['verify-current', 'otp', 'change'] }],
    ['C34', { role: 'edit', path: '/etc/passwd' }],
    ['C34', { role: 'edit', path: '/V6_BO/%2e%2e/secret' }],
    ['C35', { role: 'edit', requests: [] }],
    ['FN051', { role: 'view', action: 'source', path: '/docs/a.md' }],
    ['FN052', { role: 'edit', action: 'sourceAll', confirm: false }],
    ['FN056', { role: 'edit', action: 'pendingApprove', req: 'r1', decision: 'denied', confirm: true, confirmExpiresAt: 1000, now: 1766100000000 }],
    ['FN057', { role: 'edit', action: 'revoke', deviceId: 'short', confirm: true }],
    ['FN059', { role: 'edit', action: 'password', purpose: 'change-password', ticket: 't1234567', password: 'SECRET-CANARY' }],
    ['FN062', { role: 'edit', action: 'config', revision: 1, cfg: { riskPct: 999 } }],
    ['FN064', { role: 'edit', action: 'sourceSave', path: '/etc/cron.d/x', hash: 'a'.repeat(64) }],
    ['SYS11', { backgroundRunning: false, lastScanAt: 1766100000000 }],
    ['SYS11', { backgroundRunning: true, lastScanAt: 'garbage' }],
    ['SYS25', { editSession: 'same', viewSession: 'same' }],
    ['SYS25', { editSession: 'expired', viewSession: 'view-1' }],
    ['SYS26', { deviceA: 'dev-a', deviceB: 'dev-a', decision: 'allowed' }],
    ['SYS27', { deviceId: 12345678, actorRole: 'edit' }],
    ['REPORT09', { checks: ['security', 'permission', 'risk', 'recovery'].map(area => ({ area, passed: true })) }],
    ['STATE07', { injectedState: 'permission-denied', role: 'edit', route: '/api/config', method: 'GET', denied: true, leakedFields: [], trace: [{ stage: 'a', state: 'permission-denied' }, { stage: 'b', state: 'isolated' }] }],
    ['STATE07', { injectedState: 'permission-denied', role: 'unknown', route: '/api/config', method: 'GET', denied: true, leakedFields: ['holdings'], trace: [{ stage: 'a', state: 'permission-denied' }, { stage: 'b', state: 'isolated' }] }],
  ];
  for (const [id, p] of cases) {
    // 注入可信时钟：RT077/FN056 等时点反例按原判定拒绝，
    // 不靠载荷 now 与系统时钟偏差过大误拒掩盖原口径。
    const r = hub.dispatchIntegrated(id, p, { now: NOW });
    assert.equal(r.state, ['FN056','FN060','RT032','RT033'].includes(id) ? 'retired' : 'rejected', id + ' ' + JSON.stringify(p) + ' -> ' + r.reason);
    assert.ok(!JSON.stringify(r).includes('SECRET-CANARY'), id);
  }
  // 原 M 类 view 读取也须拒绝
  assert.equal(hub.dispatchIntegrated('RT003',
    { role: 'view', route: '/api/auction-resonance', method: 'GET' },
    { now: NOW }).state, 'rejected');
});

test('剩余18 fail-closed：T类/预认证/复杂自报也不放行，RT095 不擅自放开', () => {
  for (const id of g.P2B_BLOCKED_IDS) {
    const r = hub.dispatchIntegrated(id, { role: 'edit', executed: true, state: 'executed' });
    assert.equal(r.state, 'rejected', id); assert.equal(r.route, 'p2b69-blocked', id);
  }
  // T 类 edit 合法路由仍拦截（不把 T 等同 edit）
  const t = hub.dispatchIntegrated('RT094',
    { role: 'edit', route: '/api/settings/feishu', method: 'GET' });
  assert.equal(t.state, 'rejected'); assert.equal(t.computed.pending, 'letter-definition');
  // 预认证参数域对也不放行（窄入口未承接），错域同样拒绝
  const pre = hub.dispatchIntegrated('FN068', { purpose: 'unlock', authenticated: false });
  assert.equal(pre.state, 'rejected'); assert.equal(pre.computed.pending, 'preauth-entry');
  assert.equal(hub.dispatchIntegrated('FN074',
    { purpose: 'forgot', ticket: 'ticket-123', authenticated: false }).state, 'rejected');
  // RT095 view/edit 均不放开
  for (const role of ['view', 'edit'])
    assert.equal(hub.dispatchIntegrated('RT095',
      { role, route: '/api/shortline', method: 'GET' }).state, 'rejected', role);
  assert.equal(hub.dispatchIntegrated('RT095', {}).p2bClass, 'complex');
  assert.equal(hub.dispatchIntegrated('RT073', {}).p2bClass, 'medium');
});

test('中央集成1 防双路：hub 无直调判定、加固层反例经 hub 全拒、nonce 单账本', () => {
  // 静态防双路：hub 源码不得再导入/调用守卫或契约判定函数，
  // 也不得自建 p2b69 实例形成第二 nonce 账本；只许缺省单例。
  const src = readFileSync(
    new URL('../public/nova/muse-integration-hub.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("from './muse-p2b69-contract-wiring.mjs'"));
  assert.ok(!/\bp2bGuard\s*\(/.test(src), 'hub 不得直调守卫判定');
  assert.ok(!/\bp2bContract\s*\(/.test(src), 'hub 不得直调契约判定');
  assert.ok(!/import\s*\{[^}]*\bp2b(?:Guard|Contract)\b/.test(src),
    'hub 不得导入守卫/契约判定函数');
  assert.ok(!src.includes('createP2b69Dispatcher'),
    'hub 不得自建实例形成第二 nonce 账本');
  const via = (id, p, opts = { now: NOW }) =>
    hub.dispatchIntegrated(id, p, opts);
  // 身份声明变体（直调时代经 hub 为 partial）现经加固层拒绝：
  // 契约类与守卫类同口径，合法对照仍 partial 不误杀。
  const contractBase = { role: 'edit', route: '/api/auction-resonance', method: 'GET' };
  assert.equal(via('RT003', contractBase).state, 'partial');
  assert.equal(via('RT003', { ...contractBase, executed: 'true' }).state, 'rejected');
  assert.equal(via('RT003', { ...contractBase, authenticated: 0 }).state, 'rejected');
  const guardBase = { role: 'edit', route: '/api/reference-strategy-stats', method: 'GET' };
  assert.equal(via('RT052', guardBase).state, 'partial');
  assert.equal(via('RT052', { ...guardBase, executed: 'true' }).state, 'rejected');
  // 继承 role 不作身份证据（快照只取自有属性）
  assert.notEqual(via('RT003',
    Object.assign(Object.create({ role: 'edit' }),
      { route: '/api/auction-resonance', method: 'GET' })).state, 'partial');
  // 明文口令变体键/嵌套经 hub 拒绝且不回显
  const pw = via('FN062', { role: 'edit', revision: 1,
    cfg: { password: 'SECRET-CANARY-HUB69' } });
  assert.equal(pw.state, 'rejected');
  assert.ok(!JSON.stringify(pw).includes('SECRET-CANARY-HUB69'));
  // 可信时钟透传：未来时点按注入时钟判（该时点早于系统时钟，
  // 若 hub 丢弃 opts.now 改用系统时钟则会误判 partial）；
  // 垃圾 now/非对象 opts 不经 safeOpts 吞掉，fail-closed 拒绝。
  assert.equal(via('SYS11',
    { backgroundRunning: true, lastScanAt: NOW + 86400000 }).state, 'rejected');
  assert.equal(via('RT003', contractBase, { now: 'garbage' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('RT003', contractBase, []).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('RT003', contractBase, null).state, 'rejected');
  // nonce 单次使用且 hub 与直调加固层共用同一账本：
  // hub 判 partial 后，hub 重放与直调重放均拒绝（无第二账本绕过）。
  const p = { role: 'edit', confirm: true,
    confirmNonce: 'nonce-hub69-central1', confirmExpiresAt: NOW + 60000 };
  assert.equal(via('FN054', p).state, 'partial');
  assert.equal(via('FN054', p).state, 'rejected');
  assert.equal(w69.dispatchP2b69('FN054', p, { now: NOW }).state, 'rejected');
  // 成对缺失经 hub 拒绝
  assert.equal(via('FN054', { role: 'edit', confirm: true,
    confirmNonce: 'nonce-hub69-unpaired' }).state, 'rejected');
});

test('候选页权威接线：P2-B 时不并列 render423，且展示 P2-B 原因', () => {
  const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  // 唯一真源定版：候选页不直调 render423，P2-B 影子 423 不双跑
  // （模块层 dualRunRecommended=false，见 muse-live-entry.test）
  assert.ok(!html.includes('render423'));
  assert.ok(html.includes('基础语义为影子成员，真源未标双跑'));
  assert.ok(html.includes("integrated.p2bClass ? ' · P2-B '"));
});

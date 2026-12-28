// 任务D P2-B58 承接入口回归：51 契约 + 7 预认证经统一入口
// 接 session 真源（隔离账号）。原根因：permission/preauth 零
// 消费者、预认证成功无人签会话、51 无人 authorize、同路由
// 碰撞按路由猜 id 会绕 step-up。RT095 不放开、不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';
const entry = await import('../server/muse-server-p2b-entry.mjs');
const perm = await import('../server/muse-server-permission.mjs');
const pre = await import('../server/muse-server-preauth.mjs');
const g = await import('../public/nova/muse-p2b-permission-guard.mjs');
const { createServerAuth } = await import('../server/muse-server-auth.mjs');

const SECRET = 'test-secret-0123456789-abcdefghij-KLMNOP';
const finalizedEntries = () => perm.whitelistTemplate().map(e => {
  const spec = g.P2B51_TRUTH_SPEC_BY_ID[e.id];
  const pair = spec.pairs.find(p => p.route === e.route &&
    p.method === e.method);
  return { ...e, roles: [...(pair ? pair.maxRoles : spec.maxRoles)] };
});
const preauthHandlers = (over = {}) => ({
  FN068: async ({ credential }) => credential === 'iso-pass'
    ? { ok: true, subject: 'iso-edit', role: 'edit' }
    : { ok: false },
  FN069: async () => ({ ok: true, subject: 'iso-edit', role: 'edit' }),
  FN070: async () => ({ ok: true, subject: 'iso-edit', role: 'edit' }),
  FN071: async () => ({ ok: true, subject: 'iso-edit', role: 'edit' }),
  FN073: async ({ masked }) => masked === '138****0000'
    ? { ok: true, subject: 'iso-edit' } : { ok: false },
  FN074: async ({ credential }) => ({ ok: credential === '123456' }),
  FN075: async () => ({ ok: true }),
  ...over,
});
function makeEntry({ handlers, accountResolver, proof, preauthOver,
  whitelist = { entries: finalizedEntries(), version: 'test-v1' },
} = {}) {
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  const gate = pre.createPreauthGate(
    { handlers: preauthHandlers(preauthOver) });
  const calls = [];
  const allHandlers = Object.fromEntries(
    perm.BACKEND_PERMISSION_IDS.map(id => [id, async (ctx) => {
      calls.push(ctx);
      return { ok: true, id: ctx.id, sub: ctx.session.sub };
    }]));
  const e = entry.createP2bServerEntry({
    auth, whitelist, preauth: gate,
    handlers: handlers ?? allHandlers,
    accountResolver: accountResolver ??
      (async ({ subject }) => ({ accountIds: [`iso-${subject}`] })),
    stepUpProofVerifier: proof ??
      (async ({ proof: p }) => p === 'otp-ok'),
  });
  return { auth, gate, e, calls };
}
const login = async (e, clientKey = 'iso-client') => {
  const r = await e.dispatch('FN068', { clientKey,
    body: { purpose: 'unlock', credential: 'iso-pass' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const bearer = token => ({ authorization: `Bearer ${token}` });

test('计数/碰撞真源：58=51+7，7 组碰撞，13 条无路由含退役项', () => {
  assert.deepEqual(entry.P2B58_COUNTS, { contract51: 51, preauth7: 7,
    total: 58, acceptance: 'not-formally-accepted' });
  assert.equal(entry.P2B_AMBIGUOUS_ROUTES.length, 7);
  assert.ok(entry.P2B_AMBIGUOUS_ROUTES.some(r =>
    r.route === '/api/config' && r.method === 'POST' &&
    r.ids.join() === 'FN062,RT009'));
  assert.deepEqual([...entry.P2B_NON_ROUTE_IDS],
    ['C14', 'C34', 'C35', 'FN056', 'FN060', 'RT032', 'RT033', 'SYS11', 'SYS25', 'SYS26', 'SYS27',
     'REPORT09', 'STATE07']);
});

test('闭环：预认证登录签服务端会话（隔离账户）-> 51 authorize -> handler', async () => {
  const { e, calls } = makeEntry();
  const body = await login(e);
  assert.equal(body.sessionIssued, true);
  assert.deepEqual(body.session.accountIds, ['iso-iso-edit']);
  assert.equal(body.session.role, 'edit');
  const info = e.sessionInfo(bearer(body.token));
  assert.equal(info.status, 200);
  assert.equal(info.body.session.sub, 'iso-edit');
  // 旧角色或非本人返回值都不签发会话，也不将身份交给账户解析器。
  for (const identity of [{ subject: 'iso-edit', role: 'view' },
      { subject: 'another-account', role: 'edit' }]) {
    let resolved = false;
    const other = makeEntry({ preauthOver: { FN069: async () => ({ ok: true, ...identity }) },
      accountResolver: async () => { resolved = true; return { accountIds: ['foreign'] }; } });
    const view = await other.e.dispatch('FN069', { clientKey: 'c2',
      body: { purpose: 'trust', deviceId: 'device-123' } });
    assert.equal(view.body.token, undefined);
    assert.equal(resolved, false);
    const denied = await e.dispatch('RT073', {
      headers: { ...bearer('retired-view'), 'x-role': 'edit' },
      body: { id: 'RT003', role: 'edit' } });
    assert.equal(denied.status, 401);
    assert.equal(calls.length, 0);
  }
  const ok = await e.dispatch('RT073',
    { headers: bearer(body.token), body: {} });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.result.sub, 'iso-edit');
  assert.equal(calls[0].session.role, 'edit');
  assert.deepEqual(calls[0].session.accountIds, ['iso-iso-edit']);
  // 无 token / 伪造 token 401，handler 不进
  for (const headers of [{}, bearer('v1.fake.fake')]) {
    const r = await e.dispatch('RT073', { headers, body: {} });
    assert.equal(r.status, 401);
  }
  assert.equal(calls.length, 1);
});

test('58 全覆盖：51 逐条 dispatch 含退役拒绝，7 逐条承接', async () => {
  const { e, gate, calls } = makeEntry();
  const { token } = await login(e);
  const headers = bearer(token);
  for (const spec of perm.BACKEND_PERMISSION_SPECS) {
    const pair = spec.pairs[0] ?? { route: null, method: null };
    let stepUpTicket;
    if (spec.stepUpRequired) {
      const issued = await e.issueStepUp(spec.id,
        { headers, route: pair.route, method: pair.method,
          proof: 'otp-ok' });
      assert.equal(issued.status, 200, spec.id);
      stepUpTicket = issued.body.ticket;
    }
    const r = await e.dispatch(spec.id,
      { headers, route: pair.route, method: pair.method,
        body: {}, stepUpTicket });
    if (spec.kind === 'retired') {
      assert.equal(r.status, 403, spec.id);
      assert.equal(r.body.error, 'retired', spec.id);
    } else assert.equal(r.status, 200, spec.id + ' ' + JSON.stringify(r.body));
  }
  assert.equal(calls.length, 46);
  assert.deepEqual(calls.map(c => c.id),
    perm.BACKEND_PERMISSION_SPECS.filter(s => s.kind !== 'retired').map(s => s.id));
  // 预认证 7：登录类 4 签会话、forgot 链 3 不签
  for (const id of ['FN069', 'FN070', 'FN071']) {
    const spec = pre.PREAUTH_SPEC_BY_ID[id];
    const body = { purpose: spec.purposes[0],
      ...(spec.credentialRequired ? { credential: 'x' } : {}),
      ...(id === 'FN069' ? { deviceId: 'device-123' } : {}),
      ...(id === 'FN070' ? { confirm: true } : {}) };
    const r = await e.dispatch(id, { clientKey: 'cov-' + id, body });
    assert.equal(r.status, 200, id);
    assert.equal(r.body.sessionIssued, true, id);
  }
  const forgot = await e.dispatch('FN073', { clientKey: 'cov-f',
    body: { purpose: 'forgot', masked: '138****0000' } });
  assert.equal(forgot.status, 202);
  assert.equal(forgot.body.sessionIssued, false);
  assert.equal(forgot.body.token, undefined);
  const verify = await e.dispatch('FN074', { clientKey: 'cov-f',
    body: { purpose: 'forgot', credential: '123456',
      ticket: forgot.body.ticket } });
  assert.equal(verify.status, 200);
  assert.ok(verify.body.nextTicket);
  assert.equal(verify.body.token, undefined);
  const reset = await e.dispatch('FN075', { clientKey: 'cov-f',
    body: { purpose: 'reset-password', credential: 'new-pass',
      ticket: verify.body.nextTicket } });
  assert.equal(reset.status, 200);
  assert.equal(reset.body.sessionIssued, false);
  assert.equal(gate.describe().handlersConfigured.length, 7);
});

test('碰撞路由 handleHttp 501 不烧票，dispatch 按 id 走 step-up', async () => {
  const { e, calls } = makeEntry();
  const { token } = await login(e);
  const issued = await e.issueStepUp('FN062',
    { headers: bearer(token), proof: 'otp-ok' });
  assert.equal(issued.status, 200);
  const http = await e.handleHttp({ method: 'POST', url: '/api/config',
    headers: { ...bearer(token),
      'x-step-up-ticket': issued.body.ticket }, body: {} });
  assert.equal(http.status, 501);
  assert.equal(http.body.error, 'ambiguous-route-mapping');
  assert.deepEqual(http.body.ids, ['FN062', 'RT009']);
  assert.equal(calls.length, 0);
  // 票未烧：dispatch FN062 同票可用且只用一次
  const ok = await e.dispatch('FN062',
    { headers: bearer(token), body: {},
      stepUpTicket: issued.body.ticket });
  assert.equal(ok.status, 200);
  const replay = await e.dispatch('FN062',
    { headers: bearer(token), body: {},
      stepUpTicket: issued.body.ticket });
  assert.equal(replay.status, 403);
  assert.equal(replay.body.error, 'step-up-denied');
  // 唯一路由 handleHttp 直达（预认证+51）
  const unlock = await e.handleHttp({ method: 'POST',
    url: '/api/lock/unlock', clientKey: 'http-c',
    body: { purpose: 'unlock', credential: 'iso-pass' } });
  assert.equal(unlock.status, 200);
  assert.ok(unlock.body.token);
  const rt = await e.handleHttp({ method: 'POST',
    url: '/api/research/history-refresh',
    headers: bearer(unlock.body.token), body: {} });
  assert.equal(rt.status, 200);
  assert.equal(rt.body.id, 'RT073');
});

test('step-up 签票承接：无 verifier 501、错 proof 403、无票 403', async () => {
  // 直构造无 verifier 入口
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  const bare = entry.createP2bServerEntry({ auth,
    whitelist: { entries: finalizedEntries(), version: 'test-v1' },
    preauth: pre.createPreauthGate({ handlers: preauthHandlers() }),
    handlers: { FN062: async () => ({ ok: true }) } });
  const { token } = await login(bare);
  const r1 = await bare.issueStepUp('FN062',
    { headers: bearer(token), proof: 'otp-ok' });
  assert.equal(r1.status, 501);
  assert.equal(r1.body.error, 'step-up-proof-not-configured');
  const noTicket = await bare.dispatch('FN062',
    { headers: bearer(token), body: {} });
  assert.equal(noTicket.status, 403);
  assert.equal(noTicket.body.error, 'step-up-required');
  const { e } = makeEntry();
  const t2 = (await login(e)).token;
  const wrong = await e.issueStepUp('FN062',
    { headers: bearer(t2), proof: 'otp-bad' });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.error, 'step-up-proof-rejected');
});

test('handler 未注册在 authorize 前 501，不烧 step-up 票', async () => {
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  const shared = {
    auth,
    backendPermission: perm.createBackendPermission({ auth,
      whitelist: { entries: finalizedEntries(), version: 'test-v1' } }),
    preauth: pre.createPreauthGate({ handlers: preauthHandlers() }),
    stepUpProofVerifier: async ({ proof }) => proof === 'otp-ok',
  };
  const e = entry.createP2bServerEntry({ ...shared, handlers: {} });
  const { token } = await login(e);
  const issued = await e.issueStepUp('FN062',
    { headers: bearer(token), proof: 'otp-ok' });
  const r = await e.dispatch('FN062',
    { headers: bearer(token), body: {},
      stepUpTicket: issued.body.ticket });
  assert.equal(r.status, 501);
  assert.equal(r.body.error, 'handler-not-registered');
  // 同 auth/permission/preauth 换有 handler 的入口，票仍可用
  const e2 = entry.createP2bServerEntry({ ...shared,
    handlers: { FN062: async () => ({ ok: true }) } });
  const ok = await e2.dispatch('FN062',
    { headers: bearer(token), body: {},
      stepUpTicket: issued.body.ticket });
  assert.equal(ok.status, 200);
});

test('session 真源：吊销/登出下一请求生效，中途吊销不透传', async () => {
  const { auth, e } = makeEntry();
  const body = await login(e);
  const sid = body.session.sid;
  assert.equal(auth.setSessionRole, undefined);
  assert.equal(auth.revokeSession(sid), true);
  const denied = await e.dispatch('RT073',
    { headers: bearer(body.token), body: {} });
  assert.equal(denied.status, 401);
  assert.equal(e.sessionInfo(bearer(body.token)).status, 401);
  const next = await login(e, 'another-device');
  assert.equal(e.logout(bearer(next.token)).status, 200);
  assert.equal(e.sessionInfo(bearer(next.token)).status, 401);
  // 中途吊销：handler 内吊销，结果不透传且 POST state unknown
  const m = makeEntry({ handlers: {
    RT073: async (ctx) => {
      m.auth.revokeSession(ctx.session.sid);
      return { ok: true, secretData: 'x' };
    } } });
  const b2 = await login(m.e);
  const mid = await m.e.dispatch('RT073',
    { headers: bearer(b2.token), body: {} });
  assert.equal(mid.status, 403);
  assert.equal(mid.body.error, 'session-revoked-mid-request');
  assert.equal(mid.body.state, 'unknown');
  assert.equal(JSON.stringify(mid.body).includes('secretData'), false);
});

test('accountResolver 串主体/畸形 503 不签会话；无 resolver 账户空', async () => {
  for (const accountResolver of [
    async () => ({ subject: 'other', accountIds: ['a1'] }),
    async () => ({ role: 'edit', accountIds: 'a1' }),
    async () => ({ accountIds: ['a1'], token: 'x' }),
    async () => { throw new Error('down'); },
  ]) {
    const { e } = makeEntry({ accountResolver });
    const r = await e.dispatch('FN068', { clientKey: 'ar-c',
      body: { purpose: 'unlock', credential: 'iso-pass' } });
    assert.equal(r.status, 503, JSON.stringify(r.body));
    assert.equal(r.body.token, undefined);
  }
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  const bare = entry.createP2bServerEntry({ auth,
    whitelist: { entries: finalizedEntries(), version: 'test-v1' },
    preauth: pre.createPreauthGate({ handlers: preauthHandlers() }),
    handlers: {} });
  const r = await login(bare);
  assert.deepEqual(r.session.accountIds, []);
});

test('RT095/T/A/未知恒拒不调 handler；handlers 扩面构造抛错', async () => {
  const { e, calls } = makeEntry();
  const { token } = await login(e);
  for (const [id, status] of [['RT095', 403], ['RT094', 403],
      ['RT030', 403], ['RT999', 404], [42, 400]]) {
    const r = await e.dispatch(id,
      { headers: bearer(token), body: {}, clientKey: 'x' });
    assert.equal(r.status, status, String(id));
  }
  assert.equal(calls.length, 0);
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  for (const bad of ['RT095', 'FN068', 'RT094'])
    assert.throws(() => entry.createP2bServerEntry(
      { auth, handlers: { [bad]: async () => ({}) } }), /51 外编号/);
});

test('07后台权限：伪造 auth/permission/preauth 构造期拒绝，handler 不进', async () => {
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  const session = { sid: 'forged', sub: 'iso-view', role: 'view', accountIds: [] };
  let called = 0;
  // 原反例：fakePerm 自报 allow 且 sub/sid/role 与 view 会话对齐，
  // 此前绕过定版白名单/角色/step-up 执行 handler 返回 200。
  const fakePerm = {
    authorize: () => ({ allow: true, status: 200, id: 'RT073',
      route: '/api/research/history-refresh', method: 'POST',
      sub: session.sub, sid: session.sid, role: 'view' }),
    issueStepUp: () => ({ ok: false, status: 403, reason: 'x' }),
    describe: () => ({}),
  };
  const fakePre = {
    attempt: async () => ({ ok: true, status: 200, id: 'FN068',
      subject: 'iso-edit', role: 'edit', sessionIssued: false }),
    describe: () => ({}),
  };
  const fakeAuth = {
    authenticate: () => ({ ok: true, session }),
    createSession: () => ({ token: 'x', session }),
    revokeSession: () => true,
  };
  const handlers = { RT073: async () => { called++; return { ok: true }; } };
  assert.throws(() => entry.createP2bServerEntry(
    { auth, backendPermission: fakePerm, handlers }), /伪造 authorize/);
  assert.throws(() => entry.createP2bServerEntry(
    { auth, preauth: fakePre, handlers }), /伪造 attempt/);
  assert.throws(() => entry.createP2bServerEntry(
    { auth: fakeAuth, handlers }), /伪造 authenticate/);
  assert.equal(called, 0);
  // 合法品牌实例仍可注入（同 auth 构造的 permission + 真 preauth）。
  const realPerm = perm.createBackendPermission({ auth,
    whitelist: { entries: finalizedEntries(), version: 'test-v1' } });
  const e = entry.createP2bServerEntry({ auth,
    backendPermission: realPerm,
    preauth: pre.createPreauthGate({ handlers: preauthHandlers() }),
    handlers });
  assert.equal(e.describe().authBinding, 'injected-unverified');
});

test('HTTP 形态防线：遍历/编码/重复头/query、body 夹票、GET body', async () => {
  const { e } = makeEntry();
  const { token } = await login(e);
  for (const url of ['/api/../api/config', '/api/%2e%2e/config',
      'https://evil.example/api/config', '//evil/api/config',
      '/api/research//history-refresh'])
    assert.equal((await e.handleHttp(
      { method: 'POST', url, headers: bearer(token), body: {} })
    ).status, 404, url);
  assert.equal((await e.handleHttp({ method: 'GET',
    url: '/api/lock/unlock', clientKey: 'c' })).status, 405);
  assert.equal((await e.handleHttp({ method: 'POST',
    url: '/api/research/history-refresh?a=1&a=2',
    headers: bearer(token), body: {} })).status, 400);
  const dup = await e.dispatch('RT073', { body: {}, headers: {
    authorization: `Bearer ${token}`,
    Authorization: 'Bearer other' } });
  assert.equal(dup.status, 400);
  const inBody = await e.dispatch('FN062',
    { headers: bearer(token), body: { stepUpTicket: 'x'.repeat(43) } });
  assert.equal(inBody.status, 400);
  assert.equal(inBody.body.error, 'step-up-ticket-in-body');
  const getBody = await e.dispatch('RT003',
    { headers: bearer(token), route: '/api/auction-resonance',
      method: 'GET', body: { role: 'edit' } });
  assert.equal(getBody.status, 400);
});

test('业务拒绝不透传、结果脱敏；未定版白名单 501 如实', async () => {
  const { e } = makeEntry({ handlers: {
    RT073: async () => ({ ok: false, password: 'p', data: 'leak' }),
    RT016: async () => ({ ok: true, token: 't', value: 1 }),
  } });
  const { token } = await login(e);
  const rej = await e.dispatch('RT073',
    { headers: bearer(token), body: {} });
  assert.equal(rej.status, 422);
  assert.equal(JSON.stringify(rej.body).includes('leak'), false);
  const ok = await e.dispatch('RT016',
    { headers: bearer(token), route: '/api/fast-stock-moves/watch',
      method: 'GET' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.result.value, 1);
  assert.equal(ok.body.result.token, undefined);
  const unfinalized = makeEntry({ whitelist: null });
  const t2 = (await login(unfinalized.e)).token;
  const r = await unfinalized.e.dispatch('RT073',
    { headers: bearer(t2), body: {} });
  assert.equal(r.status, 501);
  assert.equal(r.body.error, 'whitelist-not-finalized');
});

test('describe/acceptanceReport 缺口如实，签收增量恒 0', async () => {
  const { e } = makeEntry({ handlers: {} });
  const d = e.describe();
  assert.equal(d.authBinding, 'constructed-same-instance');
  assert.equal(d.handlersMissing.length, 51);
  const report = e.acceptanceReport();
  assert.equal(report.structureReady, false);
  assert.ok(report.gaps.some(x =>
    x.startsWith('business-handlers-missing:')));
  assert.ok(report.gaps.includes('stepup-ledger-memory-isolated'));
  assert.ok(report.gaps.includes('preauth-store-memory-isolated'));
  assert.equal(report.signoffDelta, 0);
  assert.equal(report.acceptance, 'not-formally-accepted');
  const full = makeEntry().e.acceptanceReport();
  assert.deepEqual(full.gaps.sort(),
    ['preauth-store-memory-isolated', 'stepup-ledger-memory-isolated']);
});

test('wave04/07：伪造 preauth 不再入场，真实门登录签会话，RT095 三面恒拒', async () => {
  const auth = createServerAuth({ ownerSubject: 'iso-edit', secret: SECRET });
  // 此前以 fake attempt 回包逐项测形状守卫；07 品牌化后伪造门
  // 构造期即拒绝，形状守卫保留为纵深防御，真实门回包恒合规。
  for (const fake of [
    { ok: true, status: 403 }, { ok: true, purpose: 'trust' },
  ]) assert.throws(() => entry.createP2bServerEntry({ auth,
    preauth: { attempt: async () => fake, describe: () => ({}) },
    handlers: {} }), /伪造 attempt/);
  const { e } = makeEntry({ handlers: {} });
  const ok = await login(e);
  assert.equal(ok.session.sub, 'iso-edit');
  assert.deepEqual(ok.session.accountIds, ['iso-iso-edit']);
  assert.equal((await e.dispatch('RT095',
    { clientKey: 'c', body: {} })).status, 403);
  assert.equal((await e.issueStepUp('RT095',
    { headers: bearer(ok.token), proof: 'otp-ok' })).status, 403);
  const gate = pre.createPreauthGate({ handlers: preauthHandlers() });
  assert.equal((await gate.attempt({ id: 'RT095',
    route: '/api/shortline', method: 'GET', clientKey: 'c',
    body: {} })).status, 403);
});

// P2-B 内部 7 预认证窄入口 + 与 51/step-up 隔离回归：
// 精确 7 条不扩面（RT095/T/A/51 拒绝）、限速、一次性用途
// 绑定票据（重放/串用途/串 client/过期/烧票/并发 claim）、
// forgot 防枚举同形、handler 回包防自报扩权、敏感值不落账/
// 不回显/不进审计、预认证票与 step-up 票互不可用。
import test from 'node:test';
import assert from 'node:assert/strict';
const pre = await import('../server/muse-server-preauth.mjs');
const guard = await import('../public/nova/muse-p2b-permission-guard.mjs');
const perm = await import('../server/muse-server-permission.mjs');
const { createServerAuth } = await import('../server/muse-server-auth.mjs');

const SECRET = 'test-secret-0123456789-abcdefghij-KLMNOP';
const IDS = ['FN068', 'FN069', 'FN070', 'FN071',
  'FN073', 'FN074', 'FN075'];
function handlers(over = {}) {
  return {
    FN068: async c => c.credential === 'pw-right'
      ? { ok: true, subject: 'owner', role: 'edit' } : { ok: false },
    FN069: async () => ({ ok: true, subject: 'owner', role: 'edit' }),
    FN070: async () => ({ ok: true, subject: 'owner', role: 'edit' }),
    FN071: async c => c.credential === 'CODE-1'
      ? { ok: true, subject: 'owner', role: 'edit' } : { ok: false },
    FN073: async c => c.masked.startsWith('138')
      ? { ok: true, subject: 'owner' } : { ok: false },
    FN074: async c => c.credential === '123456' &&
        c.subject === 'owner'
      ? { ok: true } : { ok: false },
    FN075: async c => c.credential.length >= 8
      ? { ok: true } : { ok: false },
    ...over,
  };
}
const gate = (opts = {}) =>
  pre.createPreauthGate({ handlers: handlers(), ...opts });
const att = (g, id, body, clientKey = 'client-1') => {
  const s = pre.PREAUTH_SPEC_BY_ID[id];
  return g.attempt({ id, route: s.route, method: s.method,
    clientKey, body });
};

test('真源对齐：7 条与 guard 预认证表一致，51/阻断口径不变', () => {
  assert.deepEqual(pre.PREAUTH_SPECS.map(s => s.id), IDS);
  assert.deepEqual([...guard.P2B_PREAUTH_IDS], IDS);
  for (const s of pre.PREAUTH_SPECS) {
    assert.deepEqual(
      { action: s.action, route: s.route, method: s.method },
      guard.P2B_PREAUTH_ACTIONS[s.id]);
    assert.ok(guard.P2B_BLOCKED_IDS.includes(s.id), s.id);
    assert.ok(!Object.hasOwn(guard.P2B51_TRUTH_SPEC_BY_ID, s.id), s.id);
    // 前端契约仍 fail-closed，不因 server 承接面放行
    assert.equal(guard.p2bContract(s.id,
      { purpose: s.purposes[0], authenticated: false }).ok, false);
  }
  assert.equal(guard.P2B_CONTRACT_COUNTS.blocked, 18);
  assert.equal(guard.P2B51_TRUTH_SPECS.length, 51);
});

test('窄入口不扩面：RT095/T/A/51/未知/错路由方法恒拒绝，handler 表扩面构造抛错', async () => {
  const g = gate();
  const rt = await g.attempt({ id: 'RT095', route: '/api/shortline',
    method: 'GET', clientKey: 'c',
    body: { purpose: 'unlock', credential: 'x' } });
  assert.equal(rt.allow, false);
  assert.equal(rt.reason, 'rt095-pending-ruling');
  for (const id of ['RT094', 'RT027', 'RT030', 'RT009', 'FN051',
    'fn068', 'FN072', null, 42]) {
    const r = await g.attempt({ id, route: '/api/lock/unlock',
      method: 'POST', clientKey: 'c',
      body: { purpose: 'unlock', credential: 'pw-right' } });
    assert.equal(r.allow, false, String(id));
  }
  for (const args of [
    { route: '/api/lock/unlock/', method: 'POST' },
    { route: '/api/lock/unlock?x=1', method: 'POST' },
    { route: '/api/lock/unlock', method: 'GET' },
    { route: '/api/lock/unlock', method: 'post' },
  ]) {
    const r = await g.attempt({ id: 'FN068', clientKey: 'c',
      body: { purpose: 'unlock', credential: 'pw-right' }, ...args });
    assert.equal(r.allow, false, JSON.stringify(args));
  }
  assert.throws(() => pre.createPreauthGate(
    { handlers: { RT095: async () => ({ ok: true }) } }), /窄入口外/);
  assert.throws(() => pre.createPreauthGate(
    { handlers: { FN068: 'yes' } }), /须为函数/);
  // 未注入 handler 恒 501，不开匿名入口
  const bare = pre.createPreauthGate();
  const r = await att(bare, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' });
  assert.equal(r.status, 501);
  assert.equal(r.reason, 'preauth-handler-not-configured');
  assert.deepEqual(bare.describe().handlersConfigured, []);
  assert.equal(bare.describe().rt095, 'blocked-pending-ruling');
});

test('登录类闭环：unlock/trust/setup/redeem 成功只回 subject/role 不签会话', async () => {
  const g = gate();
  const ok = await att(g, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' });
  assert.equal(ok.ok, true); assert.equal(ok.subject, 'owner');
  assert.equal(ok.role, 'edit'); assert.equal(ok.sessionIssued, false);
  assert.equal(ok.acceptance, 'not-formally-accepted');
  assert.ok(!JSON.stringify(ok).includes('pw-right'));
  const bad = await att(g, 'FN068',
    { purpose: 'unlock', credential: 'pw-wrong' }, 'client-2');
  assert.equal(bad.status, 401);
  assert.equal(bad.reason, 'credential-rejected');
  assert.equal((await att(g, 'FN069',
    { purpose: 'trust', deviceId: 'device-12345678' })).ok, true);
  assert.equal((await att(g, 'FN070',
    { purpose: 'setup', confirm: true, credential: 'new-pw-123' })).ok,
    true);
  const redeem = await att(g, 'FN071',
    { purpose: 'redeem', credential: 'CODE-1' });
  assert.equal(redeem.ok, true); assert.equal(redeem.role, 'edit');
});

test('body 严格域：自报 role/未知键/访问器/错用途/明文多余字段全拒且不调 handler', async () => {
  let calls = 0;
  const g = pre.createPreauthGate({ handlers: handlers({
    FN068: async () => { calls++; return { ok: true,
      subject: 'owner', role: 'edit' }; },
  }) });
  const cases = [
    { purpose: 'unlock', credential: 'x', role: 'edit' },
    { purpose: 'unlock', credential: 'x', authenticated: true },
    { purpose: 'redeem', credential: 'x' },
    { purpose: 'unlock' },
    { purpose: 'unlock', credential: '' },
    { purpose: 'unlock', credential: 123456 },
    { purpose: 'unlock', credential: 'x'.repeat(257) },
    null, [], 'unlock',
  ];
  for (const [i, body] of cases.entries()) {
    const r = await att(g, 'FN068', body, `c-${i}`);
    assert.equal(r.allow, false, JSON.stringify(body));
    assert.equal(r.reason, 'invalid-request');
  }
  const accessor = { purpose: 'unlock' };
  Object.defineProperty(accessor, 'credential',
    { enumerable: true, get: () => 'pw-right' });
  assert.equal((await att(g, 'FN068', accessor, 'c-acc')).allow, false);
  assert.equal(calls, 0);
  // trust/setup/forgot 域
  assert.equal((await att(g, 'FN069',
    { purpose: 'trust', deviceId: 'short' })).allow, false);
  assert.equal((await att(g, 'FN070',
    { purpose: 'setup', confirm: 'true', credential: 'x' })).allow,
    false);
  assert.equal((await att(g, 'FN073',
    { purpose: 'forgot', masked: '13800138000' })).allow, false);
});

test('handler 回包防自报：admin/token/executed/缺 subject/抛错全 fail-closed', async () => {
  const mk = fn => pre.createPreauthGate(
    { handlers: handlers({ FN068: fn }) });
  for (const fn of [
    async () => ({ ok: true, subject: 'owner', role: 'admin' }),
    async () => ({ ok: true, subject: 'owner', role: 'edit',
      token: 'abc' }),
    async () => ({ ok: true, subject: 'owner', role: 'edit',
      executed: true }),
    async () => ({ ok: true, role: 'edit' }),
    async () => ({ ok: 'true', subject: 'owner', role: 'edit' }),
    async () => null,
  ]) {
    const r = await att(mk(fn), 'FN068',
      { purpose: 'unlock', credential: 'x' });
    assert.equal(r.allow, false);
    assert.equal(r.reason, 'handler-invalid-result');
    assert.ok(!JSON.stringify(r).includes('abc'));
  }
  const thrown = await att(mk(async () => {
    throw new Error('db down pw-right');
  }), 'FN068', { purpose: 'unlock', credential: 'pw-right' });
  assert.equal(thrown.status, 503);
  assert.ok(!JSON.stringify(thrown).includes('pw-right'));
});

test('限速：per-client 与全局双限、畸形载荷计数、窗过期恢复、配置不可关闭', async () => {
  let t = 1766100000000;
  const g = gate({ now: () => t, perClientLimit: 3, globalLimit: 5,
    windowMs: 60000 });
  for (let i = 0; i < 3; i++)
    assert.equal((await att(g, 'FN068',
      { purpose: 'unlock', credential: 'wrong' }, 'attacker')).status,
      401);
  const limited = await att(g, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' }, 'attacker');
  assert.equal(limited.status, 429);
  assert.equal(limited.reason, 'rate-limited');
  assert.ok(limited.retryAfterMs > 0);
  // 全局限：换 clientKey 凑满 5 后新 client 也拒绝
  await att(g, 'FN068', { purpose: 'unlock', credential: 'wrong' }, 'b');
  await att(g, 'FN068', { purpose: 'unlock', credential: 'wrong' }, 'c');
  assert.equal((await att(g, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' }, 'fresh')).status, 429);
  // 其它条目独立计数
  assert.equal((await att(g, 'FN071',
    { purpose: 'redeem', credential: 'CODE-1' }, 'attacker')).ok, true);
  t += 60001;
  assert.equal((await att(g, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' }, 'attacker')).ok, true);
  // 畸形载荷也计数：3 次畸形后合法请求被限速
  const g2 = gate({ perClientLimit: 3 });
  for (let i = 0; i < 3; i++)
    await att(g2, 'FN068', { purpose: 'unlock' }, 'probe');
  assert.equal((await att(g2, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' }, 'probe')).status, 429);
  assert.throws(() => gate({ perClientLimit: 0 }), /越界/);
  assert.throws(() => gate({ perClientLimit: Infinity }), /越界/);
  assert.throws(() => gate({ globalLimit: 10000 }), /越界/);
});

test('forgot 防枚举同形 + verify->reset 票据链单次消费', async () => {
  const g = gate();
  const real = await att(g, 'FN073',
    { purpose: 'forgot', masked: '138****8000' }, 'client-a');
  const decoy = await att(g, 'FN073',
    { purpose: 'forgot', masked: '199****0000' }, 'client-b');
  for (const r of [real, decoy]) {
    assert.equal(r.status, 202); assert.equal(r.ok, true);
    assert.match(r.ticket, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(r.sessionIssued, false);
  }
  assert.deepEqual(Object.keys(real).sort(), Object.keys(decoy).sort());
  assert.ok(!JSON.stringify(real).includes('owner'));
  // decoy 票验码必拒
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: decoy.ticket, credential: '123456' },
    'client-b')).allow, false);
  // 串 client 用真票拒绝且不烧票
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: real.ticket, credential: '123456' },
    'client-evil')).reason, 'ticket-denied');
  // 错码计尝试不烧（上限内），对码成功签 reset 票
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: real.ticket, credential: '000000' },
    'client-a')).reason, 'credential-rejected');
  const verified = await att(g, 'FN074',
    { purpose: 'forgot', ticket: real.ticket, credential: '123456' },
    'client-a');
  assert.equal(verified.ok, true);
  assert.match(verified.nextTicket, /^[A-Za-z0-9_-]{43}$/);
  // verify 票重放拒绝
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: real.ticket, credential: '123456' },
    'client-a')).reason, 'ticket-denied');
  // reset 票不能串到 verify、verify 票不能串到 reset
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: verified.nextTicket,
      credential: '123456' }, 'client-a')).reason, 'ticket-denied');
  const reset = await att(g, 'FN075',
    { purpose: 'reset-password', ticket: verified.nextTicket,
      credential: 'brand-new-pw' }, 'client-a');
  assert.equal(reset.ok, true); assert.equal(reset.subject, 'owner');
  assert.equal((await att(g, 'FN075',
    { purpose: 'reset-password', ticket: verified.nextTicket,
      credential: 'brand-new-pw' }, 'client-a')).reason, 'ticket-denied');
});

test('票据隔离：串用途/过期/烧票/并发 claim/handler 抛错不复活', async () => {
  let t = 1766100000000;
  const g = gate({ now: () => t, maxTicketAttempts: 2,
    perClientLimit: 20, globalLimit: 200 });
  // 可信签票：bind-phone 用途不能串 forgot/reset
  const issued = g.issueTicket({ id: 'FN074', purpose: 'bind-phone',
    subject: 'owner', clientKey: 'client-1' });
  assert.equal(issued.ok, true);
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: issued.ticket, credential: '123456' }))
    .reason, 'ticket-denied');
  assert.equal((await att(g, 'FN074',
    { purpose: 'bind-phone', ticket: issued.ticket,
      credential: '123456' })).ok, true);
  // 非票据条目/RT095 不可签票
  for (const args of [
    { id: 'FN068', purpose: 'unlock', subject: 'owner' },
    { id: 'RT095', purpose: 'forgot', subject: 'owner' },
    { id: 'FN074', purpose: 'reset-password', subject: 'owner' },
    { id: 'FN075', purpose: 'forgot', subject: 'owner' },
  ]) assert.equal(g.issueTicket(args).ok, false, JSON.stringify(args));
  // 过期拒绝
  const exp = g.issueTicket({ id: 'FN074', purpose: 'forgot',
    subject: 'owner', ttlMs: 1000 });
  t += 1001;
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: exp.ticket, credential: '123456' }))
    .reason, 'ticket-denied');
  t -= 1001;
  // 错码达上限烧票，对码也不再放行
  const burn = g.issueTicket({ id: 'FN074', purpose: 'forgot',
    subject: 'owner' });
  for (let i = 0; i < 2; i++)
    await att(g, 'FN074', { purpose: 'forgot', ticket: burn.ticket,
      credential: '000000' });
  assert.equal((await att(g, 'FN074',
    { purpose: 'forgot', ticket: burn.ticket, credential: '123456' }))
    .reason, 'ticket-denied');
  // 并发同票只一进 handler
  let inHandler = 0, maxIn = 0;
  const g2 = pre.createPreauthGate({ handlers: handlers({
    FN074: async () => { inHandler++; maxIn = Math.max(maxIn, inHandler);
      await new Promise(r => setTimeout(r, 20)); inHandler--;
      return { ok: true }; },
  }) });
  const race = g2.issueTicket({ id: 'FN074', purpose: 'bind-phone',
    subject: 'owner' });
  const results = await Promise.all([0, 1].map(() =>
    att(g2, 'FN074', { purpose: 'bind-phone', ticket: race.ticket,
      credential: '123456' })));
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(maxIn, 1);
  // handler 抛错票据留 claimed 不复活
  const g3 = pre.createPreauthGate({ handlers: handlers({
    FN074: async () => { throw new Error('channel down'); },
  }) });
  const stuck = g3.issueTicket({ id: 'FN074', purpose: 'forgot',
    subject: 'owner' });
  assert.equal((await att(g3, 'FN074',
    { purpose: 'forgot', ticket: stuck.ticket, credential: '123456' }))
    .status, 503);
  assert.equal((await att(g3, 'FN074',
    { purpose: 'forgot', ticket: stuck.ticket, credential: '123456' }))
    .reason, 'ticket-denied');
});

test('账本：持久化共享单次、篡改 fail-closed、只存哈希、审计无敏感值', async () => {
  const store = pre.createMemoryPreauthStore();
  assert.throws(() => pre.createPreauthGate({ store }), /recordSecret/);
  const noCas = { get: () => null, set: () => {}, delete: () => {},
    size: () => 0 };
  assert.throws(() => pre.createPreauthGate(
    { store: noCas, recordSecret: SECRET }), /compareAndSet/);
  const logs = [];
  const g1 = pre.createPreauthGate({ handlers: handlers(), store,
    recordSecret: SECRET, logger: e => logs.push(e) });
  const g2 = pre.createPreauthGate({ handlers: handlers(), store,
    recordSecret: SECRET });
  assert.equal(g1.describe().mode, 'persistent-store-atomic');
  const forgot = await att(g1, 'FN073',
    { purpose: 'forgot', masked: '138****8000' }, 'client-secret-ip');
  assert.equal(forgot.ok, true);
  const stored = JSON.stringify(store.entries());
  // subject 为内部主体 id 如会话账本明文绑定；票据/client/masked 不落账
  for (const secret of [forgot.ticket, 'client-secret-ip',
    '138****8000'])
    assert.ok(!stored.includes(secret), secret);
  // 跨实例消费一次，另一实例重放拒绝
  assert.equal((await att(g2, 'FN074',
    { purpose: 'forgot', ticket: forgot.ticket, credential: '123456' },
    'client-secret-ip')).ok, true);
  assert.equal((await att(g1, 'FN074',
    { purpose: 'forgot', ticket: forgot.ticket, credential: '123456' },
    'client-secret-ip')).allow, false);
  // 篡改限速记录不重置计数：改 count 为 0 后 MAC 拒绝 503
  const g3 = pre.createPreauthGate({ handlers: handlers(), store,
    recordSecret: SECRET, perClientLimit: 20, globalLimit: 200 });
  await att(g3, 'FN068', { purpose: 'unlock', credential: 'wrong' },
    'tamper-client');
  const [[rKey, rRec]] = store.entries()
    .filter(([, r]) => r.kind === 'rate' && r.id === 'FN068' &&
      r.count >= 1);
  store.set(rKey, { ...rRec, count: 0 });
  assert.equal((await att(g3, 'FN068',
    { purpose: 'unlock', credential: 'pw-right' }, 'tamper-client'))
    .status, 503);
  // 审计/日志无敏感值
  const auditText = JSON.stringify([g1.auditTrail(), logs]);
  for (const secret of [forgot.ticket, 'client-secret-ip',
    '138****8000', '123456', 'owner'])
    assert.ok(!auditText.includes(secret), secret);
  assert.ok(g1.auditTrail().length >= 2);
});

test('与 51/step-up 隔离：预认证票不当 step-up、step-up 票不当预认证', async () => {
  const auth = createServerAuth({ ownerSubject: 'owner', secret: SECRET });
  const { token } = auth.createSession({ sub: 'owner', role: 'edit' });
  const headers = { authorization: `Bearer ${token}` };
  const entries = perm.whitelistTemplate().map(e => {
    const spec = guard.P2B51_TRUTH_SPEC_BY_ID[e.id];
    const pair = spec.pairs.find(p => p.route === e.route &&
      p.method === e.method);
    return { ...e, roles: [...(pair ? pair.maxRoles : spec.maxRoles)] };
  });
  const backend = perm.createBackendPermission({ auth,
    whitelist: { entries, version: 'test-v1' } });
  const g = gate();
  const preTicket = g.issueTicket({ id: 'FN075',
    purpose: 'reset-password', subject: 'owner' }).ticket;
  // 预认证票呈给 51 step-up 条目拒绝
  const cross1 = backend.authorize({ headers, id: 'FN057',
    route: '/api/lock/revoke', method: 'POST',
    stepUpTicket: preTicket });
  assert.equal(cross1.allow, false);
  assert.equal(cross1.reason, 'step-up-denied');
  // step-up 票呈给预认证 FN075 拒绝
  const stepUp = backend.issueStepUp({ headers, id: 'FN057',
    route: '/api/lock/revoke', method: 'POST' });
  assert.equal(stepUp.ok, true);
  assert.equal((await att(g, 'FN075',
    { purpose: 'reset-password', ticket: stepUp.ticket,
      credential: 'brand-new-pw' })).reason, 'ticket-denied');
  // 两边合法票据仍各自可用（隔离不误杀）
  assert.equal((await att(g, 'FN075',
    { purpose: 'reset-password', ticket: preTicket,
      credential: 'brand-new-pw' })).ok, true);
  assert.equal(backend.authorize({ headers, id: 'FN057',
    route: '/api/lock/revoke', method: 'POST',
    stepUpTicket: stepUp.ticket }).allow, true);
  // 51 后端对预认证编号与 RT095 仍拒绝
  for (const id of [...IDS, 'RT095']) {
    const r = backend.authorize({ headers, id,
      route: '/api/lock/unlock', method: 'POST' });
    assert.equal(r.allow, false, id);
  }
});

test('wave04 原反例：单 client 洪泛不烧全局配额，他人不被锁死', async () => {
  let calls = 0;
  const g = pre.createPreauthGate({ handlers: {
    FN068: async () => { calls++; return { ok: false }; } } });
  const body = { purpose: 'unlock', credential: 'x' };
  for (let i = 0; i < 35; i++)
    await att(g, 'FN068', body, 'attacker');
  assert.equal(calls, 5, 'per-client 上限后 handler 不再进');
  const victim = await att(g, 'FN068', body, 'victim');
  assert.equal(victim.status, 401,
    'victim 自身配额未用，不应被单 client 洪泛锁成 429');
  assert.equal(victim.reason, 'credential-rejected');
  assert.equal(calls, 6);
});

// P2-B 路由权限契约永久回归：显式五字段、规范形、键白名单、fail-closed。
import test from 'node:test';
import assert from 'node:assert/strict';
const m = await import('../public/nova/muse-p2b-route.mjs');
const { p2bRouteContract: c } = m;
const base = (over = {}) => ({
  route: '/api/reference-strategy-stats', method: 'GET',
  role: 'edit', sessionRole: 'edit', authenticated: true, ...over,
});

test('覆盖：简单45+中等34=79 互斥，RT095 与非路由条目不在表内', () => {
  assert.deepEqual(m.P2B_ROUTE_COUNTS, { simple: 45, contract: 34, total: 79 });
  assert.equal(new Set(m.P2B_ROUTE_IDS).size, 79);
  assert.equal(m.isP2bRouteId('RT095'), false);
  assert.equal(m.isP2bRouteId('C13'), false);
  assert.ok(Object.isFrozen(m.P2B_ROUTE_IDS));
  for (const id of ['RT095', 'C13', 'FN051', 'rt052', ' RT052', '', 52, null, undefined])
    assert.equal(c(id, base()).state, 'rejected', String(id));
});

test('仅所有者最高 partial，原查看条件已取消，T 字母仍待裁决', () => {
  const view = (over = {}) => base({ role: 'view', sessionRole: 'view', ...over });
  assert.equal(c('RT052', view()).state, 'rejected');
  const ok = c('RT052', base());
  assert.equal(ok.state, 'partial'); assert.equal(ok.ok, false);
  assert.equal(ok.acceptance, 'not-formally-accepted');
  assert.equal(ok.contract, 'p2b-route-v1');
  // E 类：view 拒绝、edit partial
  const e = { route: '/api/research/news-evidence', method: 'GET' };
  assert.equal(c('RT076', view(e)).state, 'rejected');
  assert.equal(c('RT076', base({ ...e, role: 'edit', sessionRole: 'edit' })).state, 'partial');
  // M/E 同路由按 method 分字母：原 view 读写均拒绝，所有者保留读写
  const mm = { route: '/api/auction-resonance' };
  assert.equal(c('RT003', base(mm)).state, 'partial');
  assert.equal(c('RT003', view(mm)).state, 'rejected');
  assert.equal(c('RT003', view({ ...mm, method: 'POST' })).state, 'rejected');
  assert.equal(c('RT003', base({ ...mm, method: 'POST', role: 'edit', sessionRole: 'edit' })).state, 'partial');
  // T 字母不擅自等同 edit，fail-closed
  const t = c('RT094', base({ route: '/api/settings/feishu', role: 'edit', sessionRole: 'edit' }));
  assert.equal(t.state, 'rejected'); assert.equal(t.computed.pending, 'letter-definition');
  // mod0912 路由：对载荷 partial（未入白名单如实），view 拒绝
  assert.equal(c('RT025', base({ route: '/api/learn-status', role: 'edit', sessionRole: 'edit' })).state, 'partial');
  assert.equal(c('RT025', view({ route: '/api/learn-status' })).state, 'rejected');
});

test('五字段必填不推定：逐一缺失即 missing', () => {
  for (const k of m.P2B_ROUTE_REQUIRED_FIELDS) {
    const p = base(); delete p[k];
    const r = c('RT052', p);
    assert.equal(r.state, 'missing', k);
    assert.deepEqual(r.computed.missingFields, [k], k);
  }
  assert.equal(c('RT052', {}).computed.missingFields.length, 5);
});

test('身份 fail-closed：authenticated 非 true、session 不一致、角色非规范形', () => {
  for (const v of [false, 'true', 1, null])
    assert.equal(c('RT052', base({ authenticated: v })).state, 'rejected', String(v));
  assert.equal(c('RT052', base({ sessionRole: 'view' })).state, 'rejected');
  for (const role of ['EDIT', ' edit', 'edit ', 'view', 'admin', 'unknown', '', 1, ['view']])
    assert.equal(c('RT052', base({ role, sessionRole: role })).state, 'rejected', String(role));
});

test('method/route 只认规范形：小写、空格、数组、query、编码、穿越全拒', () => {
  for (const method of ['get', ' GET', 'GET ', ['GET'], 123, '', 'DELETE', 'POST'])
    assert.equal(c('RT052', base({ method })).state, 'rejected', String(method));
  const r0 = '/api/reference-strategy-stats';
  for (const route of [r0 + '?x=1', r0 + '#f', r0 + '/', '/api//reference-strategy-stats',
    '/api/%72eference-strategy-stats', '/api/../api/reference-strategy-stats',
    '/api/./reference-strategy-stats', '\\api\\reference-strategy-stats',
    ' ' + r0, r0 + ' ', '/api/state', 123, ['/api/state'], null])
    assert.equal(c('RT052', base({ route })).state, 'rejected', String(route));
});

test('键白名单：自报结论/敏感键夹带拒绝且原值不回显', () => {
  for (const [k, v] of [['executed', true], ['ok', true], ['allow', true],
    ['state', 'executed'], ['token', 'SECRET-CANARY-123'], ['webhookUrl', 'https://x']]) {
    const r = c('RT052', base({ [k]: v }));
    assert.equal(r.state, 'rejected', k);
    assert.ok(!JSON.stringify(r).includes('SECRET-CANARY-123'), k);
  }
  const polluted = JSON.parse(JSON.stringify(base()).replace('}', ',"__proto__":{"x":1}}'));
  assert.equal(c('RT052', polluted).state, 'rejected');
  assert.equal({}.x, undefined);
});

test('载荷形状：非普通对象/符号键/访问器拒绝，getter 不触发', () => {
  for (const p of [null, undefined, 'x', 1, [], new Map(), new Set(), new Date()])
    assert.equal(c('RT052', p).state, 'rejected', String(p));
  assert.equal(c('RT052', { ...base(), [Symbol('s')]: 1 }).state, 'rejected');
  let hits = 0;
  const evil = base();
  Object.defineProperty(evil, 'route', { get() { hits++; return '/api/reference-strategy-stats'; } });
  assert.equal(c('RT052', evil).state, 'rejected');
  assert.equal(hits, 0);
  // 无原型普通对象可判（不误杀）
  assert.equal(c('RT052', Object.assign(Object.create(null), base())).state, 'partial');
});

test('专用业务路由 RT077/RT103：业务字段白名单内可判，白名单外拒绝', () => {
  const obs = base({ route: '/api/research/observe-stock', method: 'POST',
    role: 'edit', sessionRole: 'edit', code: '600000', source: 'manual', observedAt: 1000, now: 2000 });
  assert.equal(c('RT077', obs).state, 'partial');
  assert.equal(c('RT077', { ...obs, token: 'SECRET-CANARY-123' }).state, 'rejected');
  const push = base({ route: '/api/test-push', method: 'POST', role: 'edit', sessionRole: 'edit',
    channelId: 'ch1', channelKind: 'private', confirm: true, idempotencyKey: 'k1' });
  assert.equal(c('RT103', push).state, 'partial');
  assert.equal(c('RT103', { ...push, channelKind: 'public' }).state, 'rejected');
  assert.equal(c('RT103', { ...push, confirm: false }).state, 'rejected');
  // 业务字段串到普通路由同样拒绝
  assert.equal(c('RT052', base({ code: '600000' })).state, 'rejected');
});

test('全表垃圾载荷扫：79 条无一 ok/executed，恒 not-formally-accepted', () => {
  for (const id of m.P2B_ROUTE_IDS) {
    for (const p of [{}, base({ route: '/api/state', method: 'DELETE' }),
      base({ authenticated: false }), base({ executed: true })]) {
      const r = c(id, p);
      assert.equal(r.ok, false, id);
      assert.notEqual(r.state, 'executed', id);
      assert.equal(r.acceptance, 'not-formally-accepted', id);
    }
  }
});

test('弱 ok 原反例复跑：弱真/弱假自报 ok 与弱 authenticated 全拒，ok 恒 Object.is false', () => {
  // 原反例：ok=0/''/null/'false' 等弱假、1/'true'/{} 等弱真夹带，
  // 不得以「ok 非 false 即通过」或真值判定放行（白名单 + Object.is 双堵）
  for (const v of [0, '', null, 'false', 1, 'true', {}, [], true, false]) {
    const r = c('RT052', base({ ok: v }));
    assert.equal(r.state, 'rejected', `ok=${JSON.stringify(v)}`);
    assert.ok(Object.is(r.ok, false), `ok=${JSON.stringify(v)}`);
  }
  for (const v of [1, 'true', {}, [], 'yes'])
    assert.equal(c('RT052', base({ authenticated: v })).state, 'rejected', String(v));
  assert.ok(Object.is(c('RT052', base()).ok, false));
});

test('Object.is 一致性：源码无弱 ok 判定（===false/!==true/!x.ok 真值）', async () => {
  const { readFileSync } = await import('node:fs');
  const s = readFileSync(new URL('../public/nova/muse-p2b-route.mjs', import.meta.url), 'utf8');
  const code = s.split('\n').filter(l => !l.trimStart().startsWith('//')).join('\n');
  assert.ok(!/\bok\s*(===|!==)\s*(false|true)/.test(code), '仍有 ok===/!== 布尔弱判定');
  assert.ok(!/!\s*[\w$]+(?:\?*\.\w+)*\.ok\b/.test(code), '仍有 !x.ok 真值判定');
  assert.ok(!/\.ok\s*(==|!=)(?!=)/.test(code), '仍有 ok 宽松等价判定');
  assert.ok(code.includes('Object.is(r.ok, false)'), '委托 ok 须 Object.is 核');
  assert.ok(code.includes('Object.is(payload.authenticated, true)'), 'authenticated 须 Object.is 核');
});

test('委托 computed 自报结论深扫：嵌套弱 ok/executed 命中，恒 false 不误杀', () => {
  const f = m.computedSelfReportKey;
  for (const bad of [{ ok: true }, { ok: 1 }, { ok: 'true' }, { nested: { executed: true } },
    { rows: [{ allow: 1 }] }, { state: 'executed' }, { countsAsReal: 'yes' },
    { deep: { deeper: [{ success: {} }] } }])
    assert.ok(f(bad), JSON.stringify(bad));
  for (const good of [null, {}, { ok: false }, { executed: false, allow: false },
    { route: '/api/state', letter: 'V' }, { state: 'partial' }])
    assert.equal(f(good), null, JSON.stringify(good));
  const cyc = { route: '/api/state' }; cyc.self = cyc;
  assert.equal(f(cyc), null);
  // 公开行为：79 条 computed 不夹带自报结论键
  for (const id of m.P2B_ROUTE_IDS)
    assert.equal(f(c(id, base()).computed), null, id);
});

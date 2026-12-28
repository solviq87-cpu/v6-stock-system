import { ownerWriteSession } from './muse-owner-session.mjs';
// 五级验证四级否决退回整改回归锁定（开发员工级）：逐项对应必修 P0 1-10。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  dispatchBinding, bindingDispatchSummary, bindingCoverage, permissionFor,
  createRequestLayer, createStore, writeReadback, stripSensitive,
  EDIT_ONLY_ROUTES as RUNTIME_EDIT,
} from '../public/nova/muse-wiring-runtime.mjs';
import { EDIT_ONLY_ROUTES as CARDS_EDIT, READ_ONLY_ROUTES } from '../public/nova/muse-wiring-cards.mjs';
import { classifyState, fetchCard } from '../public/nova/muse-wiring-batch1.mjs';
import { diagView, poolGenericState, fourteenView, paperView } from '../public/nova/muse-wiring-batch10.mjs';
import { safeDisplay } from '../public/nova/muse-wiring-batch12.mjs';
import { safeText, fieldView } from '../public/nova/muse-wiring-batch13.mjs';
import { maskSensitive as mask15 } from '../public/nova/muse-wiring-batch15.mjs';
import { maskSensitive as mask06, sanitizeLog } from '../public/nova/takeover-06.mjs';
import {
  strategyDashboardView, competitionView, ruleEvidenceView, klineFieldView,
} from '../public/nova/muse-wiring-module04.mjs';
import { boardShell } from '../public/nova/muse-wiring-stock.mjs';
import { poolBoard } from '../public/nova/muse-wiring-shell.mjs';
import { planWrite, executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { sellableQty, signoffGate, regressionVerdict, reconcileLedgers } from '../public/nova/takeover-04.mjs';

// 1 dispatchBinding 判定 + 空载荷分布 + 降级口径
test('P0-1 dispatch: 拒绝/缺失/抛错不报 executed，空载荷分布如实', () => {
  const sum = bindingDispatchSummary({});
  assert.equal(sum.total, 329);
  assert.equal(sum.handlerClasses, 43);
  assert.equal(sum.distribution.executed ?? 0, 0, '空载荷不得有 executed');
  assert.equal(Object.values(sum.distribution).reduce((a, b) => a + b, 0), 329);
  assert.match(sum.note, /语义映射/);
  assert.equal(bindingCoverage().handlerClasses, 43);
  // 各类 handler 空载荷样本
  assert.equal(dispatchBinding('MD04', {}).state, 'missing');       // classifyState -> 'missing'
  assert.equal(dispatchBinding('FN022', {}).state, 'missing');     // reconcile ok:false
  assert.equal(dispatchBinding('C13', {}).state, 'missing');       // rolePermission allowed:false
  assert.equal(dispatchBinding('C07', {}).state, 'missing');       // receipt ok:false
  assert.equal(dispatchBinding('UI06', {}).state, 'missing');      // acceptResponse false
  assert.notEqual(dispatchBinding('17.a', {}).state, 'executed');   // judgeEvidence 抛错/缺失
  assert.equal(dispatchBinding('NOPE', {}).state, 'unbound');
  for (const id of ['MD04', 'FN022', 'C13', 'UI06']) {
    assert.equal(dispatchBinding(id, {}).ok, false, id);
  }
});

// 2 permissionFor 白名单默认拒绝 + 单一真源
test('P0-2 permissionFor: 未知路由/方法拒绝，旧 view 一律拒绝，edit 仅白名单写', () => {
  assert.equal(RUNTIME_EDIT, CARDS_EDIT, 'EDIT_ONLY 须同一真源对象');
  assert.equal(permissionFor('view', 'GET', '/api/state').allow, false);
  assert.equal(permissionFor('view', 'GET', '/api/holdings').allow, false);
  assert.equal(permissionFor('view', 'GET', '/api/opportunity-radar/receiver').allow, false);
  assert.equal(permissionFor('edit', 'GET', '/api/holdings').allow, true);
  assert.equal(permissionFor('edit', 'POST', '/api/holdings').allow, true);
  assert.equal(permissionFor('view', 'POST', '/api/holdings').allow, false);
  assert.equal(permissionFor('view', 'POST', '/api/opportunity-radar/receiver').allow, false);
  assert.equal(permissionFor('edit', 'POST', '/api/test-push').allow, false);
  assert.equal(permissionFor('edit', 'GET', '/api/unknown-route').allow, false);
  assert.equal(permissionFor('edit', 'DELETE', '/api/holdings').allow, false);
  assert.equal(permissionFor('edit', 'PUT', '/api/holdings').allow, false);
  assert.equal(permissionFor('unknown', 'GET', '/api/state').allow, false);
  assert.equal(permissionFor(null, 'GET', '/api/state').allow, false);
  assert.equal(permissionFor('edit', 'GET', '/api/state?x=1').allow, true);
  assert.equal(permissionFor('edit', 'GET', '/api/state/extra').allow, false);
  for (const r of READ_ONLY_ROUTES) {
    assert.equal(permissionFor('view', 'GET', r).allow, false, r);
  }
});

// 3+7 请求层：去重含 role/gen、invalidate 默认生效、重试口径、401 精确、超时 abort
test('P0-7 request layer: dedupe role/gen, invalidate discards late, retry rules, 401 exact', async () => {
  // 去重含 role：同路由不同 role 不合并
  let n = 0;
  const slow = { api: async () => { n++; await new Promise(r => setTimeout(r, 15)); return { n }; } };
  const l1 = createRequestLayer(slow, { backoffMs: 1 });
  await Promise.all([
    assert.rejects(l1.api('/api/state', { role: 'view' }), /permission-denied/),
    l1.api('/api/state', { role: 'edit' }),
  ]);
  assert.equal(n, 1, '旧查看身份拒绝，仅所有者可请求');
  n = 0;
  await Promise.all([l1.api('/api/state', { role: 'edit' }), l1.api('/api/state', { role: 'edit' })]);
  assert.equal(n, 1, '同 role+gen 去重');

  // invalidate 默认生效：飞行中失效，晚到丢弃
  const l2 = createRequestLayer({ api: () => new Promise(r => setTimeout(() => r({ ok: 1 }), 30)) });
  const p = l2.api('/api/state', { role: 'edit' });
  l2.invalidate();
  await assert.rejects(p, /stale/);

  // GET 5xx 重试、429 不重试、4xx 不重试、POST 不重试
  let c503 = 0;
  const l3 = createRequestLayer({ api: async () => { c503++; if (c503 < 3) throw Object.assign(new Error('x'), { status: 503 }); return { ok: 1 }; } }, { backoffMs: 1 });
  assert.deepEqual(await l3.api('/api/state', { role: 'edit' }), { ok: 1 });
  assert.equal(c503, 3);
  let c429 = 0;
  const l4 = createRequestLayer({ api: async () => { c429++; throw Object.assign(new Error('x'), { status: 429 }); } }, { backoffMs: 1 });
  await assert.rejects(l4.api('/api/state', { role: 'edit' }));
  assert.equal(c429, 1, '429 不重试');
  let cPost = 0;
  const l5 = createRequestLayer({ api: async () => { cPost++; throw Object.assign(new Error('x'), { status: 503 }); } }, { backoffMs: 1 });
  await assert.rejects(l5.api('/api/holdings', { role: 'edit', method: 'POST', confirm: true, idempotencyKey: 'key-12345678', body: {} }));
  assert.equal(cPost, 1, 'POST 不重试');
  // 网络错误重试
  let cNet = 0;
  const l6 = createRequestLayer({ api: async () => { cNet++; if (cNet < 2) throw new TypeError('fetch failed'); return 1; } }, { backoffMs: 1 });
  assert.equal(await l6.api('/api/state', { role: 'edit' }), 1);

  // 401 精确：消息含 401 不清，403 不清，真 401 清代次并回调一次
  let unauth = 0;
  const l7 = createRequestLayer(
    { api: async () => { throw new Error('error 401 unauthorized in text'); } },
    { onUnauthorized: () => unauth++, backoffMs: 1 });
  const g0 = l7.generation();
  await assert.rejects(l7.api('/api/state', { role: 'edit' }));
  assert.equal(unauth, 0); assert.equal(l7.generation(), g0);
  const l8 = createRequestLayer(
    { api: async () => { throw Object.assign(new Error('no'), { status: 403 }); } },
    { onUnauthorized: () => unauth++, backoffMs: 1 });
  await assert.rejects(l8.api('/api/state', { role: 'edit' }));
  assert.equal(unauth, 0, '403 不清身份');
  const l9 = createRequestLayer(
    { api: async () => { throw Object.assign(new Error('no'), { status: 401 }); } },
    { onUnauthorized: () => unauth++, backoffMs: 1 });
  await assert.rejects(l9.api('/api/state', { role: 'edit' }));
  assert.equal(unauth, 1);
  assert.ok(l9.generation() > 0, '401 代次 bump');

  // 超时 abort 信号传给 client
  let aborted = false;
  const l10 = createRequestLayer({
    api: (route, opts) => new Promise((_, rej) => {
      opts.signal?.addEventListener('abort', () => { aborted = true; rej(new Error('aborted')); });
    }),
  }, { timeoutMs: 20, backoffMs: 1 });
  await assert.rejects(l10.api('/api/state', { role: 'edit' }), /timeout|aborted/);
  assert.equal(aborted, true);
});

// 4 假正常
test('P0-4 false-normal: ok/error/日期/身份缺失不 ready', async () => {
  assert.equal(classifyState({ data: { ok: false } }), 'error');
  assert.equal(classifyState({ data: { error: 'x', rows: [1] } }), 'error');
  assert.equal(classifyState({ data: { allowed: false } }), 'permission');
  assert.equal(classifyState({ data: false }), 'error');
  assert.equal(classifyState({ data: 'missing' }), 'missing');
  assert.equal(classifyState({ data: { code: '000001' }, expectCode: '600000' }), 'error');
  assert.equal(classifyState({ data: { a: 1 }, expectCode: '600000' }), 'missing');
  assert.equal(classifyState({ data: { tradeDate: '2026-12-17' }, expectDate: '2026-12-18' }), 'stale');
  const fc = await fetchCard('/x', { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: false, error: 'bad' }) }) });
  assert.equal(fc.state, 'error');
  assert.equal(diagView({ ok: true }).state, 'missing');
  assert.equal(diagView({ ok: false, error: 'x' }).state, 'error');
  assert.equal(poolGenericState({ ok: false, rows: [] }).state, 'error');
  assert.equal(poolGenericState({ rows: [] }, { expectDay: '2026-12-18' }).state, 'missing');
  assert.equal(boardShell('radar', { ok: false, items: [{ code: '600000' }] }).state, 'error');
  assert.equal(boardShell('radar', { items: [] }).state, 'empty');
  assert.equal(boardShell('radar', {}).state, 'missing');
  const pb = poolBoard({ '/api/state': { ok: false, dashboard: { rows: [{ code: '600000' }] } } }, 'edit');
  assert.notEqual(pb.find(x => x.pool === '系统精选').state, 'ready');
  assert.equal(strategyDashboardView({ marketScore: 1 }).state, 'partial');
  assert.equal(strategyDashboardView({ ok: false, error: 'x' }).state, 'error');
  assert.equal(competitionView({ state: 'partial', rows: [], day: null, version: null },
    { state: 'partial', strategyCounts: null, day: null, version: null }).state, 'missing');
  assert.equal(ruleEvidenceView({ ok: false, error: 'x' }).state, 'error');
  assert.equal(ruleEvidenceView({ result: { evaluations: [] } }, { code: '600000' }).state, 'identity_mismatch');
  assert.equal(klineFieldView({ rows: [] }, { code: '600000' }).state, 'identity_mismatch');
  assert.equal(klineFieldView({ code: '600000', rows: [] }, { code: '600000' }).state, 'empty');
  assert.equal(fourteenView({ fourteenReview: { status: 'available', tradeDate: '2026-12-18', items: [] } }).state, 'partial');
  assert.equal(paperView({ ok: false, paper: {} }, { paper: {} })[0].state, 'missing');
});

// 5 写假成功
test('P0-5 write: business rejection + readback strict + planWrite enum/amount', async () => {
  assert.equal(planWrite({ route: '/api/holdings', role: 'edit', body: { action: 'hack' } }).ok, false);
  assert.equal(planWrite({ route: '/api/paper', role: 'edit', body: { action: 'toggle', amount: -5 } }).ok, false);
  assert.equal(planWrite({ route: '/api/paper', role: 'edit', body: { action: 'toggle', amount: '100' } }).ok, false);
  assert.equal(planWrite({ route: '/api/holdings', role: 'edit', body: { action: 'add', code: '123', qty: 100 } }).ok, false);
  assert.equal(planWrite({ route: '/api/holdings', role: 'edit', body: { action: 'add', code: '600000', qty: -1 } }).ok, false);
  assert.equal(planWrite({ route: '/api/holdings', role: 'edit', body: { action: 'add', token: 'x' } }).ok, false);
  const rejected = await executeWrite({
    client: { api: async () => ({ ok: false, error: 'denied' }) },
    route: '/api/paper', role: 'edit', body: { action: 'toggle', accountId: 'paper-a' }, confirmed: true, writeEnabled: true, ...ownerWriteSession(),
  });
  assert.equal(rejected.ok, false); assert.equal(rejected.state, 'rejected');
  const mismatch = await executeWrite({
    client: { api: async (r, o) => o.method === 'POST' ? { ok: true } : { paper: { accountId: 'paper-a', state: 'stopped' } } },
    route: '/api/paper', role: 'edit', body: { action: 'start', accountId: 'paper-a' }, confirmed: true, writeEnabled: true, ...ownerWriteSession(),
  });
  assert.equal(mismatch.ok, false); assert.equal(mismatch.state, 'postcondition-failed');
  const noReadback = await executeWrite({
    client: { api: async (r, o) => { if (o.method === 'POST') return { ok: true }; throw new Error('down'); } },
    route: '/api/paper', role: 'edit', body: { action: 'toggle', accountId: 'paper-a' }, confirmed: true, writeEnabled: true, ...ownerWriteSession(),
  });
  assert.equal(noReadback.ok, false); assert.equal(noReadback.state, 'readback-failed');
  // writeReadback 默认严格：无 verify 时回读不一致判失败，业务拒绝判失败
  let data = null;
  const local = { api: async (r, o = {}) => { if (o.method === 'POST') { data = { theme: 'light' }; return { ok: true }; } return data; } };
  const layer = createRequestLayer(local);
  const wr = await writeReadback(layer, { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'dark' }, role: 'edit', confirm: true });
  assert.equal(wr.ok, false); assert.equal(wr.state, 'readback-mismatch');
  const local2 = { api: async (r, o = {}) => o.method === 'POST' ? { ok: false, error: 'no' } : {} };
  const wr2 = await writeReadback(createRequestLayer(local2),
    { ...ownerWriteSession(), route: '/local/pref', body: { theme: 'dark' }, role: 'edit', confirm: true });
  assert.equal(wr2.ok, false); assert.equal(wr2.state, 'rejected');
});

// 6 脱敏白名单
test('P0-6 sensitive: apiKey/auth/session/cookie/sharecode/webhook/phone/otp 全脱敏', () => {
  const payload = {
    name: 'visible',
    apiKey: 'KEYVAL1', auth: 'AUTHVAL1', session: 'SESSVAL1', cookie: 'COOKVAL1',
    sharecode: 'SHAREVAL1', webhook: 'HOOKVAL1', phone: '13800000000', otp: 'OTPVAL1',
    nested: { sessionId: 'SESSVAL2', boundPhone: '13900000000' },
  };
  const secrets = ['KEYVAL1', 'AUTHVAL1', 'SESSVAL1', 'COOKVAL1', 'SHAREVAL1', 'HOOKVAL1',
    '13800000000', 'OTPVAL1', 'SESSVAL2', '13900000000'];
  for (const out of [safeDisplay(payload), safeText(payload),
                     JSON.stringify(stripSensitive(payload)),
                     JSON.stringify(mask06(payload)), JSON.stringify(sanitizeLog(payload))]) {
    for (const sec of secrets) assert.ok(!out.includes(sec), sec);
  }
  assert.ok(safeDisplay(payload).includes('visible'));
  // 顶层标量
  assert.ok(!safeDisplay('13800000000').includes('13800000000'));
  assert.ok(!safeText('token=abc123').includes('abc123'));
  assert.ok(!safeDisplay('https://x.example/?sharecode=abc123').includes('abc123'));
  assert.equal(mask15('anything'), '已绑定');
  // fieldView 不带原 value
  const rows = fieldView({ token: 'abc123', total: 0 },
    [{ id: 'T', path: 'token', label: 't' }, { id: 'N', path: 'total', label: 'n' }]);
  assert.ok(!('value' in rows[0]) && !('value' in rows[1]));
  assert.ok(!JSON.stringify(rows).includes('abc123'));
  // store 持久化剥离 + clear
  let mem = null;
  const st = { getItem: () => mem, setItem: (k, v) => { mem = v; }, removeItem: () => { mem = null; } };
  const store = createStore(st);
  store.save({ theme: 'dark', apiKey: 'KEYVAL1', nested: { cookie: 'COOKVAL1' } });
  assert.ok(!mem.includes('KEYVAL1') && !mem.includes('COOKVAL1'));
  store.clear(); assert.equal(store.load(), null);
});

// 9 sellable / signoff / regression / reconcile
test('P0-9 sellable T+1, signoff/regression/reconcile fields complete', () => {
  assert.equal(sellableQty({ qty: 100, todayBuy: 100, date: '2026-12-17' }, '2026-12-18'), 100);
  assert.equal(sellableQty({ qty: 100, todayBuy: 40, date: '2026-12-18' }, '2026-12-18'), 60);
  assert.equal(sellableQty({ qty: 100, todayBuy: 140, date: '2026-12-18' }, '2026-12-18'), 0);
  assert.equal(sellableQty({ qty: -100, date: '2026-12-17' }, '2026-12-18'), null);
  assert.equal(sellableQty({ qty: 100, todayBuy: -1, date: '2026-12-18' }, '2026-12-18'), null);
  assert.equal(sellableQty({ qty: 100, date: '2026-12-19' }, '2026-12-18'), null);
  const ev = { caseId: 'case-1', log: 'log-evidence-123', revision: 'abc1234', fingerprint: 'a'.repeat(64) };
  assert.equal(signoffGate({ total: 10, passed: 10, failed: 0, blocked: 0, untested: 0 }, ev).allowed, false, '缺 unknown 字段不签收');
  assert.equal(signoffGate({ total: 10, passed: 9, failed: 0, blocked: 0, untested: 0, unknown: 0 }, ev).allowed, false, '合计不一致不签收');
  assert.equal(signoffGate({ total: 10, passed: 10, failed: 0, blocked: 0, untested: 0, unknown: 0 }, { ...ev, total: 10, passed: 10, fingerprintOf: ['caseId', 'revision', 'total', 'passed'] }, 10).allowed, true); // batch70: ev.total/passed 必填+fingerprintOf 绑定
  assert.equal(regressionVerdict({ passed: 10, failed: 0, total: 11 }, { passed: 10, failed: 0 }).pass, false);
  assert.equal(regressionVerdict({ passed: 10, failed: 0, cancelled: 1, total: 11 }, { passed: 10, failed: 0 }).pass, false);
  assert.equal(regressionVerdict({ passed: 5, failed: 0 }, { passed: 10, failed: 0 }).pass, false, '覆盖下降');
  assert.equal(regressionVerdict({ passed: 10, failed: 0, total: 10 }, { passed: 10, failed: 0 }).pass, true);
  const fp = 'a'.repeat(64);
  const led = (over = {}) => ({ account: 'A', date: '2026-12-18', revision: 1, fingerprint: fp,
    status: 'reconciled', cash: 100, availableCash: 80, reservedCash: 20, equity: 1000,
    marketValue: 900, positions: [{ code: '600000', shares: 100, cost: 9 }], ...over });
  assert.equal(reconcileLedgers(led(), led()).ok, true);
  assert.equal(reconcileLedgers(led(), led({ availableCash: 70, reservedCash: 30 })).ok, false);
  assert.equal(reconcileLedgers(led(), led({ positions: [{ code: '600000', shares: 50, cost: 9 }] })).ok, false);
  assert.equal(reconcileLedgers(led(), led({ equity: 999 })).ok, false);
  assert.equal(reconcileLedgers({ account: 'A', cash: 100 }, led()).ok, false, '字段缺失不对账');
});

// 3+10 预览：统一请求层、401 清全部、XSS 转义清零（源码断言）
test('P0-3/10 preview: layer+permission, clearAll, no unescaped interpolation', () => {
  const html = fs.readFileSync(new URL('../public/nova/muse-wiring-preview.html', import.meta.url), 'utf8');
  assert.ok(!/client\.api\(/.test(html));
  assert.ok(html.includes('function clearAll'));
  assert.ok(html.includes('store.clear()'));
  assert.ok(html.includes('layer.invalidate()'));
  assert.ok(html.includes("div[id^=\"o\"]"), '401 清全部结果区');
  assert.ok(html.includes('EDITB.has(route)'));
  // 模板插值全部经 escapeHtml（textContent/canvas 行除外）
  for (const line of html.split('\n')) {
    if (line.includes('textContent') || line.includes('fillText')) continue;
    for (const m of line.matchAll(/\$\{([^{}]*)\}/g)) {
      assert.ok(m[1].includes('escapeHtml'), `未转义插值: ${m[1].slice(0, 80)}`);
    }
  }
});

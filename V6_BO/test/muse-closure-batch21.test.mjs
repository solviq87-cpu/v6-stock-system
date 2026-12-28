// 蓝方整改 batch21 永久回归：红方 A/B 致命1+高约14+中多项。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createWriteExecutor, createMemoryIdempotencyStore }
  from '../server/muse-server-write.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { validateEnvelope, semanticsEntryGate, idempotencyScope }
  from '../public/nova/muse-wiring-envelope.mjs';
import { semanticHandlerFor } from '../public/nova/muse-wiring-semantics.mjs';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { reviewBoard, sectorBoard, learningBoard, marketOverview,
  analyzeView, classifyRole, createSearchSession }
  from '../public/nova/muse-wiring-boards.mjs';
import { poolBoard, evidenceBoard, listView }
  from '../public/nova/muse-wiring-shell.mjs';
import { hitReasons, boardShell } from '../public/nova/muse-wiring-stock.mjs';
import { classifyState } from '../public/nova/muse-wiring-batch1.mjs';
import { createRequestLayer, writeReadback, strictReadbackMatch,
  dispatchBinding, C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import { writeVerification, executeWrite, planWrite }
  from '../public/nova/muse-wiring-write.mjs';
import { createSessionTrustAuthority }
  from '../public/nova/muse-wiring-envelope.mjs';
import { fuseQuotes } from '../public/nova/takeover-03.mjs';
import { sellableQty } from '../public/nova/takeover-04.mjs';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';
import { simulatedMarker, payloadRejection }
  from '../public/nova/muse-wiring-state.mjs';
import { redactText, isSensitiveKey, stripSensitive }
  from '../public/nova/muse-wiring-sensitive.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';

const SECRET = 'batch21-secret-0123456789-abcdefghij-klmnop';

test('B-H1 会话淘汰吊销/降级覆盖全部，authorize 与 gate 一致', () => {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, maxIssuedSessionsPerSid: 2 });
  const { token, session: s0 } = auth.createSession(
    { sub: 'alice', role: 'edit', accountIds: ['A'] });
  const s1 = auth.verifyToken(token).session;
  const s2 = auth.verifyToken(token).session; // batch23b M5：存活不淘汰
  assert.equal(auth.sessionAuthority.gate({ session: s0 }).ok, true);
  assert.equal(auth.authorize(s0, 'GET', '/api/state').allow, true);
  assert.equal(auth.authorize(s2, 'GET', '/api/state').allow, true);
  auth.revokeSession(s2.sid);
  assert.equal(auth.sessionAuthority.gate({ session: s0 }).ok, false);
  assert.equal(auth.sessionAuthority.gate({ session: s1 }).ok, false);
  assert.equal(auth.sessionAuthority.gate({ session: s2 }).ok, false);
  assert.equal(auth.authorize(s2, 'GET', '/api/state').allow, false);
  // 过期/篡改快照 authorize 不 allow
  const auth2 = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const c = auth2.createSession({ sub: 'alice', role: 'edit' });
  c.session.expiresAt = Date.now() - 1;
  assert.equal(auth2.authorize(c.session, 'GET', '/api/state').allow, false);
  const c2 = auth2.createSession({ sub: 'alice', role: 'edit' });
  c2.session.role = 'view';
  assert.equal(auth2.authorize(c2.session, 'GET', '/api/holdings').allow, false);
  auth2.revokeSession(c2.session.sid);
  assert.equal(auth2.sessionAuthority.gate({ session: c2.session }).ok, false);
});

test('中风险 auth 毒化记录不 throw', () => {
  const store = { get: () => ({ get revoked() { throw new Error('poison'); } }),
    set: () => {}, delete: () => {} };
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET, sessionStore: store });
  const s = { sid: 'x', sub: 'a', role: 'edit', expiresAt: Date.now() + 1e6 };
  assert.equal(auth.authorize(s, 'GET', '/api/state').allow, false);
  assert.equal(auth.revokeSession('x'), false);
  assert.equal(auth.setSessionRole, undefined);
});

test('B-H2 gate 全信封校验 + 非枚举/Symbol 直探 + handler 内置 gate', () => {
  for (const p of [{ total: 1, items: [{}, {}] }, { items: {} },
    { date: 'garbage' }, { revision: -1 },
    { revision: 2, data: { revision: 1 } },
    { date: '2026-12-18', data: { date: '2026-12-17' } },
    { data: { status: {} } }, { coverage: 150 }])
    assert.equal(semanticsEntryGate('X1', p).ok, false, JSON.stringify(p));
  const ne = {}; Object.defineProperty(ne, 'ok', { value: false, enumerable: false });
  assert.equal(semanticsEntryGate('X1', ne).ok, false);
  const sy = {}; sy[Symbol('ok')] = false;
  assert.equal(semanticsEntryGate('X1', sy).ok, false);
  const neId = {};
  Object.defineProperty(neId, 'id', { value: 'OTHER', enumerable: false });
  assert.equal(semanticsEntryGate('X1', neId).ok, false);
  assert.equal(semanticsEntryGate('X1', { route: '/api/state', role: 'edit' }).ok, true);
  // handler 直调不可绕 gate
  const b = C329_BINDINGS.find((x) => semanticHandlerFor(x));
  const h = semanticHandlerFor(b);
  assert.equal(h({ ok: false, total: 1, items: [{}, {}] }).state, 'rejected');
  assert.equal(h(ne).state, 'rejected');
  assert.equal(dispatch423('FN011', { total: 1, items: [{}, {}] }).state, 'rejected');
  assert.equal(dispatchBinding(b.id, { revision: -1 }).state, 'rejected');
});

test('B-H3 boards/shell 角色：默认 unknown、显式 view、edit-only forbidden、未知路由不建板块', () => {
  const payload = { '/api/decision-center/pick-review': { rows: [{ code: '000586' }] },
    '/api/auction-log': { rows: [{ code: '600000' }] } };
  // 05: 缺省统一 unknown，旧身份也 forbidden 不透行。
  assert.equal(reviewBoard(payload)
    .find((x) => x.key === 'auction-log').state, 'forbidden');
  const view = reviewBoard(payload, 'view');
  assert.equal(view.find((x) => x.key === 'pick-review').state, 'forbidden');
  assert.equal(view.find((x) => x.key === 'pick-review').rows.length, 0);
  assert.equal(view.find((x) => x.key === 'auction-log').rows.length, 0);
  assert.equal(reviewBoard(payload, 'edit').find((x) => x.key === 'auction-log').rows.length, 1);
  assert.equal(reviewBoard(payload, 'edit')
    .find((x) => x.key === 'pick-review').rows.length, 1);
  assert.equal(reviewBoard(payload, 'unknown')
    .find((x) => x.key === 'auction-log').state, 'forbidden');
  const sec = sectorBoard({ '/api/research/public-sectors':
    { rows: [{ code: '600000', role: '龙头' }] } }, 'view');
  assert.equal(sec.boards.some((x) => x.key === 'sector-capture-relations'), false);
  assert.equal(sec.boards.find((x) => x.key === 'public-sectors').state, 'forbidden');
  assert.equal(sec.roleGroups['龙头'].length, 0);
  assert.ok(learningBoard({ '/api/learn-status': { rows: [{ x: 1 }] } })
    .every((x) => x.state === 'forbidden' && x.rows.length === 0));
  const ev = evidenceBoard({ '/api/v6/matches':
    { rows: [{ code: '000001', pattern: 'N字反转' }] } }, 'view');
  assert.equal(ev.conditions.state, 'forbidden');
  assert.equal(ev.rules.state, 'forbidden');
  assert.equal(ev.patterns[0].rows.length, 0);
  const owner = evidenceBoard({ '/api/v6/matches':
    { rows: [{ code: '000001', pattern: 'N字反转' }] } }, 'edit');
  assert.equal(owner.conditions.state, 'missing');
  assert.equal(owner.patterns[0].rows.length, 1);
  assert.equal(evidenceBoard({}, 'unknown').patterns[0].state, 'forbidden');
});

test('B-H4 analyzeView/marketOverview 清业务字段，非法不 ok', () => {
  const mismatch = analyzeView({ code: '000001', name: 'x', price: 10, pct: 1 },
    { code: '600000' });
  assert.equal(mismatch.state, 'identity_mismatch');
  assert.deepEqual([mismatch.name, mismatch.price, mismatch.pct], [null, null, null]);
  const missing = analyzeView({ name: 'x', price: 10 });
  assert.equal(missing.state, 'missing');
  assert.equal(missing.price, null);
  assert.notEqual(analyzeView({ code: '600000', price: -1 }).state, 'ok');
  assert.notEqual(analyzeView({ code: '600000', price: 10, asOf: 'garbage' }).state, 'ok');
  assert.equal(analyzeView({ code: '600000', price: 10, pct: 0 }).state, 'ok');
  const mMissing = marketOverview(null, null);
  assert.deepEqual([mMissing.state, mMissing.indices, mMissing.mood],
    ['missing', [], null]);
  const mBad = marketOverview(
    { total: 1, items: [{}, {}], dashboard: { indices: [{ name: 'x' }], mood: 'up' } }, null);
  assert.notEqual(mBad.state, 'ok');
  assert.deepEqual(mBad.indices, []);
  assert.equal(mBad.mood, null);
});

test('B-H5 poolBoard expectDay 无日期不 ready，snapshot/clock 矛盾三分支', () => {
  const route = poolBoard({ '/api/state': { marketClock: { day: '2026-12-18' } },
    '/api/quant-picks': { rows: [{ code: '600000' }] } }, 'view')
    .find((x) => x.pool === '量化发现');
  assert.notEqual(route.state, 'ready');
  assert.equal(route.rows, null);
  const close = poolBoard({ '/api/state': { marketClock: { day: '2026-12-18' },
    closeSession: { cards: { limits: { rows: [{ code: '600000' }] } } } } }, 'view')
    .find((x) => x.pool === '涨停图谱');
  assert.notEqual(close.state, 'ready');
  const contra = poolBoard({ '/api/state': {
    marketClock: { day: '2026-12-18' }, snapshotDay: '2026-12-17',
    dashboard: { rows: [{ code: '600000' }] },
    closeSession: { tradeDate: '2026-12-18',
      cards: { limits: { rows: [{ code: '600000' }] } } } },
    '/api/quant-picks': { snapshotDay: '2026-12-18', rows: [{ code: '600000' }] } },
    'view');
  for (const name of ['系统精选', '涨停图谱', '量化发现']) {
    const p = contra.find((x) => x.pool === name);
    assert.notEqual(p.state, 'ready', name);
    assert.equal(p.rows, null, name);
  }
  const okPool = poolBoard({ '/api/state': { marketClock: { day: '2026-12-18' },
    snapshotDay: '20261218', dashboard: { rows: [{ code: '600000' }] } } }, 'view')
    .find((x) => x.pool === '系统精选');
  assert.equal(okPool.state, 'ready');
});

test('B-H6 handler GET rejected 只回机器码 + 中途吊销复核', async () => {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { token, session } = auth.createSession({ sub: 'alice', role: 'edit' });
  const executor = { execute: async () => ({ ok: true, status: 200 }) };
  const handler = createServerHandler({ auth, writeExecutor: executor,
    readHandlers: { '/api/diag': async () =>
      ({ ok: false, error: 'boom', secretData: 'other-user-data', items: [{ x: 1 }] }) } });
  const h = { authorization: `Bearer ${token}` };
  const r = await handler.handle({ method: 'GET', url: '/api/diag', headers: h });
  assert.equal(r.status, 422);
  assert.ok(!JSON.stringify(r.body).includes('other-user-data'));
  assert.deepEqual(Object.keys(r.body).sort(), ['error', 'ok', 'reason']);
  const handler2 = createServerHandler({ auth, writeExecutor: executor,
    readHandlers: { '/api/diag': async () => {
      auth.revokeSession(session.sid);
      return { ok: true, items: [{ secretData: 'x' }] };
    } } });
  const r2 = await handler2.handle({ method: 'GET', url: '/api/diag', headers: h });
  assert.equal(r2.status, 403);
  assert.ok(!JSON.stringify(r2.body).includes('secretData'));
});

test('A-H1 请求去重键覆盖全部 opts，未知/函数 opts 不去重，结果克隆', async () => {
  let calls = 0;
  const layer = createRequestLayer({ api: async (route, opts) => {
    calls++; await new Promise((r) => setTimeout(r, 5));
    return { token: opts.token ?? null, account: opts.account ?? null,
      baseUrl: opts.baseUrl ?? null, user: opts.user ?? null,
      sessToken: opts.session?.token ?? null, n: calls };
  } });
  const get = (opts) => layer.api('/api/state', { role: 'edit', ...opts });
  const [a, b] = await Promise.all([get({ token: 't1' }), get({ token: 't2' })]);
  assert.equal(calls, 2);
  assert.deepEqual([a.token, b.token], ['t1', 't2']);
  await Promise.all([get({ account: 'A' }), get({ account: 'B' })]);
  assert.equal(calls, 4);
  await Promise.all([get({ session: { sub: 'a', token: 'x' } }),
    get({ session: { sub: 'a', token: 'y' } })]);
  assert.equal(calls, 6);
  await Promise.all([get({ baseUrl: 'https://a' }), get({ baseUrl: 'https://b' })]);
  assert.equal(calls, 8);
  await Promise.all([get({ user: 'u1' }), get({ user: 'u2' })]);
  assert.equal(calls, 10);
  const [c1, c2] = await Promise.all([get({ token: 'same' }), get({ token: 'same' })]);
  assert.equal(calls, 11); // 同 opts 仍去重
  c1.n = 999;
  assert.notEqual(c2.n, 999); // 去重结果克隆隔离
  await Promise.all([get({ transform: () => 1 }), get({ transform: () => 1 })]);
  assert.equal(calls, 13); // 函数 opts 不去重
});

test('A-H2 writeVerification ack 节点矛盾 fail-closed', () => {
  const back = { items: [] };
  assert.equal(writeVerification('/api/holdings',
    { action: 'remove', id: 'h1', accountId: 'A' }, back,
    { ok: true, existed: true, data: { id: 'OTHER' } }).ok, false);
  assert.equal(writeVerification('/api/holdings',
    { action: 'remove', id: 'h1', accountId: 'A' }, back,
    { ok: true, id: 'h1', data: { accountId: 'B' } }).ok, false);
  assert.equal(writeVerification('/api/paper',
    { action: 'toggle', accountId: 'A' },
    { paper: { accountId: 'A', state: 'running' } },
    { ok: true, state: 'running', data: { state: 'stopped' } }).ok, false);
  assert.equal(writeVerification('/api/holdings',
    { action: 'remove', id: 'h1', accountId: 'A' }, back,
    { ok: true, id: 'h1', existed: true }).ok, true);
  // ack 无 ok 正向不 verified（M1）
  assert.equal(writeVerification('/api/holdings',
    { action: 'remove', id: 'h1', accountId: 'A' }, back,
    { id: 'h1', existed: true }).ok, false);
});

test('A-H3 executeWrite/writeReadback POST 中途改写不偷换核对目标', async () => {
  const authority = createSessionTrustAuthority();
  const session = { sub: 'alice', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 3600e3, accountIds: ['A'] };
  authority.register(session);
  const body = { action: 'preferences', prefs: { feishu: true }, enabled: true };
  const client = { api: async (route, opts) => {
    if (opts.method === 'POST') {
      opts.body.prefs.feishu = false; opts.body.enabled = false;
      body.prefs.feishu = false;
      return { ok: true };
    }
    return { prefs: { feishu: false }, enabled: false, revision: 2 };
  } };
  const r = await executeWrite({ client, route: '/api/opportunity-radar/receiver',
    role: 'edit', body, confirmed: true, writeEnabled: true,
    session, sessionAuthority: authority });
  assert.equal(r.ok, false);
  const body2 = { action: 'preferences', prefs: { feishu: true }, enabled: true };
  const layer = { api: async (route, opts) => {
    if (opts.method === 'POST') {
      opts.body.prefs.feishu = false; body2.prefs.feishu = false;
      return { ok: true };
    }
    return { prefs: { feishu: false }, enabled: true, revision: 2 };
  } };
  const r2 = await writeReadback(layer,
    { route: '/api/opportunity-radar/receiver', body: body2, role: 'edit',
      confirm: true, session, sessionAuthority: authority });
  assert.equal(r2.ok, false);
});

test('A-H4 fuseQuotes kind 归一，estimated 参与不原生', () => {
  const now = 100000;
  const q = (source, kind, price = 10) =>
    ({ code: '600000', price, at: now - 1000, source, kind });
  assert.equal(fuseQuotes([q('a', ' Estimated ')], now, 0.5, '600000').kind,
    'estimated');
  assert.equal(fuseQuotes([q('a', 'NATIVE'), q('b', 'ESTIMATED', 10.01)],
    now, 0.5, '600000').kind, 'estimated');
  assert.equal(fuseQuotes([q('a', 'native')], now, 0.5, '600000').kind, 'native');
  assert.equal(fuseQuotes([q('tencent', 'native'), q('腾讯', 'native', 10.01)],
    now, 0.5, '600000').sources.length, 1); // 同源别名不计独立源
});

const NOW = 1797600000000;
const ev = (pre, n) => Array.from({ length: n }, (_, i) =>
  ({ id: `${pre}${i + 1}`, code: '600000', value: 2, threshold: 1, op: '>=',
    time: NOW - 1000, basis: '量价齐升证据' }));
const ledger = { account: 'A', date: '2026-12-18', revision: 1,
  fingerprint: 'a'.repeat(64), status: 'reconciled', cash: 100000,
  availableCash: 80000, reservedCash: 20000, equity: 110000,
  marketValue: 10000,
  positions: [{ code: '600000', shares: 1000, cost: 9, available: 1000, frozen: 0 }] };
const base = () => ({ provenance: 'real', now: NOW, code: '600000',
  role: 'edit', dataDay: '2026-12-18', targetDay: '2026-12-18',
  isTradingDay: true, minutes: 600,
  quotes: [{ code: '600000', price: 10, prevClose: 9.9, at: NOW - 2000, source: 'src-a' },
    { code: '600000', price: 10.01, prevClose: 9.9, at: NOW - 1000, source: 'src-b' }],
  pools: { '系统精选': { date: '2026-12-18',
    rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } },
  bars: [{ code: '600000', date: '2026-12-17', open: 9.8, high: 10.1,
    low: 9.7, close: 10, volume: 1000 }],
  patterns: ev('P', 6), fourteen: ev('F', 14), rules36: ev('R', 36),
  radar: [{ code: '600000', type: 'surge', at: NOW - 3000 }],
  ledgerA: ledger, ledgerB: JSON.parse(JSON.stringify(ledger)),
  positions: [{ code: '600000', qty: 1000, cost: 9, date: '2026-12-17' }],
  account: { accountId: 'A', verified: true, locked: false } });

test('A-H5/H6 pipeline 源白名单 + 池 poolState 非 hit 不入池', () => {
  assert.equal(runPipeline(base()).verdict.status, 'candidate');
  const meta = base();
  meta.sourcesMeta = [{ id: 'src-a', evidence: 'x', cost: 'free',
    license: 'explicit', reachable: true, fields: ['price'], latencyMs: 10 }];
  // src-b 未登记白名单不用；只剩单源仍可 candidate 但 sources 仅 src-a
  const r = runPipeline(meta);
  assert.deepEqual(r.stages.market.detail.fused.sources, ['src-a']);
  const unknownOnly = base();
  unknownOnly.sourcesMeta = meta.sourcesMeta;
  unknownOnly.quotes = unknownOnly.quotes.map((q) => ({ ...q, source: 'unknown-x' }));
  assert.equal(runPipeline(unknownOnly).verdict.status, 'blocked');
  const alias = base();
  alias.quotes = [{ ...alias.quotes[0], source: 'tencent' },
    { ...alias.quotes[1], source: '腾讯' }];
  assert.equal(runPipeline(alias).stages.market.detail.fused.sources.length, 1);
  for (const pool of [{ freezeUnavailable: true }, { notRun: true },
    { locked: true }, { unavailable: true }]) {
    const p = base();
    p.pools = { '系统精选': { ...pool, date: '2026-12-18',
      rows: [{ code: '600000', price: 10, date: '2026-12-18' }] } };
    assert.notEqual(runPipeline(p).verdict.status, 'candidate',
      JSON.stringify(pool));
  }
});

test('A-H7 pipeline paper order.code/positions 对账/frozen 扣可卖', () => {
  const wrongCode = base();
  wrongCode.order = { code: '000001', side: 'buy', amount: 1000, qty: 100 };
  wrongCode.limitUp = 10.89; wrongCode.limitDown = 8.91; wrongCode.volume = 100000;
  assert.equal(runPipeline(wrongCode).verdict.status, 'blocked');
  const noCode = base();
  noCode.order = { side: 'buy', amount: 1000, qty: 100 };
  noCode.limitUp = 10.89; noCode.limitDown = 8.91; noCode.volume = 100000;
  assert.equal(runPipeline(noCode).verdict.status, 'blocked');
  const mismatch = base();
  mismatch.positions = [{ code: '600000', qty: 500, cost: 9, date: '2026-12-17' }];
  assert.equal(runPipeline(mismatch).verdict.status, 'blocked');
  assert.equal(sellableQty({ qty: 1000, date: '2026-12-17', frozen: 400 },
    '2026-12-18'), 600);
  assert.equal(sellableQty({ qty: 1000, date: '2026-12-17', locked: true },
    '2026-12-18'), 0);
  const frozen = base();
  frozen.positions = [{ code: '600000', qty: 1000, cost: 9,
    date: '2026-12-17', frozen: 800 }];
  frozen.order = { code: '600000', side: 'sell', qty: 500, amount: 5000 };
  frozen.limitUp = 10.89; frozen.limitDown = 8.91; frozen.volume = 100000;
  assert.equal(runPipeline(frozen).verdict.status, 'blocked');
});

test('A-H8 simulatedMarker 词干归一不误杀账本/真实', () => {
  for (const o of [{ isDemoData: true }, { sandbox: true }, { mock: true },
    { fake: true }, { dummy: true }, { placeholder: true }, { example: true },
    { seeded: true }, { stub: true }, { environment: 'dev' },
    { environment: 'local' }, { kind: 'paper-trading-account' }])
    assert.equal(simulatedMarker(o), true, JSON.stringify(o));
  assert.equal(simulatedMarker({ kind: 'paper' }), false);
  assert.equal(simulatedMarker({ sourceType: 'real' }), false);
  assert.equal(simulatedMarker({ environment: 'production' }), false);
});

test('A-H9 脱敏转义 JSON/Slack/空格Key/kms 等 + planWrite 拒 Slack', () => {
  const cases = [String.raw`{\"password\":\"hunter2secret\"}`,
    String.raw`{\'token\':\'abcsecret\'}`,
    'https://hooks.slack.com/services/T000/B000/xxxxsecret',
    'api Key: abcsecret123', 'api Key abcsecret123', 'kmsKey: abcsecret',
    'dataKey: abc', 'wrappedKey: abc', 'dek: abc', 'kek: abc'];
  for (const s of cases) {
    const out = redactText(s);
    assert.ok(!/hunter2secret|abcsecret|xxxxsecret/.test(out), `${s} => ${out}`);
  }
  for (const k of ['kmsKey', 'dataKey', 'wrappedKey', 'dek', 'kek'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.equal(isSensitiveKey('sortKey'), false);
  assert.equal(planWrite({ route: '/api/risk-workbench/alerts', role: 'edit',
    body: { action: 'create', code: '600000', level: 'high',
      note: 'https://hooks.slack.com/services/T000/B000/xxxxsecret' } }).ok, false);
});

test('中风险 classifyState/envelope/outcome/coverage/弱同义词', () => {
  assert.notEqual(classifyState({ data: 'pending' }), 'ok');
  assert.equal(classifyState({ data: 'simulated' }), 'simulated');
  assert.notEqual(classifyState({ status: 'loading', data: { x: 1 } }), 'ok');
  assert.equal(validateEnvelope({ data: { status: {} } }).ok, false);
  assert.equal(validateEnvelope({ data: { revision: -1 } }).ok, false);
  assert.equal(validateEnvelope({ coverage: 150 }).ok, false);
  assert.equal(payloadRejection({ outcome: { coverage: 50 } }), 'rejected');
  assert.equal(payloadRejection({ outcome: { result: 'pending' } }), null);
  assert.equal(payloadRejection({ status: 'syncing' }), 'rejected');
  assert.equal(payloadRejection({ data: { status: '草稿' } }), 'rejected');
});

test('M2 ack 业务 state 不误杀，pending 行仍拒', () => {
  const ack = (x) => validateEnvelope(x, { kind: 'ack' }).ok;
  assert.equal(ack({ ok: true, state: 'running' }), true);
  assert.equal(ack({ ok: true, state: 'paused' }), true);
  assert.equal(ack({ ok: true, status: 'acked' }), true);
  assert.equal(ack({ ok: true, items: [{ state: 'pending' }] }), false);
  assert.equal(ack({ state: 'running' }), false);
});

test('M1 overlay prune 存在性/enabled 同实体/backtest runId', () => {
  assert.equal(writeVerification('/api/lock/devices', { action: 'prune' },
    { devices: [{ id: 'd1' }] }, { ok: true, prunedIds: ['d9'] }).ok, false);
  assert.equal(writeVerification('/api/lock/devices', { action: 'prune' },
    { devices: [{ id: 'd1' }] },
    { ok: true, prunedIds: ['d9'], prunedCount: 1 }).ok, true);
  assert.equal(writeVerification('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { feishu: true }, enabled: true },
    { prefs: { feishu: true }, items: [{ enabled: true }] },
    { ok: true }).ok, false);
  assert.equal(writeVerification('/api/backtest', {},
    { items: [{ id: 'run-1', result: { sharpe: 1 } }] },
    { ok: true, id: 'run-1' }).ok, false);
  assert.equal(writeVerification('/api/backtest', {},
    { items: [{ runId: 'run-1', result: { sharpe: 1 } }] },
    { ok: true, runId: 'run-1' }).ok, true);
});

test('M4 规范编码类型域隔离', () => {
  assert.notEqual(idempotencyScope('a', '/r', { x: -0 }),
    idempotencyScope('a', '/r', { x: { __num: '-0' } }));
  assert.notEqual(idempotencyScope('a', '/r', { x: '1' }),
    idempotencyScope('a', '/r', { x: 1 }));
  assert.notEqual(idempotencyScope('a', '/r', [1]),
    idempotencyScope('a', '/r', { 0: 1 }));
  assert.equal(idempotencyScope('a', '/r', { x: 1, y: 2 }),
    idempotencyScope('a', '/r', { y: 2, x: 1 }));
});

test('M5 writeReadback readRoute 权限门 + 在途去重', async () => {
  const authority = createSessionTrustAuthority();
  const session = { sub: 'alice', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 3600e3, accountIds: ['A'] };
  authority.register(session);
  let calls = 0;
  const layer = { api: async (route, opts) => {
    calls++;
    await new Promise((r) => setTimeout(r, 10));
    return opts.method === 'POST' ? { ok: true, id: 'h1', existed: true }
      : { items: [] };
  } };
  const args = { route: '/api/holdings',
    body: { action: 'remove', id: 'h1', accountId: 'A' }, role: 'edit',
    confirm: true, session, sessionAuthority: authority };
  const [r1, r2] = await Promise.all(
    [writeReadback(layer, args), writeReadback(layer, args)]);
  assert.equal([r1, r2].filter((r) => r.state === 'duplicate-in-flight').length, 1);
  const denied = await writeReadback(layer,
    { ...args, readRoute: '/api/lock/devices', role: 'view' });
  assert.equal(denied.ok, false);
});

test('M6 pipeline 现金/集中度/tol/bars/series', () => {
  const cash = base();
  cash.order = { code: '600000', side: 'buy', amount: 90000, qty: 9000 };
  cash.limitUp = 10.89; cash.limitDown = 8.91; cash.volume = 100000;
  assert.equal(runPipeline(cash).verdict.status, 'blocked');
  const tol = base();
  tol.tolPct = 10;
  tol.quotes = [{ ...tol.quotes[0], price: 10 }, { ...tol.quotes[1], price: 10.4 }];
  assert.notEqual(runPipeline(tol).verdict.status, 'candidate');
  const bars = base();
  bars.bars = [{ code: '600000', date: '2026-01-05', open: 9.8, high: 10.1,
    low: 9.7, close: 10, volume: 1000 }];
  assert.notEqual(runPipeline(bars).verdict.status, 'candidate');
  const series = base();
  series.series = [{ price: 9.9, at: NOW - 59000 },
    { price: 10, at: NOW - 1000 }];
  assert.notEqual(runPipeline(series).verdict.status, 'candidate');
});

test('M7 脱敏卡号 Luhn/UUID/api.key/confirm/sso', () => {
  assert.ok(!redactText('card 378282246310005').includes('378282246310005'));
  assert.ok(!redactText('card 4222222222222').includes('4222222222222'));
  assert.ok(redactText('num 1234567890123').includes('1234567890123'));
  assert.ok(!redactText('id 123e4567-e89b-12d3-a456-426614174000')
    .includes('123e4567'));
  assert.ok(!redactText('api.key: abcsecret').includes('abcsecret'));
  assert.ok(!redactText('confirm: abcsecret').includes('abcsecret'));
  assert.ok(!redactText('https://x.example/sso/abcsecret').includes('abcsecret'));
});

test('M8 strictReadbackMatch 按路径核对', () => {
  assert.equal(strictReadbackMatch(
    { action: 'preferences', prefs: { feishu: true, enabled: true } },
    { action: 'preferences', prefs: { feishu: true },
      items: [{ enabled: true }] }), false);
  assert.equal(strictReadbackMatch(
    { action: 'preferences', prefs: { feishu: true, enabled: true } },
    { action: 'preferences', prefs: { feishu: true, enabled: true } }), true);
});

test('中风险 executor 工厂 authority 钉死/claimStore 能力/mutex 映射', async () => {
  const auth = createServerAuth({ ownerSubject: 'alice', secret: SECRET });
  const { session } = auth.createSession({ sub: 'alice', role: 'edit',
    accountIds: ['A'] });
  const executor = createWriteExecutor({
    store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority });
  const rogue = createSessionTrustAuthority();
  const rogueSession = { sub: 'alice', role: 'edit', sid: session.sid,
    expiresAt: Date.now() + 3600e3, accountIds: ['A'] };
  rogue.register(rogueSession);
  const r = await executor.execute({ session: rogueSession,
    sessionAuthority: rogue, route: '/api/holdings',
    body: { action: 'add', code: '600000', qty: 100, accountId: 'A' },
    idempotencyKey: 'batch21-key-1',
    apply: async () => ({ ok: true }), readback: async () => ({ items: [] }) });
  assert.equal(r.ok, false);
  assert.throws(() => createWriteExecutor({ claimStore: {},
    recordSecret: SECRET }), /claimStore/);
  const mutexExecutor = createWriteExecutor({
    store: createMemoryIdempotencyStore(),
    sessionAuthority: auth.sessionAuthority,
    claimStore: { claim: async () => { throw new Error('atomic-claim: mutex timeout'); } },
    recordSecret: SECRET, claimWaitMs: 1000 });
  const r2 = await mutexExecutor.execute({ session, route: '/api/holdings',
    body: { action: 'add', code: '600000', qty: 100, accountId: 'A' },
    idempotencyKey: 'batch21-key-2',
    apply: async () => ({ ok: true }), readback: async () => ({ items: [] }) });
  assert.equal(r2.state, 'in-progress');
  assert.equal(r2.status, 409);
});

test('中风险 atomic fencing gen 不复用', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fayo-claim21-'));
  const store = createAtomicClaimStore({ dir, ttlMs: 30000, graceMs: 0 });
  const c1 = await store.claim('k1');
  assert.equal(c1.ok, true);
  const g1 = c1.fencingToken;
  await c1.release();
  const c2 = await store.claim('k1');
  assert.equal(c2.ok, true);
  assert.notEqual(c2.fencingToken, g1);
  await c2.release();
});

test('中风险 否定子串/listView/hitReasons/search/boardShell 模拟敏感行', () => {
  assert.equal(classifyRole({ role: '非龙头' }), '未分类');
  assert.equal(classifyRole({ role: '龙头' }), '龙头');
  const ev = evidenceBoard({ '/api/v6/matches': { rows: [
    { code: '000001', pattern: '未形成N字反转' },
    { code: '000002', pattern: 'N字反转' }] } }, 'edit');
  assert.equal(ev.patterns[0].rows.length, 1);
  assert.equal(ev.patterns[0].rows[0].code, '000002');
  const lv = listView([{ code: '600000', token: 'abcsecret' }]);
  assert.ok(!JSON.stringify(lv).includes('abcsecret'));
  const hr = hitReasons({ pattern: 'N字反转', reason: 'token: abcsecret',
    code: '600000' });
  assert.ok(!JSON.stringify(hr).includes('abcsecret'));
  const sess = createSearchSession();
  sess.begin('600');
  const ctx = sess.select({ code: '600000', name: 'token: abcsecret' }, 'C05');
  assert.ok(!JSON.stringify(ctx).includes('abcsecret'));
  assert.equal(boardShell('radar',
    { rows: [{ code: '600000', simulated: true }] }).state, 'simulated');
  assert.ok(!JSON.stringify(stripSensitive({ kmsKey: 'abc' })).includes('abc'));
});

test('中风险 候选链嵌套旧日期不显正常', async () => {
  const chain = createCandidateChain({ role: 'edit',
    expectedDate: '2026-12-18',
    fetchers: {
      market: async () => ({ date: '2026-12-18', info: { date: '2026-12-17' },
        dashboard: { rows: [{ code: '600000' }] } }),
      pool: async () => ({}), stock: async () => ({}),
      evidence: async () => ({}),
    } });
  const r = await chain.run({ poolId: 'p1', code: '600000' });
  assert.equal(r.status, 'stale');
});

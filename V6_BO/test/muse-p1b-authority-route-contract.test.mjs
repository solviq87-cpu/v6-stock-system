// P1-B 权威账本+路由契约回归（任务8，2026-12-19）：FN040/042/043/
// 044/045/046/097 + RT041/042/011/065/071。原反例（p1b82 通用层
// 缺口）：自报身份剥离放行、expectedRevision 可选、结算同日重复/
// 负市值/假日期、FN046 自报 requiredKinds 凑齐备、FN097 任意
// rows、RT 无 accountId/无载荷契约/字母代偿——本层一律拒绝。
// 隔离闭环 countsAsReal=false，不冒充真实账本/正式签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  P1B_AUTHORITY_ROUTE_IDS, contractFor, resolveRouteContract,
  createAuthorityLedger, authorityRouteStatus, guardTruthAudit,
} from '../public/nova/muse-p1b-authority-route-contract.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const E = { accountId: 'acct-a', permissions: ['E'], nowMs: NOW,
  today: '2026-12-19' };
const V = { ...E, permissions: ['V'] };
const M = { ...E, permissions: ['M'] };
const ownerMarket = { ...E, permissions: ['E', 'M'] };
const ROUTE = { FN040: '/api/research/order-account',
  FN042: '/api/research/order-account', FN043: '/api/research/order-account',
  FN044: '/api/research/order-account', FN045: '/api/research/order-account',
  FN046: '/api/research/order-account',
  FN097: '/api/research/paper-account' };
const ACTION = { FN040: 'read', FN042: 'configure', FN043: 'settle',
  FN044: 'preview-risk-evidence-import',
  FN045: 'import-risk-evidence-batch', FN046: 'risk-evidence-status',
  FN097: 'historicalPaper' };
let seq = 0;
// 写调用：自动带幂等键与当前 revision（可覆盖以测冲突）。
function write(be, id, payload, over = {}, ctx = E) {
  return be.dispatch(id, { method: 'POST', route: ROUTE[id],
    action: ACTION[id], payload, idempotencyKey: `k-${++seq}`,
    expectedRevision: be.snapshot(ctx).revision, ...over }, ctx);
}
const read = (be, id, payload = {}, ctx = E) => be.dispatch(id,
  { method: 'POST', route: ROUTE[id], action: ACTION[id], payload }, ctx);
const rt = (be, id, method, route, payload, ctx) =>
  be.dispatch(id, { method, route, payload }, ctx);

test('范围 12 条与契约表：字母/路由/动作逐条，V 读登记路由冲突', () => {
  assert.deepEqual([...P1B_AUTHORITY_ROUTE_IDS],
    ['FN040', 'FN042', 'FN043', 'FN044', 'FN045', 'FN046', 'FN097',
     'RT041', 'RT042', 'RT011', 'RT065', 'RT071']);
  assert.equal(contractFor('FN040').letter, 'V');
  assert.match(contractFor('FN040').routeLetterConflict, /RT078/);
  assert.equal(contractFor('FN097').route, '/api/research/paper-account');
  assert.deepEqual(contractFor('RT041').methods, { GET: 'M', POST: 'E' });
  assert.deepEqual(contractFor('RT042').methods, { GET: 'V', POST: 'V' });
  assert.equal(contractFor('FN041'), null); // 不在范围不冒充
  const s = authorityRouteStatus();
  assert.equal(s.total, 12); assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(s.countsAsReal, false);
});

test('路由反推编号：同路由多编号明示 ambiguous，不猜', () => {
  const dp = resolveRouteContract('/api/research/decision-pipeline', 'POST');
  assert.equal(dp.ambiguous, true);
  assert.ok(dp.candidates.includes('RT065'));
  assert.ok(dp.candidates.includes('FN114'));
  const oa = resolveRouteContract('/api/research/order-account', 'POST');
  assert.equal(oa.ambiguous, true);
  assert.ok(oa.candidates.includes('RT078'));
  const radar = resolveRouteContract('/api/opportunity-radar', 'GET');
  assert.deepEqual(radar.candidates, ['RT041']);
  assert.equal(radar.ambiguous, false);
  assert.equal(resolveRouteContract('/api/nope', 'GET').error,
    'route-not-in-contract');
});

test('FN042 configure：白名单/物理域/跨限一致，V 与 M 不得写', () => {
  const be = createAuthorityLedger();
  let r = write(be, 'FN042', { limits: { maxExposurePct: 80,
    minCashPct: 10 } });
  assert.equal(r.state, 'executed-isolated'); assert.equal(r.revision, 1);
  assert.equal(write(be, 'FN042', { limits: { hackLimit: 1 } }).error,
    'limit-unknown:hackLimit');
  assert.equal(write(be, 'FN042', { limits: { maxExposurePct: 101 } }).error,
    'limit-out-of-range:maxExposurePct');
  assert.equal(write(be, 'FN042', { limits: { minCashPct: 30 } }).error,
    'limits-inconsistent:minCash+maxExposure>100');
  assert.equal(write(be, 'FN042', { limits: {} }).error, 'limits-required');
  assert.equal(write(be, 'FN042', { limits: { maxPosPct: 20 } }, {}, V).error,
    'permission-denied');
  assert.equal(write(be, 'FN042', { limits: { maxPosPct: 20 } }, {}, M).error,
    'permission-denied');
  assert.equal(be.snapshot(E).revision, 1); // 拒绝不涨 revision
});

test('写门禁：幂等键/expectedRevision 强制，重放不重复执行', () => {
  const be = createAuthorityLedger();
  const base = { method: 'POST', route: ROUTE.FN042, action: 'configure',
    payload: { limits: { maxPosPct: 20 } } };
  assert.equal(be.dispatch('FN042', { ...base, expectedRevision: 0 }, E).error,
    'idempotency-key-required');
  assert.equal(be.dispatch('FN042', { ...base, idempotencyKey: 'a' }, E).error,
    'expected-revision-required');
  assert.equal(be.dispatch('FN042', { ...base, idempotencyKey: 'a',
    expectedRevision: 9 }, E).error, 'revision-conflict');
  const r1 = be.dispatch('FN042', { ...base, idempotencyKey: 'a',
    expectedRevision: 0 }, E);
  assert.equal(r1.revision, 1);
  const r2 = be.dispatch('FN042', { ...base, idempotencyKey: 'a',
    expectedRevision: 0 }, E); // 同键同载荷重放（revision 已变也不冲突）
  assert.equal(r2.replayed, true); assert.equal(r2.receiptId, r1.receiptId);
  assert.equal(be.snapshot(E).revision, 1);
  assert.equal(be.dispatch('FN042', { ...base, idempotencyKey: 'a',
    expectedRevision: 0, payload: { limits: { maxPosPct: 30 } } }, E).error,
    'idempotency-key-conflict');
  // 回读仅同账号
  assert.equal(be.readback(r1.receiptId, E).readback, true);
  assert.equal(be.readback(r1.receiptId,
    { ...E, accountId: 'acct-b' }).error, 'receipt-not-found');
});

test('自报身份/密钥/未知字段/错路由错动作全拒（不剥离放行）', () => {
  const be = createAuthorityLedger();
  assert.match(write(be, 'FN042', { limits: { maxPosPct: 1 },
    permissions: ['E'] }).error, /self-reported-identity/);
  assert.match(write(be, 'FN042', { limits: { maxPosPct: 1 },
    nested: { accountId: 'x' } }).error, /self-reported-identity|unknown-field/);
  assert.match(write(be, 'FN042', { limits: { maxPosPct: 1 },
    apiKey: 'x' }).error, /secret-field/);
  assert.equal(write(be, 'FN042', { limits: { maxPosPct: 1 },
    extra: 1 }).error, 'unknown-field:extra');
  assert.equal(be.dispatch('FN042', { method: 'POST', route: '/api/paper',
    action: 'configure', payload: {}, idempotencyKey: 'x',
    expectedRevision: 0 }, E).error, 'route-mismatch');
  assert.equal(be.dispatch('FN042', { method: 'POST', route: ROUTE.FN042,
    action: 'settle', payload: {}, idempotencyKey: 'x',
    expectedRevision: 0 }, E).error, 'action-mismatch');
  assert.equal(be.dispatch('FN042', { method: 'GET', route: ROUTE.FN042,
    action: 'configure', payload: {} }, E).error, 'method-not-allowed');
  assert.equal(be.dispatch('FN999', { method: 'POST', route: '/x' }, E).state,
    'out-of-scope');
  assert.equal(be.dispatch('FN040', { method: 'POST', route: ROUTE.FN040,
    action: 'read', payload: {} }, { permissions: ['V'] }).error,
    'account-context-missing');
});

test('FN043 settle：勾稽/假日期/未来日/负市值/同日重复/显式更正', () => {
  const be = createAuthorityLedger();
  const ok = { date: '2026-12-18', cash: 100, marketValue: 900, equity: 1000,
    positions: [{ code: '600000', qty: 100, price: 9 }] };
  let r = write(be, 'FN043', ok);
  assert.equal(r.state, 'executed-isolated');
  assert.equal(write(be, 'FN043', { ...ok, date: '2026-02-30' }).error,
    'date-invalid');
  assert.equal(write(be, 'FN043', { ...ok, date: '2026-12-20' }).error,
    'date-in-future');
  assert.equal(write(be, 'FN043', { ...ok, date: '2026-12-19',
    marketValue: -1, equity: 99, positions: undefined }).error,
    'marketValue-negative');
  assert.equal(write(be, 'FN043', { ...ok, date: '2026-12-19',
    equity: 1001 }).error, 'equity-mismatch');
  assert.equal(write(be, 'FN043', { ...ok, date: '2026-12-19',
    positions: [{ code: '600000', qty: 100, price: 8 }] }).error,
    'positions-marketValue-mismatch');
  assert.equal(write(be, 'FN043', ok).error, 'settlement-date-duplicate');
  assert.equal(write(be, 'FN043', { ...ok, supersedes: true }).error,
    'supersedes-reason-required');
  r = write(be, 'FN043', { ...ok, cash: 200, marketValue: 800,
    positions: [{ code: '600000', qty: 100, price: 8 }],
    supersedes: true, reason: '券商更正' });
  assert.equal(r.state, 'executed-isolated');
  assert.equal(r.result.settlement.superseded, true);
  assert.equal(r.result.settlementCount, 1); // 更正不新增一行
  assert.equal(write(be, 'FN043', { ...ok, date: '2026-12-17' }).error,
    'settlement-date-out-of-order');
});

test('FN044/045/046 证据：预检绑定/过期/陈旧/单次消费/分母只增', () => {
  const be = createAuthorityLedger();
  // 未建立分母恒未齐备，自报 requiredKinds 被拒
  let r = read(be, 'FN046');
  assert.equal(r.result.complete, false);
  assert.equal(r.result.reason, 'required-kinds-not-established');
  assert.equal(read(be, 'FN046', { requiredKinds: ['risk'] }).error,
    'unknown-field:requiredKinds');
  const ev = [{ kind: 'risk', ref: 'ev/1' }, { kind: 'equity', ref: 'ev/2' }];
  r = write(be, 'FN044', { evidence: ev, requiredKinds: ['risk', 'equity'] });
  assert.equal(r.state, 'executed-isolated');
  assert.equal(r.revision, 0); // 预检不涨 revision
  const token = r.result.previewToken;
  // 篡改证据提交拒绝，且令牌未被消费
  assert.equal(write(be, 'FN045', { previewToken: token,
    evidence: [{ kind: 'risk', ref: 'ev/1' }] }).error,
    'evidence-differs-from-preview');
  r = write(be, 'FN045', { previewToken: token, evidence: ev });
  assert.equal(r.state, 'executed-isolated'); assert.equal(r.revision, 1);
  assert.equal(write(be, 'FN045', { previewToken: token, evidence: ev }).error,
    'preview-already-consumed');
  r = read(be, 'FN046');
  assert.equal(r.result.complete, true);
  // 第二批缩小分母不能凑齐备：requiredKinds 只增
  const ev2 = [{ kind: 'risk', ref: 'ev/3' }];
  const t2 = write(be, 'FN044', { evidence: ev2,
    requiredKinds: ['risk'] }).result.previewToken;
  write(be, 'FN045', { previewToken: t2, evidence: ev2 });
  assert.deepEqual(read(be, 'FN046').result.requiredKinds,
    ['risk', 'equity']);
  // 重复证据拒绝
  const t3 = write(be, 'FN044', { evidence: ev2,
    requiredKinds: ['risk'] }).result.previewToken;
  assert.equal(write(be, 'FN045', { previewToken: t3, evidence: ev2 }).error,
    'evidence-duplicate');
  // 预检后账本被改 → 令牌陈旧
  const t4 = write(be, 'FN044', { evidence: [{ kind: 'audit', ref: 'ev/9' }],
    requiredKinds: ['audit'] }).result.previewToken;
  write(be, 'FN042', { limits: { maxPosPct: 10 } });
  assert.equal(write(be, 'FN045', { previewToken: t4,
    evidence: [{ kind: 'audit', ref: 'ev/9' }] }).error,
    'preview-stale-revision');
  // 过期令牌（可信 nowMs 推进 16 分钟）
  const t5 = write(be, 'FN044', { evidence: [{ kind: 'audit', ref: 'ev/10' }],
    requiredKinds: ['audit'] }).result.previewToken;
  const later = { ...E, nowMs: NOW + 16 * 60 * 1000 };
  assert.equal(write(be, 'FN045', { previewToken: t5,
    evidence: [{ kind: 'audit', ref: 'ev/10' }] }, {}, later).error,
    'preview-expired');
  // 跨账号令牌不可用
  assert.equal(write(be, 'FN045', { previewToken: t5,
    evidence: [{ kind: 'audit', ref: 'ev/10' }] }, {},
    { ...E, accountId: 'acct-b' }).error, 'preview-not-found');
  // 证据校验：批内重复/坏哈希
  assert.equal(write(be, 'FN044', { evidence: [ev[0], ev[0]],
    requiredKinds: ['risk'] }).error, 'evidence-duplicate-in-batch');
  assert.equal(write(be, 'FN044', { evidence: [{ kind: 'risk', ref: 'x',
    hash: 'zz' }], requiredKinds: ['risk'] }).error, 'evidence-hash-invalid');
});

test('FN040 read：仅本人 E 可读，分页与脱敏（不回显证据 ref）', () => {
  const be = createAuthorityLedger();
  write(be, 'FN042', { limits: { maxPosPct: 20 } });
  write(be, 'FN043', { date: '2026-12-18', cash: 1, marketValue: 2,
    equity: 3 });
  const ev = [{ kind: 'risk', ref: 'secret-path/ev1' }];
  const t = write(be, 'FN044', { evidence: ev,
    requiredKinds: ['risk'] }).result.previewToken;
  write(be, 'FN045', { previewToken: t, evidence: ev });
  const r = read(be, 'FN040');
  assert.equal(r.state, 'executed-isolated');
  assert.equal(r.result.settlementCount, 1);
  assert.deepEqual(r.result.evidenceKindCounts, { risk: 1 });
  assert.ok(!JSON.stringify(r).includes('secret-path'));
  assert.equal(read(be, 'FN040', {}, E).state, 'executed-isolated');
  for (const denied of [V, M, { accountId: E.accountId }, { ...E, role: 'view' }]) {
    assert.equal(read(be, 'FN040', {}, denied).error, 'permission-denied');
    assert.equal(read(be, 'FN046', {}, denied).error, 'permission-denied');
    assert.equal(be.readback('r1', denied).error, 'permission-denied');
    assert.equal(be.snapshot(denied).error, 'permission-denied');
    assert.equal(be.verifyChain(denied).error, 'permission-denied');
  }
  assert.equal(read(be, 'FN040', { limit: 0 }).error, 'limit-invalid');
  assert.equal(read(be, 'FN040', { beforeDate: '2026-12-18' })
    .result.settlements.length, 0);
  // 陈旧读防护
  assert.equal(be.dispatch('FN040', { method: 'POST', route: ROUTE.FN040,
    action: 'read', payload: {}, expectedRevision: 0 }, E).error,
    'revision-conflict');
});

test('FN097 历史账户：逐日勾稽/去重/未来日/重复批次/与结算隔离', () => {
  const be = createAuthorityLedger();
  const rows = [
    { date: '2026-12-17', code: '600000', qty: 100, price: 9,
      cash: 100, equity: 1000 },
    { date: '2026-12-17', code: '000001', qty: 0, price: 10,
      cash: 100, equity: 1000 },
    { date: '2026-12-18', code: '600000', qty: 100, price: 10,
      cash: 100, equity: 1100 }];
  let r = write(be, 'FN097', { rows });
  assert.equal(r.state, 'executed-isolated');
  assert.equal(r.result.accountKind, 'historical-isolated');
  assert.deepEqual(r.result.dates, ['2026-12-17', '2026-12-18']);
  assert.equal(write(be, 'FN097', { rows }).error,
    'historical-batch-duplicate');
  assert.equal(write(be, 'FN097', { rows: [{ code: '600000' }] }).error,
    'row-invalid'); // p1b82 任意 rows 反例
  assert.equal(write(be, 'FN097', { rows: [rows[0], rows[0]] }).error,
    'row-duplicate-date-code');
  assert.equal(write(be, 'FN097', { rows: [{ ...rows[0], equity: 9999 }] })
    .error, 'equity-mismatch:2026-12-17');
  assert.equal(write(be, 'FN097', { rows: [{ ...rows[0],
    date: '2027-01-01' }] }).error, 'date-in-future');
  assert.equal(write(be, 'FN097', { rows: [rows[0],
    { ...rows[1], cash: 200 }] }).error, 'row-cash-inconsistent-same-date');
  // 历史批次不进权威结算
  const snap = be.snapshot(E);
  assert.equal(snap.settlements.length, 0);
  assert.equal(snap.historicalBatches, 1);
  assert.equal(read(be, 'FN040').result.historical.rows, 3);
});

test('审计哈希链：变更入链、预检/读不入链、verifyChain 可重算', () => {
  const be = createAuthorityLedger();
  write(be, 'FN042', { limits: { maxPosPct: 20 } });
  write(be, 'FN043', { date: '2026-12-18', cash: 1, marketValue: 2,
    equity: 3 });
  read(be, 'FN040');
  const v = be.verifyChain(E);
  assert.equal(v.ok, true); assert.equal(v.chainLength, 2);
  assert.match(v.chainHead, /^[0-9a-f]{64}$/);
  assert.equal(be.verifyChain({ ...E, accountId: 'acct-b' }).chainLength, 0);
});

test('RT041 雷达：GET 需本人 E 和原 M 授权，POST 只认 E 且载荷校验', () => {
  const be = createAuthorityLedger();
  const route = '/api/opportunity-radar';
  assert.equal(rt(be, 'RT041', 'GET', route, {}, M).error, 'permission-denied');
  assert.equal(rt(be, 'RT041', 'GET', route, { limit: 10 }, ownerMarket).state,
    'allowed-isolated');
  assert.equal(rt(be, 'RT041', 'GET', route, {}, E).error, 'permission-denied');
  assert.equal(rt(be, 'RT041', 'GET', route, {}, V).error, 'permission-denied');
  assert.equal(rt(be, 'RT041', 'POST', route, { intent: 'scan',
    codes: ['600000'] }, E).state, 'allowed-isolated');
  assert.equal(rt(be, 'RT041', 'POST', route, { intent: 'scan' }, M).error,
    'permission-denied');
  assert.equal(rt(be, 'RT041', 'POST', route, { intent: 'delete' }, E).error,
    'intent-invalid');
  assert.equal(rt(be, 'RT041', 'POST', route, { intent: 'scan',
    codes: ['60000'] }, E).error, 'codes-invalid');
  assert.equal(rt(be, 'RT041', 'DELETE', route, {}, E).error,
    'method-not-allowed');
  assert.equal(rt(be, 'RT041', 'get', route, {}, M).error,
    'method-not-allowed');
  assert.equal(rt(be, 'RT041', 'GET', `${route}/`, {}, M).error,
    'route-mismatch');
});

test('RT042 接收端：GET/POST 仅本人操作，POST 限非变更 ack/query', () => {
  const be = createAuthorityLedger();
  const route = '/api/opportunity-radar/receiver';
  assert.equal(rt(be, 'RT042', 'GET', route, {}, E).state, 'allowed-isolated');
  assert.equal(rt(be, 'RT042', 'POST', route, { eventId: 'e1', ack: true }, E)
    .result.mutated, false);
  assert.equal(rt(be, 'RT042', 'GET', route, {}, V).error, 'permission-denied');
  assert.equal(rt(be, 'RT042', 'POST', route, { eventId: 'e1' }, V).error,
    'permission-denied');
  assert.equal(rt(be, 'RT042', 'POST', route,
    { limits: { maxPosPct: 1 } }, E).error, 'unknown-field:limits');
  assert.equal(rt(be, 'RT042', 'POST', route, {}, E).error,
    'receiver-payload-empty');
  assert.match(rt(be, 'RT042', 'POST', route,
    { eventId: 'e1', role: 'admin' }, E).error, /self-reported-identity/);
});

test('RT011 账户摘要：GET 只认 E，V/M 不得代读，无载荷', () => {
  const be = createAuthorityLedger();
  const route = '/api/decision-center/account-summary';
  const r = rt(be, 'RT011', 'GET', route, undefined, E);
  assert.equal(r.state, 'allowed-isolated');
  assert.equal(r.result.responseContract.requiredLetter, 'E');
  assert.equal(rt(be, 'RT011', 'GET', route, undefined, V).error,
    'permission-denied');
  assert.equal(rt(be, 'RT011', 'GET', route, undefined, M).error,
    'permission-denied');
  assert.equal(rt(be, 'RT011', 'POST', route, {}, E).error,
    'method-not-allowed');
  assert.match(rt(be, 'RT011', 'GET', route, { accountId: 'acct-b' }, E).error,
    /self-reported-identity/);
});

test('RT065 决策管线：POST E，阶段顺序不可跳步/倒退', () => {
  const be = createAuthorityLedger();
  const route = '/api/research/decision-pipeline';
  const full = ['market', 'scan', 'judgement', 'pool', 'evidence'];
  const r = rt(be, 'RT065', 'POST', route, { stages: full }, E);
  assert.equal(r.state, 'allowed-isolated');
  assert.equal(r.result.complete, true);
  assert.equal(rt(be, 'RT065', 'POST', route,
    { stages: ['market', 'pool'] }, E).error, 'stage-order-invalid');
  assert.equal(rt(be, 'RT065', 'POST', route,
    { stages: ['scan', 'market'] }, E).error, 'stage-order-invalid');
  assert.equal(rt(be, 'RT065', 'POST', route, { stages: full }, V).error,
    'permission-denied');
  assert.equal(rt(be, 'RT065', 'GET', route, {}, E).error,
    'method-not-allowed');
});

test('RT071 东财宽度：POST E，家数勾稽/涨跌停边界/来源不冒充', () => {
  const be = createAuthorityLedger();
  const route = '/api/research/eastmoney-breadth';
  const ok = { date: '2026-12-19', total: 5000, up: 3000, down: 1800,
    flat: 200, limitUp: 80, limitDown: 5, source: 'eastmoney' };
  const r = rt(be, 'RT071', 'POST', route, ok, E);
  assert.equal(r.state, 'allowed-isolated');
  assert.equal(r.result.breadthPct, 60);
  assert.equal(r.result.countsAsReal, false);
  assert.equal(rt(be, 'RT071', 'POST', route, { ...ok, flat: 201 }, E).error,
    'breadth-count-mismatch');
  assert.equal(rt(be, 'RT071', 'POST', route, { ...ok, limitUp: 3001 }, E)
    .error, 'limitUp-invalid');
  assert.equal(rt(be, 'RT071', 'POST', route, { ...ok, source: 'tencent' }, E)
    .error, 'source-mismatch');
  assert.equal(rt(be, 'RT071', 'POST', route, { ...ok, date: '2026-12-20' }, E)
    .error, 'date-in-future');
  assert.equal(rt(be, 'RT071', 'POST', route, { ...ok, total: 0, up: 0,
    down: 0, flat: 0 }, E).error, 'total-zero');
  assert.equal(rt(be, 'RT071', 'POST', route, ok, V).error,
    'permission-denied');
  // RT 无 accountId ctx 一律拒绝（p1b82 缺口）
  assert.equal(be.dispatch('RT071', { method: 'POST', route, payload: ok },
    { permissions: ['E'] }).error, 'account-context-missing');
});

test('账号隔离：账本/限额/结算互不可见', () => {
  const be = createAuthorityLedger();
  write(be, 'FN042', { limits: { maxPosPct: 20 } });
  const b = { ...E, accountId: 'acct-b' };
  assert.deepEqual(be.snapshot(b).limits, {});
  assert.equal(read(be, 'FN040', {}, { ...E, accountId: 'acct-b' })
    .result.settlementCount, 0);
  assert.equal(be.snapshot(E).limits.maxPosPct, 20);
});

// ---- 326 第14路：后端契约真值核对（2026-12-19）----
test('真值核对① C329 标题逐条：路由/动作/字母与契约表一致', () => {
  const byId = new Map(C329_BINDINGS.map(b => [b.id, b.title]));
  for (const id of P1B_AUTHORITY_ROUTE_IDS) {
    const title = byId.get(id);
    assert.ok(title, `${id} 标题缺失`);
    const c = contractFor(id);
    assert.ok(title.includes(c.route), `${id} 标题路由不符:${title}`);
    if (c.action) assert.ok(title.includes(c.action),
      `${id} 标题动作不符:${title}`);
    if (c.methods) for (const [m, l] of Object.entries(c.methods))
      assert.ok(title.includes(`${m} ${l}`),
        `${id} 标题字母不符:${title}`);
  }
  // 同路由他编号标题亦在（路由不能反推编号的真源证据）
  for (const id of ['RT078', 'RT079', 'FN114', 'FN112'])
    assert.ok(byId.has(id), `${id} 应存在`);
});

test('真值核对② 守卫白名单审计：14 项判定如实，不冒充后端放行', () => {
  const a = guardTruthAudit();
  assert.equal(a.checks.length, 14);
  assert.deepEqual(a.summary, { 'route-missing-from-guard-whitelist': 10,
    'letter-semantics-undefined': 1, conflict: 2, consistent: 1 });
  assert.equal(a.backendPayloadTruth, 'missing-in-repo');
  assert.equal(a.countsAsReal, false);
  assert.equal(a.formallyAcceptedNew, 0);
  const get = (id, m) => a.checks.find(c => c.id === id && c.method === m);
  // 唯一一致：RT011 GET E（守卫 edit-only）
  assert.equal(get('RT011', 'GET').verdict, 'consistent');
  // RT042 标 V 但守卫 edit-only/写需 edit：冲突待裁决
  assert.equal(get('RT042', 'GET').verdict, 'conflict');
  assert.equal(get('RT042', 'POST').verdict, 'conflict');
  // RT041 GET M 原字母未裁决，守卫仅允许本人，旧查看身份必须拒绝
  assert.equal(get('RT041', 'GET').verdict, 'letter-semantics-undefined');
  assert.deepEqual(get('RT041', 'GET').guard,
    { view: 'unknown-role', edit: 'allow' });
  // 其余 POST 路由守卫白名单根本没有：edit 也 unknown-route
  for (const id of ['FN040', 'FN042', 'FN043', 'FN044', 'FN045',
    'FN046', 'FN097', 'RT065', 'RT071'])
    assert.equal(get(id, 'POST').verdict,
      'route-missing-from-guard-whitelist', id);
  assert.deepEqual(authorityRouteStatus().guardTruthSummary, a.summary);
});

test('归一化：账号/幂等键/证据 kind-ref 空白同义不分裂', () => {
  const be = createAuthorityLedger();
  const spaced = { ...E, accountId: ' acct-a ' };
  const r1 = be.dispatch('FN042', { method: 'POST', route: ROUTE.FN042,
    action: 'configure', payload: { limits: { maxPosPct: 20 } },
    idempotencyKey: ' k1 ', expectedRevision: 0 }, spaced);
  assert.equal(r1.state, 'executed-isolated');
  assert.equal(be.snapshot(E).limits.maxPosPct, 20); // 同一账号
  const r2 = be.dispatch('FN042', { method: 'POST', route: ROUTE.FN042,
    action: 'configure', payload: { limits: { maxPosPct: 20 } },
    idempotencyKey: 'k1', expectedRevision: 0 }, E);
  assert.equal(r2.replayed, true); // 同键重放不重复执行
  assert.equal(be.readback(r1.receiptId, spaced).readback, true);
  // 证据 kind 带空白与分母同义，齐备不假阴性
  const ev = [{ kind: ' risk ', ref: ' ev/1 ' }];
  const t = write(be, 'FN044', { evidence: ev,
    requiredKinds: ['risk'] }).result.previewToken;
  write(be, 'FN045', { previewToken: t, evidence: ev });
  assert.equal(read(be, 'FN046').result.complete, true);
});

test('fail-closed 补强：深嵌套/坏可信时钟/超量证据/假 since 日期', () => {
  const be = createAuthorityLedger();
  let deep = { limits: { maxPosPct: 1 } }; let cur = deep;
  for (let i = 0; i < 40; i++) { cur.n = {}; cur = cur.n; }
  assert.equal(write(be, 'FN042', deep).error, 'payload-too-deep');
  assert.equal(be.dispatch('FN040', { method: 'POST', route: ROUTE.FN040,
    action: 'read', payload: {} }, { ...E, today: '2026-02-30' }).error,
    'trusted-today-invalid');
  assert.equal(be.dispatch('FN040', { method: 'POST', route: ROUTE.FN040,
    action: 'read', payload: {} }, { ...E, nowMs: NaN }).error,
    'trusted-now-invalid');
  const many = Array.from({ length: 1001 },
    (_, i) => ({ kind: 'risk', ref: `ev/${i}` }));
  assert.equal(write(be, 'FN044', { evidence: many,
    requiredKinds: ['risk'] }).error, 'evidence-too-many-must-shard');
  assert.equal(rt(be, 'RT041', 'GET', '/api/opportunity-radar',
    { since: '2026-02-30' }, ownerMarket).error, 'since-invalid');
  // FN097 sourceRef 不再静默丢弃，坏类型拒绝
  const rows = [{ date: '2026-12-18', code: '600000', qty: 1, price: 9 }];
  assert.equal(write(be, 'FN097', { rows, sourceRef: 42 }).error,
    'sourceRef-invalid');
  assert.equal(write(be, 'FN097', { rows, sourceRef: ' import/1 ' })
    .result.sourceRef, 'import/1');
});

test('预检令牌：未消费上限与过期清退（不无界堆积）', () => {
  const be = createAuthorityLedger();
  for (let i = 0; i < 100; i++)
    assert.equal(write(be, 'FN044', { evidence:
      [{ kind: 'risk', ref: `ev/${i}` }], requiredKinds: ['risk'] })
      .state, 'executed-isolated');
  assert.equal(write(be, 'FN044', { evidence:
    [{ kind: 'risk', ref: 'ev/over' }], requiredKinds: ['risk'] }).error,
    'preview-too-many-pending');
  // 推进可信时钟过 TTL 后新预检清退旧令牌，名额恢复
  const later = { ...E, nowMs: NOW + 16 * 60 * 1000 };
  assert.equal(write(be, 'FN044', { evidence:
    [{ kind: 'risk', ref: 'ev/new' }], requiredKinds: ['risk'] },
    {}, later).state, 'executed-isolated');
});

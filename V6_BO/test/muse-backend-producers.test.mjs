// 74 缺口可自主生产者专项：覆盖登记/派生算法反例/不填零/敏感不出包。
import test from 'node:test';
import assert from 'node:assert/strict';
import { producerCoverage, PRODUCER_REGISTRY, ratePct, partitionCounts,
  factorTotal, rankRows, dedupCodes, maskPhone,
  backoffState, holdingsMarket, klineVolumeAmount, windowReturns,
  nextTradingDay, normalizeRow, priceCondition, focusList, lockStatus,
  lockPhone, lockDevices, configProjection, p1aProducers,
  P1A_INTERNAL_IDS, P1A_EXTERNAL_IDS, p1aSample, P2A7_IDS,
  P2A7_CONTRACTS, p2aProducers, isolatedSample, readP2aField,
  sampleContractCoverage }
  from '../public/nova/muse-backend-producers.mjs';

test('74条全登记不重不漏,自主程度分类,签收恒0', () => {
  const c = producerCoverage();
  assert.equal(c.total, 74);
  assert.equal(c.registered, 74);
  assert.deepEqual(c.unregistered, []);
  assert.deepEqual(c.extra, []);
  assert.equal(Object.values(c.byAutonomy).reduce((a, b) => a + b, 0), 74);
  assert.deepEqual(c.byAutonomy, { 'shape-normalizer': 22,
    'safe-projection': 11, derived: 26, retired: 3, 'isolated-contract': 7,
    'external-guard': 5 });
  for (const r of Object.values(PRODUCER_REGISTRY))
    assert.ok((r.autonomy==='retired' ? r.producer===null : r.producer) && r.stillNeeds);
  assert.equal(c.formallyAcceptedNew, 0);
});

test('派生算法:率/分母/因子/排名/去重,零分母与缺键不填零', () => {
  assert.equal(ratePct(3, 4), 75);
  assert.equal(ratePct(0, 0), null);
  assert.equal(ratePct(5, 4), null);
  assert.equal(partitionCounts([2, 1, 1], 4).value.conserved, true);
  assert.equal(partitionCounts([2, 1], 4).state, 'undetermined');
  assert.equal(factorTotal([{ score: 10, weight: 0.5 },
    { score: 20, weight: 0.5 }]).value.totalScore, 15);
  assert.equal(factorTotal([{ score: 10, weight: 1 },
    { score: 20 }]).value, null);
  const r = rankRows([{ code: 'a', s: 2 }, { code: 'b' },
    { code: 'c', s: 5 }], 's').value;
  assert.deepEqual(r.rows.map(x => [x.code, x.rank]), [['c', 1], ['a', 2]]);
  assert.equal(r.unrankedCount, 1);
  assert.deepEqual(dedupCodes(['600000', 'sh600000', 'bad', 1]).codes,
    ['600000', '000001']);
});

test('字段生产者:掩码/闲置/退避/市值/量额/窗口/交易日', () => {
  assert.equal(maskPhone('13812345678'), '138****5678');
  assert.equal(maskPhone('123'), null);
  assert.equal(backoffState({ failures: 3, baseMs: 1000 }).value.delayMs, 4000);
  assert.equal(backoffState({ failures: 99, baseMs: 1000 }).value.delayMs, 60000);
  assert.equal(holdingsMarket([{ qty: 100, price: 10 },
    { marketValue: 500 }]).value.market, 1500);
  assert.equal(holdingsMarket([{ qty: 100 }]).value, null); // 不部分求和
  assert.deepEqual(holdingsMarket([]).value.market, 0);
  assert.equal(klineVolumeAmount({ volume: -1, amount: 5 }).value.volume, null);
  const w = windowReturns(10, [{ label: '5d', price: 11 }, { label: '10d' }]);
  assert.ok(Math.abs(w.value.windows[0].returnPct - 10) < 1e-9);
  assert.equal(w.value.windows[1].returnPct, null);
  assert.equal(nextTradingDay('20261218',
    ['20261218', '20261221']).value.nextTradingDay, '20261221');
  assert.equal(nextTradingDay('20261218', ['20261218']).value.nextTradingDay,
    null); // 日历未覆盖不臆造
});

test('行归一白名单:敏感键剥离,缺code列missing,focus null≠空', () => {
  const row = normalizeRow('candidate',
    { code: 'sh600000', name: 'x', score: 1, password: 'p', extra: 1 });
  assert.equal(row.value.code, '600000');
  assert.ok(!('password' in row.value) && !('extra' in row.value));
  assert.deepEqual(row.strippedSecrets, ['password']);
  assert.ok(normalizeRow('candidate', {}).missing.includes('code'));
  assert.equal(focusList(null).value, null);
  assert.deepEqual(focusList([]).value, []);
  assert.equal(priceCondition(null).omitted, true);
  assert.equal(priceCondition({ op: '>=', threshold: 10 }).value.field, 'price');
  assert.equal(priceCondition({ op: '==', threshold: 10 }).value, null);
});

test('权限/配置投影:明文拒绝,掩码出包,ownership恒false,范围校验', () => {
  assert.equal(lockStatus({ role: 'edit', password: 'secret' }).value, null);
  const s = lockStatus({ role: 'view', hasPassword: true,
    hasBoundPhone: true, boundPhoneRaw: '13812345678', appVer: '1.0' });
  assert.equal(s.value.boundPhone, '138****5678');
  assert.ok(!JSON.stringify(s).includes('13812345678'));
  assert.equal(lockPhone({ bound: true, raw: '13812345678' })
    .value.ownershipVerified, false);
  const d = lockDevices([{ id: 'dev1', role: 'edit', ts: 0 }], 3600000);
  assert.ok(lockDevices([{ id: 'dev2', role: 'view', ts: 0 }], 3600000).missing.includes('items[0].role'));
  assert.equal(Object.hasOwn(d.value.items[0],'idleLeftHours'), false);
  const cfg = configProjection({ revision: 3, cfgSet: { a: 99 },
    cfgRange: { a: { min: 0, max: 10 } } }, 'edit');
  assert.equal(cfg.value.writable, true);
  assert.ok(cfg.missing.some(m => m.includes('超出cfgRange')));
  assert.equal(configProjection({ revision: 3 }, 'view').value.writable, false);
});

test('P1-A22生产者:守卫不冒充,分母/晋级/估计/撤回/取消', () => {
  assert.equal(Object.keys(p1aProducers).length, 22);
  assert.equal(p1aProducers.EV10({ input: 10, kept: 7, invalidated: 3 })
    .value.conserved, true);
  assert.equal(p1aProducers.EV12({ poolId: '05', sealedAmount: 0,
    promoted: true }).state, 'undetermined');
  assert.equal(p1aProducers.C18({ amount: 1, unit: 'CNY', source: 's',
    isEstimate: true }).value.claimedAsTrade, false);
  assert.equal(p1aProducers.C19({ publishedAt: 1, knownAt: 2, source: 's',
    withdrawn: true }).value.conclusion, null);
  assert.equal(p1aProducers.C22({ taskId: 't', resultTaskId: 't',
    cancelQueried: true }).value.claimedStopped, false);
  assert.equal(p1aProducers.R18({ day: '20261218', signalCount: 0,
    hitCount: 0 }).value.claimedHitRate, null);
  assert.equal(p1aProducers.REVIEW12({ day: '20261218', planDay: '20261221',
    watchCodes: ['600000', '600000'] }).value.watchCodes.length, 1);
  assert.equal(p1aProducers.C03({ day: '20261218',
    pools: Array.from({ length: 7 }, (_, i) => ({
      poolId: String(i + 1).padStart(2, '0'), day: '20261218',
      state: 'published', codes: ['600000'] })) }).state, 'produced');
  for (const fn of Object.values(p1aProducers))
    assert.equal(fn({}).formallyAcceptedNew, 0);
});

test('181内部样本契约对账:P1-A22(17+5)+P2-A7=29,内部24外部5', () => {
  const c = sampleContractCoverage();
  assert.equal(c.total, 29);
  assert.equal(c.internal, 24);
  assert.equal(c.external, 5);
  assert.deepEqual(c.p1a.externalIds,
    ['EV12', 'C18', 'C19', 'R17', 'R22']);
  assert.equal(c.p1a.internal, 17);
  assert.deepEqual(c.p2a.ids, ['FD004', 'FD005', 'FD017', 'FD091',
    'FD118', 'FD119', 'FD261']);
  assert.equal(new Set([...P1A_INTERNAL_IDS, ...P1A_EXTERNAL_IDS,
    ...P2A7_IDS]).size, 29);
  assert.equal(c.countsAsReal, false);
  assert.equal(c.formallyAcceptedNew, 0);
  for (const id of P2A7_IDS) {
    assert.equal(PRODUCER_REGISTRY[id].autonomy, 'isolated-contract');
    assert.ok(P2A7_CONTRACTS[id].fields.length >= 2);
    assert.ok(P2A7_CONTRACTS[id].nullSemantics);
  }
  for (const id of P1A_EXTERNAL_IDS)
    assert.equal(PRODUCER_REGISTRY[id].autonomy, 'external-guard');
});

test('P2-A7生产者:FD004 null契约/FD005守卫派生/FD118阶段/FD119样本', () => {
  const b0 = p2aProducers.FD004({ failures: 0 });
  assert.equal(b0.state, 'produced');
  assert.equal(b0.value, null); // 无退避合契约 null
  const b3 = p2aProducers.FD004({ failures: 3, baseMs: 1000,
    lastFailureAt: 10000, now: 11000 });
  assert.equal(b3.value.delayMs, 4000);
  assert.equal(b3.value.nextRetryAt, 14000);
  assert.equal(b3.value.coolingDown, true);
  assert.equal(p2aProducers.FD004({ failures: 2 }).value.nextRetryAt,
    null); // 无时点不填零
  const closed = p2aProducers.FD005({ tradingDay: '20261218',
    calendarDay: '20261219', isTradingDay: false,
    reason: '休市', checkedAt: 1000 });
  assert.equal(closed.value.guardState, 'closed');
  assert.equal(closed.value.intercept, true);
  assert.equal(p2aProducers.FD005({ tradingDay: '20261218',
    calendarDay: '20261219', isTradingDay: true, reason: '跨日',
    checkedAt: 1000 }).value.guardState, 'cross-day-blocked');
  assert.equal(p2aProducers.FD005({ evaluated: false }).value, null);
  assert.equal(p2aProducers.FD005({ tradingDay: '20261219',
    calendarDay: '20261219', isTradingDay: false, checkedAt: 1000 })
    .state, 'undetermined'); // 拦截无原因
  const t = p2aProducers.FD118({ tradeDay: '20261219', phase: 'morning',
    observedAt: 1000, nextPhaseAt: 2000, source: 'calendar' });
  assert.equal(t.value.sessionOpen, true);
  assert.equal(p2aProducers.FD118({ tradeDay: '20261219',
    phase: 'midday-break', observedAt: 2000, nextPhaseAt: 1000,
    source: 'calendar' }).state, 'undetermined');
  const cy = p2aProducers.FD119({ tradeDay: '20261219',
    stage: 'expansion', upCount: 3000, limitUpCount: 50,
    limitDownCount: 5, sampleSize: 5000, observedAt: 1000,
    source: 'breadth' });
  assert.equal(cy.value.breadthUpRatio, 60);
  const cy0 = p2aProducers.FD119({ tradeDay: '20261219',
    stage: 'expansion', breadthUpRatio: 99, sampleSize: 0,
    observedAt: 1000, source: 'breadth' });
  assert.equal(cy0.value.stage, 'unknown'); // 零样本不冒充阶段
  assert.equal(cy0.value.breadthUpRatio, null);
  assert.equal(p2aProducers.FD119({ tradeDay: '20261219',
    stage: 'expansion', upCount: 6000, sampleSize: 5000,
    observedAt: 1000, source: 'breadth' }).state, 'undetermined');
});

test('P2-A7生产者:FD091 mode/FD017单条详情/FD261偏好一致性', () => {
  const tpl = p2aProducers.FD091({ mode: 'templates',
    templates: [{ id: 't1', name: 'x', mode: 'a', version: 1,
      token: 'secret' }] });
  assert.equal(tpl.value.templateCount, 1);
  assert.ok(!JSON.stringify(tpl).includes('secret'));
  const gaps = p2aProducers.FD091({ mode: 'evidence-gaps',
    code: 'sh600000', gaps: [] });
  assert.equal(gaps.value.gapsComplete, true);
  assert.equal(p2aProducers.FD091({ mode: 'evidence-gaps',
    code: '600000', gaps: [{ field: 'f', state: 'missing' }] })
    .value.gapsComplete, false);
  assert.equal(p2aProducers.FD091({ mode: 'bogus' }).state,
    'undetermined');
  // 列表不冒充单条回执；受理不等于实收
  assert.equal(p2aProducers.FD017({ log: [{ id: 'l1' }] }).state,
    'undetermined');
  const acc = p2aProducers.FD017({ detail: { kind: 'plan-notice',
    id: 'n1', channel: 'feishu', receiptState: 'accepted',
    sentAt: 1000, code: '600000', attempts: 1 } });
  assert.equal(acc.value.deliveredClaimed, false);
  assert.equal(p2aProducers.FD017({ detail: { kind: 'plan-notice',
    id: 'n1', channel: 'feishu', receiptState: 'terminal-confirmed',
    sentAt: 1000, attempts: 1 } }).value.deliveredClaimed, true);
  const pref = p2aProducers.FD261({ enabled: true, mode: 'observe',
    riskProfile: 'balanced', watchCodes: ['600000', 'sh600000'],
    notify: true });
  assert.deepEqual(pref.value.watchCodes, ['600000']);
  assert.equal(p2aProducers.FD261({ enabled: false, mode: 'assist',
    notify: false }).state, 'undetermined');
  assert.equal(p2aProducers.FD261({ enabled: false, notify: false })
    .value.mode, 'off');
  assert.equal(p2aProducers.FD261({ enabled: true, mode: 'observe',
    notify: true }).value.watchCodes, null); // 未配置≠空
  assert.deepEqual(p2aProducers.FD261({ enabled: true, mode: 'observe',
    watchCodes: [], notify: true }).value.watchCodes, []);
  assert.equal(p2aProducers.FD261({ enabled: true, mode: 'observe',
    notify: true, password: 'x' }).state, 'undetermined');
  // config 投影复用同一生产者
  assert.equal(configProjection({ revision: 1, cfgSet: {}, cfgRange: {},
    investmentAssistant: { enabled: true, mode: 'assist',
      notify: false } }, 'edit').value.investmentAssistant.mode, 'assist');
});

test('P2-A7隔离样本+深消费双读:契约/ok-null/旧空对象/缺失/非法', () => {
  const samples = {
    FD004: { failures: 2, lastFailureAt: 1000 },
    FD005: { tradingDay: '20261219', calendarDay: '20261219',
      isTradingDay: true, checkedAt: 1000 },
    FD017: { detail: { kind: 'plan-notice', id: 'n1',
      channel: 'feishu', receiptState: 'unknown', attempts: 0 } },
    FD091: { mode: 'evidence-gaps', code: '600000', gaps: [] },
    FD118: { tradeDay: '20261219', phase: 'auction', observedAt: 1000,
      source: 'calendar' },
    FD119: { tradeDay: '20261219', stage: 'transition',
      sampleSize: 0, observedAt: 1000, source: 'breadth' },
    FD261: { enabled: false, notify: false },
  };
  for (const id of P2A7_IDS) {
    const s = isolatedSample(id, samples[id]);
    assert.equal(s.state, 'produced', id);
    assert.equal(s.countsAsReal, false);
    assert.equal(s.formallyAcceptedNew, 0);
    assert.equal(readP2aField(id, s.payload).state, 'contract', id);
  }
  assert.equal(readP2aField('FD004', { backoff: null }).state, 'ok-null');
  assert.equal(readP2aField('FD005', { dayGuard: null }).state, 'ok-null');
  assert.equal(readP2aField('FD118', { timing: null }).state, 'invalid');
  assert.equal(readP2aField('FD091', { result: {} }).state,
    'needs-backend'); // 旧空对象不消费
  assert.equal(readP2aField('FD017', { log: [] }).state, 'missing');
  assert.equal(readP2aField('FD261',
    { investmentAssistant: { enabled: 'yes', mode: 'off',
      riskProfile: null, watchCodes: null, notify: false } }).state,
    'invalid');
  const extra = readP2aField('FD261',
    { investmentAssistant: { enabled: false, mode: 'off',
      riskProfile: null, watchCodes: null, notify: false,
      futureKey: 1 } });
  assert.equal(extra.state, 'contract');
  assert.deepEqual(extra.unknownKeys, ['futureKey']);
  assert.equal(readP2aField('FD261',
    { investmentAssistant: { enabled: false, mode: 'off',
      riskProfile: null, watchCodes: null, notify: false,
      token: 'x' } }).state, 'invalid');
});

test('P1-A内部17强化:分母隔离/授权门/回读/样本不足/并列名次', () => {
  const pools = Array.from({ length: 7 }, (_, i) => ({
    poolId: String(i + 1).padStart(2, '0'), day: '20261219',
    state: i === 0 ? 'zero-hit' : 'published',
    codes: i === 0 ? [] : ['600000'] }));
  const c03 = p1aProducers.C03({ day: '20261219', pools,
    page: 1, pageSize: 20 });
  assert.equal(c03.state, 'produced');
  assert.equal(c03.value.denominator, 6);
  const dup = p1aProducers.C03({ day: '20261219',
    pools: pools.map(p => ({ ...p, poolId: '01' })) });
  assert.equal(dup.state, 'undetermined'); // 重复池号
  assert.equal(p1aProducers.C03({ day: '20261219',
    pools: pools.map(({ poolId, ...p }) => p) }).state,
    'undetermined'); // 不发明池号
  assert.equal(p1aProducers.EV10({ input: 3, kept: ['600000', '000001'],
    invalidated: ['600000'] }).state, 'undetermined'); // 隔离失败
  const unauth = p1aProducers.C26({ code: '600000', provider: 'p',
    mode: 'capture', impactChecked: true });
  assert.equal(unauth.value.executable, false);
  assert.equal(unauth.state, 'undetermined');
  const auth = p1aProducers.C26({ code: '600000', provider: 'p',
    mode: 'capture', impactChecked: true, authorized: true,
    explicitTrigger: true, idempotencyKey: 'k1', readbackOk: true });
  assert.equal(auth.value.executable, true);
  assert.equal(auth.value.executedClaimed, false);
  assert.equal(p1aProducers.C04({ code: '600000',
    auctionDay: '20261218', archiveState: 'missing',
    tradingDays: ['20261218', '20261221'] }).state,
    'undetermined'); // 缺档无原因
  assert.equal(p1aProducers.R14({ runId: 'r', startedAt: 5000,
    lines: [{ at: 1000, level: 'info' }] }).state, 'undetermined');
  assert.equal(p1aProducers.R15({ strategyId: 's', scanning: true,
    params: { token: 'x' } }).state, 'undetermined');
  const r18 = p1aProducers.R18({ day: '20261219', signalCount: 0,
    hitCount: 0 });
  assert.equal(r18.state, 'produced');
  assert.equal(r18.value.claimedHitRate, null);
  assert.equal(r18.value.sampleState, 'insufficient-samples');
  const r20 = p1aProducers.R20({ rankedBy: 'ret', rows: [
    { code: 'a', ret: 5, token: 'x' }, { code: 'b', ret: 5 },
    { code: 'c', ret: 1 }] });
  assert.deepEqual(r20.value.rows.map(r => r.rank), [1, 1, 3]);
  assert.ok(!JSON.stringify(r20).includes('token'));
  assert.equal(p1aProducers.C22({ taskId: 't', resultTaskId: 't',
    cancelQueried: true, status: 'running' }).value.claimedStopped,
    false);
  assert.equal(p1aProducers.C22({ taskId: 't', resultTaskId: 't',
    status: 'stopped' }).value.claimedStopped, true);
  const c31 = p1aProducers.C31({ scanState: 'done', cacheState: 'warm',
    persisted: true, writeConfirmed: true, readbackOk: false,
    priorStateKept: true });
  assert.equal(c31.state, 'undetermined'); // 写入无回读
  assert.equal(p1aProducers.C31({ scanState: 'done',
    cacheState: 'warm' }).value.priorStateKept, null); // 不捏造保留
  assert.equal(p1aProducers.C37({ decisionId: 'd', batchId: 'b',
    version: 1, selected: 2, rejected: 1, pending: 0, arrived: 9 })
    .state, 'undetermined');
  const arrivedWithoutSelection = p1aProducers.C37({ decisionId: 'd',
    batchId: 'b', version: 1, selected: 0, rejected: 2, pending: 0,
    arrived: 2, denominator: 2 });
  assert.equal(arrivedWithoutSelection.state, 'undetermined');
  assert.ok(arrivedWithoutSelection.missing.includes('arrived<=selected'));
  assert.equal(p1aProducers.C39({ mode: 'preview',
    historyAvailable: true, historyCount: 0 }).value.historyShownEmpty,
    true);
  assert.equal(p1aProducers.C39({ mode: 'preview',
    historyAvailable: false }).value.historyShownEmpty, false);
  const rv11 = p1aProducers.REVIEW11({ day: '20261219',
    strategyId: 's', sampleSize: 2, winCount: 2, minSample: 30 });
  assert.equal(rv11.value.claimedWinRate, null);
  assert.equal(rv11.value.sampleState, 'insufficient-samples');
  assert.equal(p1aProducers.REVIEW12({ day: '20261219',
    planDay: '20261222', watchCodes: ['bad'] }).state, 'undetermined');
  assert.equal(p1aProducers.REVIEW13({ day: '20261219',
    archiveDay: '20261218', source: 'archive', sections: ['a'],
    missingSections: [] }).value.archiveComplete, true);
  for (const id of P1A_INTERNAL_IDS) {
    const s = p1aSample(id, {});
    assert.equal(s.route, null, id); // 路由待指派不臆造
    assert.equal(s.countsAsReal, false);
    assert.equal(s.external, false);
  }
});

test('P1-A外部5守卫:估算/自报/未核权重不冒充真实', () => {
  assert.equal(p1aProducers.EV12({ poolId: '05', sealedAmount: 100,
    sealSource: 'estimate', promoted: false }).value.sealVerified,
    false);
  assert.equal(p1aProducers.EV12({ poolId: '05', sealedAmount: 100,
    sealSource: 'native-orderbook', promoted: true })
    .value.sealVerified, true);
  assert.equal(p1aProducers.EV12({}).external, true);
  assert.equal(p1aProducers.C18({ amount: 1, unit: 'CNY', source: 's',
    isEstimate: false }).value.claimedAsTrade, false);
  assert.equal(p1aProducers.C19({ publishedAt: 1, knownAt: 2 })
    .state, 'undetermined'); // 缺源
  assert.equal(p1aProducers.R17({ strategyId: 's',
    factors: [{ score: 10, weight: 1 }] }).value.formalClaimed, false);
  const r22 = p1aProducers.R22({ desktopDay: '20261219',
    mobileDay: '20261219', desktopOk: true, mobileOk: true });
  assert.equal(r22.value.sameDataDay, true);
  assert.equal(r22.value.realDeviceVerified, false);
  for (const id of P1A_EXTERNAL_IDS)
    assert.equal(p1aSample(id, {}).external, true);
});

test('双读跨字段一致性:手写样本不得绕过派生口径', () => {
  assert.equal(readP2aField('FD004', { backoff: { failures: 0,
    delayMs: 0, capMs: 60000, nextRetryAt: null, coolingDown: null } })
    .state, 'invalid');
  assert.equal(readP2aField('FD017', { result: { kind: 'plan-notice',
    noticeId: 'n', channel: 'feishu', receiptState: 'accepted',
    sentAt: null,
    code: null, attempts: 1, deliveredClaimed: true } }).state,
    'invalid');
  assert.equal(readP2aField('FD261', { investmentAssistant: {
    enabled: false, mode: 'assist', riskProfile: null,
    watchCodes: null, notify: false } }).state, 'invalid');
  assert.equal(p2aProducers.FD091({ mode: 'templates',
    templates: [{ name: 'x' }] }).state, 'undetermined');
});

// ---- wave06 B4 后端类 24 条路由回包翻译 ----
import { B4_BACKEND_IDS, B4_BACKEND_GROUPS, translateBackendRoutes }
  from '../public/nova/muse-backend-producers.mjs';

const NOW06 = Date.parse('2026-12-19T10:00:00+08:00');
const fullRoutes06 = () => ({
  '/api/lock/status': { role: 'edit', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****5678', appVer: '1.2.3' },
  '/api/lock/phone': { bound: true, masked: '138****5678',
    ownershipVerified: false },
  '/api/lock/devices': { items: [{ id: 'dev1', role: 'edit',
    ts: NOW06 - 3600000, idleLeftHours: 1 }], viewIdleHours: 2 },
  '/api/config': { revision: 3, writable: true,
    cfgSet: { a: 5 }, cfgRange: { a: { min: 0, max: 10 } } },
  '/api/holdings': { items: [{ code: '600000', name: 'x', qty: 100,
    price: 10, marketValue: 1000 }], summary: { market: 1000 } },
  '/api/push-log': { log: [{ id: 'l1', channel: 'feishu',
    status: 'accepted', ts: NOW06 - 1000, code: '600000', attempts: 1 }],
    count: 1, shown: 1, sentToday: 1 },
  '/api/diag': { financial: { totalAssets: 100 } },
  '/api/state': { closeSession: { tradeDate: '2026-12-18',
    cards: { C01: { state: 'done' } } } },
});

test('wave06:24条登记不重,全路由形状逐条supplied,签收恒0', () => {
  assert.equal(B4_BACKEND_IDS.length, 24);
  assert.equal(new Set(B4_BACKEND_IDS).size, 24);
  assert.equal(B4_BACKEND_GROUPS.reduce((a, g) => a + g.ids.length, 0), 24);
  const r = translateBackendRoutes(fullRoutes06(), { now: NOW06 });
  assert.equal(r.total, 24);
  assert.deepEqual(r.missingIds, []);
  assert.deepEqual(r.invalidIds, []);
  assert.equal(r.suppliedIds.length, 21);
  assert.equal(r.countsAsReal, false);
  assert.equal(r.responseVerified, false);
  assert.equal(r.formallyAcceptedNew, 0);
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  assert.equal(byId.FD052.value, '138****5678');
  for (const id of ['FD050','FD083','FD084']) {
    assert.equal(byId[id].state, 'retired');
    assert.equal(byId[id].value, null);
  }
  assert.equal(byId.FD105.value, 1000);
});

test('wave06:缺回包不造——空输入21条missing，3条退役,单路由缺失只影响其组', () => {
  const empty = translateBackendRoutes({}, { now: NOW06 });
  assert.equal(empty.missingIds.length, 21);
  assert.equal(empty.suppliedIds.length, 0);
  assert.ok(empty.rows.every(x => x.value === null
    && ['absent','retired'].includes(x.source)));
  const partial = fullRoutes06(); delete partial['/api/config'];
  const r = translateBackendRoutes(partial, { now: NOW06 });
  assert.deepEqual(r.missingIds.sort(),
    ['FD259', 'FD260', 'FD262', 'FD263']);
  assert.equal(r.suppliedIds.length, 17);
  // null 合契约与缺失分开：financial/closeSession null 是 supplied-null
  const nul = translateBackendRoutes({ '/api/diag': { financial: null },
    '/api/state': { closeSession: null } }, { now: NOW06 });
  const byId = Object.fromEntries(nul.rows.map(x => [x.id, x]));
  assert.equal(byId.FD006.state, 'supplied-null');
  assert.equal(byId.FD149.state, 'supplied-null');
  assert.equal(byId.FD150.state, 'missing'); // 不造空 cards
});

test('wave06:拒绝信封整路由不采,明文手机号invalid且不回显', () => {
  const r = translateBackendRoutes({
    '/api/lock/status': { ok: false, error: 'locked', role: 'edit',
      hasPassword: true, hasViewPassword: true, hasBoundPhone: true,
      boundPhone: '138****5678', appVer: '1' },
    '/api/lock/phone': { bound: true, masked: '13812345678',
      ownershipVerified: true },
  }, { now: NOW06 });
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  for (const id of ['FD048', 'FD049', 'FD051', 'FD052', 'FD053'])
    assert.equal(byId[id].state, 'rejected', id);
  assert.equal(byId.FD078.state, 'invalid');
  assert.equal(byId.FD079.state, 'invalid'); // 自称已验证不采信
  assert.ok(!JSON.stringify(r).includes('13812345678'));
});

test('wave06:config敏感键剥离+writable冲突,holdings市值对账与派生', () => {
  const r = translateBackendRoutes({
    '/api/lock/status': { role: 'view', hasPassword: false,
      hasViewPassword: false, hasBoundPhone: false, boundPhone: null,
      appVer: '1' },
    '/api/config': { revision: 1, writable: true,
      cfgSet: { a: 1, token: 'sekret' }, cfgRange: {} },
    '/api/holdings': { items: [{ code: '600000', qty: 100, price: 10 }],
      summary: { market: 9999 } },
  }, { now: NOW06 });
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  assert.equal(byId.FD260.state, 'invalid'); // view 却 writable
  assert.equal(byId.FD262.state, 'invalid');
  assert.ok(!JSON.stringify(r).includes('sekret'));
  assert.equal(byId.FD105.state, 'invalid'); // 9999≠100×10
  // summary 缺失时由行复算并标注 derived；summary=null 不覆盖
  const d = translateBackendRoutes({ '/api/holdings': {
    items: [{ code: '600000', qty: 100, price: 10 }] } }, { now: NOW06 });
  assert.equal(d.rows.find(x => x.id === 'FD105').value, 1000);
  assert.equal(d.rows.find(x => x.id === 'FD105').source,
    'derived-from-route');
  const n = translateBackendRoutes({ '/api/holdings': {
    items: [{ code: '600000', qty: 100, price: 10 }],
    summary: { market: null } } }, { now: NOW06 });
  assert.equal(n.rows.find(x => x.id === 'FD105').state, 'supplied-null');
  // 裸持仓行/负 qty 不供数
  const bare = translateBackendRoutes({ '/api/holdings': {
    items: [{ code: '600000' }] } }, { now: NOW06 });
  assert.equal(bare.rows.find(x => x.id === 'FD101').state, 'invalid');
  assert.equal(bare.rows.find(x => x.id === 'FD105').state, 'missing');
  assert.equal(holdingsMarket([{ qty: -5, price: 10 }]).value, null);
});

test('wave06:生产者直收路由形状(lockStatus/devices/config writable)', () => {
  const s = lockStatus({ role: 'edit', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****5678', appVer: '1' });
  assert.equal(s.state, 'produced');
  assert.equal(s.value.boundPhone, '138****5678');
  assert.equal(lockStatus({ role: 'edit', hasBoundPhone: false,
    boundPhone: '138****5678', appVer: '1' }).state, 'undetermined');
  const d = lockDevices({ items: [{ id: 'd1', role: 'edit',
    ts: NOW06 - 3600000 }], viewIdleHours: 2 }, NOW06);
  assert.equal(d.state, 'produced');
  assert.equal(Object.hasOwn(d.value.items[0],'idleLeftHours'), false);
  assert.equal(lockDevices({ items: [{ id: 'd1', role: 'bogus',
    ts: NOW06 }], viewIdleHours: 2 }, NOW06).state,
    'undetermined');
  // role 未知采信路由 writable，不默认只读；cfgSet 敏感键不出包
  const c = configProjection({ revision: 2, writable: true,
    cfgSet: { password: 'sekret', a: 1 }, cfgRange: {} });
  assert.equal(c.value.writable, true);
  assert.ok(!JSON.stringify(c).includes('sekret'));
  assert.ok(c.missing.some(m => m.includes('敏感键')));
});

test('wave06:空数组明示空/financial error partial/closeSession无tradeDate', () => {
  const r = translateBackendRoutes({
    '/api/lock/devices': { items: [], viewIdleHours: 2 },
    '/api/holdings': { items: [], summary: { market: 0 } },
    '/api/push-log': { log: [], count: 0, shown: 0, sentToday: 0 },
    '/api/diag': { financial: { error: 'upstream' } },
    '/api/state': { closeSession: { cards: {} } },
  }, { now: NOW06 });
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  for (const id of ['FD080', 'FD081', 'FD082', 'FD101',
    'FD013', 'FD150'])
    assert.equal(byId[id].state, 'supplied-empty', id);
  assert.equal(byId.FD084.state, 'retired');
  assert.equal(byId.FD105.value, 0);
  // 判定真源对嵌套 error 亦 fail-closed，整路由 rejected 不采
  assert.equal(byId.FD006.state, 'rejected');
  assert.deepEqual(r.partialIds, []);
  assert.equal(byId.FD149.state, 'missing'); // 无 tradeDate 不供数
});

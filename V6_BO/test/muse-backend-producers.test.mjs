// 74 缺口可自主生产者专项：覆盖登记/派生算法反例/不填零/敏感不出包。
import test from 'node:test';
import assert from 'node:assert/strict';
import { producerCoverage, PRODUCER_REGISTRY, ratePct, partitionCounts,
  factorTotal, rankRows, dedupCodes, maskPhone, idleLeftHours,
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
    'safe-projection': 13, derived: 27, 'isolated-contract': 7,
    'external-guard': 5 });
  for (const r of Object.values(PRODUCER_REGISTRY))
    assert.ok(r.producer && r.stillNeeds);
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
  assert.equal(idleLeftHours(0, 3600000, 2), 1);
  assert.equal(idleLeftHours(null, 0, 2), null);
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
  const d = lockDevices([{ id: 'dev1', role: 'view', ts: 0 }], 2, 3600000);
  assert.equal(d.value.items[0].idleLeftHours, 1);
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

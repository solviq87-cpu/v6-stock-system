'use strict';
// WB-129 阶段③/⑦ + 附录B A5/A6 专项：调度真实 nextAt/lastSuccessfulAt/重试、
// 节假日与盘后复盘、逐类故障注入与真实恢复接续、统一发布号与消费者隔离。
// 断言一律针对原模块的真实计算结果或真实注入反例，不以状态字段、计数、
// 哈希存在、常量 true、自报 passed 或调用次数冒充通过。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);

const M = require('../src/core/wb129-scheduler-fault-recovery.cjs');
const {countdownState, nextBaseDelay, baseCollectionSlot, REFRESH_LAYERS} = require('../src/core/refresh-cadence');
const {createPanelRefreshPolicy} = require('../src/core/panel-refresh-policy');
const {createMarketSourceCadence} = require('../src/core/market-source-cadence');
const {createMarketRequestGovernor} = require('../src/core/market-request-governor');
const {assistantSchedule, readAssistantPreferences} = require('../src/core/investment-assistant-preferences');
const {aShareCalendarDate, assessDailyBarFinality} = require('../src/core/a-share-calendar');
const {classifyQuoteTime, sourceQuoteTimeSeconds, chinaMarketWindowHint} = require('../src/core/market-snapshot-quote-time');
const {sourceLineage, resolveUpstream, resolveEvidenceUpstream} = require('../src/core/data-source-lineage');
const {cleanStockPoolPublication} = require('../src/core/stock-observation-queue');
const {digest} = require('../src/core/research-workspace-store');
const {DTL_READINESS_CATALOG, planDtlIncrementalRerun, executeDtlIncrementalRerun, dtlRerunConsumerMap} = require('../src/core/dtl-data-receipt-readiness');
const {assessShadowRuntimeHealth} = require('../src/core/factor-shadow-runtime-health');
const {createFeishuTransportScheduler} = require('../src/server/feishu-transport-scheduler');
const {auditNotificationDedup, dedupKeyOf} = require('../src/core/notification-dedup-audit');

// 2026-12-28（周一）15:15 北京时间；session 为原模块要求的真实日历判定输入。
const NOW = Date.parse('2026-12-28T07:15:00.000Z');
const DAY = aShareCalendarDate(NOW);
const OPEN = {day: DAY, minute: 915, calendarKnown: true, openDay: true};
const CLOSED = {day: DAY, minute: 915, calendarKnown: true, openDay: false};
const PREFS = {enabled: true};
const EM = 'https://push2.eastmoney.com/api/qt/clist/get';
const TX = 'https://qt.gtimg.cn/q=sh600000';
const SINA = 'https://hq.sinajs.cn/list=sh600000';
const row = (key, status = 'ready-to-consume', fingerprint = 'a'.repeat(64)) => ({key, status, contentFingerprint: fingerprint});
const currentOf = keys => ({fingerprint: 'cur-' + keys.length, rows: keys.map(k => row(k))});
const rowsById = result => Object.fromEntries(result.rows.map(r => [r.id, r]));

test('一、后台独立调度：nextAt/lastSuccessfulAt/重试只由原 countdownState 的真实拉取时点推导', async () => {
  const started = NOW - REFRESH_LAYERS.allMarket.producerMs;
  const finished = NOW - REFRESH_LAYERS.allMarket.producerMs + 10000;
  const real = countdownState('allMarket', {lastStartedAt: started, lastFinishedAt: finished, lastOk: true, now: NOW});
  const r = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started, lastFinishedAt: finished,
    lastOk: true, now: NOW, preferences: PREFS, session: OPEN});
  assert.equal(r.countdown.nextDueAt, real.nextDueAt);
  assert.equal(r.nextAt, real.nextDueAt);
  assert.equal(r.nextAt, started + REFRESH_LAYERS.allMarket.producerMs);
  assert.equal(r.lastSuccessfulAt, finished, '只有真实成功且真实完成时点才作上次成功');
  assert.equal(r.retryAt, null);
  assert.equal(r.due, true);
  assert.equal(r.nextBaseDelayMs, nextBaseDelay(NOW));
  assert.equal(r.baseCollectionSlot, baseCollectionSlot(NOW, true));
  assert.equal(r.baseCollectionSlot, null, '15:15 非连续交易窗口，原 baseCollectionSlot 不给采集槽');
  assert.equal(r.marketWindowHint, chinaMarketWindowHint(NOW).window);

  // 反例①：无真实拉取时点不得虚构倒计时/成功时点/重试时点。
  const unknown = M.assessRefreshSchedule({layer: 'allMarket', now: NOW, preferences: PREFS, session: OPEN});
  assert.equal(unknown.countdown.status, 'unknown');
  assert.equal(unknown.nextAt, null);
  assert.equal(unknown.lastSuccessfulAt, null);
  assert.equal(unknown.retryAt, null);
  assert.equal(unknown.due, false);
  // 反例②：拉取失败时不得把完成时钟写成 lastSuccessfulAt。
  const failed = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started,
    lastFinishedAt: finished, lastOk: false, now: NOW});
  assert.equal(failed.lastSuccessfulAt, null);
  assert.equal(failed.countdown.lastOk, false);
  // 反例③：完成早于开始不是成功证据。
  const inverted = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started,
    lastFinishedAt: started - 1, lastOk: true, now: NOW});
  assert.equal(inverted.lastSuccessfulAt, null);
});

test('二、A5 重试不绕限流：429/来源冷却/面板预算/状态不可用时 nextAt 不得提前', async () => {
  const started = NOW - REFRESH_LAYERS.allMarket.producerMs;
  let clock = NOW;
  const policy = createPanelRefreshPolicy({now: () => clock});
  assert.equal(policy.admit('allStocks').allowed, true, '原面板策略首次真实放行');

  // 真实 governor 注入 429 后的 state 快照
  const timers = [];
  const gov = createMarketRequestGovernor({stateFile: null, sharedStarts: false,
    now: () => NOW, setTimeout: (fn, ms) => (timers.push({fn, ms}), timers.length),
    clearTimeout: () => {}, minIntervalMs: 0, maxActive: 1, maxWaitMs: 30000, cooldown429Ms: 60000});
  assert.throws(() => gov.checkResponse(EM, 429, {'retry-after': '2'}),
    e => e.code === 'MARKET_RESTRICTED' && e.status === 429);
  const restriction = gov.state(EM);
  assert.equal(restriction.cooldownUntil, NOW + 60000);
  const r429 = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started,
    lastFinishedAt: started + 10000, lastOk: true, now: NOW, restriction});
  assert.equal(r429.nextAt, restriction.cooldownUntil);
  assert.equal(r429.retryAt, restriction.cooldownUntil);
  assert.equal(r429.due, false);
  assert.deepEqual(r429.blockers.map(b => b.reason), ['supplier-429']);
  assert.equal(r429.countdown.status, 'due', '原倒计时已到，正是不得靠倒计时绕限流的真实反例');

  // 真实 createMarketSourceCadence 的采集冷却健康
  let cadenceClock = NOW - 30000;
  const cadence = createMarketSourceCadence(() => cadenceClock);
  const collected = await cadence('industry-flow', 'session-A', 60000, () => 'snapshot');
  assert.equal(collected.value, 'snapshot');
  const health = cadence.health('industry-flow');
  assert.equal(health.nextEligibleAt, NOW + 30000);
  const rCadence = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started,
    lastFinishedAt: started + 10000, lastOk: true, now: NOW, cadenceHealth: health});
  assert.equal(rCadence.nextAt, health.nextEligibleAt);
  assert.equal(rCadence.due, false);

  // 真实 createPanelRefreshPolicy 预算耗尽后的 degraded 回执
  const rPanel = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started,
    lastFinishedAt: started + 10000, lastOk: true, now: NOW, panelPolicy: policy, panelName: 'allStocks'});
  assert.equal(rPanel.panel.reason, 'budget-exceeded');
  assert.equal(rPanel.panel.nextAllowedAt, NOW + REFRESH_LAYERS.allMarket.producerMs);
  assert.equal(rPanel.nextAt, rPanel.panel.nextAllowedAt);
  assert.equal(rPanel.due, false);

  // 状态不可用（磁盘/权限冲突的 fail-closed 投影）：不得推断任何刷新时点。
  const rUnavailable = M.assessRefreshSchedule({layer: 'allMarket', lastStartedAt: started,
    lastOk: true, now: NOW, restriction: {stateUnavailable: true, cooldownUntil: 0}});
  assert.equal(rUnavailable.retryAt, Number.MAX_SAFE_INTEGER);
  assert.equal(rUnavailable.nextAt, Number.MAX_SAFE_INTEGER);
  assert.equal(rUnavailable.due, false);
});

test('三、节假日与盘后自动复盘：原 assistantSchedule 与日线最终性共同决定复盘窗口', () => {
  const r = M.assessRefreshSchedule({layer: 'allMarket', now: NOW, preferences: PREFS,
    session: OPEN, barDate: DAY, observedAt: NOW});
  const real = assistantSchedule(readAssistantPreferences(PREFS), {now: NOW, session: OPEN});
  const close = real.reports.find(x => x.key === 'close');
  assert.equal(r.schedule.mode, 'trading-day');
  assert.equal(r.schedule.calendarStatus, 'open');
  assert.deepEqual(r.publicationIds, [close.dedupeKey]);
  assert.equal(r.reviews[0].dueAt, close.dueAt);
  assert.equal(r.reviews[0].expiresAt, close.expiresAt);
  assert.equal(r.reviews[0].due, true);
  assert.equal(r.reviews[0].expired, false);
  assert.equal(r.closeReviewReady, true);
  assert.equal(r.dailyBarFinality.status, assessDailyBarFinality(DAY, {observedAt: NOW, now: NOW}).status);

  // 休市：真实日历 openDay=false 时无收盘复盘报告，也不产生假刷新槽。
  const holiday = M.assessRefreshSchedule({layer: 'allMarket', now: NOW, preferences: PREFS, session: CLOSED});
  const realHoliday = assistantSchedule(readAssistantPreferences(PREFS), {now: NOW, session: CLOSED});
  assert.equal(holiday.schedule.mode, realHoliday.mode);
  assert.equal(holiday.schedule.calendarStatus, 'closed');
  assert.deepEqual(holiday.reviews, []);
  assert.equal(holiday.closeReviewReady, false);
  assert.equal(holiday.baseCollectionSlot, null);
  // 盘后完成度反例：15:10 前采集的当日日线不得推动复盘。
  const intraday = M.assessRefreshSchedule({layer: 'allMarket', now: NOW, preferences: PREFS,
    session: OPEN, barDate: DAY, observedAt: Date.parse('2026-12-28T02:00:00.000Z')});
  assert.equal(intraday.dailyBarFinality.usable, false);
  assert.equal(intraday.dailyBarFinality.status, 'intraday-unfinished');
  assert.equal(intraday.closeReviewReady, false);
  // 过期撤权：原报告窗口消失后，仍以该次真实 expiresAt 撤销授权，不得当作当前有效窗口。
  const expired = M.assessRefreshSchedule({layer: 'allMarket', now: close.expiresAt + 1,
    preferences: PREFS, session: {...OPEN, minute: 921}, barDate: DAY, observedAt: close.expiresAt + 1,
    reviewLease: {publicationId: close.dedupeKey, expiresAt: close.expiresAt}});
  assert.deepEqual(expired.reviews, []);
  assert.equal(expired.lease.publicationId, close.dedupeKey);
  assert.equal(expired.lease.revoked, true);
  assert.equal(expired.leaseRevoked, true);
  assert.equal(expired.closeReviewReady, false);
});

test('四、A5 源权限/能力/首知时间：缺权限不默认 available，缺始知时间不进正式策略', () => {
  const firstKnown = sourceQuoteTimeSeconds(String(Math.floor((NOW - 5000) / 1000)));
  const common = {id: 'eastmoney', permissionGranted: true, capability: true, now: NOW,
    requestDate: DAY, retrievedAt: NOW, originalRetrievedAt: NOW,
    barDate: DAY, observedAt: NOW, backupId: 'tencent'};
  const good = M.assessSourceAdmission({...common, rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)),
    quoteAt: firstKnown});
  assert.equal(good.firstKnownAt, firstKnown);
  assert.equal(good.available, true);
  assert.equal(good.formalStrategyEligible, true);
  assert.deepEqual(good.reasons, []);
  assert.equal(good.quoteTime.quoteTimeStatus,
    classifyQuoteTime({vendorQuoteAt: firstKnown}, {requestDate: DAY, retrievedAt: NOW, originalRetrievedAt: NOW}).quoteTimeStatus);
  assert.equal(good.quoteTime.quoteTimeStatus, 'recent-source-unverified');
  assert.equal(good.verifiedLive, false);
  assert.equal(good.canTrade, false);

  // 反例①：缺始知时间（原 sourceQuoteTimeSeconds 返回 null）。
  assert.equal(sourceQuoteTimeSeconds(null), null);
  const noTime = M.assessSourceAdmission(common);
  assert.equal(noTime.firstKnownAt, null);
  assert.equal(noTime.formalStrategyEligible, false);
  assert.ok(noTime.reasons.includes('missing-source-first-known-time'));
  assert.equal(classifyQuoteTime({}, {requestDate: DAY, retrievedAt: NOW}).quoteTimeStatus, 'unknown');
  // 反例②：缺权限 / 凭据型源不得默认 available。
  const noPerm = M.assessSourceAdmission({...common, permissionGranted: false,
    rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown});
  assert.equal(noPerm.available, false);
  assert.ok(noPerm.reasons.includes('permission-not-granted'));
  const ifind = M.assessSourceAdmission({...common, id: 'ifind', permissionGranted: false,
    rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown});
  assert.equal(ifind.lineage.access, sourceLineage('ifind').access);
  assert.equal(ifind.lineage.access, 'credentials-required');
  assert.equal(ifind.available, false);
  assert.ok(ifind.reasons.includes('credentials-required-not-authorized'));
  // 反例③：缺能力、未登记源。
  const noCapability = M.assessSourceAdmission({...common, capability: false,
    rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown});
  assert.equal(noCapability.available, false);
  assert.ok(noCapability.reasons.includes('capability-not-declared'));
  assert.equal(M.assessSourceAdmission({...common, id: 'unregistered-xyz'}).lineage.known, false);
  // 反例④：日线未完成（15:10 前）同样不得进入正式策略。
  const premature = M.assessSourceAdmission({...common,
    rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown,
    observedAt: Date.parse('2026-12-28T02:00:00.000Z')});
  assert.equal(premature.dailyBarFinality.status, 'intraday-unfinished');
  assert.equal(premature.formalStrategyEligible, false);
});

test('五、A5/A7 旧值撤权与主备切换回切：同源包装器不算独立恢复', () => {
  const firstKnown = sourceQuoteTimeSeconds(String(Math.floor((NOW - 5000) / 1000)));
  const base = {id: 'eastmoney', permissionGranted: true, capability: true, now: NOW,
    requestDate: DAY, retrievedAt: NOW, originalRetrievedAt: NOW, barDate: DAY,
    observedAt: NOW, rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown};
  // 旧报价（超过原 90s TTL）与历史快照的撤权
  const stale = M.assessSourceAdmission({...base, quoteAt: NOW - 600000});
  assert.equal(stale.quoteTime.quoteTimeStatus, 'stale-source-time');
  assert.equal(stale.staleValueWithdrawn, true);
  assert.equal(stale.formalStrategyEligible, false);
  // 原谱系：efinance 与 eastmoney 同一上游，不得作为独立备源
  assert.equal(resolveUpstream('eastmoney').group, 'eastmoney');
  assert.equal(resolveUpstream('efinance').group, 'eastmoney');
  assert.equal(resolveEvidenceUpstream('efinance').ok, true);
  const sameWrapper = M.assessSourceAdmission({...base, backupId: 'efinance'});
  assert.equal(sameWrapper.independentBackup, false);
  assert.equal(sameWrapper.failoverAllowed, false);
  assert.equal(sameWrapper.fallbackToPrimaryAllowed, false);
  // 真正独立备源才允许切换与回切
  const independent = M.assessSourceAdmission({...base, backupId: 'tencent'});
  assert.equal(resolveUpstream('tencent').group, 'tencent');
  assert.equal(independent.independentBackup, true);
  assert.equal(independent.failoverAllowed, true);
  assert.equal(independent.fallbackToPrimaryAllowed, true);
});

test('六、A5 一个源超时/429 不拖垮其它合法源；主备真实派发与冷却后回切', async () => {
  const r = await M.runSupplierFaultScenario({now: 1000000,
    governorOptions: {minIntervalMs: 0, maxActive: 2, maxQueue: 3, maxWaitMs: 30000, cooldown429Ms: 60000},
    steps: [
      {kind: 'run', id: 'timeout-em', target: EM, task: {mode: 'throw', error: 'source-timeout'}},
      {kind: 'run', id: 'ok-tencent', target: TX, task: {mode: 'response', status: 200, value: 'tx-quote'}},
      {kind: 'run', id: 'ok-sina', target: SINA, task: {mode: 'response', status: 200, value: 'sina-quote'}},
      {kind: 'checkResponse', id: 'rate429', target: EM, status: 429, headers: {'retry-after': '2'}},
      {kind: 'run', id: 'primary-blocked', target: EM, task: {mode: 'value', value: 'must-not-dispatch'}},
      {kind: 'state', id: 'em-state', target: EM},
      {kind: 'advance', ms: 60000},
      {kind: 'run', id: 'primary-back', target: EM, task: {mode: 'response', status: 200, value: 'em-back'}},
      {kind: 'state', id: 'final', target: EM}
    ]});
  const x = rowsById(r);
  assert.equal(x['timeout-em'].status, 'rejected');
  assert.equal(x['timeout-em'].message, 'source-timeout');
  assert.equal(x['ok-tencent'].value, 'tx-quote');
  assert.equal(x['ok-sina'].value, 'sina-quote');
  assert.equal(x['rate429'].code, 'MARKET_RESTRICTED');
  assert.equal(x['rate429'].resumeAt, 1060000);
  assert.equal(x['primary-blocked'].code, 'MARKET_RESTRICTED', '冷却期内不得派发重试');
  assert.equal(x['em-state'].snapshot.cooldownUntil, 1060000);
  assert.equal(x['em-state'].snapshot.responses429, 1);
  assert.equal(x['primary-back'].value, 'em-back', '真实冷却期满后主源回切成功');
  assert.equal(x['final'].snapshot.cooldownLeftMs, 0);
  // 原 governor 直连复算同批结论
  const gov = createMarketRequestGovernor({stateFile: null, sharedStarts: false,
    now: () => 1000000, setTimeout: () => 1, clearTimeout: () => {},
    minIntervalMs: 0, maxActive: 2, maxWaitMs: 30000, cooldown429Ms: 60000});
  assert.throws(() => gov.checkResponse(EM, 429, {}), e => e.resumeAt === 1060000);
  assert.equal(gov.state(TX).provider, 'tencent');
  assert.equal(gov.state(TX).cooldownUntil, 0, '另一供应商不受东财 429 影响');
});

test('七、A5 锁/队列等待可取消、优先级与有界队列不越界', async () => {
  const r = await M.runSupplierFaultScenario({now: 1000000,
    governorOptions: {minIntervalMs: 1000, maxActive: 1, maxQueue: 2, maxWaitMs: 30000},
    steps: [
      {kind: 'signal', signal: 's1'},
      {kind: 'run', id: 'first', target: EM, task: {mode: 'value', value: 'first'}},
      {kind: 'run', id: 'cancel-wait', target: EM, signal: 's1', task: {mode: 'value', value: 'cancelled'}},
      {kind: 'abort', signal: 's1'},
      {kind: 'run', id: 'q1', target: EM, task: {mode: 'value', value: 'q1'}},
      {kind: 'run', id: 'q2', target: EM, task: {mode: 'value', value: 'q2'}},
      {kind: 'run', id: 'queue-full', target: EM, task: {mode: 'value', value: 'q3'}},
      {kind: 'advance', ms: 1000}, {kind: 'advance', ms: 1000},
      {kind: 'state', id: 'em', target: EM}
    ]});
  const x = rowsById(r);
  assert.equal(x['first'].value, 'first');
  assert.equal(x['cancel-wait'].code, 'MARKET_QUEUE_ABORTED');
  assert.equal(x['cancel-wait'].rejectedBeforeStart, true, '取消发生在真实排队等待期间');
  assert.equal(x['queue-full'].code, 'MARKET_QUEUE_FULL');
  assert.equal(x['q1'].value, 'q1');
  assert.equal(x['em'].snapshot.active, 0);

  // 真实原有界优先级队列：P0 抢占队列，超容量按最低优先级淘汰，绝不增队列。
  const q = M.runBoundedQueueScenario({now: 1000,
    options: {minGap: 1200, maxQueuedPerKey: 2, maxKeys: 4},
    jobs: [{id: 'p2', priority: 'P2'}, {id: 'p0a', priority: 'P0'},
      {id: 'p0b', priority: 'P0'}, {id: 'p0c', priority: 'P0'}], advance: 1200});
  assert.deepEqual(q.sent, ['p2', 'p0a']);
  assert.deepEqual(q.rejected.map(x => x.id), ['p0c']);
  assert.equal(q.stats.queued <= 2, true);
  assert.equal(q.stats.granted, q.sent.length);
  // 原调度器直接复算：同一有界优先级语义
  let clock = 1000;
  const sent = [];
  const direct = createFeishuTransportScheduler({minGap: 1200, maxQueuedPerKey: 2, maxKeys: 4,
    now: () => clock, setTimer: () => 1, clearTimer: () => {}});
  direct.schedule({key: 'lane', priority: 'P2', run: () => sent.push('d0'), reject: () => {}});
  assert.deepEqual(sent, ['d0']);
});

test('八、缺页/半开探针/并发：原 governor 熔断三次失败后只允许一次成功探针关闭', async () => {
  const steps = [];
  steps.push({kind: 'run', id: 'fail503-a', target: EM, task: {mode: 'response', status: 503, value: 'bad'}});
  steps.push({kind: 'advance', ms: 1});
  // 缺页：传输已开始但正文未收到（原 governor 只把真实开始的失败计入熔断）
  steps.push({kind: 'run', id: 'missing-page', target: EM, task: {mode: 'throw', error: 'missing-page', startWire: true}});
  steps.push({kind: 'advance', ms: 1});
  steps.push({kind: 'run', id: 'fail503-b', target: EM, task: {mode: 'response', status: 503, value: 'bad'}});
  steps.push(...[
    {kind: 'state', id: 'before-circuit', target: EM},
    {kind: 'circuit', id: 'opened', target: EM},
    {kind: 'run', id: 'halfopen-refused', target: EM, task: {mode: 'value', value: 'no-probe-slot'}},
    {kind: 'advance', ms: 30000},
    {kind: 'run', id: 'probe', target: EM, task: {mode: 'response', status: 200, value: 'probe-ok'}},
    {kind: 'circuit', id: 'closed', target: EM},
    {kind: 'run', id: 'concurrent-a', target: TX, task: {mode: 'response', status: 200, value: 'tx-a'}},
    {kind: 'run', id: 'concurrent-b', target: SINA, task: {mode: 'response', status: 200, value: 'sina-b'}},
    {kind: 'state', id: 'em-final', target: EM}
  ]);
  const r = await M.runSupplierFaultScenario({now: 1000000,
    governorOptions: {minIntervalMs: 0, maxActive: 3, maxQueue: 4, maxWaitMs: 30000}, steps});
  const x = rowsById(r);
  assert.equal(x['missing-page'].message, 'missing-page');
  const opened = x['opened'].snapshot;
  assert.equal(opened.failures, 3);
  assert.equal(opened.lastFailureStatus, 503);
  assert.equal(opened.resumeAt, 1030002);
  assert.equal(x['halfopen-refused'].code, 'MARKET_RESTRICTED', '未到 resumeAt 不得半开');
  assert.equal(x['probe'].value, 'probe-ok');
  assert.equal(x['closed'].snapshot.recoveries, 1);
  assert.equal(x['closed'].snapshot.resumeAt, null);
  assert.equal(x['closed'].snapshot.failures, 0);
  assert.equal(x['concurrent-a'].value, 'tx-a');
  assert.equal(x['concurrent-b'].value, 'sina-b', '并发合法源不受东财熔断影响');
  assert.equal(x['em-final'].snapshot.active, 0);
});

test('九、A6 统一发布号与采集/策略/通知/复盘消费者隔离、异常消费者不丢有效报价', async () => {
  const keys = DTL_READINESS_CATALOG.slice(0, 4).map(c => c.key);
  const current = currentOf(keys);
  const consumers = {
    [keys[0]]: () => ({ok: true}),                       // 采集
    [keys[1]]: () => { throw Error('consumer blew up'); }, // 策略：抛异常
    [keys[2]]: () => ({ok: true})                       // 通知
    // keys[3] 复盘：故意不注册消费函数
  };
  const firstKnown = sourceQuoteTimeSeconds(String(Math.floor((NOW - 5000) / 1000)));
  const quoteBefore = M.assessSourceAdmission({id: 'eastmoney', permissionGranted: true,
    capability: true, now: NOW, requestDate: DAY, retrievedAt: NOW, originalRetrievedAt: NOW,
    barDate: DAY, observedAt: NOW, rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown});
  const r = await M.assessPublicationConsumers({
    publication: {pool: 'candidate-pool', tradeDate: DAY}, decisionAt: NOW, now: NOW,
    preferences: PREFS, session: OPEN, current, consumers});
  const clean = cleanStockPoolPublication({pool: 'candidate-pool', tradeDate: DAY}, NOW);
  assert.deepEqual(r.publication, clean);
  assert.equal(r.publicationId, digest(['fayo-wb129-publication-v1', clean.tradeDate, clean.pool]));
  assert.equal(r.lease.publicationId, assistantSchedule(readAssistantPreferences(PREFS), {now: NOW, session: OPEN}).reports[0].dedupeKey);
  assert.equal(r.lease.revoked, false);
  assert.equal(r.registry.totalKeys, dtlRerunConsumerMap(consumers).totalKeys);
  assert.equal(r.registry.registeredConsume, 3);
  assert.equal(r.plan.planFingerprint, planDtlIncrementalRerun(null, current).planFingerprint);
  assert.equal(r.execution.status, 'completed-with-failures');
  assert.equal(r.execution.actualDispatch, true);
  const lanes = Object.fromEntries(r.lanes.map(l => [l.key, l]));
  assert.equal(lanes[keys[0]].status, 'completed');
  assert.equal(lanes[keys[1]].status, 'failed');
  assert.equal(lanes[keys[1]].error, 'consumer blew up');
  assert.equal(lanes[keys[2]].status, 'completed', '一个消费者抛异常不得拖垮其他消费者');
  assert.equal(lanes[keys[3]].status, 'missing-consumer');
  for (const lane of r.lanes) assert.equal(lane.publicationId, r.publicationId, '四路消费者绑定同一发布号');
  // 当前有效报价在异常消费者之后仍由原模块给出同一真实判定，未被清空或降级
  const quoteAfter = M.assessSourceAdmission({id: 'eastmoney', permissionGranted: true,
    capability: true, now: NOW, requestDate: DAY, retrievedAt: NOW, originalRetrievedAt: NOW,
    barDate: DAY, observedAt: NOW, rawQuoteTime: String(Math.floor((NOW - 5000) / 1000)), quoteAt: firstKnown});
  assert.equal(quoteAfter.firstKnownAt, quoteBefore.firstKnownAt);
  assert.equal(quoteAfter.quoteTime.quoteTimeStatus, 'recent-source-unverified');
  assert.equal(quoteAfter.formalStrategyEligible, true);
  assert.equal(quoteAfter.quoteAt, undefined, '只读投影不暴露重算字段');
});

test('十、A6 幂等消费与持久化回执：同一发布计划重放不重复派发，失败不推进状态', async () => {
  const keys = DTL_READINESS_CATALOG.slice(0, 3).map(c => c.key);
  const current = currentOf(keys);
  const consumers = Object.fromEntries(keys.map(k => [k, () => ({ok: true})]));
  const r = await M.assessPublicationConsumers({publication: {pool: 'trend-pool', tradeDate: DAY},
    decisionAt: NOW, now: NOW, preferences: PREFS, session: OPEN, current, consumers});
  assert.equal(r.execution.status, 'completed');
  assert.equal(r.replay.status, 'already-executed');
  assert.equal(r.replay.actualDispatch, false);
  assert.equal(r.replay.results.length, 0);
  assert.equal(r.receipt.dtlPlanFingerprint, r.plan.planFingerprint);
  assert.equal(r.receipt.dtlActualDispatch, true);
  assert.equal(r.receipt.dtlStateAdvanced, true);
  assert.equal(r.receipt.dtlReverified, true);

  // 失败/未知副作用（进程崩溃、断电）时状态不得推进，重放必须先审计。
  const failing = {...consumers, [keys[1]]: () => ({ok: false})};
  const crash = await M.assessPublicationConsumers({publication: {pool: 'trend-pool', tradeDate: DAY},
    decisionAt: NOW, now: NOW, preferences: PREFS, session: OPEN, current, consumers: failing});
  assert.equal(crash.execution.status, 'completed-with-failures');
  assert.equal(crash.receipt.dtlStateAdvanced, false);
  assert.equal(crash.receipt.dtlReverified, false);
  assert.equal(crash.receipt.dtlRerunStatus, 'completed-with-failures');

  const timed = await executeDtlIncrementalRerun({previous: null, current,
    consumers: {...consumers, [keys[0]]: () => new Promise(() => {})},
    admission: {authorized: true, researchOnly: true, canTrade: false},
    now: 1000000, consumerTimeoutMs: 1, journalDir: null});
  assert.equal(timed.status, 'interrupted-plan-requires-audit');
  assert.equal(timed.results.some(x => x.sideEffectsUnknown === true), true);
  const audit = await executeDtlIncrementalRerun({previous: null, current, consumers: {},
    admission: {authorized: true, researchOnly: true, canTrade: false},
    now: 1000001, journalDir: null});
  assert.equal(audit.status, 'interrupted-plan-requires-audit', '断电/崩溃后不得盲目重放');
  assert.equal(audit.actualDispatch, false);
});

test('十一、A6 每消费者心跳与过期撤权：心跳过期不冒充有效，报告过期即撤权', async () => {
  const days = Array.from({length: 36}, (_, i) =>
    new Date(Date.parse('2026-01-01T00:00:00Z') + i * 86400000).toISOString().slice(0, 10));
  const now = Date.parse('2026-12-26T00:00:00.000Z');
  const base = {schemaVersion: 1, mode: 'v6-shadow-watch-heartbeat-v1',
    intervalMs: 30000, outcome: 'tick-success', lastStatus: 'ok'};
  const h = M.assessConsumerHeartbeats({now, pulses: {
    collect: {signalDays: days, reportFilesPresent: days.map(() => true), pulse: {...base, observedAt: now - 5000}},
    notify: {signalDays: days, reportFilesPresent: days.map(() => true), pulse: {...base, observedAt: now - 400000}},
    review: {signalDays: days, reportFilesPresent: days.map(() => true), pulse: {...base, outcome: 'tick-error', observedAt: now - 1000}}
  }});
  assert.equal(h.collect.status, 'recent-heartbeat-observed');
  assert.equal(h.collect.ageMs, 5000);
  assert.equal(h.notify.status, 'heartbeat-stale');
  assert.equal(h.notify.ageMs, 400000);
  assert.equal(h.review.status, 'recent-tick-failure');
  assert.equal(assessShadowRuntimeHealth({now, signalDays: days,
    reportFilesPresent: days.map(() => true), pulse: {...base, observedAt: now - 400000}}).heartbeat.status,
  'heartbeat-stale');

  const close = assistantSchedule(readAssistantPreferences(PREFS), {now: NOW, session: OPEN})
    .reports.find(x => x.key === 'close');
  const expired = await M.assessPublicationConsumers({
    publication: {pool: 'candidate-pool', tradeDate: DAY}, decisionAt: NOW,
    now: close.expiresAt + 1, preferences: PREFS, session: {...OPEN, minute: 921},
    current: currentOf([DTL_READINESS_CATALOG[0].key]),
    consumers: {[DTL_READINESS_CATALOG[0].key]: () => ({ok: true})},
    reviewLease: {publicationId: close.dedupeKey, expiresAt: close.expiresAt}});
  assert.equal(expired.lease.publicationId, close.dedupeKey);
  assert.equal(expired.lease.revoked, true);
  assert.equal(expired.registry.registeredConsume, 0, '过期撤权后原消费者注册表必须撤空');
  assert.equal(expired.execution.actualDispatch, false, '过期撤权后不得继续派发真实消费者');
  assert.ok(expired.lanes.every(l => l.status === 'missing-consumer' && l.leaseRevoked === true));
  const r = M.assessRefreshSchedule({layer: 'allMarket', now: close.expiresAt + 1,
    preferences: PREFS, session: {...OPEN, minute: 921},
    reviewLease: {publicationId: close.dedupeKey, expiresAt: close.expiresAt}});
  assert.equal(r.leaseRevoked, true);
  assert.deepEqual(r.reviews, []);
});

test('十二、A6 通知与账户不串：原去重审计只认同一真实保留键，跨证券/账户不合并', async () => {
  const riskKey = dedupKeyOf({date: '20261228', code: '600000', kind: 'risk'});
  const otherKey = dedupKeyOf({date: '20261228', code: '600519', kind: 'ordinary'});
  assert.equal(riskKey, '20261228:600000:risk:1');
  assert.notEqual(riskKey, otherKey);
  const events = [
    {date: '20261228', code: '600000', kind: 'risk'},
    {date: '20261228', code: '600000', kind: 'risk'},
    {date: '20261228', code: '600519', kind: 'ordinary'},
    {date: '20261229', code: '600000', kind: 'risk'}
  ];
  const real = auditNotificationDedup({events, reservedKeys: [riskKey], now: NOW});
  const r = await M.assessPublicationConsumers({publication: {pool: 'candidate-pool', tradeDate: DAY},
    decisionAt: NOW, now: NOW, current: currentOf([DTL_READINESS_CATALOG[0].key]),
    consumers: {}, notificationEvents: events, reservedKeys: [riskKey]});
  assert.deepEqual(r.notification.rows, real.rows);
  assert.deepEqual(r.notification.duplicateKeys, [riskKey, riskKey]);
  assert.equal(r.notification.rows[2].hypotheticalVerdict, 'eligible', '不同证券不得被同键吞掉');
  assert.equal(r.notification.rows[3].key, dedupKeyOf(events[3]));
  assert.equal(r.notification.rows[3].hypotheticalVerdict, 'eligible', '不同交易日不得合并');

  // 生命周期事件只有真实私有队列保留键才得 reservation-observed（防冒送达）
  const id = 'a'.repeat(64);
  const privateKey = digest([id, 'private-original-queue']);
  const lifecycle = {kind: 'first-seen', id, eventId: id, eventRecordedAt: NOW - 100000,
    reservedAt: NOW - 90000, deliveryId: privateKey};
  const bound = await M.assessPublicationConsumers({publication: {pool: 'trend-pool', tradeDate: DAY},
    decisionAt: NOW, now: NOW, current: currentOf([DTL_READINESS_CATALOG[0].key]),
    consumers: {}, notificationEvents: [lifecycle], reservedKeys: [privateKey]});
  assert.deepEqual(bound.notification.reservationObservedKeys, [null]);
  assert.equal(bound.notification.rows[0].verdict, 'reservation-observed');
  const unbound = auditNotificationDedup({events: [lifecycle], now: NOW});
  assert.equal(unbound.rows[0].verdict, 'reservation-observed', '原模块以 deliveryId 绑定私有回执，不认任意保留键');
});

test('十三、真实恢复接续：仅未完成的键续跑，任务不重复，重放状态由原计划指纹可追溯', async () => {
  const keys = DTL_READINESS_CATALOG.slice(0, 4).map(c => c.key);
  const previous = {fingerprint: 'prev-1', rows: [
    row(keys[0]), row(keys[1]), {key: keys[2], status: 'waiting-receipt', contentFingerprint: null}
  ]};
  const current = {fingerprint: 'cur-2', rows: [
    row(keys[0]), row(keys[1], 'ready-to-consume', 'b'.repeat(64)),
    row(keys[2]), row(keys[3])
  ]};
  const r = await M.assessRecoveryContinuation({previous, current, consumers: {}, now: 1000000});
  const realPlan = planDtlIncrementalRerun(previous, current);
  assert.equal(r.plan.planFingerprint, realPlan.planFingerprint);
  assert.deepEqual(r.continuationKeys, realPlan.rerunOriginalConsumers.concat(realPlan.withdrawPriorProjection));
  assert.ok(r.continuationKeys.includes(keys[1]), '内容变化未完成键须续跑');
  assert.ok(r.continuationKeys.includes(keys[2]) && r.continuationKeys.includes(keys[3]), '新成熟键须续跑');
  assert.ok(!r.continuationKeys.includes(keys[0]), '已完成且未变化的键不得重复');
  assert.deepEqual(r.unchangedReadyKeys, [keys[0]]);
  assert.deepEqual(r.repeatedKeys, []);
  assert.equal(r.execution.results.every(x => x.status === 'missing-consumer'), true,
    '未登记消费者按原模块逐键单列，不互相拖垮');
  assert.equal(r.retry.status, 'already-executed');
  assert.equal(r.retry.actualDispatch, false);
  assert.equal(r.receipt.dtlPlanFingerprint, realPlan.planFingerprint);
  assert.equal(r.receipt.dtlStateAdvanced, false);
});

test('十四、时钟倒退/出站调度故障（断电、磁盘与权限冲突的只读反例）：fail-closed 不虚报', async () => {
  const r = await M.runSupplierFaultScenario({now: 1000000,
    governorOptions: {minIntervalMs: 0, maxActive: 1, maxQueue: 2, maxWaitMs: 30000},
    steps: [
      {kind: 'run', id: 'before', target: EM, task: {mode: 'value', value: 'ok'}},
      {kind: 'clockBackwards', ms: 5000},
      {kind: 'state', id: 'after-clock-failure', target: EM},
      {kind: 'run', id: 'after-clock-run', target: EM, task: {mode: 'value', value: 'must-fail'}}
    ]});
  const x = rowsById(r);
  assert.equal(x['before'].value, 'ok');
  assert.equal(x['after-clock-failure'].snapshot.stateUnavailable, true);
  assert.equal(x['after-clock-failure'].snapshot.cooldownUntil, Number.MAX_SAFE_INTEGER);
  assert.equal(x['after-clock-run'].code, 'MARKET_RESTRICTED');
  assert.equal(x['after-clock-run'].restrictionOrigin, 'state-unavailable');
  assert.equal(x['after-clock-run'].resumeAt, Number.MAX_SAFE_INTEGER);

  // 原出站调度器时钟倒退：全部挂起任务按未发送结算，绝不重试/实发。
  let clock = 1000;
  const rejected = [];
  const scheduler = createFeishuTransportScheduler({minGap: 1200, maxQueuedPerKey: 4,
    now: () => clock, setTimer: () => 1, clearTimer: () => {}});
  scheduler.schedule({key: 'lane', priority: 'P2', run: () => {}, reject: () => {}});
  scheduler.schedule({key: 'lane', priority: 'P0', run: () => {}, reject: m => rejected.push(m)});
  clock = 900;
  scheduler.schedule({key: 'lane', priority: 'P0', run: () => {}, reject: m => rejected.push(m)});
  assert.equal(scheduler.stats().faulted, true);
  assert.equal(rejected.length, 2, '挂起任务与故障后新任务一律按未发送结算');
  assert.ok(rejected.every(message => /未发送/.test(message)));

  // 源冷却时钟倒退由原模块真实拒绝，不产生新会话/新采集
  let t = 1000000;
  const cadence = createMarketSourceCadence(() => t);
  await cadence('industry-flow', 's1', 60000, () => 'first');
  t = 900000;
  const refused = await cadence('industry-flow', 's2', 60000, () => 'second');
  assert.equal(refused.status, 'rejected');
  assert.match(refused.reason.message, /时钟无效或倒退/);
  assert.equal(cadence.health('industry-flow').session, 's1');
});

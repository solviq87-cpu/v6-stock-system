'use strict';
/**
 * 稳定性演练：/api/quote-cross-check 的真实 iFinD 预算读取消费者
 * （createBudgetedIfindQuote）与既有 market-request-governor 传输退避门之间的
 * receipt 接线。只用 createMarketRequestGovernor 自建实例、假时钟与离线注入
 * 传输，不触真实网络、不写真实 ~/.v6-private、不改动单例或注入依赖。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const {createBudgetedIfindQuote} = require('../src/core/ifind-stock-quote');
const {createMarketRequestGovernor} = require('../src/core/market-request-governor');

const ENDPOINT = 'https://quantapi.51ifind.com/api/v1/real_time_quotation';
const OTHER = 'https://qt.gtimg.cn/q=sh600000';
// 与 V6_BO/tests/ifind-stock-quote-wiring.test.js / ifind-stock-quote.test.js
// 同一日历日与 weekdaySession 时段：bundled research calendar 覆盖 2026-12-03。
const EPOCH = Date.parse('2026-12-03T09:35:00+08:00');
// 仅作为 env 字符串；reserve 由夹具注入，不读写该文件。
const BUDGET_FILE = path.join(os.tmpdir(), 'wb-20261224-58-ifind-budget-fixture.json');
const env = {
  V6_IFIND_ACCESS_TOKEN: 'fixture',
  V6_IFIND_FREE_PLAN_CONFIRMED: '1',
  V6_IFIND_BUDGET_FILE: BUDGET_FILE
};
const sample = {
  errorcode: 0, dataVol: 4,
  tables: [{thscode: '600000.SH', table: {
    tradeDate: ['2026-12-03'], tradeTime: ['09:34:59'], latest: [10.01], preClose: [10]
  }}]
};
const okResponse = () => new Response(JSON.stringify(sample), {status: 200, headers: {'Content-Type': 'application/json'}});
const badResponse = status => ({ok: false, status, headers: {get: () => null}});

function fakeClock() {
  let at = EPOCH, nextId = 1;
  const timers = new Map();
  return {
    now: () => at,
    setTimeout: (fn, delay) => { const id = nextId++; timers.set(id, {fn, at: at + delay}); return id; },
    clearTimeout: id => { timers.delete(id); },
    async advance(ms) {
      const target = at + ms;
      for (;;) {
        for (let i = 0; i < 8; i++) await Promise.resolve();
        const due = [...timers].filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        at = Math.max(at, due[1].at);
        timers.delete(due[0]);
        due[1].fn();
      }
      at = target;
      for (let i = 0; i < 8; i++) await Promise.resolve();
    }
  };
}

function harness(fetchImpl, {reserve = () => true} = {}) {
  const clock = fakeClock();
  const gov = createMarketRequestGovernor({
    stateFile: null, minIntervalMs: 0,
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout
  });
  const errors = [], runs = [], calls = [], reservations = [];
  const governor = {
    run: (url, task, opts) => {
      runs.push({url, arity: task.length, signal: opts?.signal});
      return gov.run(url, task, opts).catch(error => { errors.push(error); throw error; });
    },
    checkResponse: (...args) => gov.checkResponse(...args)
  };
  const read = createBudgetedIfindQuote({
    env, governor,
    fetchImpl: (...args) => { calls.push(args[0]); return fetchImpl(...args); },
    reserve: (file, at) => { reservations.push([file, at]); return reserve(file, at); }
  });
  const call = () => read('600000', {clock: clock.now, isOpenDay: () => true});
  return {
    clock, gov, governor, errors, runs, calls, reservations, call,
    circuit: () => gov.measure(ENDPOINT).circuit,
    measure: () => gov.measure(ENDPOINT),
    state: () => gov.state(ENDPOINT)
  };
}

test('持续 503 打开原有退避门，第 4 次被 MARKET_RESTRICTED 拒绝且不再物理发送', async () => {
  const h = harness(async () => badResponse(503));
  for (let i = 0; i < 3; i++) {
    const r = await h.call();
    assert.equal(r.status, 'unavailable');
    assert.equal(r.reason, 'provider-or-contract-failure');
    assert.equal(r.requestAttempted, true);
  }
  assert.equal(h.calls.length, 3);
  assert.equal(h.runs.length, 3);
  // task 现在接收冻结 receipt（HEAD 为 0 形参）， governor.run 的 URL/signal 不变。
  for (const run of h.runs) {
    assert.equal(run.url, ENDPOINT);
    assert.equal(run.arity, 1);
    assert.ok(run.signal);
  }
  const c = h.circuit();
  assert.equal(c.failures, 3);
  assert.equal(c.lastFailureStatus, 503);
  assert.equal(c.openings, 1);
  assert.ok(Number.isSafeInteger(c.resumeAt));
  assert.equal(c.resumeAt, EPOCH + 30000);
  const before = h.measure();
  assert.equal(before.submitted, 3);
  assert.equal(before.dispatched, 3);
  // governor :627-628/:859：fetchStart 不是 start(kind) 传输观察，不伪造 node-https/curl。
  assert.equal(before.unobservedDispatches, 3);
  assert.equal(before.transports['node-https'].attempts, 0);
  assert.equal(before.transports.curl.attempts, 0);
  const blocked = await h.call();
  assert.equal(h.errors.at(-1).code, 'MARKET_RESTRICTED');
  assert.equal(h.errors.at(-1).restrictionOrigin, 'transport-circuit');
  assert.equal(h.errors.at(-1).provider, 'ths');
  assert.equal(h.calls.length, 3);
  // 外层 catch 仍把拒绝吞成 provider-request-blocked，物理发送为零。
  assert.equal(blocked.status, 'unavailable');
  assert.equal(blocked.reason, 'provider-request-blocked');
  assert.equal(blocked.requestAttempted, false);
  assert.equal(h.circuit().refused, 1);
  assert.equal(h.state().cooldownUntil, 0);
  assert.equal(h.state().stateUnavailable, false);
});

test('无 HTTP 状态的 socket 失败同样计入原退避门', async () => {
  const h = harness(async () => { throw Error('socket hang up'); });
  for (let i = 0; i < 3; i++) {
    const r = await h.call();
    assert.equal(r.status, 'unavailable');
    assert.equal(r.reason, 'provider-or-contract-failure');
  }
  assert.equal(h.calls.length, 3);
  const c = h.circuit();
  assert.equal(c.failures, 3);
  assert.equal(c.lastFailureStatus, null);
  assert.equal(c.openings, 1);
  assert.ok(Number.isSafeInteger(c.resumeAt));
  assert.equal(h.errors.filter(e => e.code === 'MARKET_RESTRICTED').length, 0);
  const blocked = await h.call();
  assert.equal(h.errors.at(-1).code, 'MARKET_RESTRICTED');
  assert.equal(h.errors.at(-1).restrictionOrigin, 'transport-circuit');
  assert.equal(h.calls.length, 3);
  assert.equal(blocked.reason, 'provider-request-blocked');
});

test('ths 族隔离：其它 provider 的退避门与 cooldown 不受牵连，仍可正常发送', async () => {
  const h = harness(async () => badResponse(503));
  for (let i = 0; i < 3; i++) await h.call();
  assert.equal(h.circuit().openings, 1);
  const otherCircuit = h.gov.measure(OTHER).circuit;
  assert.equal(otherCircuit.failures, 0);
  assert.equal(otherCircuit.openings, 0);
  assert.equal(otherCircuit.resumeAt, null);
  assert.equal(h.gov.state(OTHER).cooldownUntil, 0);
  assert.equal(h.gov.state(OTHER).stateUnavailable, false);
  const value = await h.gov.run(OTHER, async receipt => {
    receipt?.fetchStart?.();
    const response = {status: 200};
    receipt?.fetchStatus?.(response.status);
    assert.equal(response.status, 200);
    return 'tencent-ok';
  });
  assert.equal(value, 'tencent-ok');
  assert.equal(h.gov.measure(OTHER).circuit.failures, 0);
  assert.equal(h.gov.measure(OTHER).dispatched, 1);
  // 本族退避仍生效，且未被其它族的成功响应清零。
  assert.equal(h.circuit().failures, 3);
  assert.equal(h.calls.length, 3);
  const blocked = await h.call();
  assert.equal(blocked.reason, 'provider-request-blocked');
  assert.equal(h.calls.length, 3);
});

test('退避到期仅放行一次可控探测，探测失败后延长退避而非连续重放', async () => {
  const h = harness(async () => badResponse(503));
  for (let i = 0; i < 3; i++) await h.call();
  const opened = h.circuit().resumeAt;
  const blocked = await h.call();
  assert.equal(blocked.reason, 'provider-request-blocked');
  assert.equal(h.calls.length, 3);
  await h.clock.advance(30000);
  const probe = await h.call();
  assert.equal(probe.reason, 'provider-or-contract-failure');
  assert.equal(h.calls.length, 4);
  const after = h.circuit();
  assert.equal(after.failures, 4);
  assert.equal(after.openings, 2);
  assert.equal(after.probing, false);
  assert.equal(after.lastFailureStatus, 503);
  assert.ok(after.resumeAt > opened);
  const held = await h.call();
  assert.equal(held.reason, 'provider-request-blocked');
  assert.equal(h.errors.at(-1).code, 'MARKET_RESTRICTED');
  assert.equal(h.calls.length, 4);
});

test('429/403 原有 checkResponse cooldown 不被 receipt 接线改变', async () => {
  for (const [status, delay] of [[429, 60000], [403, 900000]]) {
    const h = harness(async () => badResponse(status));
    const first = await h.call();
    assert.equal(first.status, 'unavailable');
    assert.equal(h.errors.at(-1).code, 'MARKET_RESTRICTED');
    assert.equal(h.errors.at(-1).status, status);
    assert.equal(h.errors.at(-1).resumeAt, EPOCH + delay);
    assert.equal(h.calls.length, 1);
    assert.equal(h.state().cooldownUntil, EPOCH + delay);
    assert.equal(h.state().restrictionStatus, status);
    // HTTP 拒绝不是传输故障，不得打开传输退避门。
    const circuit = h.circuit();
    assert.equal(circuit.failures, 0);
    assert.equal(circuit.openings, 0);
    assert.equal(circuit.resumeAt, null);
    assert.equal(circuit.lastFailureStatus, null);
    assert.equal(h.measure().transports['node-https'].attempts, 0);
    const blocked = await h.call();
    assert.equal(h.errors.at(-1).code, 'MARKET_RESTRICTED');
    assert.equal(blocked.reason, 'provider-request-blocked');
    assert.equal(h.calls.length, 1);
  }
});

test('成功 200 路径不破坏原返回结构与 reserve 语义', async () => {
  const h = harness(async () => okResponse());
  const r = await h.call();
  assert.equal(r.status, 'fresh-unverified');
  assert.equal(r.id, 'ifind');
  assert.equal(r.requestAttempted, true);
  assert.equal(r.dataVol, 4);
  assert.equal(r.quote.code, '600000');
  assert.equal(r.quote.exchange, 'SH');
  assert.equal(r.quote.price, 10.01);
  assert.equal(r.quote.previousClose, 10);
  assert.equal(r.quote.quoteAt, EPOCH - 1000);
  assert.equal(r.receivedAt, EPOCH);
  assert.equal(r.canTrade, false);
  assert.equal(r.canNotify, false);
  assert.equal(r.canTrain, false);
  assert.equal(r.verifiedLive, false);
  assert.ok(!JSON.stringify(r).includes(env.V6_IFIND_ACCESS_TOKEN));
  assert.equal(h.calls.length, 1);
  assert.equal(h.reservations.length, 1);
  assert.deepEqual(h.reservations[0], [BUDGET_FILE, EPOCH]);
  assert.equal(h.runs[0].arity, 1);
  assert.equal(h.errors.length, 0);
  assert.equal(h.circuit().failures, 0);
  assert.equal(h.circuit().resumeAt, null);
});

test('两次 503 后成功 200 重置失败计数，退避门不误开', async () => {
  let n = 0;
  const h = harness(async () => (++n <= 2 ? badResponse(503) : okResponse()));
  for (let i = 0; i < 2; i++) await h.call();
  assert.equal(h.circuit().failures, 2);
  assert.equal(h.circuit().lastFailureStatus, 503);
  assert.equal(h.circuit().openings, 0);
  const r = await h.call();
  assert.equal(r.status, 'fresh-unverified');
  assert.equal(h.circuit().failures, 0);
  assert.equal(h.circuit().lastFailureStatus, null);
  assert.equal(h.circuit().openings, 0);
  assert.equal(h.circuit().resumeAt, null);
  assert.equal(h.reservations.length, 3);
  assert.equal(h.calls.length, 3);
});

test('reserve 拒绝不物理发送、不计入退避门（free-budget reserve 语义不变）', async () => {
  const h = harness(async () => { throw Error('unexpected dispatch'); }, {reserve: () => false});
  const r = await h.call();
  assert.equal(r.status, 'unavailable');
  assert.equal(r.reason, 'free-budget-unavailable');
  assert.equal(r.requestAttempted, false);
  assert.equal(h.calls.length, 0);
  assert.equal(h.reservations.length, 1);
  assert.equal(h.measure().dispatched, 1);
  // 任务在 fetchStart 之前被本地拒绝：既有 :392 不把它算作传输故障。
  assert.equal(h.circuit().failures, 0);
  assert.equal(h.circuit().resumeAt, null);
  assert.equal(h.measure().unobservedDispatches, 1);
});

test('unobservedDispatches 依 governor 既有语义：不伪造传输观察，退避打开后不再增长', async () => {
  const h = harness(async () => badResponse(503));
  for (let i = 0; i < 3; i++) await h.call();
  const m = h.measure();
  assert.deepEqual(m.observedConsumers, ['em.nodeGetBytes', 'em.curlGet']);
  assert.equal(m.dispatched, 3);
  assert.equal(m.unobservedDispatches, m.dispatched);
  assert.equal(m.transports['node-https'].attempts, 0);
  assert.equal(m.transports['node-https'].responses, 0);
  assert.equal(m.transports.curl.attempts, 0);
  assert.equal(m.transports.curl.responses, 0);
  await h.call();
  const after = h.measure();
  assert.equal(after.dispatched, 3);
  assert.equal(after.unobservedDispatches, 3);
  assert.equal(after.circuit.openings, 1);
  assert.equal(after.circuit.refused, 1);
});

'use strict';
/**
 * 稳定性演练：/api/breadth 与 /api/research/live-market 的真实快照消费者
 * （fetchEastmoneySnapshot）与既有 market-request-governor 传输退避门之间的
 * receipt 接线。只注入原 governor 与可控 fetchImpl，不构造第二套引擎。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const {fetchEastmoneySnapshot} = require('../src/core/eastmoney-market-snapshot');
const {createMarketRequestGovernor} = require('../src/core/market-request-governor');

const EM = 'https://push2.eastmoney.com/api/qt/clist/get';
const TX = 'https://qt.gtimg.cn/q=sh600000';
const EPOCH = Date.UTC(2026, 10, 13);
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
function governorFor(clock) {
  return createMarketRequestGovernor({
    stateFile: null, minIntervalMs: 0,
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout
  });
}
const read = (governor, fetchImpl) => fetchEastmoneySnapshot({fetchImpl, requestGovernor: governor, now: EPOCH});
const failure = promise => promise.then(() => null, error => error);

test('持续 503 打开原有退避门，第 4 次快照读取被拒绝且不再物理发送', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  let calls = 0;
  const fetchImpl = async () => { calls++; return badResponse(503); };
  for (let i = 0; i < 3; i++) assert.match((await failure(read(governor, fetchImpl))).message, /行情网关HTTP 503/);
  assert.equal(calls, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, 503);
  assert.equal(circuit.openings, 1);
  assert.ok(Number.isSafeInteger(circuit.resumeAt));
  const blocked = await failure(read(governor, fetchImpl));
  assert.equal(blocked.code, 'MARKET_RESTRICTED');
  assert.equal(blocked.restrictionOrigin, 'transport-circuit');
  assert.equal(calls, 3);
  // 其它供应商族的退避门与 cooldown 不受牵连。
  assert.equal(governor.measure(TX).circuit.resumeAt, null);
  assert.equal(governor.state(TX).cooldownUntil, 0);
  assert.equal(governor.state(EM).stateUnavailable, false);
});

test('无 HTTP 状态的 socket 失败同样计入原退避门', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  let calls = 0;
  const fetchImpl = async () => { calls++; throw Error('socket hang up'); };
  for (let i = 0; i < 3; i++) assert.match((await failure(read(governor, fetchImpl))).message, /socket hang up/);
  assert.equal(calls, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, null);
  assert.ok(Number.isSafeInteger(circuit.resumeAt));
  assert.equal((await failure(read(governor, fetchImpl))).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
});

test('退避到期仅放行一次可控探测，探测失败后延长退避而非连续重放', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  let calls = 0;
  const fetchImpl = async () => { calls++; return badResponse(503); };
  for (let i = 0; i < 3; i++) await failure(read(governor, fetchImpl));
  const opened = governor.measure(EM).circuit.resumeAt;
  assert.equal((await failure(read(governor, fetchImpl))).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
  await clock.advance(30000);
  assert.match((await failure(read(governor, fetchImpl))).message, /行情网关HTTP 503/);
  assert.equal(calls, 4);
  const after = governor.measure(EM).circuit;
  assert.equal(after.openings, 2);
  assert.ok(after.resumeAt > opened);
  assert.equal(after.lastFailureStatus, 503);
  assert.equal((await failure(read(governor, fetchImpl))).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 4);
});

test('403/429 原有 checkResponse cooldown 不被 receipt 接线改变', async () => {
  for (const [status, delay] of [[429, 60000], [403, 900000]]) {
    const clock = fakeClock(), governor = governorFor(clock);
    let calls = 0;
    const fetchImpl = async () => { calls++; return badResponse(status); };
    const first = await failure(read(governor, fetchImpl));
    assert.equal(first.code, 'MARKET_RESTRICTED');
    assert.equal(first.status, status);
    assert.equal(first.resumeAt, EPOCH + delay);
    assert.equal(calls, 1);
    assert.equal(governor.state(EM).cooldownUntil, EPOCH + delay);
    assert.equal(governor.state(EM).restrictionStatus, status);
    // HTTP 拒绝不是传输故障，不得打开传输退避门。
    const circuit = governor.measure(EM).circuit;
    assert.equal(circuit.openings, 0);
    assert.equal(circuit.resumeAt, null);
    assert.equal(circuit.failures, 0);
    assert.equal(governor.measure(EM).transports['node-https'].attempts, 0);
    const blocked = await failure(read(governor, fetchImpl));
    assert.equal(blocked.code, 'MARKET_RESTRICTED');
    assert.equal(calls, 1);
  }
});

test('非 governor 分支仍可直接调用注入传输完成正常快照', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return {ok: true, status: 200, headers: {get: () => null},
      json: async () => ({data: {total: 1, diff: [{f12: '600000', f13: 1, f3: 1}]}})};
  };
  const result = await fetchEastmoneySnapshot({fetchImpl, now: EPOCH});
  assert.equal(result.universeSize, 1);
  assert.equal(calls, 1);
});

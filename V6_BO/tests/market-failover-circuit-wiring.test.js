'use strict';
/**
 * 稳定性演练：scripts/market-failover-sync.js 的真实消费者
 * （createMarketFailover.sync -> createMarketDataCenter.sync）与既有
 * market-request-governor 传输退避门之间的外层 receipt 下传。
 * 离线临时目录 + stateFile:null + 假时钟，不触碰 Windows 私有目录门。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createMarketFailover} = require('../src/core/market-failover');
const {createMarketRequestGovernor} = require('../src/core/market-request-governor');

const EM = 'https://push2.eastmoney.com/api/qt/clist/get';
const TX = 'https://qt.gtimg.cn/q=sh600000';
const EPOCH = Date.UTC(2026, 10, 13);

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
function fixture(t, behavior) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-failover-circuit-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const clock = fakeClock();
  const governor = createMarketRequestGovernor({
    stateFile: null, minIntervalMs: 0,
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout
  });
  const calls = [];
  const fetchImpl = async (target, options) => { calls.push(target); return behavior(target, options); };
  const service = createMarketFailover({
    directory: dir, retries: 0, clock: clock.now, requestGovernor: governor, fetchImpl,
    sources: [{id: 'primary', url: EM, provider: 'research-test', datasetId: 'sample-001'}]
  });
  return {service, governor, clock, calls};
}
const http = status => ({ok: false, status, headers: {get: () => null}});

test('持续 503 打开退避，第 4 次 sync 不再物理发送且 status/attempts 暴露 restricted 原因', async t => {
  const {service, governor, calls} = fixture(t, () => http(503));
  for (let i = 0; i < 3; i++) {
    const result = await service.sync();
    assert.equal(result.mode, 'unavailable');
    assert.equal(result.stale, true);
  }
  assert.equal(calls.length, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, 503);
  assert.equal(circuit.openings, 1);
  assert.ok(Number.isSafeInteger(circuit.resumeAt));
  const blocked = await service.sync();
  assert.equal(calls.length, 3);
  assert.equal(blocked.mode, 'unavailable');
  const status = service.status();
  assert.equal(status.attempts.length, 1);
  assert.equal(status.attempts[0].status, 'restricted');
  assert.equal(status.attempts[0].httpStatus, null);
  assert.equal(status.attempts[0].resumeAt, circuit.resumeAt);
  // market-failover-sync.js 直接把 status() 序列化写入 .status.json。
  assert.match(JSON.stringify(status, null, 2), /"status": "restricted"/);
  assert.match(JSON.stringify(status, null, 2), /"resumeAt": \d+/);
  assert.equal(governor.state(EM).stateUnavailable, false);
});

test('socket hang up 无 HTTP 状态同样由外层 receipt 计入退避门', async t => {
  const {service, governor, calls} = fixture(t, () => { throw Error('socket hang up'); });
  for (let i = 0; i < 3; i++) assert.equal((await service.sync()).mode, 'unavailable');
  assert.equal(calls.length, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, null);
  assert.ok(Number.isSafeInteger(circuit.resumeAt));
  await service.sync();
  assert.equal(calls.length, 3);
  assert.equal(service.status().attempts[0].status, 'restricted');
});

test('退避到期仅放行一次可控探测，探测失败后重新延长退避', async t => {
  const {service, governor, clock, calls} = fixture(t, () => http(503));
  for (let i = 0; i < 3; i++) await service.sync();
  const opened = governor.measure(EM).circuit.resumeAt;
  await service.sync();
  assert.equal(calls.length, 3);
  await clock.advance(30000);
  await service.sync();
  assert.equal(calls.length, 4);
  const after = governor.measure(EM).circuit;
  assert.equal(after.openings, 2);
  assert.ok(after.resumeAt > opened);
  assert.equal(after.lastFailureStatus, 503);
  await service.sync();
  assert.equal(calls.length, 4);
});

test('退避只作用于本供应商族，其它族仍可预约与正常发送', async t => {
  const {service, governor, calls} = fixture(t, () => http(503));
  for (let i = 0; i < 3; i++) await service.sync();
  await service.sync();
  assert.equal(calls.length, 3);
  let otherCalls = 0;
  const value = await governor.run(TX, async receipt => {
    otherCalls++;
    receipt.fetchStart();
    receipt.fetchStatus(200);
    return 'ok';
  });
  assert.equal(value, 'ok');
  assert.equal(otherCalls, 1);
  assert.equal(governor.measure(TX).circuit.resumeAt, null);
  assert.equal(governor.state(TX).cooldownUntil, 0);
});

test('403/429 原有 cooldown 仍由 guardedFetch 与 attempts 处理，不打开传输退避', async t => {
  for (const [status, delay] of [[429, 60000], [403, 900000]]) {
    const fixtureFor = t => fixture(t, () => http(status));
    const {service, governor, calls} = fixtureFor(t);
    const first = await service.sync();
    assert.equal(calls.length, 1);
    assert.equal(first.mode, 'unavailable');
    assert.equal(service.status().attempts[0].status, 'restricted');
    assert.equal(service.status().attempts[0].httpStatus, status);
    assert.equal(service.status().attempts[0].resumeAt, EPOCH + delay);
    assert.equal(governor.state(EM).cooldownUntil, EPOCH + delay);
    assert.equal(governor.state(EM).restrictionStatus, status);
    assert.equal(governor.measure(EM).circuit.openings, 0);
    assert.equal(governor.measure(EM).circuit.failures, 0);
    await service.sync();
    assert.equal(calls.length, 1);
  }
});

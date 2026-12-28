'use strict';
/**
 * 稳定性演练：原历史行情导入消费者（createMarketDataCenter.sync）与既有
 * market-request-governor 的传输退避门之间的失败状态接线。
 * 不构造第二套引擎：只注入原 governor，并用原消费者发起真实 sync()。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createMarketRequestGovernor} = require('../src/core/market-request-governor');
const {createMarketDataCenter} = require('../src/core/market-data-center');

const EM = 'https://push2.eastmoney.com/api/qt/clist/get';
const TX = 'https://qt.gtimg.cn/q=sh600000';
const badResponse = () => ({ok: false, status: 503, headers: {get: () => null}});

function fakeClock() {
  const epoch = Date.UTC(2026, 10, 13);
  let at = epoch, nextId = 1;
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
function setup(t, governor, fetchImpl) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-circuit-wiring-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return createMarketDataCenter({
    url: EM, outputFile: path.join(dir, 'history.json'),
    provider: 'research-test', datasetId: 'sample-001',
    fetchImpl, requestGovernor: governor
  });
}
function governorFor(clock) {
  return createMarketRequestGovernor({
    stateFile: null, minIntervalMs: 0,
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout
  });
}

test('持续 503 失败进入既有供应商退避门，不再向原行情源重复发送并保留错误原因', async t => {
  const clock = fakeClock(), governor = governorFor(clock);
  let calls = 0;
  const center = setup(t, governor, async () => { calls++; return badResponse(); });
  for (let i = 0; i < 3; i++) {
    const result = await center.sync();
    assert.match(result.error, /HTTP 503/);
  }
  assert.equal(calls, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, 503);
  assert.equal(circuit.openings, 1);
  assert.ok(Number.isSafeInteger(circuit.resumeAt));
  // 退避期内的下一次 sync 只能被既有治理器拒绝，不得再次物理发送。
  const blocked = await center.sync();
  assert.equal(blocked.code, 'MARKET_RESTRICTED');
  assert.equal(blocked.restriction.resumeAt, circuit.resumeAt);
  assert.equal(calls, 3);
  // 其它供应商族不受该退避门牵连。
  assert.equal(governor.measure(TX).circuit.resumeAt, null);
  assert.equal(governor.state(TX).cooldownUntil, 0);
  assert.equal(governor.state(EM).stateUnavailable, false);
});

test('退避到期只放一次可控探测，探测失败后重新延长退避而非连续重放', async t => {
  const clock = fakeClock(), governor = governorFor(clock);
  let calls = 0;
  const center = setup(t, governor, async () => { calls++; return badResponse(); });
  for (let i = 0; i < 3; i++) await center.sync();
  const opened = governor.measure(EM).circuit.resumeAt;
  assert.equal((await center.sync()).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
  await clock.advance(30000);
  const probe = await center.sync();
  assert.match(probe.error, /HTTP 503/);
  assert.equal(calls, 4);
  const after = governor.measure(EM).circuit;
  assert.equal(after.openings, 2);
  assert.ok(after.resumeAt > opened);
  assert.equal(after.lastFailureStatus, 503);
});

test('无 HTTP 状态的传输超时同样计入原退避门', async t => {
  const clock = fakeClock(), governor = governorFor(clock);
  let calls = 0;
  const center = setup(t, governor, async () => { calls++; throw Error('socket hang up'); });
  for (let i = 0; i < 3; i++) assert.match((await center.sync()).error, /socket hang up/);
  assert.equal(calls, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, null);
  assert.ok(Number.isSafeInteger(circuit.resumeAt));
  assert.equal((await center.sync()).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
});

'use strict';
/**
 * 稳定性演练：public-stock-history 的 requestPublicStockJson（curl 物理链）与
 * :230 注入 requestJson 适配器链，同 market-request-governor 冻结 receipt 的接线。
 * execFile / fs.promises / marketRequests 全部离线注入；无网络、无真实 curl 成功依赖、
 * 无磁盘私有状态（stateFile:null、minIntervalMs:0、假时钟）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {promisify} = require('node:util');
const governorModule = require('../src/core/market-request-governor');
const {createMarketRequestGovernor} = governorModule;

const EM = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const TX = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const EPOCH = Date.UTC(2026, 10, 13);
const em = () => ({rc: 0, data: {code: '600000', market: 1, name: '样本',
  klines: ['2026-11-11,10,11,12,9,23,24680,1,2,3,4']}});
const tx = () => ({code: 0, data: {sh600000: {day: [['2026-11-11', '10', '11', '12', '9', '23']]}}});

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

// Module._compile 覆写生产模块的 child_process / fs.promises / marketRequests。
// promisify.custom 让 promisify(execFile) 走离线夹具；其它依赖保持生产实现。
function loadHistory(governor, respond) {
  const filename = path.resolve(__dirname, '../src/core/public-stock-history.js');
  const compiled = new Module(filename, module);
  compiled.filename = filename;
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  const files = new Map(), directories = new Set(), starts = [];
  let id = 0;
  const fakeFS = {
    async mkdtemp() { const dir = 'fixture-public-history-' + (++id); directories.add(dir); return dir; },
    async stat(file) { if (!files.has(file)) throw Error('missing fixture body'); return {size: files.get(file).length}; },
    async readFile(file) { return files.get(file); },
    async rm(dir) { directories.delete(dir); for (const name of files.keys()) if (name.startsWith(dir + path.sep)) files.delete(name); }
  };
  const execFile = () => assert.fail('fixture only supports promisified curl');
  execFile[promisify.custom] = async (command, args, options) => {
    assert.equal(command, 'curl');
    const target = args.at(-1);
    starts.push(target);
    const outcome = respond(starts.length, target) || {};
    files.set(args[args.indexOf('--output') + 1], outcome.body ?? Buffer.from('{}'));
    const stdout = outcome.stdout ?? Buffer.from('HTTP/2 ' + (outcome.status ?? 200) + '\r\n' + (outcome.headers ?? '') + '\r\n', 'latin1');
    if (options.maxBuffer < stdout.length) throw Object.assign(Error('fixture header overflow'), {stdout});
    if (outcome.failed) throw Object.assign(Error('fixture curl transfer failed'), {stdout});
    return {stdout, stderr: Buffer.alloc(0)};
  };
  compiled.require = function (name) {
    if (name === 'node:child_process') return {execFile};
    if (name === 'node:fs/promises') return fakeFS;
    if (name === './market-request-governor') return {...governorModule, marketRequests: governor};
    return Module.prototype.require.call(this, name);
  };
  compiled._compile(fs.readFileSync(filename, 'utf8'), filename);
  return {api: compiled.exports, starts, files, directories};
}
function harness(respond = () => ({})) {
  const clock = fakeClock(), governor = governorFor(clock);
  return {clock, governor, ...loadHistory(governor, respond)};
}
const call = (h, {input = {}, requestJson} = {}) => h.api.fetchPublicStockHistory(
  {symbol: '600000', provider: 'eastmoney', ...input},
  {now: () => h.clock.now(), requestGovernor: h.governor, ...(requestJson ? {requestJson} : {})});
const measure = h => h.governor.measure(EM);

test('curl 持续 503 计入 transports.curl 与 historyCircuit，第 4/5 次不再物理发送', async () => {
  const h = harness(() => ({status: 503}));
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await call(h));
  assert.deepEqual(results.slice(0, 3).map(r => r.errors[0].code), ['http-error', 'http-error', 'http-error']);
  assert.deepEqual(results.slice(3).map(r => r.errors[0].code), ['MARKET_RESTRICTED', 'MARKET_RESTRICTED']);
  assert.equal(h.starts.length, 3);
  const m = measure(h);
  assert.equal(m.transports.curl.attempts, 3);
  assert.equal(m.transports.curl.responses, 3);
  assert.equal(m.unobservedDispatches, 0);
  assert.equal(m.recent.transferSamples, 3);
  assert.equal(m.historyCircuit.lastFailureStatus, 503);
  assert.equal(m.historyCircuit.failures, 3);
  assert.equal(m.historyCircuit.openings, 1);
  assert.equal(m.historyCircuit.refused, 2);
  assert.ok(Number.isSafeInteger(m.historyCircuit.resumeAt));
  assert.equal(m.circuit.failures, 0);
  assert.equal(m.circuit.openings, 0);
  assert.equal(m.circuit.resumeAt, null);
  assert.equal(h.governor.state(EM).cooldownUntil, 0);
  assert.equal(h.directories.size, 0);
  assert.equal(h.files.size, 0);
});

test('curl 无 HTTP 头的传输失败也由 start/endWire 计入退避门', async () => {
  const h = harness(() => ({failed: true, stdout: Buffer.alloc(0)}));
  for (let i = 0; i < 3; i++) assert.match((await call(h)).errors[0].message, /fixture curl transfer failed/);
  assert.equal(h.starts.length, 3);
  const m = measure(h);
  assert.equal(m.transports.curl.attempts, 3);
  assert.equal(m.transports.curl.responses, 0);
  assert.equal(m.recent.transferSamples, 3);
  assert.equal(m.unobservedDispatches, 0);
  // 无观测状态的未归因丢失沿用既有 family 作用域（governor :647-648），
  // 不误记到 historyCircuit，也不借 checkResponse cooldown 冒充传输结果。
  assert.equal(m.circuit.failures, 3);
  assert.equal(m.circuit.lastFailureStatus, null);
  assert.equal(m.circuit.openings, 1);
  assert.equal(m.historyCircuit.failures, 0);
  assert.equal((await call(h)).errors[0].code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 3);
  assert.equal(measure(h).circuit.refused, 1);
});

test('historyCircuit 退避到期只放行一次探测，失败后延长退避', async () => {
  const h = harness(() => ({status: 500}));
  for (let i = 0; i < 3; i++) await call(h);
  const opened = measure(h).historyCircuit.resumeAt;
  assert.equal(opened, EPOCH + 30000);
  assert.equal((await call(h)).errors[0].code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 3);
  await h.clock.advance(30000);
  assert.equal((await call(h)).errors[0].code, 'http-error');
  assert.equal(h.starts.length, 4);
  const after = measure(h).historyCircuit;
  assert.equal(after.openings, 2);
  assert.equal(after.probing, false);
  assert.ok(after.resumeAt > opened);
  assert.equal((await call(h)).errors[0].code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 4);
  assert.equal(measure(h).historyCircuit.refused, 2);
  assert.equal(h.governor.measure(TX).historyCircuit.resumeAt, null);
  assert.equal(h.governor.measure(TX).circuit.resumeAt, null);
});

for (const [status, retryAfter, cooldown] of [[429, '120', 120000], [403, '60', 900000]]) {
  test(`curl HTTP ${status} 仍走 checkResponse cooldown，不打开传输退避门`, async () => {
    const h = harness(() => ({status, headers: `Retry-After: ${retryAfter}\r\n`}));
    const first = await call(h);
    assert.equal(first.errors[0].code, 'MARKET_RESTRICTED');
    assert.equal(first.errors[0].status, status);
    assert.equal(first.errors[0].resumeAt, EPOCH + cooldown);
    assert.equal(h.starts.length, 1);
    const m = measure(h);
    assert.equal(m.transports.curl.attempts, 1);
    assert.equal(m.transports.curl.responses, 1);
    assert.equal(m.unobservedDispatches, 0);
    assert.equal(m.recent.transferSamples, 1);
    assert.equal(m.historyCircuit.openings, 0);
    assert.equal(m.historyCircuit.failures, 0);
    assert.equal(m.circuit.openings, 0);
    assert.equal(m.circuit.failures, 0);
    assert.equal(h.governor.state(EM).restrictionStatus, status);
    assert.equal(h.governor.state(EM).cooldownUntil, EPOCH + cooldown);
    assert.equal((await call(h)).errors[0].code, 'MARKET_RESTRICTED');
    assert.equal(h.starts.length, 1);
    assert.equal(h.directories.size, 0);
  });
}

test('东财 historyCircuit 只影响本族，腾讯历史端点仍可物理发送', async () => {
  const h = harness((_index, target) => new URL(target).hostname === 'web.ifzq.gtimg.cn'
    ? {status: 200, body: Buffer.from(JSON.stringify(tx()))} : {status: 503});
  for (let i = 0; i < 3; i++) await call(h);
  assert.equal(measure(h).historyCircuit.openings, 1);
  const result = await call(h, {input: {provider: 'tencent'}});
  assert.equal(result.status, 'observed-unverified');
  assert.equal(h.starts.length, 4);
  const tencent = h.governor.measure(TX);
  assert.equal(tencent.historyCircuit.resumeAt, null);
  assert.equal(tencent.circuit.resumeAt, null);
  assert.equal(tencent.transports.curl.attempts, 1);
  assert.equal(tencent.transports.curl.responses, 1);
  assert.equal(tencent.unobservedDispatches, 0);
  assert.equal((await call(h)).errors[0].code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 4);
});

test(':230 注入 requestJson 适配器由 fetchStart/fetchStatus 计入退避门', async () => {
  const h = harness();
  let calls = 0;
  const requestJson = async () => { calls++; return {status: 503, headers: {}}; };
  for (let i = 0; i < 3; i++) assert.equal((await call(h, {requestJson})).errors[0].code, 'http-error');
  assert.equal(calls, 3);
  const m = measure(h);
  assert.equal(m.submitted, 3);
  assert.equal(m.dispatched, 3);
  assert.equal(m.transports.curl.attempts, 0);
  assert.equal(m.transports.curl.responses, 0);
  // fetchStart 不是 curl 传输观察（governor :627-628），只有物理链断言 unobservedDispatches=0。
  assert.equal(m.unobservedDispatches, 3);
  assert.equal(m.historyCircuit.failures, 3);
  assert.equal(m.historyCircuit.lastFailureStatus, 503);
  assert.equal(m.historyCircuit.openings, 1);
  assert.equal((await call(h, {requestJson})).errors[0].code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
  assert.equal(measure(h).dispatched, 3);
});

test(':230 注入适配器无状态传输失败同样计入退避门', async () => {
  const h = harness();
  let calls = 0;
  const requestJson = async () => { calls++; throw Error('socket hang up'); };
  for (let i = 0; i < 3; i++) assert.match((await call(h, {requestJson})).errors[0].message, /socket hang up/);
  assert.equal(calls, 3);
  const m = measure(h);
  assert.equal(m.circuit.failures, 3);
  assert.equal(m.circuit.lastFailureStatus, null);
  assert.equal(m.circuit.openings, 1);
  assert.equal((await call(h, {requestJson})).errors[0].code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
});

test('默认物理分支只有内层一次预约，curl 成功路径证据仍完整', async () => {
  const h = harness(() => ({status: 200, body: Buffer.from(JSON.stringify(em()))}));
  const result = await call(h);
  assert.equal(result.status, 'observed-unverified');
  assert.equal(result.stock.bars.length, 1);
  assert.equal(h.starts.length, 1);
  const m = measure(h);
  assert.equal(m.submitted, 1);
  assert.equal(m.dispatched, 1);
  assert.equal(m.transports.curl.attempts, 1);
  assert.equal(m.transports.curl.responses, 1);
  assert.equal(m.unobservedDispatches, 0);
  assert.equal(m.historyCircuit.failures, 0);
  assert.equal(h.directories.size, 0);
  assert.equal(h.files.size, 0);
});

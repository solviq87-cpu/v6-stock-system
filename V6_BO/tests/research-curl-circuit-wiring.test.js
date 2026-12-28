'use strict';
/**
 * 稳定性演练：公共研究真实消费链（research-curl-bytes 的
 * requestResearchBytes / createResearchRequest）与既有
 * market-request-governor 传输退避门之间的 receipt 接线。
 * curl 子进程与本地 JSON 适配器全部离线注入，不依赖真实网络或真实 curl 成功。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {promisify} = require('node:util');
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
function governorFor(clock) {
  return createMarketRequestGovernor({
    stateFile: null, minIntervalMs: 0,
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout
  });
}
const failure = promise => promise.then(() => null, error => error);

// 用 Module 覆写 research-curl-bytes 的 child_process / fs.promises 依赖，
// 保持生产源码本身不变；promisify.custom 让 promisify(execFile) 走离线夹具。
function loadCurlTransport(respond) {
  const filename = path.resolve(__dirname, '../src/core/research-curl-bytes.js');
  const compiled = new Module(filename, module);
  compiled.filename = filename;
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  const files = new Map(), directories = new Set(), starts = [];
  let id = 0;
  const fakeFS = {
    async mkdtemp() { const dir = 'fixture-research-' + (++id); directories.add(dir); return dir; },
    async stat(file) { if (!files.has(file)) throw Error('missing fixture body'); return {size: files.get(file).length}; },
    async readFile(file) { return files.get(file); },
    async rm(dir) { directories.delete(dir); for (const name of files.keys()) if (name.startsWith(dir + path.sep)) files.delete(name); }
  };
  const execFile = () => assert.fail('fixture only supports promisified curl');
  execFile[promisify.custom] = async (command, args, options) => {
    assert.equal(command, 'curl');
    starts.push(args.at(-1));
    const outcome = respond(starts.length);
    files.set(args[args.indexOf('--output') + 1], outcome.body ?? Buffer.from('{}'));
    const stdout = outcome.stdout ?? Buffer.from('HTTP/2 ' + (outcome.status ?? 200) + '\r\n\r\n');
    if (options.maxBuffer < stdout.length) throw Object.assign(Error('fixture header overflow'), {stdout});
    if (outcome.failed) throw Object.assign(Error('fixture curl transfer failed'), {stdout});
    return {stdout, stderr: Buffer.alloc(0)};
  };
  compiled.require = function (name) {
    if (name === 'node:child_process') return {execFile};
    if (name === 'node:fs/promises') return fakeFS;
    return Module.prototype.require.call(this, name);
  };
  compiled._compile(fs.readFileSync(filename, 'utf8'), filename);
  return {api: compiled.exports, starts, files, directories};
}

test('curl receipt 接线：持续 503 计入 transports.curl 与原有退避门', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const h = loadCurlTransport(() => ({status: 503}));
  const call = () => h.api.requestResearchBytes(EM, {requestGovernor: governor});
  for (let i = 0; i < 3; i++) assert.match((await failure(call())).message, /行情网关HTTP 503/);
  assert.equal(h.starts.length, 3);
  const m = governor.measure(EM);
  assert.equal(m.transports.curl.attempts, 3);
  assert.equal(m.transports.curl.responses, 3);
  assert.equal(m.unobservedDispatches, 0);
  // endWire() 在 body 解码与 governor 检查之前完成，recent 才有 transfer 样本。
  assert.equal(m.recent.transferSamples, 3);
  assert.equal(m.circuit.failures, 3);
  assert.equal(m.circuit.lastFailureStatus, 503);
  assert.equal(m.circuit.openings, 1);
  assert.ok(Number.isSafeInteger(m.circuit.resumeAt));
  assert.equal((await failure(call())).code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 3);
  assert.equal(h.directories.size, 0);
  assert.equal(h.files.size, 0);
});

test('curl 无 HTTP 头的传输失败也由 start/endWire 计入退避门', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const h = loadCurlTransport(() => ({failed: true, stdout: Buffer.alloc(0)}));
  const call = () => h.api.requestResearchBytes(EM, {requestGovernor: governor});
  for (let i = 0; i < 3; i++) assert.match((await failure(call())).message, /fixture curl transfer failed/);
  assert.equal(h.starts.length, 3);
  const m = governor.measure(EM);
  assert.equal(m.transports.curl.attempts, 3);
  assert.equal(m.transports.curl.responses, 0);
  assert.equal(m.recent.transferSamples, 3);
  assert.equal(m.circuit.failures, 3);
  assert.equal(m.circuit.lastFailureStatus, null);
  assert.equal((await failure(call())).code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 3);
});

test('curl 退避到期只放行一次探测，失败后延长退避', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const h = loadCurlTransport(() => ({status: 500}));
  const call = () => h.api.requestResearchBytes(EM, {requestGovernor: governor});
  for (let i = 0; i < 3; i++) await failure(call());
  const opened = governor.measure(EM).circuit.resumeAt;
  assert.equal((await failure(call())).code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 3);
  await clock.advance(30000);
  assert.match((await failure(call())).message, /行情网关HTTP 500/);
  assert.equal(h.starts.length, 4);
  const after = governor.measure(EM).circuit;
  assert.equal(after.openings, 2);
  assert.ok(after.resumeAt > opened);
  assert.equal((await failure(call())).code, 'MARKET_RESTRICTED');
  assert.equal(h.starts.length, 4);
  assert.equal(governor.measure(TX).circuit.resumeAt, null);
});

test('非 physical 链：注入 requestJson 的 503 三次打开退避并拒绝第 4 次', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const {api} = loadCurlTransport(() => ({status: 200}));
  let calls = 0;
  const requestJson = async () => { calls++; return {status: 503, headers: {}}; };
  const defaultRequest = async () => ({status: 200, headers: {}});
  const request = api.createResearchRequest(requestJson, defaultRequest, governor);
  for (let i = 0; i < 3; i++) assert.match((await failure(request(EM))).message, /行情网关HTTP 503/);
  assert.equal(calls, 3);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.failures, 3);
  assert.equal(circuit.lastFailureStatus, 503);
  assert.equal(circuit.openings, 1);
  assert.equal((await failure(request(EM))).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
  assert.equal(governor.measure(EM).dispatched, 3);
});

test('非 physical 链：注入适配器抛错同样计入退避门', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const {api} = loadCurlTransport(() => ({status: 200}));
  let calls = 0;
  const requestJson = async () => { calls++; throw Error('socket hang up'); };
  const request = api.createResearchRequest(requestJson, async () => ({}), governor);
  for (let i = 0; i < 3; i++) assert.match((await failure(request(EM))).message, /socket hang up/);
  assert.equal(calls, 3);
  assert.equal(governor.measure(EM).circuit.failures, 3);
  assert.equal(governor.measure(EM).circuit.lastFailureStatus, null);
  assert.equal((await failure(request(EM))).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 3);
});

test('非 physical 链：429 cooldown 保持原语义，不打开传输退避门', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const {api} = loadCurlTransport(() => ({status: 200}));
  let calls = 0;
  const requestJson = async () => { calls++; return {status: 429, headers: {'Retry-After': '120'}}; };
  const request = api.createResearchRequest(requestJson, async () => ({}), governor);
  const first = await failure(request(EM));
  assert.equal(first.code, 'MARKET_RESTRICTED');
  assert.equal(first.status, 429);
  assert.equal(first.resumeAt, EPOCH + 120000);
  assert.equal(calls, 1);
  assert.equal(governor.state(EM).restrictionStatus, 429);
  const circuit = governor.measure(EM).circuit;
  assert.equal(circuit.openings, 0);
  assert.equal(circuit.failures, 0);
  assert.equal(governor.measure(EM).transports.curl.attempts, 0);
  assert.equal((await failure(request(EM))).code, 'MARKET_RESTRICTED');
  assert.equal(calls, 1);
});

test('physical 分支仍不产生外层双重预约', async () => {
  const clock = fakeClock(), governor = governorFor(clock);
  const {api} = loadCurlTransport(() => ({status: 200}));
  let calls = 0;
  const defaultRequest = async () => { calls++; return {status: 503, headers: {}}; };
  const request = api.createResearchRequest(defaultRequest, defaultRequest, governor);
  assert.match((await failure(request(EM))).message, /行情网关HTTP 503/);
  assert.equal(calls, 1);
  assert.equal(governor.measure(EM).submitted, 0);
  assert.equal(governor.measure(EM).circuit.failures, 0);
});

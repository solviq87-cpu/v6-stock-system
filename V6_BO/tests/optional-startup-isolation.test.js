'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const http = require('node:http');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {performance} = require('node:perf_hooks');

const source = path.resolve(__dirname, '..');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// Reuse the existing full-service private-copy boundary. The application and
// its normal initialization are unmodified; only the optional SDK is varied.
function isolation() {
  const script = fs.readFileSync(path.join(__dirname, 'full-server-isolated-smoke.js'), 'utf8');
  const start = script.indexOf('function sourceDataInventory(){');
  const end = script.indexOf('async function stop(child){', start);
  assert.ok(start >= 0 && end > start);
  const context = {fs, os, path, crypto, source, offlineBoot: true};
  vm.createContext(context);
  vm.runInContext(script.slice(start, end), context);
  return {create: context.isolatedFixture, inventory: context.sourceDataInventory};
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function request(port, url, {method = 'GET', body, token} = {}) {
  return new Promise((resolve, reject) => {
    const serialized = body === undefined ? '' : JSON.stringify(body);
    const req = http.request({hostname: '127.0.0.1', port, path: url, method,
      agent: false, timeout: 3000, headers: {Connection: 'close',
        ...(serialized ? {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(serialized)} : {}),
        ...(token ? {Authorization: 'Bearer ' + token} : {})}}, res => {
      res.setEncoding('utf8');
      let text = '';
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({status: res.statusCode, text, headers: res.headers}));
    });
    req.once('error', reject);
    req.once('timeout', () => req.destroy(Error('fixture HTTP timeout')));
    req.end(serialized);
  });
}

async function stop(child) {
  if (!child?.pid) return;
  const exited = child.exitCode === null && child.signalCode === null
    ? new Promise(resolve => child.once('exit', resolve)) : Promise.resolve();
  // Collectors started by the real initialization inherit this private group
  // and the kernel egress filter. Do not leave them behind after the probe.
  try { process.kill(-child.pid, 'SIGKILL'); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
  await exited;
}

function optionalSdkFixture(fixture, mode) {
  const preload = path.join(fixture.root, 'optional-sdk-fixture.cjs');
  const receipt = path.join(fixture.root, 'optional-sdk-events.jsonl');
  fs.writeFileSync(preload, `'use strict';
const Module = require('node:module'), fs = require('node:fs');
const original = Module._load, mode = ${JSON.stringify(mode)}, receipt = ${JSON.stringify(receipt)};
const record = operation => fs.appendFileSync(receipt, JSON.stringify({operation}) + '\\n');
Module._load = function(request, parent, ...args) {
  if (request !== '@tencent-ai/workbuddy-cloud-sdk') return original.call(this, request, parent, ...args);
  record('sdk-load');
  // The isolated installation really has no optional package. Keep the native
  // MODULE_NOT_FOUND path instead of substituting an application response.
  if (mode === 'missing') return original.call(this, request, parent, ...args);
  return {createWorkBuddyCloud() {
    record('sdk-create');
    if (mode === 'throws') throw Error('synthetic optional SDK initialization failure');
    return {database: {from() { return {select() { return {gte() { return {order() { return {limit() {
      record('sdk-select');
      return mode === 'pending' ? new Promise(() => {}) : Promise.resolve({data: [], error: null});
    }}; }}; }}; }}; }}};
  }};
};
`, {mode: 0o600});
  return {preload, receipt};
}

async function observe(mode) {
  const harness = isolation();
  const inventory = harness.inventory();
  const fixture = harness.create();
  let child, logs = '', spawnError;
  try {
    const port = await freePort();
    const sdk = optionalSdkFixture(fixture, mode);
    const env = {PATH: '/usr/bin:/bin', HOME: fixture.root, TZ: 'UTC', LANG: 'C.UTF-8',
      TMPDIR: path.join(fixture.root, 'tmp'), PORT: String(port), HOST: '127.0.0.1', QD_CLOUD: '1',
      V6_ORDER_ACCOUNTS_DIR: path.join(fixture.root, 'data', 'order-accounts')};
    if (mode !== 'unconfigured') Object.assign(env, {
      V6_CLOUD_BACKUP_ENDPOINT: 'https://fixture.invalid',
      V6_CLOUD_BACKUP_OAUTH_URL: 'https://fixture.invalid/oauth',
      V6_CLOUD_BACKUP_PUBLIC_KEY: 'synthetic-startup-fixture-only'
    });
    const startedAt = performance.now();
    child = spawn('/usr/bin/python3', [path.join(__dirname, 'helpers/deny-network-connect.py'),
      process.execPath, '--require', fixture.guard, '--require', sdk.preload, 'server.js'], {
      cwd: fixture.root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe']
    });
    child.once('error', error => { spawnError = error; });
    child.stdout.on('data', chunk => { logs = (logs + chunk).slice(-16000); });
    child.stderr.on('data', chunk => { logs = (logs + chunk).slice(-16000); });
    let ready;
    // Keep the original full-server smoke's six-second availability budget.
    for (let attempt = 0; attempt < 60; attempt++) {
      if (spawnError) throw spawnError;
      assert.equal(child.exitCode, null, 'original server exited during startup: ' + logs.slice(-1000));
      try {
        const response = await request(port, '/api/lock/status');
        if (response.status === 200) { ready = response; break; }
      } catch {}
      await delay(100);
    }
    assert.ok(ready, 'original server did not become available: ' + logs.slice(-1000));
    const readyMs = performance.now() - startedAt;
    assert.ok(JSON.parse(ready.text).appVer);
    for (const url of ['/', '/m']) {
      const response = await request(port, url);
      assert.equal(response.status, 200);
      assert.equal(response.text, fs.readFileSync(path.join(__dirname,'../public/nova/tianshu.html'),'utf8'), 'formal TianShu document remains usable during optional SDK isolation');
    }
    const denied = await request(port, '/api/stock-news-risk?code=600001');
    assert.equal(JSON.parse(denied.text).locked, true);
    const login = await request(port, '/api/lock/unlock', {method: 'POST', token: fixture.device, body: {
      password: 'V6-FIXTURE-EDIT-ONLY-20261114', role: 'auto', fp: 'fixture-device-1'
    }});
    const authorization = JSON.parse(login.text);
    assert.equal(authorization.ok, true);
    assert.equal(authorization.role, 'edit');
    const riskStartedAt = performance.now();
    const riskReply = await request(port, '/api/stock-news-risk?code=600001', {token: authorization.token});
    const riskMs = performance.now() - riskStartedAt;
    const risk = JSON.parse(riskReply.text);
    assert.equal(risk.code, '600001');
    assert.equal(risk.status, 'unknown');
    assert.equal(risk.canRecommend, false);
    assert.equal(riskReply.headers['cache-control'], 'no-store');
    // Verify that normal init actually reached the optional dependency; a
    // smoke-only startup that skips init cannot satisfy this check.
    let operations = [];
    for (let attempt = 0; attempt < 40; attempt++) {
      operations = fs.existsSync(sdk.receipt)
        ? fs.readFileSync(sdk.receipt, 'utf8').trim().split('\n').map(row => JSON.parse(row).operation) : [];
      if (mode === 'unconfigured' || operations.length) break;
      await delay(50);
    }
    if (mode === 'unconfigured') assert.deepEqual(operations, []);
    else {
      assert.ok(operations.includes('sdk-load'), 'normal init did not exercise the optional SDK');
      if (mode === 'missing') assert.deepEqual(operations, ['sdk-load']);
      if (mode === 'throws') assert.deepEqual(operations, ['sdk-load', 'sdk-create']);
      if (mode === 'available' || mode === 'pending')
        assert.deepEqual(operations, ['sdk-load', 'sdk-create', 'sdk-select']);
    }
    if (mode === 'missing' || mode === 'throws') assert.match(logs, /cloud-pushlog.*加载异常/);
    // A stalled optional response must leave actual authenticated reads usable.
    await delay(100);
    const retained = await request(port, '/api/stock-news-risk?code=600001', {token: authorization.token});
    assert.equal(JSON.parse(retained.text).canRecommend, false);
    assert.equal(child.exitCode, null);
    return {mode, readyMs: Number(readyMs.toFixed(3)), riskReadMs: Number(riskMs.toFixed(3)),
      normalInitialization: true, optionalOperations: operations, desktopAndMobile: true,
      anonymousRiskDenied: true, missingEvidenceRemainedUnknown: true, kernelEgressDenied: true,
      productionCertified: false};
  } finally {
    await stop(child);
    const violations = fs.existsSync(fixture.violations) ? fs.readFileSync(fixture.violations, 'utf8') : '';
    fs.rmSync(fixture.root, {recursive: true, force: true});
    assert.equal(violations, '', 'private-copy boundary violation: ' + violations);
    assert.deepEqual(harness.inventory(), inventory, 'source private state changed');
  }
}

test('B35 original normal boot remains usable across optional SDK absence, failure and pending response', {
  skip: process.platform !== 'linux' ? 'kernel egress isolation requires Linux' : false,
  timeout: 90000
}, async t => {
  const observations = [];
  // Same code, empty private data, original initialization and request sequence.
  // Two rounds retain individual measurements; no production performance claim.
  for (let round = 1; round <= 2; round++) {
    for (const mode of ['unconfigured', 'available', 'missing', 'throws', 'pending'])
      observations.push({round, ...await observe(mode)});
  }
  t.diagnostic(JSON.stringify({scope: 'original-B35-isolated-startup-baseline',
    node: process.version, samples: observations,
    limits: 'Controlled SDK responses and empty temporary state; no production cold-start or sustained-load certification.'}));
});

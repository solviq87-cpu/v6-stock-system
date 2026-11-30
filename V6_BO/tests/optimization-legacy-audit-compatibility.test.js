'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const audit = fs.readFileSync(path.join(root, '_test_logic_audit.js'), 'utf8');

function check(source) {
  const messages = [];
  let code = null;
  // 原检查脚本原样执行，只替换它读到的server字节；其余真实模块均保持，绝不执行正式服务。
  const io = new Proxy(fs, {get(target, key) {
    if (key !== 'readFileSync') return Reflect.get(target, key);
    return (file, ...options) => path.resolve(file) === path.join(root, 'server.js')
      ? source : fs.readFileSync(file, ...options);
  }});
  vm.runInNewContext(audit, {__dirname: root, require: name => name === 'fs' ? io : require(name),
    console: {log: (...args) => messages.push(args.join(' '))}, process: {exit: value => {code = value;}}}, {timeout: 3000});
  return {code, failures: messages.filter(message => message.includes('❌'))};
}

function changed(original, before, after) {
  assert.ok(original.includes(before), 'the real production mutation anchor exists');
  const result = original.replace(before, after);
  assert.notEqual(result, original);
  return result;
}

test('actual legacy audit accepts the combined current dispatch interfaces without dropping its checks', () => {
  const result = check(server);
  assert.equal(result.code, 0, result.failures.join('\n'));
  assert.deepEqual(result.failures, []);
});

test('actual legacy audit still rejects a missing await on its original global task', () => {
  const source = changed(server, "guard('allStocks', async () => { if (isTradingTime()) await refreshAllStocks(); })",
    "guard('allStocks', async () => { if (isTradingTime()) refreshAllStocks(); })");
  const result = check(source);
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('allStocks: refreshAllStocks')));
});

test('actual legacy audit distinguishes an awaited returned-runtime method from a detached call', () => {
  const result = check(changed(server, 'await investmentAssistantRuntime().tick();return;', 'investmentAssistantRuntime().tick();return;'));
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('digest: tick')));
});

test('actual legacy audit rejects a day lock conditional inverted to mark a refused news digest', () => {
  const result = check(changed(server, 'if(pushNewsDigest([dsLabel()], digestLabel(), 5)!==false)digestSentDate = ds;',
    'if(pushNewsDigest([dsLabel()], digestLabel(), 5)===false)digestSentDate = ds;'));
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('日锁')));
});

test('actual legacy audit rejects a public bot substituted into the private OTP queue', () => {
  const start = server.indexOf('function feishuSecurityQueue() {'), end = server.indexOf('\n}', start) + 2;
  assert.ok(start >= 0 && end > start);
  const original = server.slice(start, end);
  const replaced = changed(original, "channel:()=>feishuChannel('private')", "channel:()=>feishuChannel('public')");
  const result = check(server.slice(0, start) + replaced + server.slice(end));
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('私密安全队列')));
});

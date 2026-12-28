'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { mergePushLogs, pushLogKey } = require('../_pushlog_durable');
const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const start = source.indexOf('// ④ 本地耐久化：把 durable/ 镜像副本合并回内存');
const finish = source.indexOf('// ⛔ hw 轮：启动链补跑一次流水压实', start);
assert.ok(start >= 0 && finish > start);
const startupSource = source.slice(start, finish);
function originalFunction(name) {
  const result = source.match(new RegExp('function ' + name + '\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\}'));
  assert.ok(result, name + ' original function must exist');
  return result[0];
}
const quiet = { log() {}, error() {} };
const rows = (count, prefix, offset = 0) => Array.from({length: count}, (_, i) => ({
  id: prefix + i, ts: 1796890000000 + offset + i, title: prefix + i,
  status: i % 2 ? '✅ 网关已受理(私密)' : '本地诊断·不外发', body: 'synthetic-' + i,
}));
function roundTrip(t, current, durable) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-startup-retention-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const durableDir = path.join(root, 'durable'); fs.mkdirSync(durableDir);
  fs.writeFileSync(path.join(root, 'pushlog.json'), JSON.stringify(current));
  fs.writeFileSync(path.join(durableDir, 'pushlog.json'), JSON.stringify(durable));
  const beforeDurable = JSON.stringify(durable), memory = JSON.parse(JSON.stringify(current));
  let startupCapCalls = 0;
  const runStartup = new Function('path', 'DURABLE_DIR', 'readJsonSafe', 'PUSH_LOG', 'mergePushLogs', 'dataCapOf', 'console', startupSource);
  runStartup(path, durableDir, filename => JSON.parse(fs.readFileSync(filename, 'utf8')), memory, mergePushLogs,
    () => { startupCapCalls++; throw Error("Cannot access 'DATA_CAP' before initialization"); }, quiet);
  assert.equal(startupCapCalls, 0, 'startup must not read the later DATA_CAP binding');
  assert.equal(JSON.stringify(durable), beforeDurable, 'input durable rows must not be edited');
  const atomicWrite = new Function('fs', 'console', 'require', originalFunction('atomicWrite') + ';return atomicWrite;')(fs, quiet, require('node:module').createRequire(path.join(__dirname, '..', 'server.js')));
  const mirror = new Function('fs', 'path', 'DURABLE_DIR', 'atomicWrite', 'PUSH_LOG', 'S', 'console', originalFunction('mirrorDurable') + ';return mirrorDurable;')
    (fs, path, durableDir, atomicWrite, memory, {marketBeta: {synthetic: true}}, quiet);
  const flush = new Function('atomicWrite', 'PUSH_LOG_FILE', 'PUSH_LOG', 'dataCapOf', 'mirrorDurable', 'pushIsOutStatus', 'console', originalFunction('pushLogFlush') + ';return pushLogFlush;')
    (atomicWrite, path.join(root, 'pushlog.json'), memory, () => 1500, mirror, () => false, quiet);
  flush();
  return { memory, main: JSON.parse(fs.readFileSync(path.join(root, 'pushlog.json'), 'utf8')),
    durable: JSON.parse(fs.readFileSync(path.join(durableDir, 'pushlog.json'), 'utf8')) };
}
test('original startup and original flush retain 501 valid records in both copies', t => {
  const original = rows(501, 'same-'); const before = JSON.stringify(original);
  const r = roundTrip(t, original, original);
  assert.equal(r.memory.length, 501); assert.equal(r.main.length, 501); assert.equal(r.durable.length, 501);
  assert.deepEqual(new Set(r.durable.map(pushLogKey)), new Set(original.map(pushLogKey)));
  assert.equal(r.memory[0].id, 'same-500'); assert.equal(r.memory.at(-1).id, 'same-0');
  assert.equal(JSON.stringify(original), before, 'retained source records stay untouched');
});
test('startup restores the complete complementary union before normal runtime retention', t => {
  const current = rows(501, 'current-', 1000), durable = rows(501, 'durable-');
  const r = roundTrip(t, current, durable);
  assert.equal(r.memory.length, 1002); assert.equal(r.main.length, 1002); assert.equal(r.durable.length, 1002);
  assert.deepEqual(new Set(r.durable.map(x => x.id)), new Set([...current, ...durable].map(x => x.id)));
  assert.ok(r.memory.every((x, i, a) => i === 0 || a[i - 1].ts >= x.ts));
});
test('original dedupe identity, existing payload priority and different statuses remain unchanged', t => {
  const existing = {id: 'memory', ts: 1796890000000, title: 'same', status: '✅ 网关已受理(私密)', body: 'original-memory-payload'};
  const alternative = {...existing, id: 'durable', body: 'different-durable-payload'};
  const statusVariant = {...existing, id: 'status', status: '送达结果未知(私密)'};
  const titleVariant = {...existing, id: 'title', title: 'different-title'};
  const r = roundTrip(t, [existing], [alternative, statusVariant, titleVariant]);
  assert.equal(r.memory.length, 3); assert.equal(new Set(r.memory.map(pushLogKey)).size, 3);
  assert.deepEqual(r.memory.find(x => pushLogKey(x) === pushLogKey(existing)), existing);
  assert.ok(r.memory.some(x => x.id === 'status')); assert.ok(r.memory.some(x => x.id === 'title'));
  assert.deepEqual(r.main, r.durable);
});
test('startup does not impose an arbitrary cap while original main/durable flush policy stays intact', t => {
  const original = rows(1601, 'over-runtime-'); const r = roundTrip(t, original, original);
  assert.equal(r.memory.length, 1601); assert.equal(r.main.length, 1500); assert.equal(r.durable.length, 1601);
  assert.equal(r.durable.at(-1).id, 'over-runtime-0');
  assert.equal(mergePushLogs(original, original).length, 500, 'the helper legacy default remains unchanged');
});

'use strict';

// New candidate tests: real temporary pushgov files, original production
// functions and separate process/module lifetimes; no sender or external API.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { spawnSync } = require('node:child_process');
const serverFile = process.env.FAYO_QUOTA_SERVER || path.resolve(__dirname, '../server.js');
const source = fs.readFileSync(serverFile, 'utf8');
const serverRequire = createRequire(serverFile);
const runtime = serverRequire('./src/server/investment-assistant-runtime');
const schema = serverRequire('./src/server/assistant-dispatch-index');
const DAY = '2026-11-30', NOW = Date.parse(DAY + 'T10:00:00+08:00');
function part(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, 'existing source boundaries ' + start);
  return source.slice(a, b);
}
const persistentSource = part('const PUSH_GOV_FILE = ', 'function govResetIfNewDay(');
const gateSource = part('const MSG_CAP = ', '// ⛔⛔ 返回值语义');
const code = `const PUSH_GOV = {day:'',total:0,codes:new Map()};
const _modDay = {day:'',n:{}};
${persistentSource}
${gateSource}
return {gate:msgGate,stat:MSG_STAT,gov:PUSH_GOV,mods:_modDay,save:savePushGov,load:loadPushGov,
read:typeof readAssistantDispatchLog==='function'?readAssistantDispatchLog:null,
append:typeof appendAssistantDispatchRecord==='function'?appendAssistantDispatchRecord:null};`;
function temporary(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-pushgov-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function harness(root, options = {}) {
  let clock = options.now ?? NOW, fault = '', wrote = false;
  const syncs = [], logs = [];
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
  const today = () => new Date(clock + 8 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
  const io = { ...fs,
    fsyncSync(fd) {
      const dir = fs.fstatSync(fd).isDirectory(); syncs.push(dir ? 'directory' : 'file');
      if (fault === (dir ? 'directory-sync' : 'file-sync')) throw Object.assign(Error('fixture fsync'), { code: 'EIO' });
      return fs.fsyncSync(fd);
    },
    readFileSync(file, ...args) {
      if (fault === 'readback' && wrote && file === path.join(root, 'pushgov.json')) return '{}';
      return fs.readFileSync(file, ...args);
    }
  };
  const atomic = (file, text) => {
    if (fault === 'write') return false;
    fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file); wrote = true;
    return fault !== 'write-after-rename';
  };
  const api = new Function('require', 'fs', 'path', '__dirname', 'todayStr', 'Date', 'atomicWrite',
    'isReplica', 'S', '_govCfg', 'envCold', 'console', code)(serverRequire, io, path, root, today, Clock, atomic,
    () => options.replica === true, { fastinRepeat: new Map() }, () => options.cap ?? 20, () => false,
    { log() {}, warn() {}, error(...args) { logs.push(args); } });
  return { ...api, root, syncs, logs, file: path.join(root, 'pushgov.json'),
    setClock(value) { clock = value; }, fault(value) { fault = value; wrote = false; },
    disk() { return JSON.parse(fs.readFileSync(path.join(root, 'pushgov.json'), 'utf8')); } };
}
function legacy(day = '20261130', extra = {}) {
  return { day, total: 2, codes: [['600001', { n: 2, ts: NOW - 1000, types: ['pool', 'trend'] }]],
    modDay: { day, n: { pool: 2 } }, fastin: [], ...extra };
}
function quota(day = '20261130', total = 1) {
  return { version: 1, day, total, by: { 其它: total }, blocked: 2 };
}
function seed(root, value) { fs.writeFileSync(path.join(root, 'pushgov.json'), typeof value === 'string' ? value : JSON.stringify(value)); }
function record(patch = {}) {
  const day = patch.day || DAY, reportKey = patch.reportKey || 'premarket';
  const createdAt = patch.createdAt || NOW;
  const eventId = crypto.createHash('sha256').update('investment-assistant:' + day + ':' + reportKey).digest('hex');
  const expiresAt = patch.expiresAt || createdAt + 300000;
  const policy = runtime.normalizeAssistantDispatchPolicy({ decision: 'allow', ruleVersion: 'test:source-v1', eventId,
    category: 'B', priority: 'P2', expiresAt: expiresAt + 1000, privacy: 'private', reasonCodes: [] }, eventId, createdAt);
  return { schemaVersion: 1, eventId, messageId: 'a'.repeat(64), reportKey, day, createdAt, at: createdAt, expiresAt,
    sourceRefs: [], policy, gatewayAccepted: null, receiverConfirmed: false, sequence: 1, status: 'queued', reason: 'queued', ...patch };
}
function next(row, patch = {}) { return { ...row, sequence: row.sequence + 1, status: 'sending', reason: 'dispatch-persisted', ...patch }; }

test('ordinary quota is written to the original file and survives a new process', t => {
  const root = temporary(t), h = harness(root);
  assert.equal(h.gate('普通资料').ok, true);
  assert.equal(h.disk().messageQuota.total, 1);
  assert.equal(h.disk().messageQuota.by['其它'], 1);
  assert.ok(h.syncs.includes('file') && h.syncs.includes('directory'));
  const program = `const api=new Function('require','fs','path','__dirname','todayStr','Date','atomicWrite','isReplica','S','_govCfg','envCold','console',${JSON.stringify(code)});
const fs=require('node:fs'),path=require('node:path');class Clock extends Date{static now(){return ${NOW}}}
const h=api(require('node:module').createRequire(${JSON.stringify(serverFile)}),fs,path,${JSON.stringify(root)},()=> '20261130',Clock,()=>{throw Error('read-only restart')},()=>false,{fastinRepeat:new Map()},()=>20,()=>false,{log(){},error(){}});
process.stdout.write(JSON.stringify({total:h.stat.total,by:h.stat.by,allowed:h.gate('普通资料').ok}));`;
  const child = spawnSync(process.execPath, ['-e', program], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { total: 1, by: { 其它: 1 }, allowed: false });
});
test('confirmed rejection releases and persists once, while a prior-day handle cannot release today', t => {
  const root = temporary(t), h = harness(root), reservation = h.gate('普通资料');
  assert.equal(reservation.release(), true); assert.equal(reservation.release(), true);
  assert.equal(harness(root).stat.total, 0);
  const old = h.gate('普通资料'); h.setClock(NOW + 86400000);
  assert.equal(h.gate('普通资料').ok, true); assert.equal(old.release(), true);
  assert.equal(h.disk().messageQuota.total, 1);
});
test('an unconfirmed transport retains its reserved quota through restart', t => {
  const root = temporary(t), h = harness(root);
  h.gate('普通资料'); // No definite rejection: the sender must not release.
  assert.equal(harness(root).gate('普通资料').ok, false);
});
test('total and separate category counters both survive reload and enforce the same aggregate cap', t => {
  const root = temporary(t), h = harness(root, { cap: 2 });
  assert.equal(h.gate('普通资料').ok, true); assert.equal(h.gate('大单流入资料').ok, true);
  const restarted = harness(root, { cap: 2 });
  assert.equal(restarted.stat.total, 2); assert.equal(Object.keys(restarted.stat.by).length, 2);
  assert.equal(restarted.gate('全市场趋势扫描').ok, false);
});
for (const fault of ['write', 'write-after-rename', 'file-sync', 'directory-sync', 'readback']) {
  test('ordinary admission fails closed on ' + fault, t => {
    const h = harness(temporary(t)); h.fault(fault);
    assert.equal(h.gate('普通资料').ok, false);
    h.fault(''); assert.equal(h.gate('大单流入资料').ok, false, 'unconfirmed writer remains blocked in this process');
  });
}
test('failed release preserves memory reservation and reports false', t => {
  const h = harness(temporary(t)), r = h.gate('普通资料'); h.fault('write');
  assert.equal(r.release(), false); assert.equal(h.stat.total, 1);
  assert.equal(h.disk().messageQuota.total, 1);
});
test('same-day pre-feature counters do not silently start from zero; known next day can initialize', t => {
  const root = temporary(t); seed(root, legacy()); const h = harness(root);
  assert.equal(h.gate('普通资料').ok, false); assert.equal(h.gov.total, 2);
  h.setClock(NOW + 86400000); assert.equal(h.gate('普通资料').ok, true);
  assert.equal(h.disk().messageQuota.total, 1);
  assert.deepEqual(h.read({ day: '2026-12-01' }), [], 'ordinary save cannot erase proof of safe legacy index migration');
});
test('a valid older-day legacy file initializes both new domains at restart', t => {
  const root = temporary(t); seed(root, legacy('20261129')); const h = harness(root);
  assert.equal(h.gate('普通资料').ok, true); assert.equal(h.gov.total, 0);
  assert.deepEqual(h.read({ day: DAY }), []);
});
for (const value of ['{broken', 'null', '[]', '{}']) {
  test('corrupt original file ' + value + ' is not overwritten or reset on a later day', t => {
    const root = temporary(t); seed(root, value); const h = harness(root);
    assert.equal(h.gate('普通资料').ok, false); h.setClock(NOW + 86400000);
    assert.equal(h.gate('普通资料').ok, false); assert.equal(h.save(), false);
    assert.equal(fs.readFileSync(h.file, 'utf8'), value);
  });
}
test('inconsistent and future ordinary counters stay blocked without erasing valid stock counters', t => {
  for (const damaged of [{ ...quota(), total: 4 }, quota('20261201')]) {
    const root = temporary(t); seed(root, legacy('20261130', { messageQuota: damaged })); const h = harness(root);
    assert.equal(h.gate('普通资料').ok, false); assert.equal(h.save(), true);
    assert.deepEqual(h.disk().messageQuota, damaged); assert.equal(h.disk().total, 2);
    h.setClock(NOW + 86400000); assert.equal(h.gate('普通资料').ok, false);
  }
});
test('missing or damaged assistant index never disables a valid ordinary quota', t => {
  for (const extra of [{}, { assistantMessages: { version: 1, day: DAY, entries: { invalid: 'opaque' } } }]) {
    const root = temporary(t); seed(root, legacy('20261130', { messageQuota: quota('20261130', 0), ...extra }));
    const h = harness(root); assert.throws(() => h.read({ day: DAY }));
    assert.equal(h.gate('普通资料').ok, true); assert.equal(h.disk().messageQuota.total, 1);
    assert.equal(Object.hasOwn(h.disk(), 'assistantMessages'), Object.hasOwn(extra, 'assistantMessages'));
    if (extra.assistantMessages) assert.deepEqual(h.disk().assistantMessages, extra.assistantMessages);
    assert.throws(() => harness(root).read({ day: DAY }));
  }
});
test('observed external rollback or deletion cannot be overwritten by stale in-memory state', t => {
  for (const remove of [false, true]) {
    const h = harness(temporary(t)); h.gate('普通资料');
    if (remove) fs.unlinkSync(h.file); else seed(h.root, legacy('20261129'));
    assert.equal(h.save(), false); assert.equal(h.gate('大单流入资料').ok, false);
    assert.throws(() => h.read({ day: DAY }));
    if (!remove) assert.equal(h.disk().day, '20261129');
  }
});
test('a future original day or backward process day cannot be reset and saved', t => {
  const root = temporary(t); seed(root, legacy('20261201')); const future = harness(root);
  assert.equal(future.gate('普通资料').ok, false); assert.equal(future.save(), false);
  assert.equal(future.disk().day, '20261201');
  const current = harness(temporary(t)); current.gate('普通资料'); current.setClock(NOW - 86400000);
  assert.equal(current.gate('大单流入资料').ok, false); assert.equal(current.save(), false);
  assert.equal(current.disk().messageQuota.total, 1);
});
test('replica cannot persist ordinary admission or assistant reservation', t => {
  const h = harness(temporary(t), { replica: true });
  assert.equal(h.gate('普通资料').ok, false); assert.equal(h.append(record()), false);
  assert.equal(fs.existsSync(h.file), false);
});
test('assistant reservation, dispatch and unknown survive restart even when the ordinary log is empty', t => {
  const root = temporary(t), h = harness(root), queued = record();
  assert.equal(h.append(queued), true); const sending = next(queued);
  assert.equal(h.append(sending), true);
  fs.writeFileSync(path.join(root, 'pushlog.json'), '[]');
  const restarted = harness(root); assert.deepEqual(restarted.read({ day: DAY, eventId: queued.eventId }), [schema.normalizeRecord(sending)]);
  const unknown = next(sending, { status: 'unknown', reason: 'restart-unconfirmed' });
  assert.equal(restarted.append(unknown), true); assert.equal(harness(root).append(queued), false);
  assert.equal(harness(root).read({ day: DAY })[0].status, 'unknown');
});
test('assistant append only acknowledges actual durable metadata and keeps old sending on receipt-write failure', t => {
  const h = harness(temporary(t)), queued = record(), sending = next(queued);
  assert.equal(h.append(queued), true); assert.equal(h.append(sending), true); h.fault('write');
  assert.equal(h.append(next(sending, { status: 'gateway-accepted', reason: 'gateway-accepted', gatewayAccepted: true })), false);
  assert.equal(h.disk().assistantMessages.entries[queued.eventId].status, 'sending');
  assert.throws(() => h.read({ day: DAY }));
  assert.equal(harness(h.root).append(queued), false);
});
for (const fault of ['', 'write-after-rename']) {
  test('the actual runtime consumes durable restart history without a duplicate send after ' + (fault || 'pending transport'), async t => {
    const root = temporary(t), time = Date.parse(DAY + 'T08:50:00+08:00');
    const preferences = serverRequire('./src/core/investment-assistant-preferences').validateAssistantPreferences({ enabled: true });
    let sends = 0;
    const create = h => runtime.createInvestmentAssistantRuntime({
      now: () => time, preferences: () => preferences, authority: () => ({ primary: true, privateReady: true, revision: 1, epoch: 1 }),
      session: () => ({ day: DAY, minute: 530, openDay: true, calendarKnown: true }),
      buildReport: () => ({ ready: true, text: 'isolated fixture', event: { center: 'market', kind: 'summary',
        authorization: { authorized: true }, sourceRefs: ['fixture-original-source'] } }),
      review: (event, { report }) => ({ decision: 'allow', ruleVersion: 'fixture-only-v1', eventId: event.eventId,
        category: 'B', priority: 'P2', expiresAt: report.expiresAt, privacy: 'private', reasonCodes: [] }),
      readLog: h.read, appendLog: h.append, send: () => { sends++; return true; }
    });
    const first = harness(root, { now: time }); if (fault) first.fault(fault);
    await create(first).tick(); assert.equal(sends, fault ? 0 : 1);
    const second = harness(root, { now: time }); await create(second).tick();
    assert.equal(sends, fault ? 0 : 1); assert.equal(second.read({ day: DAY })[0].status, 'unknown');
    const saved = fs.readFileSync(second.file, 'utf8');
    assert.doesNotMatch(saved, /isolated fixture|fixture-original-source/);
  });
}
test('private body and OTP extensions are rejected before any index file is created', t => {
  const h = harness(temporary(t));
  assert.equal(h.append({ ...record(), body: 'private fixture' }), false);
  assert.equal(h.append({ ...record(), otp: '123456' }), false);
  assert.equal(fs.existsSync(h.file), false);
});
test('an unknown assistant history retains its block across a valid next-day ordinary reset', t => {
  const root = temporary(t); seed(root, legacy('20261130', { messageQuota: quota('20261130', 0),
    assistantMessages: { version: 1, day: DAY, entries: { corrupt: true } } }));
  const h = harness(root); h.setClock(NOW + 86400000);
  assert.equal(h.gate('普通资料').ok, true); assert.throws(() => h.read({ day: '2026-12-01' }));
  assert.deepEqual(h.disk().assistantMessages, { version: 1, day: DAY, entries: { corrupt: true } });
});
test('assistant same-day read is detached and only the five fixed reports can occupy the index', t => {
  const h = harness(temporary(t));
  for (const reportKey of ['premarket', 'auction', 'noon', 'close', 'evening']) assert.equal(h.append(record({ reportKey })), true);
  const rows = h.read({ day: DAY }); assert.equal(rows.length, 5); rows[0].status = 'failed'; rows[0].policy.reasonCodes.push('forged');
  assert.equal(h.read({ day: DAY })[0].status, 'queued');
  assert.equal(h.append(record({ reportKey: 'sixth' })), false);
  assert.equal(Object.keys(h.disk().assistantMessages.entries).length, 5);
});
test('future day/clock records block the assistant domain while ordinary valid counters continue', t => {
  for (const item of [record({ day: '2026-12-01', createdAt: NOW + 86400000 }), record({ at: NOW + 1000 })]) {
    const root = temporary(t); seed(root, legacy('20261130', { messageQuota: quota('20261130', 0),
      assistantMessages: { version: 1, day: item.day, entries: { [item.eventId]: item } } }));
    const h = harness(root); assert.throws(() => h.read({ day: DAY })); assert.equal(h.gate('普通资料').ok, true);
  }
});
test('record validators reject body, OTP, source extension, identity conflict and invalid state evidence', () => {
  const valid = record(); assert.ok(schema.normalizeRecord(valid));
  const cases = [
    { ...valid, body: 'private text' }, { ...valid, otp: '123456' }, { ...valid, receiverConfirmed: true },
    { ...valid, eventId: 'f'.repeat(64) }, { ...valid, sourceRefs: ['not-a-canonical-hash'] },
    { ...valid, policy: { ...valid.policy, token: 'private' } },
    { ...valid, gatewayAccepted: true }, { ...valid, sequence: 2 },
    { ...valid, status: 'expired', reason: 'dispatch-expired-before-send', gatewayAccepted: false, sequence: 2 },
    { ...valid, createdAt: NOW + 1 }, { ...valid, day: '2026-02-30' }
  ];
  for (const bad of cases) assert.equal(schema.normalizeRecord(bad), null);
});
test('canonical structured sources and distinct expired/revoked reasons remain valid metadata', () => {
  const queued = record(); queued.sourceRefs = runtime.normalizeAssistantDispatchSourceRefs([
    { kind: 'news', source: 'original-news', sourceAt: NOW - 1000, receivedAt: NOW, tradeDate: DAY }
  ], NOW);
  assert.ok(schema.normalizeRecord(queued));
  const sending = next(queued); assert.equal(schema.nextRecord(queued, sending), true);
  for (const candidate of [
    next(sending, { status: 'expired', reason: 'dispatch-expired-before-send', gatewayAccepted: false, at: queued.expiresAt }),
    next(sending, { status: 'revoked', reason: 'dispatch-recheck-blocked', gatewayAccepted: false }),
    next(sending, { status: 'unknown', reason: 'dispatch-clock-unverified' })
  ]) assert.equal(schema.nextRecord(sending, candidate), true);
  const altered = next(queued); altered.sourceRefs = ['b'.repeat(64)];
  assert.equal(schema.nextRecord(queued, altered), false);
});
test('sequence, immutable policy, timestamp rollback and terminal resurrection are rejected', () => {
  const queued = record(), sending = next(queued);
  assert.equal(schema.nextRecord(null, sending), false);
  assert.equal(schema.nextRecord(queued, { ...sending, sequence: 3 }), false);
  assert.equal(schema.nextRecord(sending, next(sending, { status: 'unknown', reason: 'transport-unknown', at: NOW - 1 })), false);
  assert.equal(schema.nextRecord(queued, { ...sending, policy: { ...sending.policy, ruleVersion: 'test:source-v2' } }), false);
  for (const terminal of [
    next(sending, { status: 'gateway-accepted', reason: 'gateway-accepted', gatewayAccepted: true }),
    next(sending, { status: 'unknown', reason: 'transport-unknown' })
  ]) assert.equal(schema.nextRecord(terminal, { ...queued, sequence: terminal.sequence + 1 }), false);
});
test('index read rejects hidden metadata and mismatched event keys', () => {
  const row = record(), valid = { version: 1, day: DAY, entries: { [row.eventId]: row } };
  assert.ok(schema.normalizeIndex(valid));
  assert.equal(schema.normalizeIndex({ ...valid, body: 'private text' }), null);
  assert.equal(schema.normalizeIndex({ ...valid, entries: { ['b'.repeat(64)]: row } }), null);
});
test('quota release error still releases other handles and logs the unconfirmed result honestly', () => {
  const start = source.indexOf('  const _release = (why) => {', source.indexOf('function pushAll('));
  const end = source.indexOf('\n  };', start) + '\n  };'.length;
  assert.ok(start >= 0 && end > start);
  const events = [];
  const release = new Function('_mg', 'govReleaseAll', 'modDayRelease', 'pushLog', 'console',
    `const _undo=['stock'],opts={modDay:['a','b']},text='fixture';const _extra=v=>v;let _released=false;${source.slice(start, end)};return _release;`)(
    { release() { throw Error('fixture persistence'); } }, () => events.push('stock'), value => events.push(value),
    (status, text, extra) => events.push({ status, ...extra }), { error() {} });
  release('definite rejection'); release('duplicate');
  assert.deepEqual(events.slice(0, 3), ['stock', 'a', 'b']);
  assert.match(events[3].note, /消息额度退回未确认/);
  assert.doesNotMatch(events[3].note, /消息额度和相关占位已退回/);
});

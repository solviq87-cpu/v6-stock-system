'use strict';
// Counterexamples for notification reservation persistence (defect batch B):
// a failed savePushGov must roll memory back instead of advancing it, and
// confirmed-no-send exits must release gov/modDay reservations first.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
function fn(name) {
  const a = source.indexOf('function ' + name + '('), b = source.indexOf('\n}\n', a) + 2;
  assert.ok(a >= 0 && b > a, name); return source.slice(a, b);
}
const todayStr = () => '20261214';

test('modDayTake rolls back the module quota when the save is not confirmed', () => {
  let saveResult = false;
  const _modDay = { day: '20261214', n: { pool: 1 } };
  const api = new Function('MOD_DAY_CAP', 'MOD_DAY_DEFAULT', '_modDay', 'todayStr', 'savePushGov', 'isReplica',
    fn('modDayTake') + fn('modDayRelease') + ';return {modDayTake,modDayRelease};')(
    { pool: 4 }, 12, _modDay, todayStr, () => saveResult, () => false);
  assert.equal(api.modDayTake('pool'), false);
  assert.equal(_modDay.n.pool, 1, 'memory must not advance past the disk state');
  saveResult = true;
  assert.equal(api.modDayTake('pool'), true);
  assert.equal(_modDay.n.pool, 2);
  saveResult = false;
  assert.equal(api.modDayRelease('pool'), false);
  assert.equal(_modDay.n.pool, 2, 'failed release save restores the reservation');
  saveResult = true;
  assert.equal(api.modDayRelease('pool'), true);
  assert.equal(_modDay.n.pool, 1);
});

test('modDayTake on a replica stays memory-only and the exit release still works', () => {
  const _modDay = { day: '20261214', n: {} };
  const api = new Function('MOD_DAY_CAP', 'MOD_DAY_DEFAULT', '_modDay', 'todayStr', 'savePushGov', 'isReplica',
    fn('modDayTake') + fn('modDayRelease') + ';return {modDayTake,modDayRelease};')(
    { pool: 4 }, 12, _modDay, todayStr, () => false, () => true);
  assert.equal(api.modDayTake('pool'), true);
  assert.equal(api.modDayRelease('pool'), true);
  assert.equal(_modDay.n.pool, 0);
});

test('govRelease rolls back total/count/types when the save is not confirmed', () => {
  let saveResult = false;
  const PUSH_GOV = { total: 2, codes: new Map([['600001', { n: 1, ts: 123, types: new Set(['pool']) }]]) };
  const api = new Function('PUSH_GOV', 'savePushGov', 'isReplica', 'console',
    fn('govRelease') + fn('govReleaseAll') + ';return {govRelease,govReleaseAll};')(
    PUSH_GOV, () => saveResult, () => false, { log() {}, error() {} });
  assert.equal(api.govRelease('600001', 'pool'), false);
  assert.equal(PUSH_GOV.total, 2);
  assert.deepEqual({ ...PUSH_GOV.codes.get('600001'), types: [...PUSH_GOV.codes.get('600001').types] },
    { n: 1, ts: 123, types: ['pool'] });
  saveResult = true;
  assert.equal(api.govReleaseAll([{ code: '600001', type: 'pool' }]), 1);
  assert.equal(PUSH_GOV.total, 1);
  assert.equal(PUSH_GOV.codes.get('600001').n, 0);
});

test('takeRepeat rolls back total and repeat state when the save is not confirmed', () => {
  const start = source.indexOf('const takeRepeat'), end = source.indexOf('for (const a of alerts)', start);
  assert.ok(start >= 0 && end > start);
  let saveResult = false;
  const S = { fastinRepeat: new Map([['600001', { d: '20261214', n: 2, lastTs: 1, lastRepeatTs: 0, repeatSent: 1 }]]) };
  const PUSH_GOV = { total: 5 };
  const takeRepeat = new Function('govResetIfNewDay', 'pushQuota', 'S', 'PUSH_GOV', 'todayStr', 'now', 'savePushGov', 'isReplica',
    source.slice(start, end) + ';return takeRepeat;')(
    () => {}, () => 100, S, PUSH_GOV, todayStr, 10_000_000, () => saveResult, () => false);
  assert.equal(takeRepeat('600001').ok, false);
  assert.equal(PUSH_GOV.total, 5);
  assert.equal(S.fastinRepeat.get('600001').repeatSent, 1);
  assert.equal(S.fastinRepeat.get('600001').lastRepeatTs, 0);
  saveResult = true;
  assert.equal(takeRepeat('600001').ok, true);
  assert.equal(PUSH_GOV.total, 6);
  assert.equal(S.fastinRepeat.get('600001').repeatSent, 2);
});

test('msgGate rolls back the message quota when the save is not confirmed', () => {
  let saveResult = false;
  const MSG_STAT = { day: '20261214', total: 1, by: { '其它': 1 }, blocked: 0 };
  const msgGate = new Function('MSG_FREE_RE', 'MSG_TYPE_RE', 'MSG_CAP', 'MSG_STAT', 'todayStr', '_govCfg', 'savePushGov',
    fn('msgGate') + ';return msgGate;')(
    /每日复盘/, [], {'其它':5}, MSG_STAT, todayStr, () => 100, () => saveResult);
  assert.equal(msgGate('普通消息', false).ok, false);
  assert.equal(MSG_STAT.total, 1);
  assert.equal(MSG_STAT.by['其它'], 1);
  saveResult = true;
  assert.equal(msgGate('普通消息', false).ok, true);
  assert.equal(MSG_STAT.total, 2);
});

test('replica, quota-gate and assistant-review exits release reservations before returning', () => {
  const pushAll = source.slice(source.indexOf('function pushAll('));
  const replica = pushAll.indexOf('if (isReplica())');
  assert.doesNotMatch(pushAll.slice(0,replica+80),/isReplica\(\) && !_manual/);
  assert.ok(replica >= 0);
  assert.ok(pushAll.indexOf('_releaseReservations();', replica) <
    pushAll.indexOf("pushLog('副本拦截(不外发)'", replica), 'replica exit releases first');
  const gate = pushAll.indexOf('if (!_mg.ok)');
  assert.ok(gate >= 0);
  assert.ok(pushAll.indexOf('_releaseReservations();', gate) <
    pushAll.indexOf('MSG_STAT.blocked++;', gate), 'quota-gate exit releases first');
  const assistant = pushAll.indexOf("why:'助理当前发送审核未通过'");
  assert.ok(assistant >= 0);
  assert.ok(pushAll.lastIndexOf('_releaseReservations();', assistant) > 0 &&
    pushAll.lastIndexOf('_releaseReservations();', assistant) > pushAll.indexOf('const _releaseReservations'),
    'assistant-review exit releases first');
});

test('partial governor release cannot be logged as all reservations returned', () => {
  const PUSH_GOV={total:2,codes:new Map(['600001','600002'].map(code=>[code,{n:1,ts:123,types:new Set(['pool'])}]))};
  const logs=[];
  const start=source.indexOf('const _release = (why,deliveryAudit)');
  const stop=source.indexOf('if (inQuietHours()',start);
  let saves=0;
  const release=new Function('PUSH_GOV','todayStr','savePushGov','isReplica','pushLog','_undo',
    fn('govRelease')+fn('govReleaseAll')+
    'let _released=false; const _mg={},opts={},text="fixture",_extra=x=>x;'+source.slice(start,stop)+';return _release;')(
    PUSH_GOV,todayStr,()=>++saves===1,()=>false,(status)=>logs.push(status),
    [...PUSH_GOV.codes.keys()].map(code=>({code,type:'pool'})));
  release('test');
  assert.deepEqual(logs,['↩️ 占位退回待核验']);
  assert.equal(PUSH_GOV.total,1);
  assert.equal(PUSH_GOV.codes.get('600002').types.has('pool'),true);
});

test('a fast alert rejected by the shared governor returns only its own module slot',()=>{
 const a=source.indexOf('if (!modDayTake(alertType(a)))');
 const b=source.indexOf('S.lastPush.set(key, now)',a);
 assert.ok(a>0&&b>a);
 const released=[];
 const result=new Function('modDayTake','modDayRelease','alertType','trace','govTake','console',
   'const strong=false;for(const a of [{code:"600001",type:"ztprob"}]){'+source.slice(a,b)+'return "sent";}return "blocked";')(
   ()=>true,m=>released.push(m),x=>x.type,{sync:(k,f)=>f({mark(){}})},()=>({ok:false}),{log(){}});
 assert.equal(result,'blocked');
 assert.deepEqual(released,['ztprob']);
});

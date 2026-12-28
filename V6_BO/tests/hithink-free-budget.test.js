'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {reserveHithink} = require('../src/core/hithink-free-budget');

const now = Date.parse('2026-12-28T10:58:00+08:00');
const codes = ['600519','000001'];
function fixture(t, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-hithink-budget-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'budget.json');
  const grant = {schemaVersion:1, zeroCostOnly:true, validFrom:now, validUntil:now+86400000,
    maxRequests:5, remainingRequests:5, scopes:['prices','auction'], codes, last:{}, ...extra};
  fs.writeFileSync(file, JSON.stringify(grant), {mode:0o600});
  const read = () => JSON.parse(fs.readFileSync(file));
  return {file, dir, grant, read};
}

test('one debit per batch, reject the entire batch if one code is cooling down', t => {
  const {file,read} = fixture(t);
  assert.equal(reserveHithink(file,now,'prices',[codes[0]]),true);
  assert.equal(reserveHithink(file,now+59999,'prices',codes),false);
  assert.equal(read().remainingRequests,4);
  assert.equal(reserveHithink(file,now+60000,'prices',codes),true);
  assert.equal(read().remainingRequests,3);
  assert.equal(fs.statSync(file).mode & 0o777,0o600);
  assert.equal(reserveHithink(file,now+60001,'auction',codes),true);
  assert.equal(reserveHithink(file,now+160000,'auction',[codes[1]]),false);
  assert.equal(reserveHithink(file,now+86400000,'prices',codes),false);
  assert.equal(read().remainingRequests,2);
});

test('auction once per Shanghai day, across midnight retain the 60s guard', t => {
  const {file} = fixture(t);
  const midnight = Date.parse('2026-12-29T00:00:00+08:00');
  assert.equal(reserveHithink(file,midnight-500,'auction',codes),true);
  assert.equal(reserveHithink(file,midnight,'auction',codes),false);
  assert.equal(reserveHithink(file,midnight+59500,'auction',codes),true);
});

test('no implicit authorization, automatic renewals or future timestamps', t => {
  for (const limits of [
    {zeroCostOnly:false},{zeroCostOnly:1},{validFrom:now+1},{validUntil:now},{remainingRequests:0},
    {remainingRequests:6},{remainingRequests:1.5},{remainingRequests:4},{scopes:['auction']},
    {codes:[codes[1]]},{maxRequests:null},{last:null},{extra:'unverified'},
    {remainingRequests:4,last:{'auction:000001':now+1}},
    {remainingRequests:4,last:{'auction:000001':now-1}},
    {remainingRequests:4,last:{'prices:600001':now}}
  ]) {
    const {file,read,grant} = fixture(t,limits);
    assert.equal(reserveHithink(file,now,'prices',codes),false);
    assert.deepEqual(read(),grant);
  }
  const {file,read,grant} = fixture(t);
  for (const request of [[],[...codes,'000002'],[...codes.slice(0,1),'600519'],['600519.SH'],[600519],null])
    assert.equal(reserveHithink(file,now,'prices',request),false);
  assert.equal(reserveHithink(file,now,'unknown',codes),false);
  assert.deepEqual(read(),grant);
});

test('reject missing, public, malformed, linked and non-private grants without modifying them', t => {
  const {file,dir,read,grant} = fixture(t);
  const reserve = f => reserveHithink(f,now,'prices',codes);
  assert.equal(reserve('budget.json'),false);
  const link = path.join(dir,'link');
  assert.equal(reserve(link),false);
  assert.equal(fs.existsSync(link+'.guard'),false);
  fs.symlinkSync(file,link);
  assert.equal(reserve(link),false);
  fs.unlinkSync(link);
  fs.linkSync(file,link);
  assert.equal(reserve(file),false);
  fs.unlinkSync(link);
  fs.chmodSync(dir,0o755);
  assert.equal(reserve(file),false);
  fs.chmodSync(dir,0o700);
  fs.chmodSync(file,0o644);
  assert.equal(reserve(file),false);
  assert.deepEqual(read(),grant);
  fs.chmodSync(file,0o600);
  fs.writeFileSync(file,'bad');
  assert.equal(reserve(file),false);
});

test('independent processes cannot double spend or race the per-code guard', async t => {
  for (const size of [1,2]) {
    const {file,read} = fixture(t,{remainingRequests:size,maxRequests:size});
    const child = () => new Promise((resolve,reject) => {
      const script = "process.exit(require(process.argv[1]).reserveHithink(process.argv[2],+process.argv[3],'prices',['600519'])?0:1)";
      const proc = spawn(process.execPath,['-e',script,require.resolve('../src/core/hithink-free-budget'),file,String(now)]);
      proc.once('error',reject); proc.once('exit',resolve);
    });
    assert.deepEqual((await Promise.all([child(),child()])).sort(),[0,1]);
    assert.equal(read().remainingRequests,size-1);
  }
});

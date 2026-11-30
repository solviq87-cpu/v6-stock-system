'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const vm = require('node:vm');
const A = require('../analysis');
const {backup, verify, restore} = require('../scripts/disaster-recovery');
const {encrypt, decrypt} = require('../scripts/secure-backup');
const {createMarketSnapshotRuntime} = require('../src/server/market-snapshot-runtime');

const source = fs.readFileSync(require.resolve('../server'), 'utf8');
const start = source.indexOf("        let chipScore = 0, chipVolTxt = '';");
const end = source.indexOf('        if (chipVolTxt) why.push(chipVolTxt.trim());', start);
assert.ok(start >= 0 && end > start, 'the original production scoring consumer must remain identifiable');
const originalConsumer = source.slice(start, end + '        if (chipVolTxt) why.push(chipVolTxt.trim());'.length);

function score(rows, price = 10, basis = 'unadjusted') {
  // 只隔离耗时供数边界；计算器和评分分支都执行合并后的真实源码，避免替身掩盖状态枚举错配。
  return vm.runInNewContext('(function(){' + originalConsumer + '\nreturn {chipScore,chipVolTxt,prob,why};})()', {
    A, rows, s: {code: '600000', price}, prob: 50, why: [],
    _klineReadMeta: new Map([['600000', {snapshot: {priceBasis: basis}}]])
  });
}
const normal = length => Array.from({length}, (_, i) => ({close: 10, volume: 1000, pct: i % 2 ? -1 : 1}));

test('integrated actual healthy enum reaches the original scorer without a good/healthy mismatch', () => {
  const rows = normal(20);
  assert.equal(A.volTenOf(rows).verdict, 'healthy');
  const result = score(rows);
  assert.equal(result.chipScore, 2);
  assert.equal(result.prob, 52);
  assert.match(result.why.join(' '), /完整20日/);
});

test('integrated actual consumer does not reward short history or missing direction and volume', () => {
  for (const length of [12, 15, 19]) {
    const rows = normal(length);
    assert.equal(A.volTenOf(rows).samples.available, length);
    assert.equal(A.volTenOf(rows).v20, null);
    const result = score(rows);
    assert.equal(result.chipScore, 0);
    assert.match(result.chipVolTxt, /证据不足/);
  }
  for (const patch of [{volume: null}, {volume: 0}, {pct: null}, {volume: '1000'}]) {
    const rows = normal(20); Object.assign(rows[7], patch);
    assert.equal(A.volTenOf(rows).usable, false);
    assert.equal(score(rows).chipScore, 0);
  }
});

test('integrated actual consumer penalizes larger down-day means despite more up sessions', () => {
  const rows = normal(20);
  for (let i = 10; i < 20; i++) rows[i] = {close: 10, pct: i === 19 ? -1 : 1, volume: i === 19 ? 2000 : 1000};
  const volume = A.volTenOf(rows);
  assert.equal(volume.upDnRatio, .5);
  assert.equal(volume.upDownTotalRatio, 4.5);
  const result = score(rows);
  assert.equal(result.chipScore, -4);
  assert.match(result.chipVolTxt, /量能风险.*日均/);
});

test('integrated actual consumer preserves warning score direction and matching explanation', () => {
  const rows = normal(20);
  for (let i = 16; i < 20; i++) rows[i].volume = 50;
  assert.equal(A.volTenOf(rows).verdict, 'warn');
  const result = score(rows);
  assert.equal(result.chipScore, -2);
  assert.match(result.chipVolTxt, /量能待核查/);
});

test('integrated actual current-price pressure defeats a near overhead peak and keeps its estimate label', () => {
  const rows = normal(60);
  for (let i = 50; i < 59; i++) rows[i].close = 11;
  rows[59].close = 9;
  const profile = A.chipPeakOf(rows, {price: 9.8, priceBasis: 'unadjusted', historicalPriceBasis: 'unadjusted'});
  assert.ok(profile.abovePeak > 9.8 && profile.aboveGapPct <= 5);
  assert.equal(profile.approximate, true);
  const result = score(rows, 9.8);
  assert.equal(result.chipScore, -2, 'overhead risk -4 remains separate from observed volume +2');
  assert.match(result.chipVolTxt, /上方近距离.*压力需核查/);
  assert.doesNotMatch(result.chipVolTxt, /抛压轻|资金净流入|主力持仓/);
  assert.equal(score(rows, 9.8, 'qfq').chipScore, 2, 'incomparable profile cannot add a support or pressure score');
  assert.match(score(rows, 9.8, 'qfq').chipVolTxt, /复权口径/);
});

function snapshotFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-integrated-snapshot-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const file = path.join(root, 'stocks_snapshot.json'), now = Date.parse('2026-11-30T02:00:00Z');
  const rows = Array.from({length: 100}, (_, i) => ({code: String(600000 + i), price: 10, quoteAt: now - 3000}));
  const runtime = selected => createMarketSnapshotRuntime({file: selected, now: () => now,
    fetchRows: async () => rows, publish() {}});
  assert.equal(runtime(file).save(rows), true);
  return {root, file, now, rows, runtime};
}

test('integrated backup and encrypted restore preserve an unresolved market marker and its refusal', async t => {
  const h = snapshotFixture(t), marker = h.file + '.write-pending';
  fs.writeFileSync(marker, '', {mode: 0o600});
  const packageDir = path.join(h.root, 'backup');
  backup([h.file, marker], packageDir);
  const manifest = verify(packageDir);
  assert.equal(manifest.files.find(row => row.name === path.basename(marker)).size, 0);
  const plain = path.join(h.root, 'plain');
  restore(packageDir, plain, {apply: true});
  const encrypted = path.join(h.root, 'backup.enc'), decrypted = path.join(h.root, 'decrypted');
  const ephemeralPassword = crypto.randomBytes(32).toString('base64url');
  encrypt(packageDir, encrypted, ephemeralPassword);
  decrypt(encrypted, decrypted, ephemeralPassword);
  for (const destination of [plain, decrypted]) {
    const restoredFile = path.join(destination, path.basename(h.file));
    assert.equal(fs.statSync(restoredFile + '.write-pending').size, 0);
    const runtime = h.runtime(restoredFile);
    assert.throws(() => runtime.observeRecovery(JSON.parse(fs.readFileSync(restoredFile))), /RECOVERY_UNCERTAIN/);
    assert.equal(runtime.status().consumerVersion, null);
    await runtime.refresh();
    assert.equal(fs.existsSync(restoredFile + '.write-pending'), false);
    assert.equal(runtime.status().latestOriginalQuoteAt, h.now - 3000);
  }
});

test('integrated ordinary verified backup remains readable without fabricating a new source timestamp', t => {
  const h = snapshotFixture(t), saved = JSON.parse(fs.readFileSync(h.file));
  const packageDir = path.join(h.root, 'verified-backup'), destination = path.join(h.root, 'verified-restore');
  backup([h.file], packageDir);
  restore(packageDir, destination, {apply: true});
  const runtime = h.runtime(path.join(destination, path.basename(h.file)));
  assert.equal(runtime.observeRecovery(saved), saved.snapshotVersion);
  assert.equal(runtime.status().status, 'historical-snapshot');
  assert.equal(runtime.status().latestOriginalQuoteAt, h.now - 3000);
  assert.equal(runtime.status().lastSaveSuccessAt, null);
});

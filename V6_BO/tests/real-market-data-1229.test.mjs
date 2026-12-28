'use strict';
/**
 * WB-122 批次2 · 合法免费真实行情输入与四个既有 CLI 真实执行的可复现验证。
 * 不新增业务开发、不改策略权重/阈值、不伪造门禁满足。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../..');
const INPUT = path.join(ROOT, 'docs', 'validation', 'fayo-wb122-real-market-input-20261225.json');
const EV = path.join(ROOT, 'docs', 'validation', 'fayo-wb122-real-market-effect-20261225.json');
const RUNNER = path.join(ROOT, 'V6_BO', 'tools', 'research-runner.js');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

const raw = fs.readFileSync(INPUT);
const input = JSON.parse(raw.toString('utf8'));
const ev = JSON.parse(fs.readFileSync(EV, 'utf8'));

function cli(mode, payload) {
  const p = path.join(os.tmpdir(), 'wb122-verify-' + mode + '.json');
  fs.writeFileSync(p, JSON.stringify(payload));
  const r = spawnSync(process.execPath, [RUNNER, mode, p], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  fs.rmSync(p, { force: true });
  assert.equal(r.status, 0, mode + ' CLI 退出码: ' + (r.stderr || '').slice(0, 300));
  return { stdout: r.stdout, hash: sha(Buffer.from(r.stdout, 'utf8')), result: JSON.parse(r.stdout) };
}

test('WB-122 真实输入：24 只合法免费不复权日线、389 共同交易日、哈希与证据一致', () => {
  assert.equal(sha(raw), ev.dataAcquisition.inputSha256);
  assert.equal(ev.dataAcquisition.inputSha256, '0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
  assert.equal(input.source, 'sina-kline-unadjusted');
  assert.equal(input.provider, 'sina-cn-marketdata');
  assert.equal(input.priceAdjustment.mode, 'unadjusted');
  assert.equal(input.stocks.length, 24);
  assert.equal(input.tradeDates.length, 389);
  assert.equal(input.tradeDates[0], '2025-05-09');
  assert.equal(input.tradeDates.at(-1), '2026-12-25');
  assert.equal(new Set(input.tradeDates).size, 389);
  assert.ok(input.tradeDates.every((d, i) => i === 0 || d > input.tradeDates[i - 1]));
  const symbols = input.stocks.map(s => s.symbol);
  assert.equal(new Set(symbols).size, 24);
  for (const s of input.stocks) {
    assert.match(s.symbol, /^\d{6}$/);
    assert.equal(s.bars.length, 389);
    assert.equal(s.priceBasis, 'unadjusted');
    assert.equal(s.provider, 'sina-cn-marketdata');
    const b = s.bars[0];
    assert.equal(b.date, input.tradeDates[0]);
    assert.ok(b.open > 0 && b.high >= b.low && b.close > 0 && b.volume >= 0);
    assert.equal(b.knownAt, b.date + 'T15:00:00+08:00');
  }
});

test('WB-122 四个既有 CLI 真复现：输出哈希与证据逐一相同', () => {
  const N = input.tradeDates.length;
  const payloads = {
    'public-factors': { schemaVersion: 1, stocks: input.stocks, asOf: input.tradeDates.at(-1) + 'T15:00:00+08:00' },
    holdout: { stocks: input.stocks, splitDay: input.splitDay, start: 27, end: N - 1 },
    'walk-forward-v2': { stocks: input.stocks, start: 27, end: N - 1 },
    scan: { stocks: input.stocks, market: {}, now: 1798197079533 }
  };
  for (const [mode, payload] of Object.entries(payloads)) {
    const got = cli(mode, payload);
    assert.equal(got.hash, ev.realCliExecutions.results[mode].sha256, mode + ' 输出哈希必须与证据一致');
    console.log('CLI OK', mode, got.hash.slice(0, 16));
  }
});

test('WB-122 真实效果边界：零成交、描述性、无自动晋级、门禁拒绝如实登记', () => {
  const e = ev.realEffect;
  assert.equal(e.publicFactors.canTrade, false);
  assert.equal(e.publicFactors.productionWeightsChanged, false);
  assert.equal(e.publicFactors.autoPromotion, false);
  assert.equal(e.publicFactors.status, 'unavailable(24/24)');
  assert.equal(e.holdout.inSample.closedTrades, 0);
  assert.equal(e.holdout.outOfSample.closedTrades, 0);
  assert.equal(e.holdout.inSample.returnPct, 0);
  assert.equal(e.holdout.outOfSample.returnPct, 0);
  assert.equal(e.walkForwardV2.status, 'descriptive-only');
  assert.equal(e.walkForwardV2.executionCertified, false);
  assert.equal(e.walkForwardV2.canTrade, false);
  assert.equal(e.walkForwardV2.trades, 0);
  assert.equal(e.scan.total, 24);
  assert.equal(e.scan.eligible, 0);
  assert.equal(e.scan.rejected, 24);
  assert.equal(e.scan.simulated, 0);
  assert.equal(e.scan.canTrade, false);
  assert.equal(ev.realCliExecutions.publicFactorsFullContract.reason, 'SOURCE_METADATA_REQUIRED');
  assert.equal(ev.counts.itemDisposition, ev.itemDisposition.length);
  for (const it of ev.itemDisposition) assert.ok(it.remainingCondition, it.id + ' 必须登记真实剩余条件');
});

test('WB-122 按原编号处置：不虚假签收、边界齐全', () => {
  const by = {};
  for (const it of ev.itemDisposition) by[it.disposition] = (by[it.disposition] || 0) + 1;
  assert.deepEqual(by, ev.counts.byDisposition);
  assert.equal(ev.counts.realCliModes, 4);
  assert.equal(ev.counts.symbols, 24);
  assert.equal(ev.counts.commonTradeDates, 389);
  assert.ok(ev.boundaries.length >= 4);
  for (const m of ev.realCliExecutions.modes) assert.ok(ev.realCliExecutions.results[m].sha256);
});

'use strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = path.join(ROOT, 'docs/validation');
const read = p => JSON.parse(fs.readFileSync(path.join(V, p), 'utf8'));
const d = read('fayo-wb123-gap-closure-20261225.json');
const u = read('fayo-wb122-unified-acceptance-20261225.json');
const inp = read('fayo-wb122-real-market-input-20261225.json');
const b1 = read('fayo-wb122-original-archive-restoration-20261225.json');
const gap = read('fayo-unified-ruling-c39-c26-20261225.json');

test('WB-123 42 项已处置：逐编号处置事实全部核验、剩余真实条件如实保留、零正式签收', () => {
  assert.equal(d.closure42.total, 42);
  assert.equal(d.closure42.dispositionFactVerified, 42);
  assert.equal(d.closure42.formalSignoff, 0);
  assert.equal(d.closure42.dispositionRecordCount, 45);
  const covered = new Set(u.realGap65.items.filter(x => x.wb122Disposition && x.wb122Disposition.length).map(x => x.id));
  assert.equal(covered.size, 42);
  assert.deepEqual(new Set(d.closure42.items.map(x => x.id)), covered);
  for (const x of d.closure42.items) {
    assert.equal(x.checks.dispositionFactVerified, true, x.id);
    assert.equal(x.checks.formalSignoff, false, x.id);
    assert.ok(x.dispositionFacts.length > 0 && x.remainingRealCondition.length > 0, x.id);
    assert.equal(x.checks.groupMatchesRuling, true, x.id);
  }
});

test('WB-123 20 个已成熟后效单元由真实日线逐条复算一致（1/3 日窗口）', () => {
  const bars = new Map(inp.stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
  assert.equal(d.maturedHorizon.maturedUnits, 20);
  assert.equal(d.maturedHorizon.symbolCount, 10);
  assert.equal(d.maturedHorizon.baseDate, '2026-12-22');
  const targets = b1.calendarHorizonResolution.targets;
  let n = 0;
  for (const x of d.maturedHorizon.units) {
    assert.ok(x.horizonDays === 1 || x.horizonDays === 3);
    assert.equal(x.targetDate, targets[String(x.horizonDays)]);
    assert.ok(x.targetDate <= inp.tradeDates.at(-1));
    const b0 = bars.get(x.symbol).get(x.baseDate), b1_ = bars.get(x.symbol).get(x.targetDate);
    assert.equal(b0.close, x.baseClose);
    assert.equal(b1_.close, x.targetClose);
    assert.equal(b0.closed && b1_.closed, x.closed);
    assert.ok(Math.abs((b1_.close / b0.close - 1) * 100 - x.changePct) < 1e-8);
    assert.equal(x.priceBasis, 'unadjusted');
    assert.equal(x.source, 'sina-kline-unadjusted');
    n++;
  }
  assert.equal(n, 20);
  assert.equal(d.crossCheck.formulaReproduced, true);
  assert.equal(d.crossCheck.archivePctFormula, '(targetClose / baseClose - 1) * 100');
});

test('WB-123 5/10/20 日窗口为未来交易日，保留未知、不补零', () => {
  const f = d.maturedHorizon.futureHorizons;
  assert.deepEqual(f.map(x => x.horizonDays), [5, 10, 20]);
  assert.deepEqual(f.map(x => x.targetDate), ['2026-12-29', '2027-01-06', '2027-01-20']);
  for (const x of f) {
    assert.equal(x.status, 'future-trading-day');
    assert.equal(x.evidence, null);
    assert.equal(x.changePct, null);
    assert.equal(x.notZeroFilled, true);
    assert.ok(x.targetDate > inp.tradeDates.at(-1));
  }
  assert.equal(d.crossCheck.calendarUnknownResolved['10'], '2027-01-06');
  assert.equal(d.crossCheck.calendarUnknownResolved['20'], '2027-01-20');
});

test('WB-123 剩余 23 项逐项登记真实条件，仅描述性自主进展、不虚假签收', () => {
  assert.equal(d.remaining23.total, 23);
  assert.equal(d.remaining23.retainedFutureTradingDayOrExternalAuthorization, 23);
  assert.deepEqual(new Set(d.remaining23.items.map(x => x.id)), new Set(u.realGap65.wb122DispositionNotCovered));
  const ids = new Set([...gap.C26, ...gap.C39].map(x => x.id));
  for (const x of d.remaining23.items) {
    assert.equal(ids.has(x.id), true, x.id);
    assert.equal(x.retained, true, x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.ok(x.realCondition && x.autonomousProgress && x.originalBoundary, x.id);
  }
  const fd = d.closure42.items.find(x => x.id === 'FD158');
  assert.equal(fd.autonomousProgress.realMaturedUnits, 20);
  assert.deepEqual(fd.autonomousProgress.maturedHorizons, [1, 3]);
  assert.deepEqual(fd.autonomousProgress.futureHorizons, [5, 10, 20]);
});

test('WB-123 台账分母、183 分布与 Linux 环境门证据不变', () => {
  assert.deepEqual(d.boundaries, u.boundaries);
  assert.equal(d.inheritedHead, '0b0101d3e756af9c49a4e67f50ea1e54328adb11');
  assert.equal(d.linuxEnvironmentGate.conclusion.includes('success 15/15/0'), true);
  assert.equal(fs.existsSync(path.join(ROOT, d.linuxEnvironmentGate.evidence)), true);
  assert.deepEqual(u.classDistribution183, { C: 65, B: 39, A: 46, D: 33 });
});

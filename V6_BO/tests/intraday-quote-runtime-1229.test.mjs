import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const V6 = path.dirname(HERE);
const ROOT = path.dirname(V6);
const rt = require(path.join(V6, 'src/core/intraday-quote-runtime.cjs'));
const ev = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/validation/fayo-wb125-intraday-runtime-20261226.json'), 'utf8'));

test('真实运行时 summary 与落盘实际输出证据一致', () => {
  const s = rt.summary(ROOT);
  for (const k of Object.keys(s)) assert.equal(s[k], ev.summary[k], k);
  assert.equal(s.intradayItems, 8);
  assert.equal(s.replayRows, 50);
  assert.equal(s.primaryMissing, 48);
  assert.equal(s.timedOut, 2);
  assert.equal(s.backupRecovered, 50);
  assert.equal(s.netRecovered, 50);
  assert.equal(s.unrecovered, 0);
  assert.equal(s.notProductionLive, true);
  assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(s.newHttpRoutes, 0);
  assert.equal(s.serverJsModified, false);
});

test('50 行真实重放：主源缺价/超时分类、重试、备用源按 code+minute 精确补采', () => {
  const inputs = rt.loadInputs(ROOT);
  const replay = rt.reconcileRoster(inputs, { rowCount: 50, maxRetries: 2 });
  assert.equal(replay.rowCount, 50);
  assert.equal(replay.results.length, 50);
  assert.equal(replay.primaryMissing, 48);
  assert.equal(replay.timedOut, 2);
  assert.equal(replay.retries, 100);
  assert.equal(replay.backupRecovered, 50);
  assert.equal(replay.unrecovered, 0);
  assert.deepEqual(replay.realTimeoutRecords, [
    { id: 'FN029', error: 'TimeoutError' }, { id: 'FD209-1440', error: 'TimeoutError' },
  ]);
  for (const r of replay.results) {
    assert.equal(r.primaryPrice, null, r.id);
    assert.equal(typeof r.timedOut, 'boolean', r.id);
    assert.ok(r.timeline.length >= 4, r.id);
    assert.equal(r.timeline[r.timeline.length - 1].source, 'tencent-free-minute', r.id);
    assert.equal(r.backupRecovered, true, r.id);
    assert.ok(r.quote.price > 0, r.id);
    assert.equal(r.quote.live, false, r.id);
    assert.equal(r.quote.stale, true, r.id);
    assert.equal(r.quote.dualWidthConsistent, null, r.id);
    assert.equal(r.missingSemantics, 'real-value', r.id);
  }
  const timed = replay.results.filter(x => x.timedOut);
  assert.equal(timed.length, 2);
  for (const x of timed) assert.equal(x.primaryStatus, 'TimeoutError');
});

test('主源不拿日线冒充分钟价；备用源真实独立且缺分钟 bar 时严格 null', () => {
  const inputs = rt.loadInputs(ROOT);
  const p = rt.primarySource(inputs), b = rt.backupSource(inputs);
  assert.equal(p.hasMinuteQuote, false);
  assert.equal(b.hasMinuteQuote, true);
  const row = { id: 'x', code: 'sh600000', symbol: '600000', minute: '0930', tradeDay: '2026-12-25' };
  const pr = p.quote(row);
  assert.equal(pr.price, null);
  assert.equal(pr.status, 'no-intraday-minute-quote');
  assert.ok(pr.dailyClose > 0);
  const br = b.quote(row);
  assert.equal(br.status, 'ok');
  assert.equal(br.price, 10.83);
  assert.match(br.rawResponseSha256, /^[0-9a-f]{64}$/);
  const missing = b.quote({ symbol: '600000', minute: '9999' });
  assert.equal(missing.price, null);
  assert.equal(missing.status, 'no-minute-bar');
});

test('原生涨速从真实分钟序列计算，不用日涨幅替代、不冒充交易所原生字段', () => {
  const inputs = rt.loadInputs(ROOT);
  const s = inputs.minute.symbols[0];
  const v = rt.computeRiseSpeed(s.bars, s.bars.length - 1, 5);
  assert.ok(v);
  const manual = Number(((s.bars[s.bars.length - 1].price / s.bars[s.bars.length - 6].price - 1) * 100).toFixed(6));
  assert.equal(v.riseSpeedPct, manual);
  assert.equal(v.windowMinutes, 5);
  assert.equal(v.notDailyPctChange, true);
  assert.equal(v.isExchangeNativeRiseSpeed, false);
  assert.equal(rt.computeRiseSpeed(s.bars, 2, 5), null);
  const report = rt.intraday8Report(ROOT);
  assert.equal(report.speed.riseSpeedPct, manual);
  assert.equal(ev.realRiseSpeed.riseSpeedPct, manual);
});

test('R17 评分校验器：无真实带分事件不下结论，有事件才逐因子求和', () => {
  const none = rt.verifyFactorScore(null);
  assert.equal(none.status, 'not-evaluable');
  assert.equal(none.totalScore, null);
  const ev2 = rt.verifyFactorScore({ strategyId: 'S1', totalScore: 7, factors: [{ score: 3 }, { score: 4 }] });
  assert.equal(ev2.status, 'evaluated');
  assert.equal(ev2.factorSum, 7);
  assert.equal(ev2.factorSumMatchesTotal, true);
  const bad = rt.verifyFactorScore({ totalScore: 9, factors: [{ score: 3 }, { score: 4 }] });
  assert.equal(bad.factorSumMatchesTotal, false);
});

test('缺页同页补回与去重：真实盘后重复采样 50 根按值去重', () => {
  const inputs = rt.loadInputs(ROOT);
  const rows = [];
  for (const s of inputs.minute.symbols) for (const b of s.postCloseRepeatedBars) {
    rows.push({ symbol: s.symbol, tradeDay: s.tradeDay, minute: b.time, bar: b });
  }
  assert.equal(rows.length, 50);
  const d = rt.dedupeSameValueBars(inputs, rows);
  assert.equal(d.removed, 40);
  assert.equal(d.rows.length, 10);
  const byKey = rt.dedupeRows([{ symbol: 'a', tradeDay: 'd', minute: 'm' }, { symbol: 'a', tradeDay: 'd', minute: 'm' }]);
  assert.equal(byKey.removed, 1);
  const md14 = rt.intraday8Report(ROOT).items.find(x => x.id === 'MD14');
  assert.equal(md14.output.realPostCloseSameValueDuplicateRemoved, 40);
  assert.equal(md14.output.realPostCloseSameValueKept, 10);
  assert.equal(md14.output.samePageRecovered, 50);
  assert.ok(md14.output.publishedAtFromRealArchive > 0);
});

test('盘中 8 项逐项实际输出：集合竞价/原生涨速/评分/主备条件如实保留', () => {
  const r = rt.intraday8Report(ROOT);
  assert.equal(r.items.length, 8);
  assert.deepEqual(r.items.map(x => x.id), ['FD182', 'FD191', 'FD200', 'FD209', 'FD229', 'R17', 'MD14', 'MD15']);
  for (const x of r.items) {
    assert.ok(x.output && typeof x.output === 'object', x.id);
    assert.ok(x.verdict, x.id);
    assert.ok(typeof x.retained === 'string' && x.retained.length > 10, x.id);
  }
  const fd200 = r.items.find(x => x.id === 'FD200');
  assert.equal(fd200.output.quote, null);
  assert.match(fd200.output.reason, /09:15-09:25/);
  const fd229 = r.items.find(x => x.id === 'FD229');
  assert.equal(fd229.output.exchangeNativeRiseSpeedAvailable, false);
  assert.equal(fd229.output.dailyPctNotUsed, true);
  const r17 = r.items.find(x => x.id === 'R17');
  assert.equal(r17.output.status, 'not-evaluable');
  const md15 = r.items.find(x => x.id === 'MD15');
  assert.equal(md15.output.primaryFailed, 50);
  assert.equal(md15.output.netRecovered, 50);
  assert.equal(md15.output.circuitNotDispatchedNotCounted, true);
  assert.equal(md15.output.backupIndependentSource, true);
  assert.equal(ev.intraday8.length, 8);
  for (const x of ev.intraday8) assert.ok(x.output, x.id);
});

test('真实输入档案与冻结接口未变', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/validation/fayo-wb125-real-minute-input-20261225.json'), 'utf8'));
  assert.equal(m.totalSessionBars, 484);
  for (const s of m.symbols) {
    assert.equal(s.sessionBars, 242);
    assert.equal(s.crossCheck.openMatches, true);
    assert.equal(s.crossCheck.closeMatches, true);
    assert.ok(s.postCloseRepeatedBars.length > 0);
  }
  const { diagnosticImplementationManifest, SEEDS } = require(path.join(V6, 'src/core/evolution-diagnostic-version'));
  const { buildSignalRuleSourceManifest } = require(path.join(V6, 'src/core/signal-rule-manifest'));
  const d = diagnosticImplementationManifest(V6);
  versions.verifyCurrent(d);
  {
    const d = versions.historical().diagnostic;
    assert.equal(d.files.length, 456);
    assert.equal(d.fingerprint, '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
  }
  assert.equal(d.files.some(x => x.path === 'server.js'), false);
  const s = buildSignalRuleSourceManifest(V6);
  assert.equal(s.status, 'complete');
  assert.equal(s.files.length, 25);
  assert.equal(s.fingerprint, versions.CANDIDATE.signalFingerprint);
  {
    const s = versions.historical().signal;
    assert.equal(s.fingerprint, 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e');
  }
  assert.equal(SEEDS.length, 26);
});

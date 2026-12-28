'use strict';
// WB-124 批次 2 附证：280 项逐号清单对账、真实历史交易时段分钟行情补证。
// 只读核实；不冒充生产实时验收、不伪造签收、不放宽门禁。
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
const r = read('fayo-wb124-280-item-reconciliation-20261225.json');
const m = read('fayo-wb124-intraday-minute-evidence-20261225.json');
const c = read('fayo-wb124-per-number-acceptance-closure-20261225.json');
const u = read('fayo-wb122-unified-acceptance-20261225.json');
const inp = read('fayo-wb122-real-market-input-20261225.json');

test('WB-124 280 项逐号清单互斥不重计，八类分母与任务书一致', () => {
  assert.equal(r.sourceDocument.items, 280);
  assert.equal(r.ledger.rows, 1229);
  assert.equal(r.ledger.signedNotRedone, 949);
  assert.equal(r.ledger.remaining280, 280);
  assert.deepEqual(r.sectionCounts, {
    '候选复核47：47项': 47, 'A继承46：46项': 46, 'B补证39：39项': 39,
    'C缺口已处置42：42项': 42, 'C剩余23：23项': 23, 'D依赖条件33：33项': 33,
    '盘中待验8：8项': 8, '外部阻断42：42项': 42,
  });
  const all = Object.values(r.sectionIds).flat();
  assert.equal(all.length, 280);
  assert.equal(new Set(all).size, 280);
  assert.equal(Object.values(r.statusTagCounts).reduce((a, b) => a + b, 0), 280);
  assert.equal(r.remoteHeadsVerified.qilinHead, 'f38286a3188f3f55edbf716707335fa6b8df301d');
  assert.equal(r.remoteHeadsVerified.phoenixHead, '9846b205729ff05d543923cb872fce27922c828d');
  assert.equal(r.remoteHeadsVerified.qilinPr1150Commits, 181);
});

test('WB-124 技术验收通过清单 174 项 + 真正剩余 106 项 = 280，四项正式签收确认已提交', () => {
  const pass = new Set(r.technicalAcceptancePassList.ids);
  const rem = new Set(r.trueRemaining.ids);
  assert.equal(pass.size, 174);
  assert.equal(rem.size, 106);
  assert.deepEqual(new Set([...pass, ...rem]), new Set(Object.values(r.sectionIds).flat()));
  for (const x of rem) assert.equal(pass.has(x), false, x);
  assert.deepEqual(r.technicalAcceptancePassList.byGroup, c.technicalAcceptancePassList.byGroup);
  assert.deepEqual(new Set(c.technicalAcceptancePassList.ids), pass);
  assert.deepEqual(r.trueRemaining.byCategory, { 'C剩余23': 23, 'D依赖条件33': 33, '盘中待验8': 8, '外部阻断42': 42 });
  assert.equal(r.trueRemaining.items.length, 106);
  assert.equal(r.formalSignoffConfirmation.total, 4);
  assert.deepEqual(r.formalSignoffConfirmation.ids, ['C16', 'RT013', 'RT015', 'REPORT12']);
  assert.equal(r.formalSignoffConfirmation.formalSignoff, false);
  assert.equal(r.autonomousImplementation.total, 16);
  assert.equal(r.autonomousImplementation.allInTechnicalPassList, true);
  assert.equal(r.submittedForReview.total, 7);
  assert.equal(r.phoenixBackendRequirementGroups.length, 8);
  assert.match(r.technicalAcceptancePassList.statement, /不等于 280 项全部通过/);
});

test('WB-124 真实历史交易时段分钟行情补证：484 根、收盘/开盘一致、成交量差 29/45 股', () => {
  const d = m.realMinuteData;
  assert.equal(d.day, '2026-12-25');
  assert.equal(d.symbolCount, 2);
  assert.equal(d.totalSessionMinuteBars, 484);
  assert.deepEqual(d.volumeDiffShares, [29, 45]);
  assert.equal(d.closePricesAllMatch, true);
  assert.equal(d.openPricesAllMatch, true);
  assert.equal(d.minuteHighLowNotDailyExtremes, true);
  const bars = new Map(inp.stocks.map(s => [s.symbol, s.bars.at(-1)]));
  for (const s of d.symbols) {
    assert.equal(s.sessionMinuteBars, 242, s.symbol);
    assert.equal(s.tencentDate, '20261225', s.symbol);
    assert.equal(s.sessionStart, '0930', s.symbol);
    assert.equal(s.sessionEnd, '1500', s.symbol);
    assert.equal(s.closeMatchesSinaDaily, true, s.symbol);
    assert.equal(s.openMatchesSinaDaily, true, s.symbol);
    assert.equal(s.minuteClose, bars.get(s.symbol).close, s.symbol);
    assert.equal(s.minuteOpen, bars.get(s.symbol).open, s.symbol);
    assert.equal(s.qtVolumeShares, s.qtVolumeLots * 100, s.symbol);
    assert.equal(s.volumeDiffShares, s.qtVolumeShares - s.sinaVolumeShares, s.symbol);
    assert.equal(s.responseSha256.length, 64);
    // 分时逐分钟收盘价不冒充日线最高/最低
    assert.notEqual(s.minuteLow, s.sinaDaily.low, s.symbol);
  }
});

test('WB-124 盘中 8 项编号、真实条件与不冒充实时验收声明逐项保留', () => {
  const x = m.intraday8;
  assert.equal(x.total, 8);
  assert.deepEqual(new Set(x.ids), new Set(r.sectionIds['盘中待验8：8项']));
  assert.equal(x.items.length, 8);
  assert.equal(x.autonomousPartClosed.includes('不据旧值冒实时'), true);
  assert.match(x.notClaimed, /不是生产实时验收/);
  assert.ok(x.realConditionsRetained.some(t => t.includes('09:15–09:25 集合竞价')));
  assert.ok(x.realConditionsRetained.some(t => t.includes('原生涨速')));
  assert.equal(m.formallyAcceptedNew, 0);
  assert.ok(m.boundaries.some(t => t.includes('不得凭盘后回放')));
  const pass = new Set(r.technicalAcceptancePassList.ids);
  assert.equal(x.ids.every(id => !pass.has(id)), true);
  assert.equal(new Set(x.ids).size, 8);
});

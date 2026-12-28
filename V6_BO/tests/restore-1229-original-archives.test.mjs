'use strict';
/**
 * WB-122 · 原 1229 项遗留任务：可恢复原始档案的真实恢复与逐编号口径核对。
 *
 * 只读取仓库内既有的真实冻结原档与合法免费真实日线归档，复用既有日历/期限模块，
 * 不新增业务开发、不改正式策略权重或阈值、不伪造盘中或外部授权证据。
 * 运行本测试会重算并写出脱敏证据 docs/validation/fayo-wb122-original-archive-restoration-20261225.json。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '../..');
const requireCjs = createRequire(path.join(ROOT, 'V6_BO', 'src', 'core', 'anchor.cjs'));
const { readResearchCalendar } = requireCjs('./research-calendar-source');
const horizonsMod = requireCjs('./pick-review-horizons');

const read = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const EVIDENCE = 'docs/validation/fayo-wb122-original-archive-restoration-20261225.json';

const journal = read('docs/validation/fayo-1149-pick-journal.json');
const frozenStage = read('docs/validation/fayo-1149-frozen-stage-route.json');
const closeAudit = read('docs/validation/fayo-1149-close-audit.json');
const reviewEntry = read('docs/validation/fayo-1149-review-entry.json');
const reviewCore = read('docs/validation/fayo-1149-review-core.json');
const priceWindows = read('docs/validation/fayo-1149-review-price-windows.json');
const browserReview = read('docs/validation/fayo-1149-browser-review.json');
const candidateCards = read('docs/validation/fayo-1149-candidate-cards.json');

const DAY = journal.day;                       // 2026-12-22 · 真实冻结日
const cal26 = readResearchCalendar({ asOf: Date.parse('2026-12-25T09:00:00+08:00') });
const cal27 = readResearchCalendar({
  asOf: Date.parse('2027-01-04T09:00:00+08:00'),
  calendarFile: path.join(ROOT, 'V6_BO', 'config', 'research-calendar-2027.json')
});
const tradeDates = [...new Set([...cal26.tradeDates, ...cal27.tradeDates])].sort();
const after = tradeDates.filter(d => d > DAY);
const targets = Object.fromEntries(horizonsMod.horizons.map(h => [h, after[h - 1] ?? null]));

const registered = Object.fromEntries(journal.windows.map(w => [w.days, w]));
const freezeHashes = [
  ...reviewCore.centralUnavailable,
  frozenStage.freezeHash,
  ...Object.keys(journal.producers)
];
const codes = new Set([
  ...frozenStage.views.flatMap(v => v.rows.map(r => r.code)),
  ...browserReview.stocks.map(s => s.code),
  candidateCards.code,
  ...closeAudit.linked.matches.first.map(s => s.slice(0, 6)),
  ...priceWindows.samples.map(s => s.symbol)
]);

// 真实日线归档：10 只合法免费 FREE_DATA_v0 标的 × 90 根，5 个期限
const priceRows = [];
for (const s of priceWindows.samples) {
  for (const [days, w] of Object.entries(s.samplesByDays)) {
    priceRows.push({
      symbol: s.symbol, days: Number(days), rows: w.rows, flat: w.flat,
      lastChangePct: w.last?.at(-1) ?? null, digest: w.digest,
      bars: s.bars, from: s.from, to: s.to, historyHash: s.historyHash
    });
  }
}

function buildEvidence() {
  return {
    schemaVersion: 1,
    title: 'WB-122 · 原 1229 项可恢复原始档案真实恢复与逐编号口径核对',
    date: '2026-12-25',
    scope: '继承 WB-121 与 PR #1150 全部有效成果；949 项已签收不重做；不新增任务、不重复开发、不扩大验收标准',
    method: {
      realExecution: true,
      calendarModule: 'V6_BO/src/core/research-calendar-source.js :: readResearchCalendar（bundled 2026 + operator-only 2027 calendarFile）',
      horizonModule: 'V6_BO/src/core/pick-review-horizons.js :: horizons = [1,3,5,10,20]',
      archivesRestored: [
        'docs/validation/fayo-1149-pick-journal.json',
        'docs/validation/fayo-1149-frozen-stage-route.json',
        'docs/validation/fayo-1149-close-audit.json',
        'docs/validation/fayo-1149-review-entry.json',
        'docs/validation/fayo-1149-review-core.json',
        'docs/validation/fayo-1149-review-price-windows.json',
        'docs/validation/fayo-1149-browser-review.json',
        'docs/validation/fayo-1149-candidate-cards.json'
      ],
      noBusinessCodeChange: true,
      noFormalSignoff: true,
      descriptiveOnly: true
    },
    restoredArchives: {
      frozenDay: DAY,
      closeScanDay: closeAudit.closeScan.day,
      closeScanSnapshotId: closeAudit.closeScan.snapshotId,
      closeScanCounts: closeAudit.closeScan.counts,
      closeScanCoverage: closeAudit.coverage,
      centralFreezes: journal.centralFreezes,
      centralStatus: journal.centralStatus,
      freezeHashes: [...new Set(freezeHashes)],
      codesRestored: [...codes].sort(),
      realPriceExamples: {
        frozenStagePrice: frozenStage.selection.price,
        frozenStageQuoteAt: frozenStage.selection.quoteAt,
        frozenStageReceivedAt: frozenStage.selection.receivedAt,
        browserReviewCloses: browserReview.stocks.map(s => ({ code: s.code, close: s.close, day: s.day }))
      },
      pagePresentation: {
        widths: closeAudit.widths,
        reviewEntry: reviewEntry.views.map(v => ({
          route: v.route, width: v.width, conflict: v.conflict, horizons: v.horizons,
          detailFits: v.detailFits, originalZeroPreserved: v.originalZeroPreserved,
          freezeMatched: v.freezeMatched, mature: v.mature, selected: v.selected
        })),
        journalViews: journal.views,
        reviewCoreCards: reviewCore.views[0].cards,
        cards: closeAudit.cards.length,
        read: closeAudit.totals.read,
        exactFields: closeAudit.totals.exactFields,
        outstandingFields: closeAudit.totals.outstandingFields
      }
    },
    calendarHorizonResolution: {
      cal2026: { status: cal26.status, sessions: cal26.tradeDates.length, from: cal26.tradeDates[0], to: cal26.tradeDates.at(-1) },
      cal2027: { status: cal27.status, sessions: cal27.tradeDates.length, from: cal27.tradeDates[0], to: cal27.tradeDates.at(-1) },
      metadataFlags: cal27.metadata,
      targets,
      crossCheck: Object.fromEntries(horizonsMod.horizons.map(h => [h, {
        computed: targets[h],
        registered: registered[h]?.target ?? null,
        registeredStatus: registered[h]?.registeredStatus ?? null,
        consistent: registered[h]?.target ? targets[h] === registered[h].target : null
      }])),
      resolvedFromCalendarUnknown: [10, 20],
      statement: 'T+1/3/5 与真实冻结档案已登记目标日逐项一致，证明既有日历口径正确；T+10/T+20 由 2027 沪深研究日历真实计算取得目标日，解除 calendar-unknown。该日历为研究口径（sourceAuthenticated/verifiedExternal/tradeEligible/runtimeEligible=false），不构成交易认证或后效实盘证据。'
    },
    priceWindowCrossCheck: {
      provider: priceWindows.provider,
      inputHash: priceWindows.inputHash,
      symbols: priceWindows.samples.map(s => s.symbol),
      symbolsCount: priceWindows.samples.length,
      periodGroups: priceRows.length,
      horizons: horizonsMod.horizons,
      zeroChangeRows: priceRows.filter(r => r.lastChangePct === 0).length,
      flatRowsTotal: priceRows.reduce((a, r) => a + r.flat, 0),
      rowsTotal: priceRows.reduce((a, r) => a + r.rows, 0),
      digestCount: new Set(priceRows.map(r => r.digest)).size,
      statement: '合法免费 FREE_DATA_v0 真实日线归档逐标的、逐期限的 rows/flat/收益/摘要哈希已恢复并核对：缺值与真零分开保留，不补零、不反造样本；仅描述性口径核对，不宣称策略收益或独立样本认证。'
    },
    itemDisposition: [
      { id: 'FD155', group: 'C26', field: 'code', disposition: 'restored-real-value', fact: '真实 6 位证券代码已从冻结档案恢复', remaining: 'C23/C37 事前真实入选行与目标日后效原档仍按原验收条件待验' },
      { id: 'FD156', group: 'C26', field: 'freezeHash', disposition: 'restored-real-value', fact: '5 个 centralFreezes 与冻结路由/生产者的 64 位哈希已恢复并去重核对', remaining: '冻结版本后效回执仍按原验收条件待验' },
      { id: 'FD157', group: 'C26', field: 'price', disposition: 'restored-real-value', fact: '冻结档 price=11.61 与 quoteAt/receivedAt 时点、浏览器档收盘价已恢复，均为正数真值', remaining: '目标日原档价格与真零区分仍按原验收条件待验' },
      { id: 'FD158', group: 'C26', field: 'windows[]', disposition: 'real-integration-completed', fact: 'T+1/3/5 与档案一致；T+10/T+20 由既有日历模块真实计算解除 calendar-unknown', remaining: '目标日实际行情后效（ohlc/changePct）仍待观察期' },
      { id: 'REVIEW09', group: 'C26', disposition: 'evidence-restored', fact: '复盘目录 C23/C37 27 版本、双宽 135 窗口已恢复', remaining: '原业务结果仍待同日冻结后效原档' },
      { id: 'REVIEW10', group: 'C26', disposition: 'evidence-restored', fact: '持续性复盘的 5 期限登记与到期时点已恢复', remaining: '后效与原档按原条件待验' },
      { id: 'REVIEW11', group: 'C26', disposition: 'evidence-restored', fact: '独立策略 27 版本与 5 期限读窗已恢复', remaining: '策略后效按原条件待验' },
      { id: 'REVIEW13', group: 'C26', disposition: 'evidence-restored', fact: '历史复盘的 2026-12-22 冻结日与双宽读屏已恢复', remaining: '正式记录按原条件待验' },
      { id: 'STR02', group: 'C26', disposition: 'evidence-restored', fact: '10 标的 × 5 期限真实收益分位摘要已恢复（含真零与缺值）', remaining: '完整分母与未成熟样本按原验收条件待验' },
      { id: 'FN083', group: 'C26', disposition: 'retained-external-condition', fact: '原有同日冻结目录/手动选择/重叠相关读回证据仍存在', remaining: '缺真实同刻成员与行情档案，属外部授权条件' },
      { id: 'RT082', group: 'C26', disposition: 'retained-external-condition', fact: '锁定、参数、断线、目录异常恢复既有证据仍存在', remaining: '缺同一行业与概念连续 20 个有效匹配期的真实冻结成员' },
      { id: '09.a', group: 'C39', disposition: 'data-condition-relieved-partially', fact: '合法免费真实日线归档（10 标的 × 90 根）与 400 根 × 6 标的历史输入已取得', remaining: '原 500 只研究取得时点/分母/失败组仍按原条件待验' },
      { id: '41.c', group: 'C39', disposition: 'data-condition-relieved-partially', fact: '真实未选中/排除样本的日线口径已可核', remaining: '同日冻结的四类样本归因原档仍待验' },
      { id: 'STR09', group: 'C39', disposition: 'retained-external-condition', fact: '真实当时名册的合法免费来源已核实', remaining: '包含后来退市/停牌证券的当时真实名册属外部条件' }
    ],
    counts: { restoredArchives: 8 },
    boundaries: [
      '不把恢复原档或口径核对冒充正式签收；原验收标准不变',
      '2027 日历仅研究口径，不认证交易日、不用于实盘或部署',
      '零新增费用、不合并 dev、不部署、不实发通知、不实盘交易',
      '不新增任务或重复卡片、不覆盖历史证据、不放宽验收标准'
    ]
  };
}

test('WB-122 真实恢复：日历口径与冻结档案 T+1/3/5 逐项一致，T+10/T+20 解除 calendar-unknown', () => {
  assert.equal(cal26.status, 'available');
  assert.equal(cal27.status, 'available');
  assert.equal(cal26.tradeDates.length, 242);
  assert.equal(cal27.tradeDates.length, 243);
  for (const h of [1, 3, 5]) {
    assert.equal(registered[h].registeredStatus, 'registered');
    assert.equal(targets[h], registered[h].target, 'T+' + h + ' 既有日历重算必须与原冻结档案一致');
  }
  for (const h of [10, 20]) {
    assert.equal(registered[h].registeredStatus, 'calendar-unknown');
    assert.equal(registered[h].target, null);
    assert.equal(registered[h].dueAt, null);
    assert.ok(/^2027-\d{2}-\d{2}$/.test(targets[h]));
    assert.ok(cal27.tradeDates.includes(targets[h]));
  }
  assert.ok(targets[1] < targets[3] && targets[3] < targets[5] && targets[5] < targets[10] && targets[10] < targets[20]);
  assert.equal(horizonsMod.horizons.join(','), '1,3,5,10,20');
});

test('WB-122 真实恢复：code / freezeHash / price / windows 四字段原值、时点与缺值真零可核', () => {
  assert.ok(codes.size >= 10);
  for (const c of codes) assert.match(c, /^\d{6}$/);
  const hashes = [...new Set(freezeHashes)];
  assert.ok(hashes.length >= 5);
  for (const h of hashes) assert.match(h, /^[a-f0-9]{64}$/);
  assert.equal(frozenStage.freezeHash, '06fd41bd6d640c5ede8fa02ee4fcc884496b7f579ba34ed24d0587046fa6f1e4');
  assert.equal(frozenStage.selection.price, 11.61);
  assert.ok(frozenStage.selection.quoteAt < frozenStage.selection.receivedAt);
  assert.equal(journal.centralFreezes, 5);
  assert.equal(journal.windows.length, 5);
  assert.equal(journal.windows[0].signals, 27);
  assert.deepEqual(journal.views, [{ width: 1440, versions: 27, windows: 135 }, { width: 390, versions: 27, windows: 135 }]);
  assert.deepEqual(closeAudit.widths, [1440, 390]);
  assert.deepEqual(reviewCore.views[0].cards, ['C23', 'C37']);
  for (const v of reviewEntry.views) {
    assert.deepEqual(v.horizons, [1, 3, 5, 10, 20]);
    assert.equal(v.originalZeroPreserved, true);
    assert.equal(v.freezeMatched, true);
  }
  assert.equal(reviewEntry.synthetic, true);
  assert.equal(reviewEntry.externalNotifications, 0);
  assert.equal(reviewEntry.viewerDenied, true);
});

test('WB-122 合法免费真实日线归档：10 标的 × 5 期限口径与真零缺值分开保留', () => {
  assert.equal(priceWindows.samples.length, 10);
  assert.equal(priceRows.length, 50);
  assert.ok(priceWindows.provider.includes('FREE_DATA_v0'));
  for (const r of priceRows) {
    assert.match(r.digest, /^[a-f0-9]{64}$/);
    assert.match(r.historyHash, /^[a-f0-9]{64}$/);
    assert.equal(r.bars, 90);
    assert.ok(r.rows > 0 && r.rows <= 90);
    assert.ok(r.flat >= 0);
    assert.equal(typeof r.lastChangePct, 'number');
  }
  assert.equal(new Set(priceRows.map(r => r.digest)).size, 50);
  assert.ok(priceRows.some(r => r.lastChangePct === 0));
});

test('WB-122 写出逐编号脱敏证据并自检一致', () => {
  const ev = buildEvidence();
  const by = {};
  for (const it of ev.itemDisposition) by[it.disposition] = (by[it.disposition] || 0) + 1;
  ev.counts.itemDisposition = ev.itemDisposition.length;
  ev.counts.byDisposition = by;
  fs.writeFileSync(path.join(ROOT, EVIDENCE), JSON.stringify(ev, null, 2) + '\n', 'utf8');
  const back = JSON.parse(fs.readFileSync(path.join(ROOT, EVIDENCE), 'utf8'));
  assert.equal(back.calendarHorizonResolution.targets['10'], targets[10]);
  assert.equal(back.calendarHorizonResolution.targets['20'], targets[20]);
  assert.equal(back.itemDisposition.length, ev.counts.itemDisposition);
  assert.equal(back.method.noFormalSignoff, true);
  assert.equal(back.method.realExecution, true);
});

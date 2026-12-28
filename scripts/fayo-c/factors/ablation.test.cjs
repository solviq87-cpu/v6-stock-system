'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const sha = x => require('node:crypto').createHash('sha256').update(x).digest('hex');
const E = require('../../../V6_BO/src/core/wb129-research-evidence.cjs');
const {load, study, freeze, simulate, paired} = require('./ablation.cjs');
const ctx = load();
const {frame, daily, ids, file, costs} = ctx;
const {report, detail} = study(ctx);
const h1 = E.fitTrainingOnly(daily, ids, 1, frame.split, file.sha256);

test('48.c/e · 原档、日级名单、独审 H1 两臂及离线逐日明细可回放', () => {
  const folder = path.resolve(__dirname, '../../../docs/validation/fayo-c/factors');
  const bytes = gunzipSync(fs.readFileSync(path.join(folder, 'paired.json.gz')));
  assert.equal(bytes.toString(), JSON.stringify(detail));
  const saved = JSON.parse(fs.readFileSync(path.join(folder, 'ablation.json')));
  assert.deepEqual(saved, {...report, detailSha256:sha(bytes)});
  // Reference identities in independent c1a8e6f3, recheck/strategy/raa52/alignment.json.
  assert.equal(sha(JSON.stringify(detail[1].map(r => r.arms.full))),
    '48c366412a0c13ea811c0471d01335e6a2e31372cb07a7102238d307dec148d6');
  assert.equal(sha(JSON.stringify(detail[1].map(r => r.arms.qlib_sumd20))),
    '465ded39fecf57db38aa4e42342eb2a78dd68e832cf3ae63dddcc8a9dc57309d');
});

test('48.c/e · 逐因子五期限原始分母闭合，跨阶段、未成熟与零变化分列', () => {
  for (const h of [1, 3, 5, 10, 20]) {
    const rows = detail[h], summary = report.horizons[h];
    assert.equal(rows.length, 109);
    assert.deepEqual(summary.excluded, ['amihud_illiq20_rmb']);
    assert.deepEqual(Object.values(summary.fitDays), Array(4).fill(260-h));
    for (const v of Object.values(summary.removal)) {
      assert.equal(v.verdict, 'unknown');
      assert.equal(v.validation.blocked['cross-phase'], h+1);
      assert.equal(v.holdout.blocked.immature, h+1);
      for (const phase of [v.validation, v.holdout]) {
        assert.equal(phase.n, phase.raw.n + Object.values(phase.blocked).reduce((s, n) => s+n, 0));
        assert.ok(phase.raw.n >= phase.pathScreen.n && phase.pathScreen.n >= phase.featureAndPathScreen.n);
      }
      assert.equal(v.validation.featureAndPathScreen.deltaBp[0], null);
    }
    let lastEnd = '';
    for (const row of rows.filter(r => r.disjoint && !r.blocked)) {
      assert.ok(lastEnd < row.day);
      lastEnd = row.end;
    }
  }
  const same = report.horizons[20].removal.qlib_sumd20.holdout.featureAndPathScreen;
  assert.ok(same.n > 0);
  assert.equal(same.deltaBp[0], 0);
  assert.equal(report.autoPromotion || report.productionWeightsChanged || report.canTrade, false);
});

test('STR08 · 未见后效仍保留所有消融名单，缺因子、重复证券与迟到记录不得换股', () => {
  const rows = structuredClone(frame.panels[frame.split].rows);
  for (const r of rows) delete r.labels;
  assert.deepEqual(freeze(rows, h1, frame.syms), detail[1][0].arms);
  rows[0].values.qlib_sumd20 = null;
  assert.equal(freeze(rows, h1, frame.syms), null);
  rows[1].symbol = rows[0].symbol;
  assert.throws(() => freeze(rows, h1, frame.syms));
  const first = detail[1][0];
  const bad = {...frame, bySym:new Map(frame.bySym)};
  const code = first.arms.full[0].symbol;
  bad.bySym.set(code, new Map(frame.bySym.get(code)));
  bad.bySym.get(code).delete(first.end);
  assert.deepEqual(simulate(bad, frame.split, 1, first.arms.full, costs), {blocked:'missing-bar'});
});

test('48.c/e · 落到涨停买点或跌停卖点按原价位拦截，成交量及一手金额不得放宽', () => {
  const sample = new Map([['2026-11-02',{close:10}],
    ['2026-11-03',{open:10,close:10,volume:20000}], ['2026-11-04',{open:10,volume:20000}]]);
  const f = {dates:[...sample.keys()], bySym:new Map([['600000',sample]])};
  const run = () => simulate(f, 0, 1, [{symbol:'600000',w:1}], costs);
  assert.equal(run().netCents[1], -21000);
  sample.get(f.dates[2]).open = 9;
  assert.equal(run().blocked, 'exit-limit');
  sample.get(f.dates[1]).open = 11;
  assert.equal(run().blocked, 'entry-limit');
  sample.get(f.dates[1]).open = 10;
  sample.get(f.dates[2]).open = 10;
  sample.get(f.dates[1]).volume = 9999;
  assert.equal(run().blocked, 'insufficient-volume');
});

test('48.c/e · 全部可计模拟按分独立核算双边费用，未估值日不进入净差', () => {
  let scenarios = 0;
  for (const [h, rows] of Object.entries(detail)) for (const r of rows) {
    if (r.blocked) continue;
    const i = frame.dates.indexOf(r.day);
    assert.equal(frame.dates[i + 1 + Number(h)], r.end);
    for (const v of Object.values(r.results)) {
      if (v.blocked) { assert.equal(v.netCents, undefined); continue; }
      for (const m of [1, 2, 4]) {
        let pnl = 0;
        for (const leg of v.legs) {
          const bars = frame.bySym.get(leg.symbol);
          assert.equal(bars.get(frame.dates[i+1]).open, leg.buy);
          assert.equal(bars.get(r.end).open, leg.sell);
          const buy = Math.round(100*leg.buy)*leg.shares;
          const sell = Math.round(100*leg.sell)*leg.shares;
          const fee = value => Math.round(value*8*m/10000);
          pnl += sell - buy - fee(buy) - fee(sell) - Math.round(sell*5*m/10000);
        }
        assert.equal(v.netCents[m], pnl);
        scenarios++;
      }
    }
  }
  assert.ok(scenarios > 0);
  assert.equal(paired([{blocked:'missing-bar'}], 'qlib_sumd20').raw.fullBp, null);
  console.log('按分核对名单及费用情景', scenarios);
});

test('48.c/e · 权益提示只在冻结后隔离，完整模型任一入选证券不足一手须保留整组缺口', () => {
  const event = detail[1].find(r => r.day === '2026-07-30');
  assert.ok(event.arms.full.some(x => x.symbol === '002594'));
  assert.equal(event.results.full.action, true);
  const excluded = detail[1].find(r => r.results?.full.blocked === 'below-lot');
  assert.ok(excluded.arms.full.some(x => x.symbol === '600519'));
  assert.equal(excluded.results.full.netCents, undefined);
  assert.equal(paired([excluded], 'qlib_cord20').raw.n, 0);
});

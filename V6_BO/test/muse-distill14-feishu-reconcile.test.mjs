import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFeishuCard } from '../public/nova/muse-distill14-feishu-cards.mjs';
import { reconcileFeishuCards1218, REAL_EVIDENCE_1218 }
  from '../public/nova/muse-distill14-feishu-reconcile.mjs';

test('飞书五类卡12-18真实值逐卡对账: 真值在卡/缺段未判定/不发送', () => {
  const r = reconcileFeishuCards1218();
  assert.equal(r.summary.total, 5);
  assert.equal(r.summary.allChecksPass, true,
    JSON.stringify(Object.fromEntries(Object.entries(r.cards)
      .map(([k, c]) => [k, c.checks]))));
  // 仅每日复盘必填齐备可构建；其余四卡后端真值未供如实未判定
  assert.equal(r.summary.built, 1);
  assert.equal(r.summary.undetermined, 4);
  assert.equal(r.summary.rejected, 0);
  assert.equal(r.cards.daily_review.state, 'built');
  assert.deepEqual(r.cards.daily_review.undecidedSections, ['catalyst']);
  assert.deepEqual(r.cards.daily_review.segmentCompleteness,
    { decided: 6, total: 7 }); // built≠整卡完整
  assert.deepEqual(r.cards.position_risk.missing.sort(),
    ['affectedCount', 'riskLevel', 'summary']);
  assert.match(r.cards.position_risk.markdown, /受影响持仓 未判定/);
  assert.match(r.cards.stock_selection.markdown, /选股结果数 未判定/);
  assert.match(r.cards.market_risk.markdown, /风险等级 未判定/);
  for (const c of Object.values(r.cards)) {
    assert.equal(c.delivery.state, 'not_sent');
    assert.equal(c.countsAsReal, false);
    assert.equal(c.dataFreshness, 'historical-close');
    assert.match(c.markdown, /历史收盘，非盘中实时/);
    assert.ok(!/已送达|建议买入|建议卖出/.test(c.markdown));
  }
  assert.equal(r.delivery.state, 'not_sent');
});

test('飞书卡历史数据标注与未判定段机读: 同日不误标/缺段列名', () => {
  const sameDay = buildFeishuCard({ cardType: 'daily_review',
    generatedAt: '2026-12-18T18:00:00+08:00',
    data: { reviewDate: '2026-12-18', marketSummary: 'x', dataStatus: 'partial' },
    evidence: [{ label: '上证', source: 'sina', asOf: '2026-12-18T15:00:00+08:00' }] });
  assert.equal(sameDay.dataFreshness, 'same-day');
  assert.ok(!sameDay.markdown.includes('历史收盘'));
  assert.deepEqual(sameDay.undecidedSections,
    ['conclusion', 'trend', 'levels', 'risk', 'catalyst', 'checklist']);
  assert.deepEqual(sameDay.segmentCompleteness, { decided: 1, total: 7 });
});

test('12-18证据束: 逐条带来源时点/日级不臆造盘中时点', () => {
  assert.ok(REAL_EVIDENCE_1218.length >= 10);
  for (const e of REAL_EVIDENCE_1218) {
    assert.ok(e.source && e.asOf, e.label);
    assert.ok(e.asOf.startsWith('2026-12-18'), e.label);
  }
  const mf = REAL_EVIDENCE_1218.find((e) => e.label.includes('主力净额'));
  assert.equal(mf.value, 25520048);
  assert.equal(mf.asOf, '2026-12-18'); // 日级无盘中时点
});

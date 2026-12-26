import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFeishuCard, FEISHU_CARD_TYPES, DASHBOARD_FIELD_ORDER }
  from '../public/nova/muse-distill14-feishu-cards.mjs';

const base = {
  cardType: 'stock_selection', title: '选股通知', generatedAt: '2026-12-19T18:00:00+08:00',
  data: { resultStatus: 'ready', resultCount: 3, dataTime: '2026-12-18T15:00:00+08:00' },
  dashboard: { conclusion: '筛得3只候选，供进一步研究', trend: '指数收涨',
    risk: '缺主力盘中数据', checklist: ['核对覆盖率'] },
  evidence: [{ label: '候选数', value: 3, source: 'tencent-batch', asOf: '2026-12-18T15:00:00+08:00' }],
  keyNumbers: [{ label: '候选数', value: 3 }, { label: '综合评分', value: null }],
};

test('distill14飞书卡: 五类齐备/字段序固定/只构建不发送', () => {
  assert.deepEqual(Object.keys(FEISHU_CARD_TYPES).sort(),
    ['daily_review', 'market_risk', 'position_risk', 'stock_selection', 'strategy']);
  const r = buildFeishuCard(base);
  assert.equal(r.state, 'built');
  assert.deepEqual(r.fieldOrder, [...DASHBOARD_FIELD_ORDER]);
  assert.equal(r.delivery.state, 'not_sent');
  assert.equal(r.countsAsReal, false);
  assert.match(r.markdown, /真实证据 1\/1/);
  assert.match(r.markdown, /综合评分 未判定/); // 缺数不填零
  assert.match(r.markdown, /关键价位：未判定/); // 无真实价位不给买卖点
  assert.equal(r.card.msg_type, 'interactive');
});

test('distill14飞书卡: 模型编分/敏感字段/拒绝信封/绝对词整卡拒绝不回显', () => {
  for (const bad of [
    { ...base, dashboard: { ...base.dashboard, score: 88 } },
    { ...base, data: { ...base.data, buyPoint: 10.5 } },
    { ...base, webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/xxxx' },
    { ...base, ok: false },
    { ...base, dashboard: { ...base.dashboard, conclusion: '必涨' } },
  ]) {
    const r = buildFeishuCard(bad);
    assert.equal(r.state, 'rejected');
    assert.ok(!JSON.stringify(r).includes('open.feishu.cn'));
  }
});

test('distill14飞书卡: 无有效证据结论未判定/未来证据不计/必填缺失列名', () => {
  const noEv = buildFeishuCard({ ...base, evidence: [] });
  assert.equal(noEv.state, 'undetermined');
  assert.equal(noEv.sections.conclusion, '未判定');
  const future = buildFeishuCard({ ...base, evidence: [
    { label: 'x', source: 's', asOf: '2026-12-20T09:00:00+08:00' }] });
  assert.equal(future.evidenceAudit.valid, 0);
  const missing = buildFeishuCard({ cardType: 'position_risk',
    data: { riskLevel: 'high' }, evidence: base.evidence });
  assert.deepEqual(missing.missing.sort(),
    ['affectedCount', 'dataTime', 'summary']);
  // 合法零不算缺失
  const zero = buildFeishuCard({ ...base,
    data: { ...base.data, resultCount: 0 } });
  assert.deepEqual(zero.missing, []);
});

import assert from 'node:assert/strict';
import { learningDailyRows, strategyEvalRows, refreshStatusRows, readFoldState, writeFoldState } from '../public/nova/phoenix-business-readouts.mjs';

// 学习日报：真实字段呈现，缺失不编
let rows = learningDailyRows({
  learnStatus: { status: { counts: { matured: 10, pending: 3, total: 20 }, operation: { finishedAt: 1798200000000 } } },
  learnFused: { report: { audit: { included: 8, invalid: 2, voided: 1, posthoc: 1, retired: 0, pending: 3 }, fusedN: 8, ready: false } },
  learnall: { lastDay: '20261225', updatedAt: 1798200000000, rulesUp3: { single: [{ txt: '放量突破', n: 200, rate: 0.6, lift: 1.3 }] } },
  agent: { agent: { shadowStatus: 'paused-shadow-decay' } },
  learnHistory: [{ date: '20261225', time: '21:00', kind: '阈值', item: '示例' }],
  today: '20261225',
});
assert.ok(rows.some(r => r[1].includes('已成熟 10')));
assert.ok(rows.some(r => r[1].includes('纳入 8')));
assert.ok(rows.some(r => r[1].includes('放量突破')));
assert.ok(rows.some(r => r[0].includes('当日新增') && r[1].includes('待后台补齐')));
assert.ok(rows.some(r => r[1].includes('非独立样本外')));
rows = learningDailyRows({});
assert.ok(rows.every(r => typeof r[1] === 'string' && r[1].length));

// 策略评价：权重真实、影子/审批不编
rows = strategyEvalRows({
  evaluation: { groups: [{ label: '趋势', observed: 50, expectedSamples: 60, up: 30, down: 15, flat: 5, meanCompleteDayGrossPct: 1.234 }] },
  dashboard: { regime: { label: '震荡' }, items: [{ rulesByStrategy: [{ name: '趋势', weight: 0.4 }] }] },
});
assert.ok(rows.some(r => r[1].includes('样本 50/60') && r[1].includes('1.23%')));
assert.ok(rows.some(r => r[0].includes('正式权重') && r[1].includes('趋势 0.4')));
assert.ok(rows.some(r => r[0].includes('影子候选权重') && r[1].includes('待后台补齐')));
assert.ok(rows.some(r => r[0].includes('因子评价') && r[1].includes('待后台补齐')));

// 刷新：休市明确、不自造倒计时
rows = refreshStatusRows({ marketClock: { trading: false, nextOpenAt: 1798300000000 }, stocksAt: 1798200000000, sectorsAt: null, loop: { lastTick: 1798200000000, running: false } });
assert.ok(rows[0][1].includes('休市') && rows[0][1].includes('不循环假刷新'));
assert.ok(rows.some(r => r[0].includes('下一次') && r[1].includes('不自造')));
rows = refreshStatusRows({ marketClock: { trading: true }, loop: { lastTick: 1798200000000, running: true, lastError: 'x' } });
assert.ok(rows[0][1].includes('盘中'));
assert.ok(rows.some(r => r[1].includes('采集中')));

// 折叠记忆
const store = new Map();
const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
writeFoldState(storage, 'card-C09', false);
writeFoldState(storage, 'card-C23', true);
assert.deepEqual(readFoldState(storage), { 'card-C09': false, 'card-C23': true });
assert.deepEqual(readFoldState(null), {});
console.log('phoenix-business-readouts ok');

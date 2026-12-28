'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { root, review } = require('./review.cjs');
const { distillationLoop } = require('../../../V6_BO/src/core/total-taskbook-closure-runtime.cjs');
const E = require('../../../V6_BO/src/core/wb129-research-evidence.cjs');
const pack = require('../../../V6_BO/strategies/extended-factor-pack.json');
const menu = () => distillationLoop(root, {}).factorGroups;

test('八组内按原位逐一辨别含义，不能只报八个相同计数', () => {
  const keywords = [
    '斜率 ATR MA50 涨跌平 炸板 中位数 市值 尾部',
    '超额 上涨 均线 成交额 集中度 轮动 滞后 残差',
    '20日剔除 60日剔除 短中 加速度 收敛 前高 连阳 RPS',
    '实报日量 同刻 换手率 相关 收盘位置 回踩 隔夜 主动方向',
    '5日负 20日负 区间 恢复速度 突破失败 高成交额 不对称 ADX',
    'ATR 实现波动 下行 回撤 Amihud 跳空 停牌 滑点',
    '业绩 现金利润 估值 回购 控制权 龙虎榜 质押 修订',
    '集中度 预算 同质 尾部 扣费 ICIR 消融 冷却',
  ];
  const groups = menu();
  assert.deepEqual(groups.map(g => g.group[0]), [...'ABCDEFGH']);
  groups.forEach(({mode, candidateCount, entries}, i) => {
    assert.equal(mode, 'research-catalog-reuse');
    assert.equal(candidateCount, 8);
    assert.deepEqual(entries.map(e => e.position), [1,2,3,4,5,6,7,8]);
    keywords[i].split(' ').forEach((token, j) => assert.ok(entries[j].name.includes(token), token));
  });
  assert.equal(new Set(groups.flatMap(g => g.entries.map(e => e.name))).size, 64);
});

test('64 个入口均可定位至原模块导出及对应测试，组件不能冒充完整公式或已评估', () => {
  const r = review();
  assert.deepEqual(r.counts, {entries:64, formula:13, component:51, distinctSourceMethods:34, formallyAcceptedNew:0});
  for (const entry of r.records) {
    const testPath = r.sources[entry.source].test;
    assert.ok(entry.scope && r.files[testPath] && r.files[entry.source.split('#')[0]]);
    assert.equal(entry.evaluated, false);
    assert.equal(entry.formallyPromoted, false);
  }
  for (const [g, pos] of [['B',7], ['D',5], ['D',8], ['F',7], ['G',4], ['H',5]]) {
    assert.equal(r.records.find(r => r.group === g && r.position === pos).coverage, 'component');
  }
});

test('相关因子按含义关联，不受原包排序、无关插入或缺项影响', () => {
  const original = pack.factors;
  const before = menu();
  try {
    pack.factors = [{id: 'unrelated'}, ...original.slice().reverse()];
    assert.deepEqual(menu(), before);
    pack.factors = [{id: 'sector_heat'}, {id: 'low_volatility'}, {id:'cashflow_quality'}];
    assert.deepEqual(menu().map(g => g.existingPackFactors),
      [[], ['sector_heat'], [], [], [], ['low_volatility'], ['cashflow_quality'], []]);
    pack.factors = [];
    assert.ok(menu().every(g => !g.existingPackFactors.length && g.entries.every(e => !e.relatedPackFactors.length)));
  } finally {
    pack.factors = original;
  }
  assert.deepEqual(menu(), before);
});

test('WB129 仍复用同一目录，不扩验收分母，不改正式因子', () => {
  const snapshot = JSON.stringify(pack);
  const r = E.researchMenuReuse(root, {}, E.loadEvidenceArchives(root));
  assert.deepEqual(r.factorGroups, menu());
  assert.equal(r.groupCount, 8);
  assert.equal(r.candidateCatalogCount, 64);
  assert.equal(r.existingPackFactorCount, pack.factors.length);
  assert.equal(r.formallyAcceptedNew, 0);
  assert.equal(r.newAcceptanceDenominator, false);
  assert.equal(JSON.stringify(pack), snapshot);
});

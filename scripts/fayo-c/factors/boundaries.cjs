'use strict';
// Invoked in the isolated copy by verify.sh. Mutations are test controls only.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../../V6_BO/src/core/wb129-research-evidence.cjs');
const A = E.loadEvidenceArchives(require('node:path').resolve(__dirname, '../../..'));
const registry = E.factorFormulaRegistry(A);
const frame = E.buildFrozenPanels(A, registry);
const ids = registry.definitions.map(d => d.id);
const daily = E.dailyCrossSectionRankIC(frame, ids);
const fit = (split, h, data = daily) => E.fitTrainingOnly(data, ids, h, split, A.files.wb122.sha256);
const clean = (split, h, data = daily) => {
  const fitted = fit(split, h, data);
  return E.redundancyAblation({...frame, split}, data, fitted, fitted.retainedFactorIds, h);
};

test('STR08 · 输入不足一个收益窗口时，训练天数不得从序列尾部倒数', () => {
  for (const h of frame.horizons) for (const n of [1, h]) {
    const f = fit(n, h);
    assert.equal(f.retainedFactorIds.length, 0, '期限 ' + h + '，训练期 ' + n + ' 日');
    assert.equal(f.purgedFromIndex, 0);
    assert.equal(f.purgedTrainingDays, n);
  }
  for (const n of [-1, 0, 1.5, frame.dates.length + 1]) assert.throws(() => fit(n, 5));
});

test('48.c/e · T+5 仅 10 个已成熟日不够 15 日净化下限，恰有 15 日可用', () => {
  for (const n of [35, 40]) {
    const result = clean(n, 5);
    assert.equal(result.redundancy.requiredPairDays, 15);
    assert.equal(Object.keys(result.reliability).length, 4);
    for (const [id, r] of Object.entries(result.reliability)) {
      assert.equal(fit(n, 5).fitDayCounts[id], n - 25);
      assert.equal(r.reliable, n === 40, id + ' 成熟日数 ' + (n - 25));
    }
  }
});

test('STR08 · 修改跨界标签的可用性不得改变净化资格、方向和权重', () => {
  const changed = structuredClone(daily);
  for (const id of ids) {
    for (const d of changed.byFactor[id][5].days.slice(30)) Object.assign(d, {status:'missing-mature-label', ic:null});
  }
  assert.deepEqual(fit(35, 5, changed), fit(35, 5));
  assert.deepEqual(clean(35, 5, changed).reliability, clean(35, 5).reliability);
});

test('STR08 · 时间错位、延后收到、缺钟和非有限值的标签均不能进入拟合或滚动折', () => {
  const invalid = [{targetDate:frame.dates[frame.split]}, {labelKnownAt:null}, {ic:NaN},
    {labelKnownAt:frame.dates[30] + 'T15:10:01.001+08:00'},
    {labelKnownAt:frame.dates[frame.split] + 'T15:00:00+08:00'}];
  const id = ids[0];
  const reference = structuredClone(daily);
  reference.byFactor[id][5].days[25].status = 'missing-mature-label';
  const rolling = data => {
    const fitted = fit(frame.split, 5, data);
    return E.rollingFolds(frame, data, fitted, fitted.retainedFactorIds, 5);
  };
  const expected = fit(frame.split, 5, reference);
  const folds = rolling(reference);
  for (const fault of invalid) {
    const altered = structuredClone(daily);
    Object.assign(altered.byFactor[id][5].days[25], fault);
    const actual = fit(frame.split, 5, altered);
    assert.equal(actual.fitDayCounts[id], expected.fitDayCounts[id]);
    assert.equal(actual.fingerprint, expected.fingerprint);
    assert.deepEqual(rolling(altered), folds);
  }
});

test('48.c/e · 折间不得复用在更晚前缀拟合的净化判据', () => {
  const late = fit(frame.split, 5);
  assert.throws(() => E.redundancyAblation({...frame, split:35}, daily, late, late.retainedFactorIds, 5));
  assert.throws(() => E.redundancyAblation(frame, daily, late, late.retainedFactorIds, 1));
});

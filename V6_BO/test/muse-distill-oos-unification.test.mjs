import test from 'node:test';
import assert from 'node:assert/strict';
import { walkForwardSplits, WALK_FORWARD_SCHEME }
  from '../public/nova/muse-distill14-strategy-calc.mjs';
import { rollingOosSplits, ROLLING_OOS_SPLITS_LEGACY }
  from '../public/nova/muse-distill-core.mjs';

// 重叠裁决2:14 walkForwardSplits 为样本外唯一口径(可选 valid 段),
// core rollingOosSplits 标 legacy 禁正式入口(不删有效代码)。
const dates = Array.from({ length: 40 },
  (_, i) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`);

test('无valid段:形状统一valid=[],purgeDates与旧口径一致', () => {
  const r = walkForwardSplits(dates,
    { trainSize: 8, testSize: 4, purge: 2, embargo: 1 });
  assert.equal(r.status, 'ok');
  assert.equal(r.canonical, true);
  assert.equal(r.countsAsReal, false);
  assert.equal(WALK_FORWARD_SCHEME.replacementFor,
    'muse-distill-core.rollingOosSplits');
  const s = r.splits[0];
  assert.deepEqual(s.valid, []);
  assert.equal(s.train.length, 8);
  assert.equal(s.purgeDates.length, 3); // purge2+embargo1
  assert.equal(s.test.length, 4);
  assert.ok(s.train.at(-1) < s.purgeDates[0]);
  assert.ok(s.purgeDates.at(-1) < s.test[0]);
  // 段间无重叠、无未来泄漏
  const all = [...s.train, ...s.purgeDates, ...s.test];
  assert.equal(new Set(all).size, all.length);
});

test('可选valid段:train->gap->valid->gap->test双侧隔离', () => {
  const r = walkForwardSplits(dates,
    { trainSize: 8, validSize: 4, testSize: 4, purge: 2, embargo: 1, step: 20 });
  assert.equal(r.status, 'ok');
  const s = r.splits[0];
  assert.equal(s.valid.length, 4);
  assert.equal(s.purgeDates.length, 6); // 两段 gap 各 purge2+embargo1
  assert.ok(s.train.at(-1) < s.purgeDates[0]);
  assert.ok(s.purgeDates[2] < s.valid[0]);
  assert.ok(s.valid.at(-1) < s.purgeDates[3]);
  assert.ok(s.purgeDates.at(-1) < s.test[0]);
  const all = [...s.train, ...s.valid, ...s.test, ...s.purgeDates];
  assert.equal(new Set(all).size, all.length);
  // 与 legacy core 三段端点迁移等价(embargo=0 时段界一致,形状端点->数组)
  const legacy = rollingOosSplits(dates,
    { train: 8, valid: 4, test: 4, purge: 2, step: 20 });
  const migrated = walkForwardSplits(dates,
    { trainSize: 8, validSize: 4, testSize: 4, purge: 2, step: 20 });
  assert.equal(migrated.splits.length, legacy.length);
  assert.equal(migrated.splits[0].train[0], legacy[0].train[0]);
  assert.equal(migrated.splits[0].train.at(-1), legacy[0].train[1]);
  assert.equal(migrated.splits[0].valid[0], legacy[0].valid[0]);
  assert.equal(migrated.splits[0].valid.at(-1), legacy[0].valid[1]);
  assert.equal(migrated.splits[0].test[0], legacy[0].test[0]);
  assert.equal(migrated.splits[0].test.at(-1), legacy[0].test[1]);
});

test('非法入参invalid不产切分,样本不足undetermined', () => {
  assert.equal(walkForwardSplits(dates, null).status, 'invalid');
  assert.equal(walkForwardSplits(dates,
    { trainSize: 8, testSize: 4, validSize: -1 }).status, 'invalid');
  assert.equal(walkForwardSplits(dates,
    { trainSize: 8, testSize: 4, validSize: 2.5 }).status, 'invalid');
  assert.equal(walkForwardSplits([...dates, dates[0]],
    { trainSize: 8, testSize: 4 }).status, 'invalid'); // 重复日期
  assert.equal(walkForwardSplits([1, 2, 3, 4, 5, 6],
    { trainSize: 2, testSize: 2 }).status, 'invalid'); // 非字符串日期
  assert.equal(walkForwardSplits(dates.slice(0, 10),
    { trainSize: 8, validSize: 4, testSize: 4, purge: 2 }).status,
    'undetermined');
  const env = [...dates]; env.ok = false;
  assert.equal(walkForwardSplits(env,
    { trainSize: 8, testSize: 4 }).status, 'invalid'); // 拒绝信封
});

test('core.rollingOosSplits标legacy禁正式入口,假切分/死循环关闭', () => {
  assert.equal(ROLLING_OOS_SPLITS_LEGACY.legacy, true);
  assert.equal(ROLLING_OOS_SPLITS_LEGACY.formalEntryAllowed, false);
  assert.match(ROLLING_OOS_SPLITS_LEGACY.replacement, /walkForwardSplits/);
  const s = rollingOosSplits(dates,
    { train: 8, valid: 4, test: 4, purge: 2, step: 20 });
  assert.ok(s.length >= 1); // 有效逻辑保留
  assert.equal(s.legacy, true);
  assert.equal(s.formalEntryAllowed, false);
  assert.equal(s.countsAsReal, false);
  // 原反例:step=0 死循环、重复日期重叠假切分、负尺寸
  assert.equal(rollingOosSplits(dates,
    { train: 8, valid: 4, test: 4, purge: 2, step: 0 }).length, 0);
  assert.equal(rollingOosSplits(['a', 'a', 'b', 'c', 'd'],
    { train: 2, valid: 1, test: 1, purge: 0, step: 1 }).length, 0);
  assert.equal(rollingOosSplits(dates,
    { train: -5, valid: 4, test: 4, purge: 2, step: 1 }).length, 0);
  assert.equal(rollingOosSplits(dates, null).length, 0);
});

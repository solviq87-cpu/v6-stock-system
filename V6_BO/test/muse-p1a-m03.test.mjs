// P1-A 子线1 模块03 34条映射审计回归（2026-12-19）：API sol 产出。
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  M03_IDS,
  auditM03,
} from '../public/nova/muse-p1a-m03.mjs';
import { POOLS22 } from '../public/nova/muse-wiring-batch1.mjs';

test('M03_IDS 恰有34项、唯一且包含 POOL01-22 全集', () => {
  assert.equal(M03_IDS.length, 34);
  assert.equal(new Set(M03_IDS).size, 34);
  assert.equal(Object.isFrozen(M03_IDS), true);

  const expectedPools = Array.from(
    { length: 22 },
    (_, index) => `POOL${String(index + 1).padStart(2, '0')}`,
  );

  for (const id of expectedPools) {
    assert.ok(M03_IDS.includes(id), `缺少 ${id}`);
  }
});

test('auditM03 汇总为29条 wired-view 与5条 gap', () => {
  const result = auditM03();

  assert.equal(result.total, 34);
  assert.deepEqual(result.summary, {
    wiredView: 29,
    gap: 5,
    unverifiedRealPayload: 34,
  });

  const gapIds = result.items
    .filter((item) => item.verdict === 'gap')
    .map((item) => item.id)
    .sort();

  assert.deepEqual(gapIds, ['C03', 'EV08', 'EV09', 'EV10', 'EV12'].sort());
});

test('每条审计项 title 非空，POOL title 包含对应池名', () => {
  const result = auditM03();

  for (const item of result.items) {
    assert.equal(typeof item.title, 'string', `${item.id} title 应为字符串`);
    assert.ok(item.title.length > 0, `${item.id} title 不应为空`);

    const match = /^POOL(\d{2})$/.exec(item.id);
    if (match) {
      const poolName = POOLS22[Number(match[1]) - 1];
      assert.ok(
        item.title.includes(poolName),
        `${item.id} title 应包含池名 ${poolName}`,
      );
    }
  }
});

test('poolBoardRows 非 ready/empty 样本会写入 POOL02 gaps 且不改变结构判定', () => {
  const rows = POOLS22.map((pool, index) => ({
    id: `POOL${String(index + 1).padStart(2, '0')}`,
    pool,
    state: index === 1 ? 'missing' : 'ready',
    rows: [],
    count: 0,
  }));

  // 审查修正：node assert.doesNotThrow 不返回回调值
  let result;
  assert.doesNotThrow(() => { result = auditM03({ poolBoardRows: rows }); });
  const pool02 = result.items.find((item) => item.id === 'POOL02');

  assert.equal(pool02.verdict, 'wired-view');
  assert.ok(pool02.evidence.includes('当前样本 state=missing'));
  assert.ok(pool02.gaps.some((gap) => gap.includes('当前样本 state=missing')));
});

test('EV09 记录命名冲突，EV10 与 EV12 记录无来源字段', () => {
  const result = auditM03();
  const byId = new Map(result.items.map((item) => [item.id, item]));

  assert.ok(
    byId.get('EV09').gaps.some((gap) => gap.includes('命名冲突')),
  );
  assert.ok(
    byId.get('EV10').gaps.some((gap) => gap.includes('无来源')),
  );
  assert.ok(
    byId.get('EV12').gaps.some((gap) => gap.includes('无来源')),
  );
});

test('异常 poolBoardRows 输入不抛错并保持34条结果', () => {
  let result;
  assert.doesNotThrow(() => { result = auditM03({ poolBoardRows: 'x' }); });

  assert.equal(result.total, 34);
  assert.equal(result.items.length, 34);
  assert.equal(result.summary.unverifiedRealPayload, 34);
});

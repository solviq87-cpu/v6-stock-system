// batch71 线7 m03 缺口独立修复回归：离线构造样本，非真实回包。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  C03_SEVEN_POOLS, auditC03, auditC03Pool, classifyEV08,
  auditEV09, auditEV10, auditEV12, auditM03Gaps,
} from '../public/nova/muse-batch71-line07-m03-gaps.mjs';

const DAY = '2026-12-18';
const pool = (name, extra = {}) => ({
  pool: name, tradeDate: DAY, state: 'ready', denominator: 5000,
  page: 1, pageSize: 50, totalPages: 1, hasMore: false,
  rows: [{ code: '000001' }], ...extra,
});

test('C03 七池齐全+分母/分页/去重齐全=complete，缺一池=gap', () => {
  const ok = auditC03(C03_SEVEN_POOLS.map((n) => pool(n)), { expectDay: DAY });
  assert.equal(ok.verdict, 'complete');
  assert.deepEqual(ok.missingPools, []);
  const miss = auditC03(C03_SEVEN_POOLS.slice(0, 6).map((n) => pool(n)), { expectDay: DAY });
  assert.equal(miss.verdict, 'gap');
  assert.deepEqual(miss.missingPools, ['全部命中']);
});

test('C03 反例：count 不冒充分母、重复代码冲突、分页自相矛盾', () => {
  const noDenom = auditC03Pool(pool('量化发现', { denominator: undefined, count: 1 }), { expectDay: DAY });
  assert.equal(noDenom.denominator, null);
  assert.ok(noDenom.gaps.some((g) => g.includes('分母缺失')));
  const dup = auditC03Pool(pool('量化发现', { rows: [{ code: '000001' }, { code: '000001' }] }));
  assert.equal(dup.verdict, 'conflict');
  assert.equal(dup.dedup.uniqueCount, 1);
  const page = auditC03Pool(pool('全部命中', { page: 2, totalPages: 2, hasMore: true }));
  assert.ok(page.conflicts.some((c) => c.includes('末页')));
  const small = auditC03Pool(pool('量化发现', { denominator: 0 }));
  assert.ok(small.conflicts.some((c) => c.includes('分母0<')));
});

test('EV08 只认显式 ran/judged，空池状态不推断', () => {
  assert.equal(classifyEV08({ ran: false, rowCount: 0 }).poolState, 'not-run');
  assert.equal(classifyEV08({ ran: true, judged: false, rowCount: 0 }).poolState, 'unjudged');
  assert.equal(classifyEV08({ ran: true, judged: true, rowCount: 0 }).poolState, 'zero-hit');
  assert.equal(classifyEV08({ ran: true, judged: true, rowCount: 3 }).poolState, 'has-rows');
  for (const state of ['empty', 'missing', 'forbidden', 'locked', 'stale', 'simulated', 'error'])
    assert.equal(classifyEV08({ state, rows: [] }).poolState, 'unknown', state);
  assert.equal(classifyEV08({ ran: false, judged: true }).poolState, 'conflict');
});

test('EV09 命名冲突隔离：学习档案不映射 POOL13 形态前沿', () => {
  const r = auditEV09({
    pool13: { pool: '形态前沿' }, pool14: { pool: '全市场扫描' },
    learning: { modelVersion: 'vX', learningProfileDay: DAY },
  });
  assert.equal(r.verdict, 'partial'); // 命名冲突未裁决不判 complete
  assert.equal(r.canonical.POOL13, '形态前沿');
  assert.ok(r.namingConflict.includes('不得映射到池13'));
  const bare = auditEV09({ pool13: { pool: '形态前沿', rows: [{ modelVersion: 'vY' }] } });
  assert.equal(bare.modelVersion, null); // 不从池13行借字段
  assert.equal(bare.verdict, 'partial');
});

test('EV10 518/55 须 kept+invalidated=input，隔离重叠冲突，缺数不减法补', () => {
  const ok = auditEV10({ inputCount: 518, keptCount: 55, invalidatedCount: 463,
    keptCodes: Array.from({ length: 55 }, (_, i) => `K${i}`),
    invalidatedCodes: Array.from({ length: 463 }, (_, i) => `I${i}`) });
  assert.equal(ok.verdict, 'complete');
  const bad = auditEV10({ inputCount: 518, keptCount: 55, invalidatedCount: 400 });
  assert.equal(bad.verdict, 'conflict');
  const missing = auditEV10({ inputCount: 518, keptCount: 55 });
  assert.equal(missing.invalidatedCount, null);
  assert.equal(missing.verdict, 'partial');
  const overlap = auditEV10({ inputCount: 2, keptCount: 1, invalidatedCount: 1,
    keptCodes: ['000001'], invalidatedCodes: ['000001'] });
  assert.equal(overlap.verdict, 'conflict');
});

test('EV12 三池分开核：晋级须封单证实，池成员不推断晋级', () => {
  const row = { code: '000001', sealedAmount: 1e8, promoted: true, sealVerified: true };
  const ok = auditEV12({ '05': { rows: [row] }, '06': { rows: [] }, '07': { rows: [] } });
  assert.equal(ok.verdict, 'complete');
  const fake = auditEV12({ '05': { rows: [{ code: '000002', promoted: true }] },
    '06': { rows: [] }, '07': { rows: [] } });
  assert.equal(fake.verdict, 'conflict');
  const bare = auditEV12({ '05': { rows: [{ code: '000003' }] } });
  assert.equal(bare.pools[0].unverified, 1);
  assert.equal(bare.pools[0].promotedCount, 0);
  assert.equal(bare.verdict, 'partial'); // 06/07 缺失不计0
  assert.equal(bare.pools[1].rowCount, null);
});

test('auditM03Gaps 空输入不抛错、不冒充完成，真实回包全未验', () => {
  const r = auditM03Gaps();
  assert.equal(r.total, 5);
  assert.equal(r.summary.complete, 0);
  assert.equal(r.unverifiedRealPayload, 5);
  assert.doesNotThrow(() => auditM03Gaps({ c03Pools: 'x', ev08: 1, ev12: null }));
});

// 02下一波：326 全量实跑汇总永久回归。
// 编号真源 = 中央台账 docs/validation/
// fayo-326-central-ledger-20261219.md §3 逐编号表（16 组），
// 解析后以 expectedTotal=326 调用 dispatchLiveSummary 全量实跑，
// 逐类计数对账。空手动载荷 {} + view 角色：只证全量派发与
// fail-closed 汇总，不证真实回包/业务完成，不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

function ledger326() {
  const md = readFileSync(new URL(
    '../../docs/validation/fayo-326-central-ledger-20261219.md',
    import.meta.url), 'utf8');
  const sec3 = md.split('## 3.')[1].split(/\n## 4\./)[0];
  const groups = [];
  let cur = null;
  for (const line of sec3.split('\n')) {
    const h = line.match(/^### (.+?)（(\d+)：/);
    if (h) {
      cur = { name: h[1], declared: Number(h[2]), ids: [] };
      groups.push(cur);
      continue;
    }
    const r = line.match(/^\| ([^|]+?) \| (已接可达|隔离层|未接) \|/);
    if (r && cur) cur.ids.push(r[1].trim());
  }
  return groups;
}

test('326全量:中央台账16组326唯一,expectedTotal=326实跑逐类对账', () => {
  const groups = ledger326();
  assert.equal(groups.length, 16);
  for (const g of groups)
    assert.equal(g.ids.length, g.declared, g.name);
  const ids = groups.flatMap((g) => g.ids);
  assert.equal(ids.length, 326);
  assert.equal(new Set(ids).size, 326);

  const m = createLiveEntryMount({
    getSessionRole: () => 'view', getCtx: () => ({}) });
  const s = m.dispatchLiveSummary(ids,
    { manualText: '{}', expectedTotal: 326 });

  // 条数与期望总数相符：不触发「期望总数不符」强制未判定
  assert.equal(s.total, 326);
  assert.doesNotMatch(s.reason, /期望总数 .* 不符/);
  assert.deepEqual(s.missingIds, []);
  assert.deepEqual(s.duplicateIds, []);
  // 逐类计数对账：四类和 = 326
  assert.equal(s.counts.ok + s.counts.partial
    + s.counts.undecided + s.counts.rejected, 326);
  // 空载荷 fail-closed：汇总 ok 恒 0、不全绿、不签收
  assert.equal(s.counts.ok, 0);
  assert.equal(s.allGreen, false);
  assert.equal(s.ok, false);
  assert.equal(s.signoffDelta, 0);
  assert.equal(s.acceptance, 'not-formally-accepted');
  assert.equal(s.results.length, 326);
  assert.equal(s.results.filter((r) => r.ok === true).length, 0);
  // countingVerdict 逐类和 = 326（逐类登记口径）
  const tally = {};
  for (const r of s.results)
    tally[r.countingVerdict] = (tally[r.countingVerdict] ?? 0) + 1;
  assert.equal(Object.values(tally).reduce((a, b) => a + b, 0), 326);
  // 逐组切片条数与台账组条数一致（组内 live.ok 恒 0）
  let off = 0;
  for (const g of groups) {
    const sub = s.results.slice(off, off + g.ids.length);
    off += g.ids.length;
    assert.equal(sub.length, g.declared, g.name);
    assert.equal(sub.filter((r) => r.ok === true).length, 0, g.name);
  }
  assert.equal(off, 326);
});

// 02下一波：summarizeHubShapes 正式链汇总消费回归。
// 此前汇总层生产零消费；现 326 批量（dispatchLiveSummary）与
// 40卡（card40Summary）汇总只走 summarizeHubShapes 逐行复核，
// 不手写计数、不自报全绿。合成/空载荷不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { cardGapCentral } from '../public/nova/muse-integration-hub.mjs';

const mount = () => createLiveEntryMount({
  getSessionRole: () => 'view', getCtx: () => ({}) });

test('326批量汇总:空/非法清单未判定不真空全绿', () => {
  const m = mount();
  for (const ids of [[], 'FD160', null, undefined, 326]) {
    const s = m.dispatchLiveSummary(ids, { manualText: '{}' });
    assert.equal(s.verdict, 'undecided', String(ids));
    assert.equal(s.allGreen, false);
    assert.equal(s.ok, false);
    assert.equal(s.signoffDelta, 0);
    assert.equal(s.acceptance, 'not-formally-accepted');
  }
});

test('326批量汇总:未知/重复别名/子集冒充326均不全绿', () => {
  const m = mount();
  const unknown = m.dispatchLiveSummary(['NOPE999'],
    { manualText: '{}' });
  assert.equal(unknown.counts.undecided, 1);
  assert.equal(unknown.allGreen, false);
  // 别名与 canonical 同批 = 重复计数，汇总复核拒绝全绿
  const dup = m.dispatchLiveSummary(
    ['FN038', 'paper.repairPositions'], { manualText: '{}' });
  assert.deepEqual(dup.duplicateIds, ['FN038']);
  assert.equal(dup.allGreen, false);
  // 子集 + expectedTotal=326：条数不符强制未判定
  const subset = m.dispatchLiveSummary(['EV08', 'FN110'],
    { manualText: '{}', expectedTotal: 326 });
  assert.equal(subset.verdict, 'undecided');
  assert.equal(subset.allGreen, false);
  assert.match(subset.reason, /期望总数 326 不符/);
});

test('326批量汇总:汇总绿数不超live.ok数,counting拒绝进rejected', () => {
  const m = mount();
  const s = m.dispatchLiveSummary(['EV08', 'FN110', 'RT095'],
    { manualText: '{}' });
  assert.equal(s.total, 3);
  assert.equal(s.counts.ok + s.counts.partial
    + s.counts.undecided + s.counts.rejected, 3);
  // 汇总 ok 只能来自 live.ok=true 的行（注入/stale/影子拒绝
  // 等降级不被 shape 绿掩盖）
  assert.ok(s.counts.ok
    <= s.results.filter((r) => r.ok === true).length);
  assert.equal(s.allGreen, false);
  // RT095 counting 拒绝须在汇总 rejected 计数可见，不被平均掉
  assert.ok(s.counts.rejected >= 1);
  assert.equal(s.hubSummary.allGreen, s.allGreen);
});

test('40卡汇总:真实模型40行走复核,恒不全绿', () => {
  const m = mount();
  const s = m.card40Summary(cardGapCentral({}, { role: 'view' }));
  assert.equal(s.total, 40);
  assert.equal(s.counts.ok, 0);
  assert.equal(s.allGreen, false);
  assert.equal(s.responseVerifiedCards, 0);
  assert.equal(s.formallyAcceptedNew, 0);
  assert.deepEqual(s.missingIds, []);
  assert.deepEqual(s.duplicateIds, []);
});

test('40卡汇总:伪造全契约/自报已验最高partial,缺卡未判定', () => {
  const m = mount();
  const forged = {
    responseVerifiedCards: 40,
    perCard: Array.from({ length: 40 }, (_, i) => ({
      cardId: `C${String(i + 1).padStart(2, '0')}`,
      gapVerdict: 'contract-full-routes', evidenceVerdict: 'ok',
      missingFieldCount: 0, invalidFieldCount: 0,
      rejectedFieldCount: 0, responseVerified: true })),
  };
  const s = m.card40Summary(forged);
  // 自报 responseVerified 不采信：最高 partial，永不全绿
  assert.equal(s.counts.ok, 0);
  assert.equal(s.counts.partial, 40);
  assert.equal(s.allGreen, false);
  assert.equal(s.responseVerifiedCards, 0);
  const missing = m.card40Summary(
    { perCard: forged.perCard.slice(0, 39) });
  assert.deepEqual(missing.missingIds, ['C40']);
  assert.equal(missing.verdict, 'undecided');
  assert.equal(m.card40Summary(null).allGreen, false);
  assert.equal(m.card40Summary(null).missingIds.length, 40);
});

test('正式页/候选页40卡总览实际消费card40Summary', () => {
  for (const page of ['muse-live.html', 'muse-candidate.html']) {
    const html = readFileSync(new URL(
      `../public/nova/${page}`, import.meta.url), 'utf8');
    assert.match(html, /liveEntry\.card40Summary\(gap\)/, page);
    assert.match(html, /40卡hub汇总 verdict=/, page);
    assert.match(html, /summarizeHubShapes复核，不自报全绿/, page);
  }
});

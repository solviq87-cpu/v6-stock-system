import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndependentCalendar }
  from '../public/nova/muse-md18-calendar-c03.mjs';
import { parseThsLast, parseThsYearBars, attributeMd18Gaps,
  aggregateMd18Attribution }
  from '../public/nova/muse-md18-gap-attribution.mjs';
import { createPersistentHistoryStore, createHistoryMemoryStorage }
  from '../public/nova/muse-storage-snapshot.mjs';

const D = ['2026-12-14', '2026-12-15', '2026-12-16',
  '2026-12-17', '2026-12-18'];
const cal = buildIndependentCalendar({ sseDays: D, szseDays: D });

test('同花顺 last/年文件解析:首根日与逐日bar,畸形整份拒绝', () => {
  const last = parseThsLast('quotebridge_v6_line_hs_920097_01_last(' +
    '{"start":"20261218","total":"1","name":"N某","issuePrice":"13.49"})');
  assert.deepEqual(last, { start: '2026-12-18', total: 1,
    name: 'N某', issuePrice: 13.49 });
  const bars = parseThsYearBars('cb({"data":"20261217,1,2,1,2,100,' +
    '200,1,,,0;20261218,2,3,2,3,200,600,1,,,0"})', '920097');
  assert.equal(bars.length, 2);
  assert.equal(bars[1].volume, 200);
  assert.equal(parseThsYearBars('cb({"data":"20261218,3,2,1,2,1,1"})',
    '920097'), null); // high<close 畸形
  assert.equal(parseThsLast('cb({"ok":false,"start":"20261218",' +
    '"total":"1"})'), null); // 拒绝信封不洗白
});

test('逐缺口归因:上市前/停牌双源同缺/真实缺失补采/未判定', () => {
  const thsBars = [{ code: '600293', date: D[3], open: 1, high: 1,
    low: 1, close: 1, volume: 10, amount: 10, source: 'ths-public' }];
  const r = attributeMd18Gaps({ calendar: cal,
    sinaDays: [D[2], D[4]], thsStart: D[1], thsBars });
  assert.deepEqual(r.gaps, [
    { date: D[0], cause: 'pre-listing' },
    { date: D[1], cause: 'suspension' },
    { date: D[3], cause: 'real-missing' }]);
  assert.equal(r.backfillBars.length, 1);
  const u = attributeMd18Gaps({ calendar: cal, sinaDays: [D[4]],
    thsStart: null, thsBars: [] });
  assert.ok(u.gaps.every(g => g.cause === 'undecided'));
});

test('聚合:逐因计数与补采数,失败单列', () => {
  const a = aggregateMd18Attribution([
    { state: 'attributed', gaps: [{}, {}],
      byCause: { 'pre-listing': 1, suspension: 1 }, backfillBars: [] },
    { state: 'fetch-failed', gaps: [], byCause: {}, backfillBars: [] }]);
  assert.equal(a.gapDays, 2);
  assert.equal(a.failed, 1);
  assert.equal(a.byCause.suspension, 1);
  assert.equal(a.countsAsReal, false);
});

test('真实缺失补采bar落历史库并重建回读', async () => {
  const storage = createHistoryMemoryStorage();
  const store = createPersistentHistoryStore({ storage });
  const bar = { code: '600293', date: D[3], open: 1, high: 2,
    low: 1, close: 2, volume: 100 };
  const r = await store.appendBars([bar]);
  assert.equal(r.status, 'ok');
  assert.equal(r.added, 1);
  const rebuilt = createPersistentHistoryStore({ storage });
  const q = rebuilt.query({ code: '600293', from: D[3], to: D[3] });
  assert.equal(q.rows.length, 1);
  assert.equal(q.rows[0].close, 2);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndependentCalendar }
  from '../public/nova/muse-md18-calendar-c03.mjs';
import { planMd18Shards, classifyGapPositions, stratifiedSample,
  runMd18ShardAudit, aggregateMd18Audit }
  from '../public/nova/muse-md18-shard-audit.mjs';

const D = ['2026-12-14', '2026-12-15', '2026-12-16',
  '2026-12-17', '2026-12-18'];
const cal = buildIndependentCalendar({ sseDays: D, szseDays: D });
const E = (fc, seg = 'sh-main') => ({ fullCode: fc, segment: seg });

test('分片计划:确定性等分+去重+畸形登记', () => {
  const entries = Array.from({ length: 450 }, (_, i) =>
    E('sh' + String(600000 + i)));
  entries.push(E('sh600000'), E('xx123'), E('sz000001', 'sz-main'));
  const p = planMd18Shards(entries, { shardSize: 200 });
  assert.equal(p.total, 451);
  assert.equal(p.duplicates, 1);
  assert.equal(p.invalid, 1);
  assert.equal(p.shardCount, 3);
  assert.equal(p.shards[2].size, 51);
  assert.equal(p.shards[0].shardId, 'md18-shard-0');
});

test('缺口位置:首根前/内部/尾部分类不判缺陷', () => {
  const pos = classifyGapPositions(cal, [D[1], D[3]]);
  assert.deepEqual(pos.prefix, [D[0]]);
  assert.deepEqual(pos.internal, [D[2]]);
  assert.deepEqual(pos.suffix, [D[4]]);
  assert.equal(classifyGapPositions(cal, []).prefix.length, 5);
});

test('分层抽样:每号段等距覆盖', () => {
  const entries = [
    ...Array.from({ length: 100 }, (_, i) =>
      E('sh' + String(600000 + i), 'sh-main')),
    ...Array.from({ length: 50 }, (_, i) =>
      E('bj' + String(920000 + i), 'bj'))];
  const s = stratifiedSample(entries, 10);
  assert.equal(s.filter(x => x.segment === 'sh-main').length, 10);
  assert.equal(s.filter(x => x.segment === 'bj').length, 10);
  assert.ok(s.some(x => x.fullCode >= 'sh600090'));
});

test('分片审计:失败隔离+重试+checkpoint跳过', async () => {
  let calls = 0;
  const fetchDays = async sym => {
    calls++;
    if (sym === 'sh600001' && calls < 99) throw new Error('boom');
    if (sym === 'sh600002') return [D[0], D[2], D[3], D[4]];
    return D;
  };
  const checkpoint = new Map([['sh600000',
    { code: 'sh600000', segment: 'sh-main', state: 'continuous',
      gaps: [], extra: [] }]]);
  const r = await runMd18ShardAudit({ calendar: cal,
    entries: [E('sh600000'), E('sh600001'), E('sh600002')],
    fetchDays, concurrency: 2, maxRetries: 1, checkpoint });
  assert.equal(r.state, 'batch-done');
  assert.equal(r.skippedCheckpoint, 1);
  assert.equal(r.results.find(x => x.code === 'sh600001').state,
    'fetch-failed');
  const gap = r.results.find(x => x.code === 'sh600002');
  assert.equal(gap.state, 'gaps-registered');
  assert.equal(gap.gapInternal, 1);
  assert.ok(checkpoint.has('sh600002'));
});

test('窗口裁剪:停牌前移旧bar不误判extra', async () => {
  const r = await runMd18ShardAudit({ calendar: cal,
    entries: [E('sz002305', 'sz-main')],
    fetchDays: async () => ['2026-12-11', D[0], D[1], D[3], D[4]] });
  const x = r.results[0];
  assert.equal(x.state, 'gaps-registered');
  assert.equal(x.clippedPreWindow, 1);
  assert.equal(x.gapInternal, 1);
  assert.deepEqual(x.extra, []);
});

test('429立即停批不轰炸', async () => {
  let calls = 0;
  const r = await runMd18ShardAudit({ calendar: cal,
    entries: [E('sh600000'), E('sh600001'), E('sh600002')],
    fetchDays: async () => { calls++; throw new Error('HTTP 429'); },
    concurrency: 1, maxRetries: 2 });
  assert.equal(r.state, 'stopped-rate-limit');
  assert.equal(calls, 1);
});

test('聚合:覆盖/剩余/不冒充完整', () => {
  const agg = aggregateMd18Audit({ denominatorStocks: 5582,
    calendar: cal,
    results: [
      { state: 'continuous', segment: 'sh-main', extra: [] },
      { state: 'gaps-registered', segment: 'bj', extra: [],
        gapPrefix: 2, gapInternal: 1, gapSuffix: 0 }] });
  assert.equal(agg.audited, 2);
  assert.equal(agg.remainingStocks, 5580);
  assert.equal(agg.complete, false);
  assert.equal(agg.bySegment.bj.gaps, 1);
  assert.equal(agg.gapPositions.prefix, 2);
  assert.equal(agg.countsAsReal, false);
  assert.equal(agg.signoffDelta, 0);
});

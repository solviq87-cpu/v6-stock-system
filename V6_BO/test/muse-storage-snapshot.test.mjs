// 16号底层存储蒸馏专项：快照契约/缓存失效/列式分区/恢复隔离。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSnapshot, verifySnapshot, MaterializedCache,
  ColumnarHistoryStore, fingerprint}
  from '../public/nova/muse-storage-snapshot.mjs';

const bar = (code, date, close) => ({code, date, open: close, high: close,
  low: close, close, volume: 100});

test('快照不可变+版本戳：篡改/跨快照/跨数据集拒绝', () => {
  const {status, snapshot} = createSnapshot({dataset: 'daily', source: 'tencent',
    asOf: '2026-12-18', schema: ['code', 'close'],
    rows: [{code: '600000', close: 10.41, extra: '剥离'}]});
  assert.equal(status, 'ok');
  assert.deepEqual(snapshot.rows, [{code: '600000', close: 10.41}]);
  assert.throws(() => { snapshot.rows[0].close = 1; }, TypeError);
  assert.equal(verifySnapshot(snapshot, {dataset: 'daily', asOf: '2026-12-18'}).status, 'ok');
  assert.equal(verifySnapshot(snapshot, {asOf: '2026-12-17'}).status, 'stale');
  assert.equal(verifySnapshot(snapshot, {dataset: 'minute'}).status, 'invalid');
  const forged = structuredClone(snapshot); forged.rows[0].close = 99;
  assert.equal(verifySnapshot(forged).status, 'invalid');
  assert.equal(createSnapshot({dataset: 'd', source: 's', asOf: '2026-02-30',
    schema: ['code'], rows: []}).status, 'invalid');
  assert.equal(createSnapshot({dataset: 'd', source: 's', asOf: '2026-12-18',
    schema: ['code'], rows: [{code: '600000', ok: false}]}).status, 'rejected');
});

test('物化缓存失效键=数据版本+参数指纹，过期只标 stale', () => {
  const c = new MaterializedCache();
  c.put('daily', 'v1', {ma: 20}, {value: 1}, 1000);
  assert.equal(c.get('daily', 'v1', {ma: 20}, {nowMs: 2000, maxAgeMs: 5000}).status, 'ok');
  assert.equal(c.get('daily', 'v2', {ma: 20}, {nowMs: 2000}).status, 'missing');
  assert.equal(c.get('daily', 'v1', {ma: 60}, {nowMs: 2000}).status, 'missing');
  const stale = c.get('daily', 'v1', {ma: 20}, {nowMs: 99999, maxAgeMs: 5000});
  assert.equal(stale.status, 'stale');
  assert.equal(c.get('daily', 'v1', {ma: 20}, {nowMs: 500}).status, 'invalid');
  assert.notEqual(fingerprint({a: 1, b: 2}), fingerprint({a: 1, b: 3}));
  assert.equal(fingerprint({b: 2, a: 1}), fingerprint({a: 1, b: 2}));
});

test('列式分区增量追加幂等、冲突整批拒绝、投影查询', async () => {
  const s = new ColumnarHistoryStore();
  const r1 = await s.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41), bar('000001', '2026-12-18', 11.7)]);
  assert.deepEqual([r1.status, r1.added], ['ok', 2]);
  const r2 = await s.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  assert.deepEqual([r2.added, r2.skipped], [0, 1]);
  const conflict = await s.append('2026-12-18',
    [bar('600519', '2026-12-18', 1500), bar('600000', '2026-12-18', 99)]);
  assert.equal(conflict.status, 'conflict');
  assert.equal(s.query({code: '600519', from: '2026-12-18', to: '2026-12-18'}).status,
    'missing'); // 整批拒绝零写入
  await s.append('2026-12-17', [bar('600000', '2026-12-17', 10.2)]);
  const q = s.query({code: '600000', from: '2026-12-17', to: '2026-12-18',
    columns: ['close']});
  assert.deepEqual(q.rows, [{date: '2026-12-17', close: 10.2},
    {date: '2026-12-18', close: 10.41}]);
  assert.equal(s.query({code: '600000', from: '2026-12-18', to: '2026-12-17'}).status,
    'invalid');
  assert.equal((await s.append('2026-12-18',
    [{...bar('600000', '2026-12-18', 10.41), ok: false}])).status, 'invalid');
});

test('并发追加串行化不交错，序列化恢复损坏分区隔离', async () => {
  const s = new ColumnarHistoryStore();
  const codes = Array.from({length: 50}, (_, i) => String(600000 + i));
  const rs = await Promise.all(codes.map(c =>
    s.append('2026-12-18', [bar(c, '2026-12-18', 10)])));
  assert.ok(rs.every(r => r.status === 'ok' && r.added === 1));
  assert.equal(s.partitions()[0].rows, 50);
  await s.append('2026-12-17', [bar('600000', '2026-12-17', 10.2)]);
  const doc = JSON.parse(s.serialize());
  doc.partitions.find(p => p.date === '2026-12-17').cols.close[0] = 999;
  const {status, store, quarantined} =
    ColumnarHistoryStore.restore(JSON.stringify(doc));
  assert.equal(status, 'partial');
  assert.deepEqual(quarantined, ['2026-12-17']);
  assert.equal(store.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).status, 'ok');
  assert.equal(ColumnarHistoryStore.restore('not json').status, 'invalid');
});

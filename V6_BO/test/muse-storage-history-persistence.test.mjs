// 16再下一波：历史库持久化适配器——宿主注入 storage 刷新
// 恢复+校验和隔离、内存态如实标注、落盘失败回滚、分歧拒绝。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersistentHistoryStore, createHistoryMemoryStorage,
  isPersistentHistoryStore} from '../public/nova/muse-storage-snapshot.mjs';
import {KlineCache} from '../public/nova/muse-market-scheduling.mjs';

const bar = (code, date, close) => ({code, date, open: close,
  high: close * 1.01, low: close * 0.99, close, volume: 100000});
const kbar = (date, close) => ({code: '600000', scale: 240, time: date,
  barEnd: `${date} 15:00:00`, open: close, high: close * 1.01,
  low: close * 0.99, close, volumeShares: 100000, volumeHands: 1000,
  barState: 'closed', source: 'sina-kline', kind: 'native',
  adjust: 'sina-unverified'});

test('注入storage：append落盘，刷新重建恢复且校验和一致', async () => {
  const storage = createHistoryMemoryStorage();
  const a = createPersistentHistoryStore({storage});
  assert.equal(isPersistentHistoryStore(a), true);
  assert.equal(isPersistentHistoryStore({append() {}, status() {}}), false);
  const r = await a.appendBars([bar('600000', '2026-12-17', 10.2),
    bar('600000', '2026-12-18', 10.41), bar('000001', '2026-12-18', 11.7)]);
  assert.deepEqual([r.status, r.added, r.persisted, r.persistence],
    ['ok', 3, true, 'injected-storage']);
  assert.ok(storage.getItem('fayo-history-store-v1').length > 0);
  // 模拟刷新：同 storage 新实例
  const b = createPersistentHistoryStore({storage});
  assert.deepEqual(b.status(), {...b.status(), state: 'ready',
    persistence: 'injected-storage', durable: true, partitions: 2,
    rows: 3, quarantined: []});
  assert.equal(b.version(), a.version());
  assert.deepEqual(b.query({code: '600000', from: '2026-12-17',
    to: '2026-12-18', columns: ['close']}).rows,
    [{date: '2026-12-17', close: 10.2},
     {date: '2026-12-18', close: 10.41}]);
  // 幂等重追加不重复落盘增长
  const again = await b.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41)]);
  assert.deepEqual([again.added, again.skipped, again.persisted],
    [0, 1, true]);
});

test('未注入storage：memory-only如实标注，persisted恒false', async () => {
  const m = createPersistentHistoryStore();
  const r = await m.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  assert.deepEqual([r.status, r.persisted, r.persistence],
    ['ok', false, 'memory-only']);
  assert.deepEqual([m.status().persistence, m.status().durable],
    ['memory-only', false]);
  assert.equal(m.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).status, 'ok'); // 本实例内可用
  const fresh = createPersistentHistoryStore(); // 刷新即失，如实
  assert.equal(fresh.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).status, 'missing');
  assert.throws(() => createPersistentHistoryStore({storage: {}}),
    /history-storage-adapter-invalid/);
  assert.throws(() => createPersistentHistoryStore(
    {storage: {getItem: () => null}}),
    /history-storage-adapter-invalid/);
});

test('损坏分区隔离恢复且原文保留，整档损坏fail-closed不覆盖', async () => {
  const storage = createHistoryMemoryStorage();
  const a = createPersistentHistoryStore({storage});
  await a.appendBars([bar('600000', '2026-12-17', 10.2),
    bar('600000', '2026-12-18', 10.41)]);
  const doc = JSON.parse(storage.getItem('fayo-history-store-v1'));
  doc.partitions.find(p => p.date === '2026-12-17').cols.close[0] = 999;
  storage.setItem('fayo-history-store-v1', JSON.stringify(doc));
  const b = createPersistentHistoryStore({storage});
  assert.equal(b.status().state, 'partial');
  assert.deepEqual(b.status().quarantined, ['2026-12-17']);
  assert.equal(b.query({code: '600000', from: '2026-12-17',
    to: '2026-12-17'}).status, 'missing'); // 损坏分区不读出假值
  assert.equal(b.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).status, 'ok');
  // 新写入落盘后损坏分区原文仍在，不被抹掉
  await b.append('2026-12-16', [bar('600000', '2026-12-16', 10)]);
  const after = JSON.parse(storage.getItem('fayo-history-store-v1'));
  assert.equal(after.partitions
    .find(p => p.date === '2026-12-17').cols.close[0], 999);
  const c = createPersistentHistoryStore({storage});
  assert.deepEqual(c.status().quarantined, ['2026-12-17']);
  assert.equal(c.status().partitions, 2);
  // 整档非JSON：corrupt，读写拒绝且不覆盖原档
  storage.setItem('fayo-history-store-v1', 'not json');
  const d = createPersistentHistoryStore({storage});
  assert.equal(d.status().state, 'corrupt');
  assert.equal((await d.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41)])).status, 'corrupt');
  assert.equal(d.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).status, 'corrupt');
  assert.equal(storage.getItem('fayo-history-store-v1'), 'not json');
});

test('落盘失败整批回滚（配额/超上限），不留内存假历史', async () => {
  const inner = createHistoryMemoryStorage();
  let failWrites = false;
  const storage = {getItem: k => inner.getItem(k),
    setItem: (k, v) => { if (failWrites) throw new Error('quota');
      inner.setItem(k, v); }};
  const a = createPersistentHistoryStore({storage});
  await a.append('2026-12-17', [bar('600000', '2026-12-17', 10.2)]);
  failWrites = true;
  const r = await a.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  assert.deepEqual([r.status, r.persisted], ['persistence-failed', false]);
  assert.equal(a.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).status, 'missing'); // 已回滚
  assert.equal(a.status().state, 'ready'); // 不毒化，可重试
  failWrites = false;
  assert.equal((await a.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41)])).persisted, true);
  // 超上限同口径回滚
  const tiny = createPersistentHistoryStore(
    {storage: createHistoryMemoryStorage(), maxBytes: 10});
  const t = await tiny.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41)]);
  assert.deepEqual([t.status, t.error],
    ['persistence-failed', 'history-storage-too-large']);
  assert.equal(tiny.partitions().length, 0);
});

test('双实例分歧：旧实例拒绝覆盖新数据并毒化', async () => {
  const storage = createHistoryMemoryStorage();
  const a = createPersistentHistoryStore({storage});
  const b = createPersistentHistoryStore({storage});
  await b.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  const r = await a.append('2026-12-17', [bar('600000', '2026-12-17', 10.2)]);
  assert.deepEqual([r.status, r.persisted], ['poisoned', false]);
  assert.equal(a.status().state, 'poisoned');
  const c = createPersistentHistoryStore({storage}); // 重建只见 b 的数据
  assert.deepEqual(c.partitions().map(p => p.date), ['2026-12-18']);
});

test('KlineCache接持久化历史库：merge落盘，刷新后读回；默认内存标注', async () => {
  const storage = createHistoryMemoryStorage();
  const cache = new KlineCache(
    {historyStore: createPersistentHistoryStore({storage})});
  cache.merge('600000', 240, [kbar('2026-12-17', 10.2),
    kbar('2026-12-18', 10.41)], {now: '2026-12-19 10:00:00'});
  const last = await cache.flushHistory();
  assert.deepEqual([last.status, last.persisted], ['ok', true]);
  assert.equal(cache.historyStatus().persistence, 'injected-storage');
  const cache2 = new KlineCache(
    {historyStore: createPersistentHistoryStore({storage})});
  const hist = cache2.historyBars('600000', '2026-12-17', '2026-12-18');
  assert.equal(hist.status, 'ok');
  assert.deepEqual(hist.bars.map(x => x.close), [10.2, 10.41]);
  // 伪造形状不采信，默认内存库如实标注
  const plain = new KlineCache({historyStore: {appendBars() {}}});
  assert.deepEqual([plain.historyStatus().persistence,
    plain.historyStatus().durable], ['memory-only', false]);
});

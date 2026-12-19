// 16再下一波：异步分片适配器（IndexedDB 评估落地）专项——
// 只写变更分片、损坏隔离、回滚、分歧、旧档迁移、全市场规模。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAsyncPersistentHistoryStore,
  createAsyncHistoryMemoryStorage, createIndexedDbHistoryStorage,
  createPersistentHistoryStore, createHistoryMemoryStorage,
  isPersistentHistoryStore, HISTORY_SHARDS}
  from '../public/nova/muse-storage-snapshot.mjs';
import {KlineCache} from '../public/nova/muse-market-scheduling.mjs';

const bar = (code, date, close) => ({code, date, open: close,
  high: close * 1.01, low: close * 0.99, close, volume: 100000});

test('异步分片：落盘刷新恢复，只写变更分片不整档重写', async () => {
  const storage = createAsyncHistoryMemoryStorage();
  const a = await createAsyncPersistentHistoryStore({storage});
  assert.equal(isPersistentHistoryStore(a), true);
  assert.equal(new KlineCache({historyStore: a}).historyStatus()
    .persistence, 'async-storage');
  const codes = Array.from({length: 1600},
    (_, i) => String(600000 + i));
  const r1 = await a.append('2026-12-18',
    codes.map(c => bar(c, '2026-12-18', 10)));
  assert.deepEqual([r1.status, r1.persisted], ['ok', true]);
  // 单股追加只写其分片+清单，远小于整日体积
  const r2 = await a.append('2026-12-18',
    [bar('000001', '2026-12-18', 11.7)]);
  assert.equal(r2.status, 'ok');
  assert.ok(r2.writtenChars < r1.storedChars / 4,
    `written ${r2.writtenChars} vs stored ${r1.storedChars}`);
  const b = await createAsyncPersistentHistoryStore({storage});
  assert.equal(b.status().rows, 1601);
  assert.equal(b.version(), a.version());
  assert.equal(b.query({code: '000001', from: '2026-12-18',
    to: '2026-12-18'}).rows[0].close, 11.7);
});

test('损坏分片隔离：其余可用，触碰隔离分片拒绝且原文保留', async () => {
  const storage = createAsyncHistoryMemoryStorage();
  const a = await createAsyncPersistentHistoryStore({storage});
  await a.appendBars([bar('600000', '2026-12-18', 10.41),
    bar('600001', '2026-12-18', 10)]);
  const shard = 600000 % HISTORY_SHARDS;
  const key = `fayo-history-store-v2:p:2026-12-18:${shard}`;
  const raw = await storage.getItem(key);
  await storage.setItem(key, raw.replace('10.41', '99.99'));
  const b = await createAsyncPersistentHistoryStore({storage});
  assert.equal(b.status().state, 'partial');
  assert.deepEqual(b.status().quarantined, [`2026-12-18:${shard}`]);
  assert.equal(b.query({code: '600001', from: '2026-12-18',
    to: '2026-12-18'}).status, 'ok');
  const refused = await b.append('2026-12-18',
    [bar('600016', '2026-12-18', 10)]); // 同分片
  assert.equal(refused.status, 'quarantined-partition');
  assert.equal(await storage.getItem(key),
    raw.replace('10.41', '99.99')); // 原文未被覆盖
  const okOther = await b.append('2026-12-18',
    [bar('600002', '2026-12-18', 10)]);
  assert.equal(okOther.status, 'ok');
});

test('清单损坏 fail-closed 不覆盖；外部改清单分歧毒化', async () => {
  const storage = createAsyncHistoryMemoryStorage();
  const a = await createAsyncPersistentHistoryStore({storage});
  await a.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  const b = await createAsyncPersistentHistoryStore({storage});
  await a.append('2026-12-17', [bar('600000', '2026-12-17', 10.2)]);
  const diverged = await b.append('2026-12-16',
    [bar('600000', '2026-12-16', 10)]);
  assert.equal(diverged.status, 'poisoned');
  await storage.setItem('fayo-history-store-v2:manifest', 'not json');
  const c = await createAsyncPersistentHistoryStore({storage});
  assert.equal(c.status().state, 'corrupt');
  assert.equal((await c.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41)])).status, 'corrupt');
  assert.equal(await storage.getItem('fayo-history-store-v2:manifest'),
    'not json');
});

test('落盘失败整批回滚：内存与刷新后一致，不留假历史', async () => {
  const inner = createAsyncHistoryMemoryStorage();
  let failManifest = false;
  const storage = {
    getItem: k => inner.getItem(k),
    removeItem: k => inner.removeItem(k),
    setItem: async (k, v) => {
      if (failManifest && k.endsWith(':manifest')) {
        failManifest = false;
        throw new Error('quota-exceeded');
      }
      return inner.setItem(k, v);
    },
  };
  const a = await createAsyncPersistentHistoryStore({storage});
  await a.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  failManifest = true;
  const r = await a.append('2026-12-17',
    [bar('600000', '2026-12-17', 10.2)]);
  assert.deepEqual([r.status, r.persisted],
    ['persistence-failed', false]);
  assert.equal(a.query({code: '600000', from: '2026-12-17',
    to: '2026-12-17'}).status, 'missing');
  const b = await createAsyncPersistentHistoryStore({storage});
  assert.equal(b.status().rows, 1);
  assert.equal(b.version(), a.version());
});

test('旧同步整档迁移到异步分片，旧档保留', async () => {
  const legacy = createHistoryMemoryStorage();
  const sync = createPersistentHistoryStore({storage: legacy});
  await sync.appendBars([bar('600000', '2026-12-17', 10.2),
    bar('600000', '2026-12-18', 10.41)]);
  const legacyRaw = legacy.getItem('fayo-history-store-v1');
  const storage = createAsyncHistoryMemoryStorage();
  const a = await createAsyncPersistentHistoryStore(
    {storage, legacyRaw});
  assert.equal(a.status().migratedFromLegacy, true);
  assert.equal(a.status().rows, 2);
  const b = await createAsyncPersistentHistoryStore({storage});
  assert.equal(b.version(), a.version());
  assert.equal(legacy.getItem('fayo-history-store-v1'), legacyRaw);
});

test('IndexedDB 适配器：伪 IDB 往返；不可用抛错供回退', async () => {
  assert.throws(() => createIndexedDbHistoryStorage({indexedDB: null}),
    /history-indexeddb-unavailable/);
  const data = new Map();
  const fakeDb = {
    objectStoreNames: {contains: () => true},
    createObjectStore() {},
    transaction() {
      const tx = {error: null};
      tx.objectStore = () => ({
        get: k => { const req = {result: data.get(k)};
          queueMicrotask(() => tx.oncomplete()); return req; },
        put: (v, k) => { data.set(k, v);
          const req = {result: k};
          queueMicrotask(() => tx.oncomplete()); return req; },
        delete: k => { data.delete(k);
          const req = {result: undefined};
          queueMicrotask(() => tx.oncomplete()); return req; },
      });
      return tx;
    },
  };
  const fakeIdb = {open: () => {
    const req = {result: fakeDb};
    queueMicrotask(() => req.onsuccess());
    return req;
  }};
  const storage = createIndexedDbHistoryStorage({indexedDB: fakeIdb});
  const a = await createAsyncPersistentHistoryStore({storage});
  assert.equal(a.status().persistence, 'indexeddb');
  await a.append('2026-12-18', [bar('600000', '2026-12-18', 10.41)]);
  const b = await createAsyncPersistentHistoryStore(
    {storage: createIndexedDbHistoryStorage({indexedDB: fakeIdb})});
  assert.equal(b.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18'}).rows[0].close, 10.41);
});

test('全市场规模：5582只×3日异步落盘恢复，体积与行数如实', async () => {
  const storage = createAsyncHistoryMemoryStorage();
  const a = await createAsyncPersistentHistoryStore({storage});
  const codes = Array.from({length: 5582},
    (_, i) => String(100000 + i)); // 合成代码，仅测规模
  for (const date of ['2026-12-16', '2026-12-17', '2026-12-18']) {
    const r = await a.append(date, codes.map((c, i) =>
      bar(c, date, 5 + (i % 2000) / 100)));
    assert.deepEqual([r.status, r.added], ['ok', 5582]);
  }
  const st = a.status();
  assert.equal(st.rows, 5582 * 3);
  assert.ok(st.storedChars > 500_000 && st.storedChars < 1_500_000,
    `storedChars=${st.storedChars}`);
  const b = await createAsyncPersistentHistoryStore({storage});
  assert.equal(b.status().rows, 5582 * 3);
  assert.equal(b.queryDate('2026-12-18').rows.length, 5582);
  assert.equal(b.version(), a.version());
});

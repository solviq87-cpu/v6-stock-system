// 16号全市场规模落盘实测（合成确定性样本，仅测体积/耗时，
// 不是行情数据、不进业务判定）：5582 只 × 1–250 交易日，
// 对比同步整档适配器与异步分片适配器。运行：
// node docs/validation/fayo-distill16-scale-bench.mjs
import {createAsyncPersistentHistoryStore,
  createAsyncHistoryMemoryStorage, createPersistentHistoryStore,
  createHistoryMemoryStorage}
  from '../../V6_BO/public/nova/muse-storage-snapshot.mjs';

const N = 5582;
const codes = Array.from({length: N}, (_, i) =>
  String(i < 3000 ? 600000 + i : i - 3000).padStart(6, '0'));
const dates = [];
for (let d = new Date('2025-01-02T00:00:00Z'); dates.length < 250;
     d = new Date(d.getTime() + 864e5)) {
  const day = d.getUTCDay();
  if (day > 0 && day < 6) dates.push(d.toISOString().slice(0, 10));
}
const barsFor = (date, di) => codes.map((code, i) => {
  const close = +(3 + ((i * 7919 + di * 104729) % 30000) / 100 +
    (i % 997 === 0 ? 1200 : 0)).toFixed(2);
  return {code, date, open: close,
    high: +(close * 1.012).toFixed(2), low: +(close * 0.988).toFixed(2),
    close, volume: 100000 + ((i * 104729 + di * 7919) % 90000000)};
});
const ms = t => +(performance.now() - t).toFixed(1);
const out = o => console.log(JSON.stringify(o));

// 异步分片：逐日全市场追加，里程碑报累计耗时/体积
const storage = createAsyncHistoryMemoryStorage();
const a = await createAsyncPersistentHistoryStore({storage});
let t0 = performance.now();
for (let di = 0; di < 250; di++) {
  const t = performance.now();
  const r = await a.append(dates[di], barsFor(dates[di], di));
  if ([0, 4, 19, 59, 119, 249].includes(di))
    out({asyncDays: di + 1, rows: N * (di + 1),
      lastDayAppendMs: ms(t), cumulativeMs: ms(t0),
      storedChars: r.storedChars, writtenChars: r.writtenChars,
      heapMB: +(process.memoryUsage().heapUsed / 1048576).toFixed(1)});
}
let t = performance.now();
const b = await createAsyncPersistentHistoryStore({storage});
out({asyncRestore250Ms: ms(t), rows: b.status().rows,
  versionEqual: b.version() === a.version()});
t = performance.now();
const q = b.query({code: codes[3000], from: dates[0], to: dates[249]});
out({queryOneCode250Ms: ms(t), rows: q.rows.length});
t = performance.now();
out({queryDateMs: ms(t), rows: b.queryDate(dates[249]).rows.length});
t = performance.now(); b.version();
out({versionCachedMs: ms(t)});

// 单股 60 日回填进已满分区：分片写入量 vs 整日分区估算
const c = await createAsyncPersistentHistoryStore({storage});
t = performance.now();
const backfill = await c.appendBars(dates.slice(0, 60).map(date =>
  ({code: '999999', date, open: 10, high: 10.1, low: 9.9, close: 10,
    volume: 100000})));
out({backfillOneCode60DaysMs: ms(t), status: backfill.status,
  writtenChars: backfill.writtenChars,
  wholeDayPartitionEstimateChars: Math.round(
    a.status().storedChars / 250 * 60)});

// 同步整档：逐日追加（放宽上限测耗时；默认 4.5M 上限另测）
const syncStorage = createHistoryMemoryStorage();
const s = createPersistentHistoryStore(
  {storage: syncStorage, maxBytes: 500_000_000});
t0 = performance.now();
for (let di = 0; di < 20; di++) {
  const t = performance.now();
  const r = await s.append(dates[di], barsFor(dates[di], di));
  if ([0, 4, 9, 19].includes(di))
    out({syncDays: di + 1, lastDayAppendMs: ms(t),
      cumulativeMs: ms(t0), storedChars: r.storedChars});
}
const capped = createPersistentHistoryStore(
  {storage: createHistoryMemoryStorage()});
for (let di = 0; di < 30; di++) {
  const r = await capped.append(dates[di], barsFor(dates[di], di));
  if (r.status !== 'ok') {
    out({syncDefaultCapFailDay: di + 1, status: r.status,
      error: r.error});
    break;
  }
}

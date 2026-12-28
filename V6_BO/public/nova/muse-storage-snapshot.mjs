// muse-storage-snapshot.mjs — 16号底层存储蒸馏独立实现（2026-12-19）
// 借鉴设计（不复制代码）：TSP/Tivelo 快照契约+版本戳+瘦存储胖计算
// （tivelo-* 为 PolyForm Noncommercial，禁复制）；DuckDB/Polars 列式
// 分区+投影下推、Parquet 分区文件思想（MIT/Apache-2.0，仅借鉴，
// 未引入 Python 依赖、未下载运行外部代码）。绯曜 JS 等价层：
// 不可变快照、数据版本戳缓存失效、按日分区列式历史库、增量幂等
// 追加、冲突拒绝、校验和恢复隔离、串行并发追加。
// 服务原编号（代表，逐号验收另计）：FN107/C31/SYS31 历史存储、
// MD30/SYS38 缓存、MD11/SYS42/C26 供数契约、POOL14/MD13 扫描。
import {payloadRejection} from './muse-wiring-state.mjs';

const CODE_RE = /^\d{6}$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const dateCache = new Set();
const dateOk = s => {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  if (dateCache.has(s)) return true;
  const ok = new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
  if (ok && dateCache.size < 4096) dateCache.add(s);
  return ok;
};

// 确定性指纹：双 32bit 混合（16 位 hex），同内容同指纹、
// 参数/数据变化必变。全市场实测（5582 只/日）：逐字拼串版
// 单分区校验和约 0.2 秒，数值改 float64 位混合、字符串双字
// 打包后降到毫秒级（见凭据实测表）。类型标签+长度防拼接歧义。
// 指纹值与旧版不同（本模块尚未推送，旧校验和恢复时隔离）。
const fpView = new DataView(new ArrayBuffer(8));
export function fingerprint(value) {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x811c9dc5;
  const mix = x => {
    h1 = Math.imul(h1 ^ x, 0x01000193);
    h2 = Math.imul(h2 ^ (x + 0x9e3779b9), 0x85ebca6b);
    h2 ^= h1 >>> 13;
  };
  const feedStr = s => {
    mix(0x73747200 ^ s.length);
    for (let i = 0; i < s.length; i += 2)
      mix(s.charCodeAt(i) | ((s.charCodeAt(i + 1) || 0) << 16));
  };
  const seen = new WeakSet();
  const walk = (v, depth = 0) => {
    // batch95: 循环引用/深嵌套此前爆栈;超限以标记混入指纹,
    // 不抛错也不与正常内容同指纹。
    if (depth > 64) return feedStr('depth-exceeded');
    if (v === null) return mix(0x6e756c6c);
    if (Array.isArray(v)) {
      mix(0x61727200 ^ v.length);
      for (const x of v) {
        // 列数组主体是数值/代码字符串，内联避免逐元素递归调用
        if (typeof x === 'number' && Number.isFinite(x)) {
          mix(0x6e756d00);
          fpView.setFloat64(0, x === 0 ? 0 : x);
          mix(fpView.getUint32(0)); mix(fpView.getUint32(4));
        } else walk(x, depth + 1);
      }
      return mix(0x61727265);
    }
    switch (typeof v) {
      case 'number': {
        mix(0x6e756d00);
        if (!Number.isFinite(v)) return feedStr(String(v));
        fpView.setFloat64(0, v === 0 ? 0 : v); // -0 与 JSON 往返一致
        mix(fpView.getUint32(0)); mix(fpView.getUint32(4));
        return;
      }
      case 'string': return feedStr(v);
      case 'boolean': return mix(v ? 0x74727565 : 0x66616c73);
      case 'undefined': return mix(0x756e6466);
      case 'object': {
        if (seen.has(v)) return feedStr('circular');
        seen.add(v);
        const keys = Object.keys(v).sort();
        mix(0x6f626a00 ^ keys.length);
        for (const k of keys) { feedStr(k); walk(v[k], depth + 1); }
        seen.delete(v);
        return mix(0x6f626a65);
      }
      default: return feedStr(`${typeof v}:${String(v)}`);
    }
  };
  walk(value);
  return (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0');
}
const freezeDeep = (v, seen = new WeakSet()) => {
  if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const x of Object.values(v)) freezeDeep(x, seen);
    Object.freeze(v);
  }
  return v;
};

// 不可变快照契约：dataset/source/asOf/schema 必填，行须过判定真源，
// 版本戳=内容指纹；跨快照混用由 verifySnapshot 拒绝。
export function createSnapshot(input = {}) {
  const {dataset, source, asOf, schema, rows} =
    input && typeof input === 'object' ? input : {};
  if (typeof dataset !== 'string' || !dataset ||
      typeof source !== 'string' || !source ||
      !dateOk(asOf) || !Array.isArray(schema) || !schema.length || schema.length > 256 ||
      !schema.every(c => typeof c === 'string' && c) ||
      new Set(schema).size !== schema.length ||
      !Array.isArray(rows) || rows.length > 20000)
    return {status: 'invalid', snapshot: null};
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r) || payloadRejection(r))
      return {status: 'rejected', snapshot: null};
    for (const c of schema) if (!(c in r)) return {status: 'invalid', snapshot: null};
  }
  const body = {dataset, source, asOf, schema: [...schema],
    rows: rows.map(r => Object.fromEntries(schema.map(c => [c, r[c]])))};
  const version = fingerprint(body);
  return {status: 'ok', snapshot: freezeDeep({...body, version,
    rowCount: rows.length})};
}
export function verifySnapshot(snapshot, opts = {}) {
  const {dataset, asOf} = opts && typeof opts === 'object' ? opts : {};
  if (!snapshot || typeof snapshot !== 'object' || payloadRejection(snapshot))
    return {status: 'rejected'};
  const {version, rowCount, ...body} = snapshot;
  if (fingerprint(body) !== version || rowCount !== snapshot.rows?.length)
    return {status: 'invalid', reason: 'version-mismatch'};
  if (dataset !== undefined && snapshot.dataset !== dataset)
    return {status: 'invalid', reason: 'cross-dataset'};
  if (asOf !== undefined && snapshot.asOf !== asOf)
    return {status: 'stale', reason: 'cross-snapshot', snapshotAsOf: snapshot.asOf};
  return {status: 'ok', version};
}

// 物化缓存：失效键=数据版本+参数指纹。数据版本变了旧值永不命中；
// 过期值只标 stale 返回，绝不冒充新鲜（15秒即时门由调用方按 age 判）。
// 重叠裁决3（2026-12-19）：供数/扫描结果缓存统一本类，core
// cacheKey 的 schema/adjust/factorVersion/indicatorVersion/
// poolVersion 不再拼第二种字符串键，全部折入 params 指纹；
// dataset=数据集、version=快照/数据版本。任一版本字段变化
// 指纹必变、旧值永不命中。params 须为普通对象，畸形降为空
// 对象但版本字段仍入指纹（不静默丢版本）。
export function materializedCacheParams(input = {}) {
  const {schema = 1, adjust = 'raw', factorVersion = 0,
    indicatorVersion = 1, poolVersion = 0, params = {}} =
    input && typeof input === 'object' ? input : {};
  const plain = params && typeof params === 'object' &&
    !Array.isArray(params) ? params : {};
  return {schema, adjust, factorVersion, indicatorVersion,
    poolVersion, params: plain};
}

export class MaterializedCache {
  #map = new Map();
  #maxEntries;
  constructor(opts = {}) {
    const maxEntries = opts && typeof opts === 'object'
      ? opts.maxEntries : undefined;
    // batch95: maxEntries 天文值使 LRU 上限形同虚设。
    this.#maxEntries = Number.isSafeInteger(maxEntries) && maxEntries > 0
      ? Math.min(maxEntries, 100000) : 512;
  }
  key(dataset, version, params) {
    return `${dataset}@${version}#${fingerprint(params ?? {})}`;
  }
  put(dataset, version, params, value, atMs, opts = {}) {
    const trusted = opts && typeof opts === 'object'
      ? opts.trusted === true : false;
    if (!dataset || !version || !Number.isFinite(atMs)) return {status: 'invalid'};
    // trusted 仅限调用方内部构造、输入已过判定真源的值（如
    // KlineCache 计划、供数层已 track 判定的日级信封）：全市场
    // 计划深扫 payloadRejection 成本不可接受。默认仍完整查。
    if (!trusted && value && typeof value === 'object' &&
        payloadRejection(value))
      return {status: 'rejected'};
    const k = this.key(dataset, version, params);
    let cloned;
    try { cloned = structuredClone(value); }
    catch { return {status: 'invalid'}; }
    this.#map.delete(k);
    this.#map.set(k, {value: freezeDeep(cloned), atMs, version});
    // 有界 LRU：供数/计划缓存长跑不无限增长，淘汰最久未用。
    while (this.#map.size > this.#maxEntries)
      this.#map.delete(this.#map.keys().next().value);
    return {status: 'ok'};
  }
  get(dataset, version, params, opts = {}) {
    const {nowMs, maxAgeMs} =
      opts && typeof opts === 'object' ? opts : {};
    const k = this.key(dataset, version, params);
    const e = this.#map.get(k);
    if (!e) return {status: 'missing'};
    this.#map.delete(k); this.#map.set(k, e); // LRU 刷新
    const ageMs = Number.isFinite(nowMs) ? nowMs - e.atMs : null;
    if (ageMs !== null && ageMs < 0) return {status: 'invalid', reason: 'future-entry'};
    if (Number.isFinite(maxAgeMs) && ageMs !== null && ageMs > maxAgeMs)
      return {status: 'stale', value: e.value, ageMs, version: e.version};
    return {status: 'ok', value: e.value, ageMs, version: e.version};
  }
  get size() { return this.#map.size; }
}

// 列式历史库（DuckDB/Parquet 分区思想的 JS 等价）：按交易日分区，
// 分区内按列存数组（瘦存储），查询只投影所需列（胖计算在调用方）。
// 增量追加幂等：同 (date,code) 同值跳过、异值整批拒绝不覆盖；
// 串行队列防并发追加交错；序列化带校验和，损坏分区隔离不拖垮全库。
const COLUMNS = ['code', 'open', 'high', 'low', 'close', 'volume'];
const BAR_KEYS = new Set([...COLUMNS, 'date']);
export class ColumnarHistoryStore {
  #partitions = new Map(); // date -> {cols, index, checksum|null(脏)}
  #queue = Promise.resolve();
  #sortedDates = null;
  append(date, bars) { // 串行化并发追加
    const run = () => this.#appendSync(date, bars);
    const p = this.#queue.then(run, run);
    this.#queue = p.then(() => {}, () => {});
    return p;
  }
  // 跨日批量（KlineCache 日K合并形态：一股多日）：按日分组逐日
  // 追加，单日冲突只拒该日并登记，不连坐其他日期、不静默覆盖。
  async appendBars(bars) {
    if (!Array.isArray(bars) || !bars.length)
      return {status: 'invalid', added: 0, skipped: 0, days: []};
    const byDate = new Map();
    for (const b of bars) {
      if (!b || typeof b !== 'object' || !dateOk(b.date))
        return {status: 'invalid', added: 0, skipped: 0, days: []};
      if (!byDate.has(b.date)) byDate.set(b.date, []);
      byDate.get(b.date).push(b);
    }
    let added = 0, skipped = 0;
    const days = [];
    for (const date of [...byDate.keys()].sort()) {
      const r = await this.append(date, byDate.get(date));
      days.push({date, status: r.status, added: r.added ?? 0,
        skipped: r.skipped ?? 0, ...(r.code ? {code: r.code} : {})});
      added += r.added ?? 0; skipped += r.skipped ?? 0;
    }
    const bad = days.filter(d => d.status !== 'ok');
    return {status: bad.length ? (added || skipped ? 'partial' : bad[0].status)
      : 'ok', added, skipped, days};
  }
  #appendSync(date, bars) {
    if (!dateOk(date) || !Array.isArray(bars) || !bars.length || bars.length > 10000)
      return {status: 'invalid', added: 0, skipped: 0};
    for (const b of bars) {
      if (!b || typeof b !== 'object' || Array.isArray(b) ||
          !CODE_RE.test(b.code ?? '') || b.date !== date ||
          !(Number.isFinite(b.open) && b.open > 0 &&
            Number.isFinite(b.high) && b.high > 0 &&
            Number.isFinite(b.low) && b.low > 0 &&
            Number.isFinite(b.close) && b.close > 0) ||
          !Number.isFinite(b.volume) || b.volume < 0 ||
          b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close))
        return {status: 'invalid', added: 0, skipped: 0};
      // 判定真源：精确已知形状（7 键全原始值且已逐项验域）走
      // 快速路径——全市场实测逐根 payloadRejection 约 0.9ms/根，
      // 5582 只单日约 5 秒不可用；任一额外键/嵌套值即完整走
      // 真源，拒绝信封（ok:false 等）仍整批 invalid 不洗白。
      // 精确形状被真源接受由专项测试钉死。
      let keyCount = 0, exactShape = true;
      for (const k in b) { keyCount++; if (!BAR_KEYS.has(k)) exactShape = false; }
      if (keyCount !== BAR_KEYS.size || !exactShape) {
        if (payloadRejection(b))
          return {status: 'invalid', added: 0, skipped: 0};
      }
    }
    const isNew = !this.#partitions.has(date);
    const part = this.#partitions.get(date) ??
      {cols: Object.fromEntries(COLUMNS.map(c => [c, []])), index: new Map(),
       checksum: null};
    // 先全量冲突预检，任一异值整批拒绝、零写入（不部分落盘）。
    let skipped = 0;
    const fresh = [];
    const seen = new Map();
    for (const b of bars) {
      const prior = seen.get(b.code) ??
        (part.index.has(b.code)
          ? Object.fromEntries(COLUMNS.map(c => [c, part.cols[c][part.index.get(b.code)]]))
          : null);
      if (prior) {
        if (COLUMNS.some(c => prior[c] !== b[c]))
          return {status: 'conflict', added: 0, skipped: 0, code: b.code};
        skipped++;
      } else { seen.set(b.code, b); fresh.push(b); }
    }
    for (const b of fresh) {
      part.index.set(b.code, part.cols.code.length);
      for (const c of COLUMNS) part.cols[c].push(b[c]);
    }
    if (fresh.length) { part.checksum = null; part.sortedChecksum = null; }
    this.#partitions.set(date, part);
    if (isNew) this.#sortedDates = null;
    return {status: 'ok', added: fresh.length, skipped,
      partitionRows: part.cols.code.length, checksum: part.checksum};
  }
  #checksum(part) {
    if (part.checksum == null) part.checksum = fingerprint(part.cols);
    return part.checksum;
  }
  // 内容校验和（按代码排序）：行序不影响——追加序、同步整档
  // 恢复序、异步分片合并序同内容同值，供数据版本戳使用；
  // 序列化完整性校验和仍按存储行序（#checksum）。懒算缓存。
  #sortedChecksum(part) {
    if (part.sortedChecksum == null) {
      const codes = part.cols.code;
      let sorted = true;
      for (let i = 1; i < codes.length; i++)
        if (codes[i - 1] > codes[i]) { sorted = false; break; }
      if (sorted) return part.sortedChecksum = this.#checksum(part);
      const order = codes.map((_, i) => i)
        .sort((x, y) => part.cols.code[x] < part.cols.code[y] ? -1 : 1);
      part.sortedChecksum = fingerprint(Object.fromEntries(
        COLUMNS.map(c => [c, order.map(i => part.cols[c][i])])));
    }
    return part.sortedChecksum;
  }
  #dates() {
    if (!this.#sortedDates)
      this.#sortedDates = [...this.#partitions.keys()].sort();
    return this.#sortedDates;
  }
  // 投影下推：只读请求列；缺分区/缺股如实 missing，不填零。
  query({code, from, to, columns = COLUMNS} = {}) {
    if (!CODE_RE.test(code ?? '') || !dateOk(from) || !dateOk(to) || from > to ||
        !Array.isArray(columns) || !columns.length ||
        !columns.every(c => COLUMNS.includes(c)))
      return {status: 'invalid', rows: []};
    const rows = [];
    for (const date of this.#dates()) {
      if (date < from || date > to) continue;
      const part = this.#partitions.get(date);
      const i = part.index.get(code);
      if (i === undefined) continue;
      const row = {date};
      for (const c of columns) row[c] = part.cols[c][i];
      rows.push(row);
    }
    return {status: rows.length ? 'ok' : 'missing', rows};
  }
  // 单日全市场截面（扫描供数）：投影列整列读出，缺分区 missing。
  queryDate(date, {columns = COLUMNS} = {}) {
    if (!dateOk(date) || !Array.isArray(columns) || !columns.length ||
        !columns.every(c => COLUMNS.includes(c)))
      return {status: 'invalid', date: date ?? null, rows: []};
    const part = this.#partitions.get(date);
    if (!part) return {status: 'missing', date, rows: []};
    const rows = new Array(part.cols.code.length);
    for (let i = 0; i < rows.length; i++) {
      const row = {date};
      for (const c of columns) row[c] = part.cols[c][i];
      rows[i] = row;
    }
    return {status: rows.length ? 'ok' : 'missing', date, rows,
      checksum: this.#checksum(part)};
  }
  // 数据版本戳：分区清单+行数+校验和的指纹，供物化缓存失效键；
  // 任一分区内容变化版本必变，旧派生结果永不命中。
  version() {
    return fingerprint(this.#dates().map(date => {
      const p = this.#partitions.get(date);
      return [date, p.cols.code.length, this.#sortedChecksum(p)];
    }));
  }
  partitions() {
    return this.#dates().map(date => {
      const p = this.#partitions.get(date);
      return {date, rows: p.cols.code.length, checksum: this.#checksum(p)};
    });
  }
  serialize() {
    return JSON.stringify({v: 1, partitions: this.#dates().map(date => {
      const p = this.#partitions.get(date);
      return {date, cols: p.cols, checksum: this.#checksum(p)};
    })});
  }
  // 单分区文档（异步适配器只写变更分区，不整档重写）：
  // cols 深拷贝，外部改动不污染库内分区。
  partitionDoc(date) {
    const p = this.#partitions.get(date);
    if (!p) return null;
    return {date, cols: Object.fromEntries(
      COLUMNS.map(c => [c, [...p.cols[c]]])),
      checksum: this.#checksum(p)};
  }
  // 载入/替换单分区：走 restore 同一校验（结构/类型/校验和），
  // 不合格拒绝且不改现有分区。供异步恢复与落盘失败回滚。
  loadPartition(doc) {
    const r = ColumnarHistoryStore.restore(
      JSON.stringify({v: 1, partitions: [doc]}));
    if (r.status !== 'ok') return false;
    const part = r.store.#partitions.get(doc.date);
    if (!part) return false;
    if (!this.#partitions.has(doc.date)) this.#sortedDates = null;
    this.#partitions.set(doc.date, part);
    return true;
  }
  // 直接载入列数据（异步分片恢复/回滚）：同 restore 类型与
  // 唯一性校验，但不做 JSON 往返（250 日恢复省一轮序列化）。
  loadCols(date, cols) {
    if (!dateOk(date) || !cols || typeof cols !== 'object' ||
        Object.keys(cols).length !== COLUMNS.length ||
        !COLUMNS.every(c => Array.isArray(cols[c])) ||
        new Set(COLUMNS.map(c => cols[c].length)).size !== 1 ||
        !cols.code.every(c => CODE_RE.test(c ?? '')) ||
        new Set(cols.code).size !== cols.code.length ||
        !COLUMNS.slice(1).every(c =>
          cols[c].every(x => Number.isFinite(x) && x >= 0)))
      return false;
    if (!this.#partitions.has(date)) this.#sortedDates = null;
    this.#partitions.set(date, {cols,
      index: new Map(cols.code.map((c, i) => [c, i])),
      checksum: null, sortedChecksum: null}); // 懒算，恢复不重复指纹
    return true;
  }
  dropPartition(date) {
    if (!this.#partitions.delete(date)) return false;
    this.#sortedDates = null;
    return true;
  }
  // 指定分片的列文档（单遍扫描，只拷贝分片行）：异步适配器
  // 只写变更分片、回滚只留变更分片旧态，避免整分区深拷贝。
  shardDocs(date, shards, shardOf) {
    const out = new Map();
    const p = this.#partitions.get(date);
    for (const shard of shards)
      out.set(shard, {date, shard,
        cols: Object.fromEntries(COLUMNS.map(c => [c, []])),
        checksum: null});
    if (p) {
      for (let i = 0; i < p.cols.code.length; i++) {
        const doc = out.get(shardOf(p.cols.code[i]));
        if (!doc) continue;
        for (const c of COLUMNS) doc.cols[c].push(p.cols[c][i]);
      }
    }
    for (const doc of out.values()) doc.checksum = fingerprint(doc.cols);
    return out;
  }
  // 恢复：结构严格校验（未知键即 invalid，不靠全量递归扫
  // 33 万数值）+ 信封走判定真源 + 分区校验和隔离损坏分区。
  static restore(text) {
    const store = new ColumnarHistoryStore();
    const quarantined = [];
    let doc;
    try { doc = JSON.parse(text); } catch { return {status: 'invalid', store, quarantined}; }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc) ||
        Object.keys(doc).some(k => !['v', 'partitions'].includes(k)) ||
        doc.v !== 1 || !Array.isArray(doc.partitions) ||
        payloadRejection({v: doc.v}))
      return {status: 'invalid', store, quarantined};
    for (const p of doc.partitions) {
      const colsOk = p && typeof p === 'object' && !Array.isArray(p) &&
        Object.keys(p).every(k => ['date', 'cols', 'checksum'].includes(k)) &&
        p.cols && typeof p.cols === 'object' &&
        Object.keys(p.cols).length === COLUMNS.length &&
        COLUMNS.every(c => Array.isArray(p.cols[c]));
      const lens = colsOk ? COLUMNS.map(c => p.cols[c].length) : [];
      // 红队 H3：restore 与 append 同域校验——自算校验和对得上
      // 也不能让不可能 K 线（open:0/high:1/low:999/close:500）
      // 进历史库。OHLC 须正数且 low<=开/收<=high、量>=0、
      // 分区非空；不合格分区隔离，不拖垮其他分区。
      const domainOk = colsOk && lens[0] > 0 &&
        p.cols.code.every(c => CODE_RE.test(c ?? '')) &&
        p.cols.code.every((_, i) => {
          const o = p.cols.open[i], h = p.cols.high[i],
            l = p.cols.low[i], cl = p.cols.close[i],
            v = p.cols.volume[i];
          return [o, h, l, cl].every(x => Number.isFinite(x) && x > 0) &&
            Number.isFinite(v) && v >= 0 &&
            l <= Math.min(o, cl) && h >= Math.max(o, cl);
        });
      const typesOk = domainOk;
      if (!colsOk || !typesOk || !dateOk(p.date) ||
          new Set(lens).size !== 1 || fingerprint(p.cols) !== p.checksum) {
        quarantined.push(p?.date ?? null); continue;
      }
      const index = new Map(p.cols.code.map((c, i) => [c, i]));
      if (index.size !== p.cols.code.length ||
          store.#partitions.has(p.date)) { quarantined.push(p.date); continue; }
      store.#partitions.set(p.date, {cols: p.cols, index,
        checksum: p.checksum, sortedChecksum: null});
    }
    return {status: quarantined.length ? 'partial' : 'ok', store, quarantined};
  }
}
export const STORAGE_SNAPSHOT_COLUMNS = COLUMNS;

// ---- 16再下一波：历史库持久化适配器（宿主注入 storage）----
// 口径与账本26/p1b82 一致：注入 localStorage 式适配器
// （getItem/setItem）即刷新/重启恢复，分区校验和逐个核验、
// 损坏分区隔离登记且原文保留不被后续写入抹掉；未注入明示
// memory-only、persisted 恒 false，不冒充跨刷新。落盘失败
// （配额/超上限）整批回滚到写前状态并如实报
// persistence-failed，不留「内存有、盘上无」的假历史；
// 存储被另一实例改动（分歧）拒绝覆盖、实例毒化须重建。
export function createHistoryMemoryStorage() {
  const m = new Map();
  return {getItem: k => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); }};
}
const persistentHistoryStores = new WeakSet();
export const isPersistentHistoryStore = v =>
  !!v && typeof v === 'object' && persistentHistoryStores.has(v);

export function createPersistentHistoryStore(rawOpts = {}) {
  const opts = rawOpts && typeof rawOpts === 'object' &&
    !Array.isArray(rawOpts) ? rawOpts : {};
  const storage = opts.storage ?? null;
  const injected = !!storage && typeof storage.getItem === 'function' &&
    typeof storage.setItem === 'function';
  if (storage && !injected)
    throw new Error('history-storage-adapter-invalid');
  const adapter = injected ? storage : createHistoryMemoryStorage();
  const storageKey = (typeof opts.storageKey === 'string' &&
    opts.storageKey ? opts.storageKey.slice(0, 128) : null) ??
    'fayo-history-store-v1';
  // 同步适配器（localStorage 约 5MB）体积上限：超限拒绝落盘
  // 并回滚，不静默截断分区。宿主可按介质调高。
  const maxBytes = Number.isSafeInteger(opts.maxBytes) &&
    opts.maxBytes > 0 ? opts.maxBytes : 4_500_000;
  const persistence = injected ? 'injected-storage' : 'memory-only';

  let store = new ColumnarHistoryStore();
  let quarantined = [];       // 校验和/结构损坏分区日期（隔离登记）
  let quarantinedRaw = [];    // 损坏分区原文，写入时原样保留
  let corrupt = null;         // 整档不可读（fail-closed 不覆盖）
  let poisoned = null;        // 分歧后毒化，须以存储重建
  let lastRaw = null;         // 本实例最后确认的存储原文

  (function restore() {
    let raw;
    try { raw = adapter.getItem(storageKey); }
    catch { corrupt = 'storage-read-failed'; return; }
    if (raw === null || raw === undefined || raw === '') return;
    if (typeof raw !== 'string') {
      corrupt = 'storage-value-not-string'; return;
    }
    lastRaw = raw;
    const r = ColumnarHistoryStore.restore(raw);
    if (r.status === 'invalid') { corrupt = 'history-doc-invalid'; return; }
    store = r.store;
    quarantined = r.quarantined;
    if (quarantined.length) {
      // 保留损坏分区原文：后续 append 落盘时原样带回，
      // 不因写入新分区把隔离数据永久抹掉。已加载分区按
      // date+checksum 认领一份，其余（含重复日）皆保留。
      try {
        const doc = JSON.parse(raw);
        const loaded = new Map(store.partitions()
          .map(p => [`${p.date}#${p.checksum}`, 1]));
        quarantinedRaw = (Array.isArray(doc?.partitions)
          ? doc.partitions : []).filter(p => {
            const k = `${p?.date}#${p?.checksum}`;
            if (loaded.has(k)) { loaded.delete(k); return false; }
            return true;
          });
      } catch { quarantinedRaw = []; }
    }
  })();

  const diverged = () => {
    try { return (adapter.getItem(storageKey) ?? null) !== lastRaw; }
    catch { return true; }
  };
  const blockedState = () => corrupt ? 'corrupt'
    : poisoned ? 'poisoned' : null;
  // 读/写前守卫：整档损坏、毒化、或存储已被外部改动一律
  // fail-closed，不回显旧内存态、不覆盖他人数据。
  const guard = () => {
    if (corrupt || poisoned) return blockedState();
    if (diverged()) { poisoned = 'history-diverged-external-write'; return 'poisoned'; }
    return null;
  };
  const serializeAll = () => {
    if (!quarantinedRaw.length) return store.serialize();
    const doc = JSON.parse(store.serialize());
    doc.partitions.push(...quarantinedRaw);
    return JSON.stringify(doc);
  };
  let tail = Promise.resolve();
  const enqueue = run => {
    const p = tail.then(run, run);
    tail = p.then(() => {}, () => {});
    return p;
  };
  const mutate = (apply, empty) => enqueue(async () => {
    const blocked = guard();
    if (blocked) return {...empty, status: blocked, persisted: false,
      persistence, error: corrupt ?? poisoned};
    const backup = serializeAll();
    const r = await apply(store);
    if (!(r.added > 0))
      return {...r, persisted: injected && r.status !== 'invalid' &&
        r.status !== 'conflict', persistence};
    // 落盘前再查分歧：追加排队期间另一实例已写盘则拒绝覆盖。
    if (diverged()) {
      poisoned = 'history-diverged-external-write';
      store = ColumnarHistoryStore.restore(backup).store;
      return {...r, status: 'persistence-failed', persisted: false,
        persistence, error: poisoned};
    }
    const raw = serializeAll();
    try {
      if (raw.length > maxBytes)
        throw new Error('history-storage-too-large');
      adapter.setItem(storageKey, raw);
    } catch (e) {
      // 回滚整批：内存态与盘上一致，刷新前后同口径。
      store = ColumnarHistoryStore.restore(backup).store;
      return {...r, status: 'persistence-failed', persisted: false,
        persistence, error: String(e?.message || e).slice(0, 120)};
    }
    lastRaw = raw;
    return {...r, persisted: injected, persistence,
      storedChars: raw.length};
  });

  const api = Object.freeze({
    append: (date, bars) => mutate(s => s.append(date, bars),
      {added: 0, skipped: 0}),
    appendBars: bars => mutate(s => s.appendBars(bars),
      {added: 0, skipped: 0, days: []}),
    query: q => {
      const blocked = guard();
      return blocked ? {status: blocked, rows: []} : store.query(q);
    },
    queryDate: (date, o) => {
      const blocked = guard();
      return blocked ? {status: blocked, date: date ?? null, rows: []}
        : store.queryDate(date, o);
    },
    partitions: () => guard() ? [] : store.partitions(),
    version: () => guard() ? null : store.version(),
    status: () => {
      const blocked = guard();
      const parts = blocked ? [] : store.partitions();
      return {persistence, durable: injected, storageKey,
        state: blocked ?? (quarantined.length ? 'partial' : 'ready'),
        ...(corrupt ? {corruptReason: corrupt} : {}),
        ...(poisoned ? {poisonedReason: poisoned} : {}),
        quarantined: [...quarantined],
        partitions: parts.length,
        rows: parts.reduce((n, p) => n + p.rows, 0),
        version: blocked ? null : store.version(),
        storedChars: lastRaw?.length ?? 0, maxBytes};
    },
  });
  persistentHistoryStores.add(api);
  return api;
}

// ---- 16再下一波：全市场规模实测结论驱动的异步分片适配器 ----
// 实测（5582 只/日，合成确定性样本，详见凭据）：单日列式 JSON
// 约 0.23–0.28M 字符，20 日即超 localStorage 约 4.5M 上限，
// 250 日约 60M 字符；同步整档适配器每次追加重写全档（备份+
// 落盘两次序列化），不可扩展到全市场历史。异步适配器改为
// 按「交易日 × 16 分片（代码数值取模）」分记录落盘：
// 全市场单日追加只写当日 16 分片，单股多日回填只写每日期
// 命中的 1 个分片（约单日体积 1/16），两级清单（根清单列
// 日期、日期清单列分片校验和/行数/字符数）为提交点，先写
// 分片后写清单，崩溃留下的孤儿分片不被清单引用即不生效。
// 损坏分片隔离登记（其余分片可用），触碰隔离分片的追加
// 拒绝，原文不被覆盖；清单损坏 fail-closed 不覆盖；外部
// 改动清单（分歧）毒化须重建。IndexedDB 只是异步 KV 介质
// 之一，配额由浏览器/磁盘决定，超 maxStoredChars 如实拒绝。
export const HISTORY_SHARDS = 16;
const shardOf = code => Number(code) % HISTORY_SHARDS;

export function createAsyncHistoryMemoryStorage() {
  const m = new Map();
  return {getItem: async k => m.has(k) ? m.get(k) : null,
    setItem: async (k, v) => { m.set(k, String(v)); },
    removeItem: async k => { m.delete(k); }};
}

// IndexedDB 异步 KV 适配器：单 objectStore 存字符串记录。
// indexedDB 不可用抛 history-indexeddb-unavailable，调用方
// 可回退同步 localStorage 适配器；打开被阻塞/超时同样抛错
// 不无限等待。真机配额/隐私模式须实测，本层不冒充。
export function createIndexedDbHistoryStorage({indexedDB: idb,
  dbName = 'fayo-history', storeName = 'records',
  openTimeoutMs = 3000} = {}) {
  const factory = idb ?? globalThis.indexedDB;
  if (!factory || typeof factory.open !== 'function')
    throw new Error('history-indexeddb-unavailable');
  let dbPromise = null;
  const open = () => dbPromise ??= new Promise((resolve, reject) => {
    let req;
    try { req = factory.open(dbName, 1); }
    catch (e) { dbPromise = null; return reject(e); }
    const timer = setTimeout(() => {
      dbPromise = null;
      reject(new Error('history-indexeddb-open-timeout'));
    }, openTimeoutMs);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(storeName))
        req.result.createObjectStore(storeName);
    };
    req.onsuccess = () => { clearTimeout(timer); resolve(req.result); };
    req.onerror = () => {
      clearTimeout(timer); dbPromise = null;
      reject(req.error ?? new Error('history-indexeddb-open-failed'));
    };
    req.onblocked = () => {
      clearTimeout(timer); dbPromise = null;
      reject(new Error('history-indexeddb-open-blocked'));
    };
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req?.result ?? null);
      tx.onerror = () =>
        reject(tx.error ?? new Error('history-indexeddb-tx-failed'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('history-indexeddb-tx-aborted'));
    });
  };
  return Object.freeze({
    kind: 'indexeddb',
    open: async () => { await open(); },
    getItem: async k => {
      const v = await run('readonly', s => s.get(k));
      return v === undefined ? null : v;
    },
    setItem: async (k, v) => { await run('readwrite', s => s.put(String(v), k)); },
    removeItem: async k => { await run('readwrite', s => s.delete(k)); },
  });
}

export async function createAsyncPersistentHistoryStore(rawOpts = {}) {
  const opts = rawOpts && typeof rawOpts === 'object' &&
    !Array.isArray(rawOpts) ? rawOpts : {};
  const storage = opts.storage ?? null;
  const injected = !!storage && typeof storage.getItem === 'function' &&
    typeof storage.setItem === 'function';
  if (storage && !injected)
    throw new Error('history-storage-adapter-invalid');
  // 介质打开失败（IndexedDB 不可用/阻塞）向上抛，调用方回退；
  // 打开成功后的数据损坏走 corrupt 状态 fail-closed，不回退覆盖。
  if (injected && typeof storage.open === 'function') await storage.open();
  const adapter = injected ? storage : createAsyncHistoryMemoryStorage();
  const storageKey = (typeof opts.storageKey === 'string' &&
    opts.storageKey ? opts.storageKey.slice(0, 128) : null) ??
    'fayo-history-store-v2';
  const maxStoredChars = Number.isSafeInteger(opts.maxStoredChars) &&
    opts.maxStoredChars > 0 ? opts.maxStoredChars : 200_000_000;
  const persistence = injected
    ? (storage.kind === 'indexeddb' ? 'indexeddb' : 'async-storage')
    : 'memory-only';
  const rootKey = `${storageKey}:manifest`;
  const dateKey = date => `${storageKey}:m:${date}`;
  const shardKey = (date, shard) => `${storageKey}:p:${date}:${shard}`;

  let store = new ColumnarHistoryStore();
  let quarantined = [];        // 'date:shard' 隔离登记
  const quarantinedSet = new Set();
  let corrupt = null;
  let poisoned = null;
  let migrated = false;
  let rootRaw = null;
  const dateRaw = new Map();   // date -> 日期清单原文
  const dateMeta = new Map();  // date -> {shard: {checksum,rows,chars}}
  let storedChars = 0;

  const recount = () => {
    storedChars = (rootRaw?.length ?? 0) +
      [...dateRaw.values()].reduce((n, r) => n + r.length, 0) +
      [...dateMeta.values()].reduce((n, shards) => n +
        Object.values(shards).reduce((m, s) => m + (s.chars ?? 0), 0), 0);
  };

  async function restore() {
    let raw;
    try { raw = await adapter.getItem(rootKey); }
    catch { corrupt = 'storage-read-failed'; return; }
    if (raw === null || raw === undefined || raw === '') {
      // 旧同步整档迁移：仅当异步库为空且宿主传入旧原文；
      // 旧档保留不删，迁移写分片+清单，失败如实 corrupt。
      if (typeof opts.legacyRaw === 'string' && opts.legacyRaw) {
        const r = ColumnarHistoryStore.restore(opts.legacyRaw);
        if (r.status === 'invalid') { corrupt = 'legacy-doc-invalid'; return; }
        store = r.store;
        quarantined = r.quarantined.map(d => `${d}:legacy`);
        quarantined.forEach(q => quarantinedSet.add(q));
        migrated = true;
        try { await persistDates(store.partitions().map(p => p.date)); }
        catch { corrupt = 'legacy-migration-write-failed'; }
      }
      return;
    }
    if (typeof raw !== 'string') { corrupt = 'storage-value-not-string'; return; }
    let root;
    try { root = JSON.parse(raw); } catch { corrupt = 'manifest-invalid'; return; }
    if (!root || root.v !== 2 || !Array.isArray(root.dates) ||
        !root.dates.every(d => dateOk(d)) ||
        new Set(root.dates).size !== root.dates.length) {
      corrupt = 'manifest-invalid'; return;
    }
    rootRaw = raw;
    for (const date of root.dates) {
      let draw;
      try { draw = await adapter.getItem(dateKey(date)); }
      catch { corrupt = 'storage-read-failed'; return; }
      let meta;
      try { meta = JSON.parse(draw); } catch { meta = null; }
      if (!meta || meta.v !== 2 || meta.date !== date ||
          !meta.shards || typeof meta.shards !== 'object') {
        corrupt = 'date-manifest-invalid'; return;
      }
      dateRaw.set(date, draw);
      dateMeta.set(date, meta.shards);
      const cols = Object.fromEntries(COLUMNS.map(c => [c, []]));
      for (const [shardText, info] of Object.entries(meta.shards)) {
        const shard = Number(shardText);
        let sraw = null;
        try { sraw = await adapter.getItem(shardKey(date, shard)); }
        catch { sraw = null; }
        let doc = null;
        try { doc = JSON.parse(sraw); } catch { doc = null; }
        const ok = doc && doc.date === date && doc.shard === shard &&
          doc.cols && COLUMNS.every(c => Array.isArray(doc.cols[c])) &&
          new Set(COLUMNS.map(c => doc.cols[c].length)).size === 1 &&
          doc.cols.code.every(c => CODE_RE.test(c ?? '') &&
            shardOf(c) === shard) &&
          fingerprint(doc.cols) === doc.checksum &&
          doc.checksum === info?.checksum &&
          doc.cols.code.length === info?.rows &&
          Number.isSafeInteger(info?.chars) && info.chars > 0;
        if (!ok) {
          quarantined.push(`${date}:${shard}`);
          quarantinedSet.add(`${date}:${shard}`);
          continue;
        }
        for (const c of COLUMNS) cols[c].push(...doc.cols[c]);
      }
      if (cols.code.length &&
          !store.loadCols(date, cols)) {
        corrupt = 'partition-merge-invalid'; return;
      }
    }
    recount();
  }

  // 写指定日期的全部非空分片+日期清单，最后写根清单（提交点）。
  // 调用前内存 store 已是目标态；失败由调用方回滚内存并尽力
  // 恢复旧记录。返回本次写入字符数。
  async function persistDates(dates, onlyShards = null) {
    let written = 0;
    const newDateRaw = new Map();
    const newDateMeta = new Map();
    for (const date of dates) {
      const shards = {...(dateMeta.get(date) ?? {})};
      const wanted = onlyShards?.get(date) ??
        new Set(Array.from({length: HISTORY_SHARDS}, (_, i) => i));
      const docs = store.shardDocs(date, wanted, shardOf);
      for (const shard of wanted) {
        if (quarantinedSet.has(`${date}:${shard}`)) continue; // 原文保留
        const doc = docs.get(shard);
        if (!doc.cols.code.length) {
          if (shards[shard]) {
            await adapter.removeItem?.(shardKey(date, shard));
            delete shards[shard];
          }
          continue;
        }
        if (shards[shard]?.checksum === doc.checksum) continue;
        const raw = JSON.stringify(doc);
        await adapter.setItem(shardKey(date, shard), raw);
        written += raw.length;
        shards[shard] = {checksum: doc.checksum,
          rows: doc.cols.code.length, chars: raw.length};
      }
      const draw = JSON.stringify({v: 2, date, shards});
      if (draw !== dateRaw.get(date)) {
        await adapter.setItem(dateKey(date), draw);
        written += draw.length;
      }
      newDateRaw.set(date, draw);
      newDateMeta.set(date, shards);
    }
    const allDates = [...new Set([...dateMeta.keys(), ...dates])].sort();
    const newRootRaw = JSON.stringify({v: 2, dates: allDates});
    if (newRootRaw !== rootRaw) {
      await adapter.setItem(rootKey, newRootRaw);
      written += newRootRaw.length;
    }
    for (const [d, r] of newDateRaw) dateRaw.set(d, r);
    for (const [d, m] of newDateMeta) dateMeta.set(d, m);
    rootRaw = newRootRaw;
    recount();
    return written;
  }

  await restore();

  let tail = Promise.resolve();
  const enqueue = run => {
    const p = tail.then(run, run);
    tail = p.then(() => {}, () => {});
    return p;
  };
  const blockedState = () => corrupt ? 'corrupt'
    : poisoned ? 'poisoned' : null;

  const mutate = (apply, touched, empty) => enqueue(async () => {
    const blocked = blockedState();
    if (blocked) return {...empty, status: blocked, persisted: false,
      persistence, error: corrupt ?? poisoned};
    const touchedDates = [...touched.keys()];
    // 分歧检查：根/触碰日期清单被外部改动即毒化，不覆盖。
    try {
      if ((await adapter.getItem(rootKey) ?? null) !== rootRaw)
        throw new Error('diverged');
      for (const date of touchedDates)
        if ((await adapter.getItem(dateKey(date)) ?? null) !==
            (dateRaw.get(date) ?? null)) throw new Error('diverged');
    } catch {
      poisoned = 'history-diverged-external-write';
      return {...empty, status: 'poisoned', persisted: false,
        persistence, error: poisoned};
    }
    // 触碰隔离分片写入前拒绝：隔离原文不被新数据覆盖。
    for (const [date, shards] of touched)
      for (const shard of shards)
        if (quarantinedSet.has(`${date}:${shard}`))
          return {...empty, status: 'quarantined-partition',
            persisted: false, persistence,
            error: 'quarantined-shard-touch-refused'};
    // 回滚旧态只留触碰分片，不整分区深拷贝。
    const priorShards = new Map(touchedDates.map(date =>
      [date, store.shardDocs(date, touched.get(date), shardOf)]));
    const rollback = () => {
      for (const [date, shards] of touched) {
        const doc = store.partitionDoc(date);
        const cols = Object.fromEntries(COLUMNS.map(c => [c, []]));
        if (doc) for (let i = 0; i < doc.cols.code.length; i++) {
          if (shards.has(shardOf(doc.cols.code[i]))) continue;
          for (const c of COLUMNS) cols[c].push(doc.cols[c][i]);
        }
        for (const prior of priorShards.get(date).values())
          for (const c of COLUMNS) cols[c].push(...prior.cols[c]);
        if (cols.code.length)
          store.loadCols(date, cols);
        else store.dropPartition(date);
      }
    };
    const r = await apply(store);
    if (!(r.added > 0))
      return {...r, persisted: injected && r.status !== 'invalid' &&
        r.status !== 'conflict', persistence};
    const changedDates = r.days
      ? r.days.filter(d => d.added > 0).map(d => d.date)
      : touchedDates;
    const changedOnly = new Map(changedDates.map(date =>
      [date, touched.get(date) ?? new Set()]));
    try {
      const written = await persistDates(changedDates, changedOnly);
      if (storedChars > maxStoredChars)
        throw new Error('history-storage-too-large');
      return {...r, persisted: injected, persistence,
        storedChars, writtenChars: written};
    } catch (e) {
      rollback();
      // 尽力把盘上分片/清单恢复到写前（内存已回滚）；恢复
      // 失败则毒化，刷新后以盘上清单为准不冒充一致。
      try { await persistDates(changedDates, changedOnly); }
      catch { poisoned = 'history-rollback-write-failed'; }
      return {...r, status: poisoned ? 'poisoned' : 'persistence-failed',
        persisted: false, persistence,
        error: String(e?.message || e).slice(0, 120)};
    }
  });
  const touchedOf = (bars, fixedDate = null) => {
    const touched = new Map();
    if (Array.isArray(bars)) for (const b of bars) {
      const date = fixedDate ?? b?.date;
      if (!dateOk(date) || !CODE_RE.test(b?.code ?? '')) continue;
      if (!touched.has(date)) touched.set(date, new Set());
      touched.get(date).add(shardOf(b.code));
    }
    return touched;
  };

  const api = Object.freeze({
    append: (date, bars) => mutate(s => s.append(date, bars),
      touchedOf(bars, date), {added: 0, skipped: 0}),
    appendBars: bars => mutate(s => s.appendBars(bars),
      touchedOf(bars), {added: 0, skipped: 0, days: []}),
    query: q => blockedState()
      ? {status: blockedState(), rows: []} : store.query(q),
    queryDate: (date, o) => blockedState()
      ? {status: blockedState(), date: date ?? null, rows: []}
      : store.queryDate(date, o),
    partitions: () => blockedState() ? [] : store.partitions(),
    version: () => blockedState() ? null : store.version(),
    status: () => {
      const blocked = blockedState();
      const parts = blocked ? [] : store.partitions();
      return {persistence, durable: injected, storageKey,
        state: blocked ?? (quarantined.length ? 'partial' : 'ready'),
        ...(corrupt ? {corruptReason: corrupt} : {}),
        ...(poisoned ? {poisonedReason: poisoned} : {}),
        ...(migrated ? {migratedFromLegacy: true} : {}),
        quarantined: [...quarantined],
        partitions: parts.length,
        rows: parts.reduce((n, p) => n + p.rows, 0),
        version: blocked ? null : store.version(),
        storedChars, maxStoredChars, shards: HISTORY_SHARDS};
    },
  });
  persistentHistoryStores.add(api);
  return api;
}

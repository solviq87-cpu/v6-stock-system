// muse-distill-core.mjs — 成熟开源技术蒸馏·净室独立实现（2026-12-19）
// 借鉴机制（不复制代码）：AlphaSift分层漏斗/stale语义、stock-data-hub
// 路由信封(无许可证仅设计)、Qlib滚动样本外/purge、LEAN时间前沿、
// Freqtrade截断不变性、vectorbt唯一参数缓存、Polars/DuckDB清单水位哈希、
// vn.py事前风控链、TA-Lib预热丢弃。许可证清单见
// docs/validation/fayo-open-source-distill-20261219.md
// 红线：缺失=未判定不填零、stale/超15秒阻断即时决策、未来数据拦截。
import { payloadRejection } from './muse-wiring-state.mjs';
import { materializedCacheParams }
  from './muse-storage-snapshot.mjs';

export const DISTILL_SOURCES = Object.freeze([
  { id:'alphasift', license:'Apache-2.0', use:'adapt', mechanism:'cascade-funnel+stale-semantics' },
  { id:'stock-data-hub', license:'none', use:'design-only-clean-room', mechanism:'route-envelope' },
  { id:'qlib', license:'MIT', use:'adapt', mechanism:'rolling-oos-purge-embargo' },
  { id:'vnpy', license:'MIT', use:'adapt', mechanism:'pre-trade-rule-chain' },
  { id:'rqalpha', license:'noncommercial-custom', use:'design-only', mechanism:'a-share-matcher-shape' },
  { id:'backtrader', license:'GPL-3.0', use:'design-only', mechanism:'resample-replay-shape' },
  { id:'vectorbt', license:'Apache-2.0+CommonsClause', use:'design-only', mechanism:'unique-param-cache' },
  { id:'lean', license:'Apache-2.0', use:'adapt', mechanism:'frontier+virtual-clock+risk-target' },
  { id:'freqtrade', license:'GPL-3.0', use:'design-only', mechanism:'truncation-invariance' },
  { id:'ta-lib', license:'BSD-3-Clause', use:'shadow-compare', mechanism:'warmup-peek' },
  { id:'tulip', license:'LGPL-3.0', use:'offline-compare-only', mechanism:'batch-indicator' },
  { id:'polars-duckdb-parquet', license:'MIT/MIT/Apache-2.0', use:'adapt', mechanism:'manifest-watermark-hash' },
  { id:'mootdx-akshare-efinance', license:'MIT-code-only', use:'design-only', mechanism:'empty-typing-pagination-proof' },
]);

// 统一快照信封校验：字段齐全才可进决策；stale/未来/拒绝一律阻断。
export function validateSnapshot(env = {}, { nowMs = Date.now(), maxAgeMs = 15000 } = {}) {
  const rej = payloadRejection(env);
  if (rej) return { ok:false, state:'rejected', reason:String(rej) };
  const asOf = env.asOfMs ?? env.as_of_ms ?? null;
  if (!env.source || asOf == null || !Number.isFinite(asOf))
    return { ok:false, state:'missing', reason:'source/asOfMs缺失，未判定' };
  if (asOf > nowMs) return { ok:false, state:'future', reason:'数据时点在未来，拦截' };
  if (env.availableAtMs != null && env.availableAtMs > nowMs)
    return { ok:false, state:'future', reason:'availableAt未到，拦截未来函数' };
  const ageMs = nowMs - asOf;
  if (env.stale === true || ageMs > maxAgeMs)
    return { ok:false, state:'stale', ageMs, reason:'陈旧/超龄，仅可降级展示不发信号' };
  return { ok:true, state:'fresh', ageMs, source:env.source,
    quality: env.quality ?? 'native', snapshotVersion: env.snapshotVersion ?? null };
}

// 级联筛选：先便宜后昂贵；缺失=unknown保留待判定，不当未命中淘汰。
// stage 契约：{ id, test(row)=>true命中|false未命中|null缺失,
//   fields?/requires?: 声明依赖字段，缺失时不调用 test 直接未判定,
//   optionalFields?: 明确可选字段，缺失不算未判定（test 自行处理） }
// 未声明 fields 时用 Proxy 追踪 test 实际访问的顶层字段：访问到
// 缺失字段（不存在/undefined/null/NaN，0/false/'' 是真实值不算缺失）
// 即证据不完整——无论 test 返回 true/false 一律保留标 unknown，
// 杜绝朴素谓词（如 r.turnoverPct>=5 对缺字段返回 false）把缺失
// 当未命中淘汰。test 抛错/返回非三态值同样保留未判定，不淘汰、
// 不中断整轮扫描。任一级缺失后，后续命中也不升级为 hit。
const CASCADE_IGNORE_KEYS = new Set(['then', 'toJSON', 'constructor',
  'prototype', '__proto__', 'hasOwnProperty', 'isPrototypeOf',
  'propertyIsEnumerable', 'toString', 'valueOf', 'toLocaleString']);
const isMissingValue = v => v === undefined || v === null
  || (typeof v === 'number' && Number.isNaN(v));

export function cascadeScreen(rows = [], stages = []) {
  let alive = (Array.isArray(rows) ? rows : [])
    .map(r => ({ row:r, verdict:'unknown', reasons:[], missing:[] }));
  const funnel = [];
  for (const st of (Array.isArray(stages) ? stages : [])) {
    const stageId = st?.id ?? 'stage';
    const declared = [...(Array.isArray(st?.fields) ? st.fields : []),
      ...(Array.isArray(st?.requires) ? st.requires : []),
      ...(Array.isArray(st?.requiredFields) ? st.requiredFields : [])]
      .filter(f => typeof f === 'string' && f);
    const optional = new Set(Array.isArray(st?.optionalFields)
      ? st.optionalFields : []);
    const next = [];
    for (const it of alive) {
      const row = it.row;
      const retainUnknown = (reason, missingFields = []) => next.push({
        ...it, verdict:'unknown', reasons:[...it.reasons, reason],
        missing: missingFields.length
          ? [...it.missing, { stage:stageId, fields:missingFields }]
          : it.missing });
      if (!row || typeof row !== 'object' || typeof st?.test !== 'function') {
        retainUnknown(stageId + (!row || typeof row !== 'object'
          ? ':missing:row' : ':invalid-stage'),
          !row || typeof row !== 'object' ? ['row'] : []);
        continue;
      }
      const declaredMissing = [...new Set(declared)]
        .filter(f => !optional.has(f) && isMissingValue(row[f]));
      if (declaredMissing.length) {
        retainUnknown(`${stageId}:missing:${declaredMissing.join(',')}`,
          declaredMissing);
        continue;
      }
      const accessedMissing = new Set();
      const tracked = new Proxy(row, {
        get(target, key, receiver) {
          const v = Reflect.get(target, key, receiver);
          if (typeof key === 'string' && !optional.has(key)
            && !CASCADE_IGNORE_KEYS.has(key) && isMissingValue(v)
            && typeof v !== 'function')
            accessedMissing.add(key);
          return v;
        },
        has(target, key) {
          const present = Reflect.has(target, key);
          if (!present && typeof key === 'string' && !optional.has(key)
            && !CASCADE_IGNORE_KEYS.has(key))
            accessedMissing.add(key);
          return present;
        },
      });
      let v, threw = false;
      try { v = st.test(tracked); } catch { threw = true; }
      const missingFields = [...accessedMissing];
      if (missingFields.length) {
        retainUnknown(`${stageId}:missing:${missingFields.join(',')}`,
          missingFields);
      } else if (threw) {
        retainUnknown(stageId + ':error');
      } else if (v === true) {
        next.push({ ...it,
          verdict: it.missing.length ? 'unknown' : 'hit',
          reasons:[...it.reasons, stageId + ':hit'] });
      } else if (v === false) {
        // 字段齐全的真未命中才淘汰，记录在 funnel，不进下一级
      } else if (v === null || v === undefined) {
        retainUnknown(stageId + ':missing');
      } else {
        retainUnknown(stageId + ':invalid-verdict');
      }
    }
    funnel.push({ stage:stageId, in:alive.length, out:next.length,
      eliminated:alive.length - next.length });
    alive = next;
  }
  return { survivors:alive, funnel };
}

// @deprecated legacy（重叠裁决3，2026-12-19）：供数/扫描结果
// 缓存唯一口径为 muse-storage-snapshot.mjs 的 MaterializedCache
// （有界 LRU、版本+参数指纹失效、stale 只标记、拒绝信封不入
// 缓存）。本函数仅限纯函数 memo 兼容既有测试，禁接供数/扫描/
// 正式入口；已加容量上限 LRU（原无界 Map 长跑无限增长）。
// 待中央确认无生产消费后删除（删除前全仓搜消费者）。
export const UNIQUE_PARAM_CACHE_LEGACY = Object.freeze({
  legacy: true, formalEntryAllowed: false, countsAsReal: false,
  replacement: 'muse-storage-snapshot.MaterializedCache',
  reason: '重叠裁决3：供数/扫描缓存统一16号MaterializedCache',
});
export function createUniqueParamCache(compute, { maxEntries = 512 } = {}) {
  const cap = Number.isSafeInteger(maxEntries) && maxEntries > 0
    ? maxEntries : 512;
  const cache = new Map(); let hits = 0, misses = 0;
  return {
    get(keyParts, ...args) {
      const k = JSON.stringify(keyParts);
      if (cache.has(k)) {
        hits++; const v = cache.get(k);
        cache.delete(k); cache.set(k, v); // LRU 刷新
        return v;
      }
      misses++; const v = compute(...args); cache.set(k, v);
      while (cache.size > cap) cache.delete(cache.keys().next().value);
      return v;
    },
    stats: () => ({ size:cache.size, hits, misses, maxEntries:cap,
      legacy:true, formalEntryAllowed:false, countsAsReal:false,
      replacement: UNIQUE_PARAM_CACHE_LEGACY.replacement }),
    clear: () => cache.clear(),
  };
}

// 清单+水位+哈希（Polars/DuckDB/Parquet数据工程四件套的JS等价）。
export function contentHash(str) {
  let h = 0x811c9dc5;
  for (let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h,0x01000193); }
  return (h>>>0).toString(16).padStart(8,'0');
}
// 重叠裁决3：新代码用 cacheParams（=16号 materializedCacheParams）
// 把 schema/adjust/factorVersion/indicatorVersion/poolVersion
// 折入 MaterializedCache 的 params 指纹，dataset/version 分别传
// 数据集与快照版本，不再拼第二种键。
export const cacheParams = materializedCacheParams;
export const CACHE_KEY_LEGACY = Object.freeze({
  legacy: true, formalEntryAllowed: false, countsAsReal: false,
  replacement: 'muse-storage-snapshot.materializedCacheParams+MaterializedCache',
  reason: '重叠裁决3：cacheKey字段折入16号缓存参数指纹',
});
// @deprecated legacy：仅兼容既有测试，禁新调用方、禁供数/扫描/
// 正式入口。待中央确认无生产消费后删除。
export function cacheKey({ schema=1, snapshotId, adjust='raw', factorVersion=0,
  indicatorVersion=1, params={}, poolVersion=0 } = {}) {
  return ['v'+schema, snapshotId, adjust, 'f'+factorVersion,
    'i'+indicatorVersion, contentHash(JSON.stringify(params)), 'p'+poolVersion].join('|');
}
export class ManifestWatermark {
  constructor(){ this.partitions = new Map(); this.watermark = null; }
  commit(part) { // 先校验后登记，最后才推进水位；重跑幂等
    if (!part?.id || !part.hash || part.rows == null)
      return { ok:false, reason:'分区缺id/hash/rows，拒绝提交' };
    const prev = this.partitions.get(part.id);
    if (prev && prev.hash === part.hash) return { ok:true, idempotent:true };
    this.partitions.set(part.id, { ...part });
    if (part.through && (!this.watermark || part.through > this.watermark))
      this.watermark = part.through;
    return { ok:true, idempotent:false, watermark:this.watermark };
  }
  changed(id, hash){ const p=this.partitions.get(id); return !p || p.hash!==hash; }
}

// 截断不变性+未来扰动（Freqtrade/Qlib思想）：fn(rows,cutIdx) 在T日输出
// 不得受T后数据影响。perturb 可选：把未来行替换为极端值再比。
export function truncationInvariance(fn, rows, cutIdx, perturb = null) {
  const full = fn(rows, cutIdx);
  const trunc = fn(rows.slice(0, cutIdx+1), cutIdx);
  const eq = JSON.stringify(full) === JSON.stringify(trunc);
  let perturbEq = null;
  if (perturb) {
    const mutated = rows.map((r,i)=> i>cutIdx ? perturb(r,i) : r);
    perturbEq = JSON.stringify(full) === JSON.stringify(fn(mutated, cutIdx));
  }
  return { ok: eq && perturbEq !== false, truncationEq:eq, perturbEq,
    state: eq && perturbEq !== false ? 'no-lookahead-evidence' : 'lookahead-suspected' };
}

// @deprecated legacy（重叠裁决2，2026-12-19）：样本外唯一口径为
// muse-distill14-strategy-calc.mjs 的 walkForwardSplits（可选
// validSize 并入三段、purge+embargo 双侧隔离、回完整日期数组、
// 非法入参 invalid）。本导出仅保留兼容既有测试，禁新调用方、
// 禁接正式入口（复盘/自动学习/因子样本外）；返回值恒带
// legacy/formalEntryAllowed:false 标记，正式入口见此标记必须
// 拒绝。待中央确认无生产消费后删除（删除前全仓搜消费者）。
// 有效切分逻辑保留不删；非法尺寸/step<=0（原死循环）/重复日期
// （原产重叠假切分）fail-closed 回空数组，不挂死不冒充。
export const ROLLING_OOS_SPLITS_LEGACY = Object.freeze({
  legacy: true, formalEntryAllowed: false, countsAsReal: false,
  replacement: 'muse-distill14-strategy-calc.walkForwardSplits',
  reason: '重叠裁决2：14号版为样本外唯一口径，core版仅兼容既有测试',
});
export function rollingOosSplits(dates = [], opts = {}) {
  const splits = [];
  Object.assign(splits, ROLLING_OOS_SPLITS_LEGACY);
  if (!opts || typeof opts !== 'object' || Array.isArray(opts)) return splits;
  const { train=120, valid=20, test=20, purge=2, step=20 } = opts;
  if (!Array.isArray(dates)
      || new Set(dates).size !== dates.length
      || ![train, valid, test, step].every(v => Number.isInteger(v) && v > 0)
      || !Number.isInteger(purge) || purge < 0)
    return splits;
  for (let s=0; s+train+purge+valid+purge+test <= dates.length; s+=step) {
    const tr=[s,s+train-1], va=[s+train+purge, s+train+purge+valid-1],
      te=[va[1]+purge+1, va[1]+purge+test];
    splits.push({ train:[dates[tr[0]],dates[tr[1]]],
      valid:[dates[va[0]],dates[va[1]]], test:[dates[te[0]],dates[te[1]]], purge });
  }
  return splits;
}

// @deprecated legacy（重叠裁决1，2026-12-19）：唯一事前风控门为
// muse-distill15-backtest-risk.mjs 的 preTradeRiskCheck，本函数独有
// 的快照新鲜门/停牌涨跌停/冻结扣减已以可选 ctx 并入 15 号版。
// 本导出仅保留兼容既有测试，禁新调用方、禁接正式入口（正式下单/
// 模拟/盘中决策）；返回值恒带 legacy/formalEntryAllowed:false 标记，
// 正式入口见此标记必须拒绝。待中央确认无生产消费后删除（删除前
// 全仓搜消费者）。有效检查逻辑保留不删，未知 side/畸形委托不再
// 零检查假放行。
export const PRE_TRADE_CHECK_LEGACY = Object.freeze({
  legacy: true, formalEntryAllowed: false, countsAsReal: false,
  replacement: 'muse-distill15-backtest-risk.preTradeRiskCheck',
  reason: '重叠裁决1：15号版为唯一事前风控门，core版仅兼容既有测试',
});
export function preTradeCheck(order = {}, ctx = {}) {
  if (!ctx || typeof ctx !== 'object') ctx = {};
  const checks = [];
  const deny = (id, reason) => checks.push({ id, pass:false, reason });
  const pass = id => checks.push({ id, pass:true });
  if (!['buy', 'sell'].includes(order?.side)
      || !Number.isSafeInteger(order?.qty) || order.qty <= 0
      || (order.side === 'buy'
        && (!Number.isFinite(order.price) || order.price <= 0)))
    deny('order-incomplete', '委托方向/数量/价格不完整，未判定不放行');
  if (ctx.snapshot) {
    const v = validateSnapshot(ctx.snapshot, ctx);
    v.ok ? pass('fresh-quote') : deny('fresh-quote', v.reason);
  }
  if (order.side==='sell') {
    const sellable = (ctx.dayStartSellable ?? 0) - (ctx.sellFrozen ?? 0);
    order.qty <= sellable ? pass('t1-sellable')
      : deny('t1-sellable', `可卖${sellable}<委托${order.qty}，T+1拦截`);
  }
  if (order.side==='buy') {
    const avail = (ctx.cash ?? 0) - (ctx.buyFrozen ?? 0);
    order.qty * (order.price ?? 0) <= avail ? pass('cash')
      : deny('cash','可用现金不足');
    order.qty % 100 === 0 ? pass('lot-100') : deny('lot-100','买入须100股整手');
  }
  if (ctx.suspended) deny('suspended','停牌不可成交');
  if (ctx.limitLocked) deny('limit-locked','涨跌停锁定不可假定成交');
  return { allowed: checks.length > 0 && checks.every(c=>c.pass), checks,
    legacy: true, formalEntryAllowed: false, countsAsReal: false,
    replacement: PRE_TRADE_CHECK_LEGACY.replacement };
}

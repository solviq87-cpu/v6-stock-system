// muse-dispatch-cache-d.mjs — 任务D：326 逐项派发批量入口
// （2026-12-19，#1149 独占新建，未合并未部署不签收）
//
// 背景：真实注入验证 326 逐项派发约 14–87 秒。定位的重复计算：
//  1) 每条复杂 FD 全量重算 P2-A52 聚合（hub 已按内容指纹缓存，
//     见 muse-integration-hub p2aAggregate）；
//  2) 同一载荷对象被信封/敏感深扫数百次，装箱品牌验三连
//     try/catch + 键名归一/敏感判定重复（muse-wiring-state /
//     muse-wiring-sensitive 已加语义精确的有界缓存）；
//  3) 逐项调用方重复派发同一编号、无批量入口，真机主线程长阻塞。
// 本模块只做批量编排，不改任何判定口径：
//  - 批内同编号只派发一次（缓存作用域=单次批量调用，不跨批
//    留存，载荷/会话变化不会串旧判定）；
//  - 结果按输入顺序返回，重复编号共享同一结果对象（只读消费）；
//  - 异步版分片让出主线程，宿主可注入 yieldFn（测试/真机调度）；
//  - success/responseVerified/acceptance 不在本层升级，签收 0。
import { dispatchIntegrated } from './muse-integration-hub.mjs';

const ACCEPTANCE = 'not-formally-accepted';

function batchStats(total, unique, startedAt, errors = 0,
  yieldFailures = 0) {
  return {
    total,
    unique,
    cacheHits: total - unique,
    errors,
    yieldFailures,
    elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
  };
}

// batch92:缓存键只认字符串编号本身。非字符串 id（1/null/{}
// 等）此前经 String(id) 与 '1'/'null'/'[object Object]' 撞键，
// 共享到别的编号的派发结果（串号）。非字符串逐项独立派发，
// 不入缓存。单项派发抛错只降该项未判定，不拖垮整批结果。
function runOne(dispatchFn, id, counter) {
  try { return dispatchFn(id); } catch (e) {
    counter.errors++;
    return { id, ok: false, state: 'undecided', wired: false,
      reason: '批量派发单项异常，未判定（不拖垮整批）',
      error: String(e?.message ?? e).slice(0, 200),
      acceptance: ACCEPTANCE, signoffDelta: 0 };
  }
}
function cachedRun(dispatchFn, cache, id, counter) {
  if (typeof id !== 'string') return runOne(dispatchFn, id, counter);
  if (!cache.has(id)) cache.set(id, runOne(dispatchFn, id, counter));
  return cache.get(id);
}

// 通用批量派发：dispatchFn(id) -> result。正式入口可传
// (id) => mount.dispatchLive(id)，hub 场景用 dispatchBatchD。
export function createBatchDispatcherD(dispatchFn) {
  if (typeof dispatchFn !== 'function')
    throw new TypeError('createBatchDispatcherD 须注入派发函数');
  return Object.freeze({
    dispatchBatch(ids) {
      // batch96: ids 天文量整批派发+结果放大;单批钳 2000
      // (1229 全量内),超量如实登记 overflow 不静默冒充全批。
      const all = Array.isArray(ids) ? ids : [];
      const list = all.slice(0, 2000);
      const startedAt = performance.now();
      const cache = new Map();
      const counter = { errors: 0 };
      const results = list.map((id) =>
        cachedRun(dispatchFn, cache, id, counter));
      return {
        results,
        stats: { ...batchStats(list.length,
          cache.size + list.filter((x) => typeof x !== 'string').length,
          startedAt, counter.errors),
          overflow: all.length - list.length },
        acceptance: ACCEPTANCE,
        signoffDelta: 0,
      };
    },
    async dispatchBatchAsync(ids, batchOpts = {}) {
      // batch96: batchOpts=null 解构抛错;chunkSize 天文值使
      // 分片让出失效长阻塞主线程,钳 512。
      const { chunkSize = 32, yieldFn } =
        batchOpts && typeof batchOpts === 'object' ? batchOpts : {};
      const all = Array.isArray(ids) ? ids : [];
      const list = all.slice(0, 2000);
      const size = Number.isInteger(chunkSize) && chunkSize > 0
        ? Math.min(chunkSize, 512) : 32;
      const doYield = typeof yieldFn === 'function'
        ? yieldFn
        : () => new Promise((resolve) => setTimeout(resolve, 0));
      const startedAt = performance.now();
      const cache = new Map();
      const counter = { errors: 0 };
      let yieldFailures = 0;
      const results = new Array(list.length);
      for (let i = 0; i < list.length; i++) {
        results[i] = cachedRun(dispatchFn, cache, list[i], counter);
        if ((i + 1) % size === 0 && i + 1 < list.length) {
          // batch92:宿主 yieldFn 抛错不丢已派发结果，继续整批。
          try { await doYield(); } catch { yieldFailures++; }
        }
      }
      return {
        results,
        stats: { ...batchStats(list.length,
          cache.size + list.filter((x) => typeof x !== 'string').length,
          startedAt, counter.errors, yieldFailures),
          overflow: all.length - list.length },
        acceptance: ACCEPTANCE,
        signoffDelta: 0,
      };
    },
  });
}

// hub 批量入口：同一 payload/opts 派发多编号。opts.now 应由宿主
// 给可信时钟（hub 聚合缓存以此为前提，无 now 时如实不缓存聚合，
// 判定口径不变、只是慢）。
export function dispatchBatchD(ids, payload = {}, opts = {}) {
  return createBatchDispatcherD((id) => dispatchIntegrated(id,
    payload && typeof payload === 'object' ? payload : {},
    opts && typeof opts === 'object' ? opts : {})).dispatchBatch(ids);
}

export function dispatchBatchDAsync(ids, payload = {}, opts = {},
  batchOpts = {}) {
  return createBatchDispatcherD((id) => dispatchIntegrated(id,
    payload && typeof payload === 'object' ? payload : {},
    opts && typeof opts === 'object' ? opts : {}))
    .dispatchBatchAsync(ids, batchOpts);
}

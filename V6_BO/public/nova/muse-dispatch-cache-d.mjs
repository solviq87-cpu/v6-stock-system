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

function batchStats(total, unique, startedAt) {
  return {
    total,
    unique,
    cacheHits: total - unique,
    elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
  };
}

// 通用批量派发：dispatchFn(id) -> result。正式入口可传
// (id) => mount.dispatchLive(id)，hub 场景用 dispatchBatchD。
export function createBatchDispatcherD(dispatchFn) {
  if (typeof dispatchFn !== 'function')
    throw new TypeError('createBatchDispatcherD 须注入派发函数');
  return Object.freeze({
    dispatchBatch(ids) {
      const list = Array.isArray(ids) ? ids : [];
      const startedAt = performance.now();
      const cache = new Map();
      const results = list.map((id) => {
        const key = typeof id === 'string' ? id : String(id);
        if (!cache.has(key)) cache.set(key, dispatchFn(id));
        return cache.get(key);
      });
      return {
        results,
        stats: batchStats(list.length, cache.size, startedAt),
        acceptance: ACCEPTANCE,
        signoffDelta: 0,
      };
    },
    async dispatchBatchAsync(ids, { chunkSize = 32, yieldFn } = {}) {
      const list = Array.isArray(ids) ? ids : [];
      const size = Number.isInteger(chunkSize) && chunkSize > 0
        ? chunkSize : 32;
      const doYield = typeof yieldFn === 'function'
        ? yieldFn
        : () => new Promise((resolve) => setTimeout(resolve, 0));
      const startedAt = performance.now();
      const cache = new Map();
      const results = new Array(list.length);
      for (let i = 0; i < list.length; i++) {
        const id = list[i];
        const key = typeof id === 'string' ? id : String(id);
        if (!cache.has(key)) cache.set(key, dispatchFn(id));
        results[i] = cache.get(key);
        if ((i + 1) % size === 0 && i + 1 < list.length) await doYield();
      }
      return {
        results,
        stats: batchStats(list.length, cache.size, startedAt),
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
  return createBatchDispatcherD(
    (id) => dispatchIntegrated(id, payload, opts)).dispatchBatch(ids);
}

export function dispatchBatchDAsync(ids, payload = {}, opts = {},
  batchOpts = {}) {
  return createBatchDispatcherD(
    (id) => dispatchIntegrated(id, payload, opts))
    .dispatchBatchAsync(ids, batchOpts);
}

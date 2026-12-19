# 任务D 真实注入缺陷修复（2026-12-19）

范围：`fayo-real-injection-326-20261219.md` 发现的两项真实缺陷。
零新增费用、未合并、未部署、签收新增 0、326 转完整仍 0。

## 缺陷1 parseSinaQuote 丢名称 + 指数误判 invalid

定位：`V6_BO/public/nova/muse-closure-batch4.mjs` 的
`parseSinaQuote`（muse-live.html / muse-candidate.html 均 import
此函数，未改 HTML）。根因：

- 名称在 p[0]，解析结果未带出，FD138/roster 只能外部补；
- 个股均价检查（额/量须落在当日高低 ±10%）对指数行不成立：
  指数价是点位、量额是个股口径（如深证成指额/量≈13.93，
  点位 10722.548），三指数被判 invalid 但数值真实。

修复（仅解析函数内）：

- 结果新增 `name`（p[0] trim；空/占位 `0` 如实 `null`，不改
  既有 status 口径）与 `isIndex`；
- 指数按代码号段判定（沪 `sh000` / 深 `sz399` / 北 `bj899`，
  不认名称，个股冒充指数名不豁免）；指数行跳过个股均价检查，
  改走量额守卫：量额须同为正或同为零、额/量须在点位
  1/10000–10000 倍域内（同 muse-index-quote 口径）。其余检查
  （严格数值、高低/开盘/现价区间、日期时刻、旧日 stale）
  不放宽。

真实回包复跑（2026-12-19 周六实抓 hq.sinajs.cn，交易日
2026-12-18 收盘，带 Referer，GBK 解码）：

| 代码 | 修复前 | 修复后 | name | 现价 |
|---|---|---|---|---:|
| sh600000 | ok（无 name） | ok | 浦发银行 | 10.41 |
| sz000001 | ok（无 name） | ok | 平安银行 | 11.70 |
| sz300750 | ok（无 name） | ok | 宁德时代 | 205.30 |
| sh000001 | invalid | ok | 上证指数 | 3619.74 |
| sz399001 | invalid | ok | 深证成指 | 10722.548 |
| sz399006 | invalid | ok | 创业板指 | 2338.389 |

`fetchSinaQuotes` 六代码整包由 partial 变 ok。反例仍 invalid：
个股均价在高低外、个股冒充指数名称、指数天文量额、指数
量零额正、指数现价出高低区间；旧日期指数仍 stale。

## 缺陷2 326 逐项派发性能

定位（CPU profile，326 编号经正式入口 dispatchLive 逐项）：
不止 P2-A52 聚合——同一载荷被信封/敏感深扫数百次：
`unboxPolicyPrimitive` 三连 try/catch 品牌验为头号热点，
其次 `redactText`、`normalizeConfusableText`、
`payloadRejection`、`isSensitiveKey`；52 条复杂 FD 每条全量
重算 `consumeP2A52Cards/Candidates/Quote` 聚合。

修复（判定口径不变）：

1. `muse-wiring-state.mjs`：`unboxPolicyPrimitive` 按对象身份
   WeakMap 缓存（装箱内槽不可变、普通对象恒返回自身，语义
   精确；不缓存载荷内容，WeakMap 不留引用）；
   `normalizeConfusableText` 纯函数有界缓存（仅 ≤64 字键形
   字符串、4096 条整表清，长文本/凭据形态不入缓存）。
2. `muse-wiring-sensitive.mjs`：`isSensitiveKey` 纯函数有界
   缓存（仅键名字符串，不缓存任何值）。
3. `muse-integration-hub.mjs`：P2-A52 聚合按内容指纹缓存
   （cards/candidates/quote，`dispatchP2a52Field` 与
   `p2a52CardView` 共用）。仅纯 JSON 载荷（无访问器/函数/
   装箱/循环/非有限数）且 `ctx.now` 为有限数时命中——载荷被
   改指纹即变、getter 载荷不缓存、无可信时钟不缓存防新鲜度
   冻结；缓存有界 8 条。
4. 新建 `muse-dispatch-cache-d.mjs` 批量入口：
   `dispatchBatchD/dispatchBatchDAsync`（hub）与
   `createBatchDispatcherD(dispatchFn)`（正式入口可传
   dispatchLive）。批内同编号只派发一次（作用域=单次批量，
   不跨批留存防串旧判定），结果按输入序，异步版分片让出
   主线程。

耗时前后对比（同机交替跑原版副本/新版，326 编号台账解析、
真实新浪报价映射注入、预热 20 项后计时；机器有并行负载，
取三轮中位）：

| 场景 | 修复前 | 修复后 |
|---|---:|---:|
| 326 dispatchLive 逐项 | 3500 ms（3143–3503） | 1498 ms（1387–1644） |
| 52 条复杂 FD dispatchIntegrated | 342/301 ms | 24/24 ms |

326 状态分布修复前后完全一致（rejected 49 / missing 130 /
incomplete-denominator 30 / classified 69 /
classified-isolated-contract 48；本复跑注入路由与原注入批
不同，consumed 9 未在本批复现，不冒充）。真实指数行喂
FD138 得 consumed，改载荷为负价后同编号立即 invalid，
证明聚合缓存不串旧判定；getter 载荷两次均 rejected。

如实保留：单项仍约 4–5 ms（redactText 深扫未动，属安全
口径不做缓存留存）；原报告 14–87 秒含更重载荷/真机因素，
本机复跑量级不同，只报同机前后对比。正式入口若不传
`ctx.now`，聚合缓存不命中（判定不变、仅慢），宿主应给
可信时钟。

## 测试

- 新增 `V6_BO/test/muse-real-fix-d.test.mjs` 5/5：真实回包
  名称/指数、反例、纯函数缓存语义、FD138 consumed→改载荷
  invalid、批量顺序/去重/异步分片。
- 关联既有测试：closure-batch4/7/10、batch77、p2a52 中央
  集成、live-entry、dispatch-truth 共 53/53；closure-batch22
  （装箱原语）、26b、code-normalize 等 55/55。
- 未跑全量（并行任务同树、耗时）；合并前须统一代理跑全量
  与 CI 等价门禁。

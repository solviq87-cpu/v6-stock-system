# 16下一波：存储快照/缓存失效接历史K线与供数缓存 + 全市场离线实测

日期：2026-12-19。成果在 #1149 本地源，待中央统一攒批推送，
未合并、未部署、不签收、零新增费用。326 转完整 0、还剩 326，
签收 453/1229 新增 0，不虚报。

## 实际接线（正式链真调用，非独立模块）

1. **历史K线** `muse-market-scheduling.mjs` `KlineCache`：
   默认自建 `ColumnarHistoryStore` + `MaterializedCache`，正式
   入口单例 `coreKlineCache`、核心链 `buildStrategyEvidence`
   每轮 `cache.merge` 自动生效，无需改入口。日K（240）新闭合
   根入列式历史库：仅 `source=sina-kline/kind=native/
   adjust=sina-unverified` 且量有限的闭合根入库（读回标注
   才属实），forming 不入库、forming→closed 同值转闭合补入，
   其他来源如实计数 `history.skippedSource`，量缺失不填零。
   `historyBars(code,from,to)` 读回正式 bar 形状，专项验证
   过 `validateKlineBars`；`flushHistory/historyPartitions/
   historyVersion` 暴露队列与版本。merge 同步契约不变，入库
   走串行队列，失败登记 `historyLast` 不吞错。
2. **计划物化缓存**：`KlineCache.plan` 结果按
   `kline-plan@dataVersion#参数指纹(codes/focus/now)` 缓存，
   任一 merge 数据版本递增、旧计划永不命中；命中返回克隆
   保可变契约并标 `cacheHit:true`。
3. **供数日级缓存** `muse-source-supply.mjs`
   `createMarketSupply`：仅日级数据走物化缓存，盘中实时
   报价绝不缓存。新浪日级主力仅历史目标日缓存 7 天（当日
   日级累计盘中仍变、不缓存冒充定版）；ashareapi 日级序列
   缓存 5 分钟，命中不取数、不烧额度，返回标
   `cached/cacheAgeMs` 且保留原 `supply.fetchedAt`。
   版本=目标日/上海日，串日永不命中。`materializedCacheSize()`
   暴露规模；可注入缓存实例隔离测试。
4. **存储层补强** `muse-storage-snapshot.mjs`：
   `appendBars` 跨日分组（单日冲突只拒该日标 partial）、
   `queryDate` 单日全市场截面投影、`version()` 数据版本戳、
   懒校验和（逐股追加不再每根重算整分区）、排序日期缓存、
   `MaterializedCache` 有界 LRU（默认 512，供数 8192/计划
   128）+ `trusted` 选项（仅内部构造且输入已过判定真源的
   值跳过深扫，默认仍完整查真源）。

## 全市场规模离线实测（合成数据，非真实行情）

合成确定性数据 5582 只 × 60 交易日 = 334,920 根日K。
机器当时 load average 约 15–18（多路并行），wall 被严重
放大，下表以进程 CPU 时间为准，wall 仅附注量级。

| 操作 | CPU | 备注 |
|---|---|---|
| 按日批量追加 60×5582 | 825ms | 334,920 根全入 |
| 逐股查历史 close（5582×60） | 316ms | 投影单列 |
| 单日截面 queryDate ×60 | 1182ms | 生成 334,920 行对象 |
| serialize | 294ms | 16,874,310 字节 |
| restore（含校验和+类型校验） | 1458ms | status ok |
| 逐股单根追加同日 5582 次 | 89ms | 懒校验和后无 O(n²) |
| KlineCache 全市场 plan 未命中/命中 | 59/30ms | 命中克隆返回 |
| KlineCache merge 5582 只×20 日K+入库 | 1581ms | 历史库 111,640 行 |
| 快照 5582 行 create+verify | 494ms | 逐行真源检查占大头 |
| 物化缓存 put/get ×10000（trusted） | 100ms | LRU 上限内 |

实测发现并已修的真瓶颈：旧指纹 BigInt 逐字拼巨串，5582 行
分区单次约 0.5 秒级 → 改流式双 FNV-1a 32bit（指纹值与旧版
不同；本模块未推送未落盘，旧序列化恢复会隔离分区，如实
登记）；逐根 `payloadRejection` 约 0.9ms/根、全市场单日约
5 秒级 → 精确已知形状（7 键原始值且逐项验域）快速路径，
任一额外键/嵌套仍完整走判定真源，`ok:false` 额外键整批
invalid 由专项钉死；restore 全量递归扫 33 万数值 → 结构
严格校验（未知键 invalid）+ 信封真源 + 分区校验和隔离。

## 验证

新增专项 `muse-storage-history-wiring.test.mjs` 6 项（快速
路径钉死、appendBars/queryDate/version、LRU、KlineCache
入库读回过正式校验+forming 转闭合、计划缓存命中与失效、
供数日级缓存命中/当日不缓存/不烧额度）。关联回归
storage/scheduling/supply/module12/remaining7/batch91/
kline-business 合计 69/69 pass；架构门禁 13/13 pass。

## 未验/剩余

历史库为内存态：serialize/restore 已备，但正式入口未接
持久化适配器（页面刷新即失），待中央/宿主注入存储后接；
核心链证据未展示 history 队列状态（merge 返回已带
`history.queued`，中央可透传）；仅日K入历史库，分钟档
历史未存；快照逐行真源检查使全市场快照约 0.5 秒 CPU，
不适合每轮扫描热路径，未接供数热链；真实全市场名册+
真实日K回包规模、盘中、真机未验。对应原编号代表
FN107/C31/SYS31、MD30/SYS38、MD11/SYS42/C26、POOL14/MD13，
逐号验收另计，模块接线≠编号转完整。

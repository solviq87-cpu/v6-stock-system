# 04再下一波：重叠裁决3缓存统一（2026-12-19）

口径：只 #1149 本地源，未推送、未合并、未部署、零新增费用。
326 转完整 0、还剩 326 项，签收 453/1229 新增 0，不虚报。
裁决来源：`fayo-distill-overlap-adjudication-20261219.md` 第 3 项。

## 裁决执行：供数/扫描统一 16 号 MaterializedCache

唯一口径：`muse-storage-snapshot.mjs` 的 `MaterializedCache`
（有界 LRU、键=dataset@version#参数指纹、stale 只标记不冒充、
拒绝信封不入缓存、值深冻结克隆）。

### core cacheKey 字段折入参数指纹

- 16 号新增 `materializedCacheParams({schema, adjust,
  factorVersion, indicatorVersion, poolVersion, params})`：
  原 core `cacheKey` 五字段全部折入 params 指纹，不再拼第二种
  字符串键；dataset 传数据集、version 传快照/数据版本。任一
  版本字段变化指纹必变、旧值永不命中；畸形 params 降为空
  对象但版本字段仍入指纹，不静默丢版本。
- core 新增 `cacheParams`（=16 号 helper 单一实现，不复制
  第二套）与 `CACHE_KEY_LEGACY` 标记；`cacheKey` 标
  @deprecated legacy，仅兼容既有测试，禁新调用方、禁供数/
  扫描/正式入口。全仓搜生产消费：`createUniqueParamCache`/
  `cacheKey(` 在 `V6_BO/public/nova/` 除 distill-core 本身外
  零生产调用（仅测试），待中央确认后删除 legacy 导出。
- `createUniqueParamCache` 标 legacy（`UNIQUE_PARAM_CACHE_LEGACY`，
  stats 恒带 legacy/formalEntryAllowed:false/countsAsReal:false/
  replacement），并按裁决加容量上限：默认 512、LRU 淘汰、
  畸形 maxEntries 降默认不无界（原无界 Map 长跑无限增长）。
  仅限纯函数 memo，禁接供数/扫描/正式入口。
- `ManifestWatermark` 与缓存不同职责（分区水位/幂等提交），
  按裁决保留并存，不算重叠。

### 供数/扫描实际消费面核对与补齐

| 消费面 | 状态 |
|---|---|
| `muse-source-supply.mjs` 日级缓存 | 已统一：默认自建 `MaterializedCache({maxEntries:8192})`，盘中实时报价不缓存 |
| `muse-market-scheduling.mjs` KlineCache planCache | 已统一：默认 `MaterializedCache({maxEntries:128})` |
| `muse-distill13-supply-scan.mjs` runSupplyScan | 本批补齐：params 经 `materializedCacheParams` 构造，新增 `cacheVersions` 入参（schema/adjust/factor/indicator/pool 任一变旧扫描结果不命中） |
| `ScanExecutor` 扫描缓存 | 本批补齐：原默认 `scanCache=null`（不缓存、每轮重算），现默认自建 `MaterializedCache({maxEntries:128})`；注入非实例（伪造形状）不采信、改自建，不冒充已缓存 |

## 验证

- 新增永久回归 `V6_BO/test/muse-distill-cache-unification.test.mjs`
  4 项：五字段逐一变化指纹必变且旧值 missing、legacy 标记与
  有界 LRU 淘汰/重算、扫描 cacheVersions 池版本变 miss/同版
  hit、ScanExecutor 默认自建缓存真写入且同内容命中、伪造
  缓存不采信。
- 合跑 cache-unification + distill-core + storage-snapshot +
  supply-scan + market-scheduling + storage-history-wiring：
  本批相关全过（合跑含 hub-registration 共 49 例 47 pass；
  2 fail 为并行波次 hub 新增 feishu-notify/reconcile 两模块后
  旧「七模块」断言未同步，非本批改动，未擅改他人断言）。
- architecture-convergence + batch83-architecture-wiring
  23/23 pass（判定真源覆盖/死 import 门禁未被破坏）。

## 未验/待中央

- legacy 导出（cacheKey/createUniqueParamCache）删除待中央
  确认无生产消费后串行执行，删除前全仓搜消费者（含浏览器
  检查脚本）。
- 正式入口 muse-live.html/live-entry 是否注入共享
  MaterializedCache 实例（跨页面复用）留中央串行接线；
  本批各消费面默认自建实例已统一口径。
- 盘中真实扫描缓存命中率/失效时效待下一交易日实测。

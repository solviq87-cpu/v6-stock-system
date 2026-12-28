# 13号下一波蒸馏：TSP统一口径/快照/缓存失效实际接入供数扫描（2026-12-19）

## 此前断点
`muse-distill-core.mjs` 的 `validateSnapshot`/`cascadeScreen` 与
13号筛选漏斗只有测试调用，生产供数/扫描链零调用（grep 实证），
属「模块写了没人调用」。本批真接两条生产链，非只加报告。

## 许可证边界
- TSP `tivelo-*`（统一口径/快照契约/瘦存储胖计算）：PolyForm
  Noncommercial，只借鉴设计独立实现，禁复制代码。
- AlphaSift（分层漏斗/stale 语义）：Apache-2.0，借鉴设计；
  stock-data-hub 同名仓库身份未核实、无许可证，只用通用模式。
- Polars/DuckDB MIT、Parquet Apache-2.0：只借清单水位/失效键思想。
- 未下载、未运行外部代码，未引入 Python 依赖，零新增费用。

## 实际落地
- 新增 `V6_BO/public/nova/muse-distill13-supply-scan.mjs`：
  - `buildSupplySnapshot(batch,{scenario,nowMs})`：供数批量回包
    收成单一版本戳快照（版本=全行 code/price/时点/来源内容指纹，
    同内容同版本、任一行变版本必变）；逐行 `validateSnapshot`
    场景分档校验——全市场 10 分钟 / 重点 5–10 秒 / 即时决策
    15 秒严格分离（60 秒行全市场新鲜、决策档未判定，回归锁定）；
    陈旧/未来/缺价/无来源/拒绝行列 `undetermined` 不填零；
    同股重复只留最新时点不双计。
  - `runSupplyScan(...)`：快照 → `cascadeScreen` 级联漏斗（便宜级
    先行、缺失保留未判定、false 淘汰留痕）→ 可选声明式
    `runScreeningFunnel`（profile 全由调用方注入，零内置阈值，
    入选 `signal:false`）；无新鲜行不跑筛选，不拿陈旧行冒充结果。
  - 缓存失效：`MaterializedCache` 键=数据集@快照版本#参数指纹，
    同版本命中、版本一变旧结果永不命中、过期只标 stale-miss；
    `ManifestWatermark` 登记每轮分区（changed/commit 幂等）。
- 生产链接入（非孤岛模块）：
  - `muse-source-supply.mjs` `quoteBatch` 回包自带 `snapshot`
    统一快照摘要（version/freshCount/undetermined/coverage）。
  - `muse-market-scheduling.mjs` `ScanExecutor` 全市场轮次与
    重点/异动轮次结束自带 `scan`（快照+级联+可选 profile 漏斗，
    构造注入 `screenProfile/screenStages/scanCache/scanWatermark`）；
    分片接受行补 `source` 出处（行自带优先，否则分片源），
    覆盖计数口径不变。

## 验证
- 新增 `V6_BO/test/muse-distill13-supply-scan.test.mjs` 7 项：
  版本戳稳定/变化、重复不双计、场景分档、陈旧未来缺价未判定、
  级联+筛选、缓存命中/失效、水位、ScanExecutor 与 quoteBatch
  两条生产链接入。
- 合跑 distill-core/distill13/storage-snapshot：27/27 pass；
  market-scheduling/source-supply/architecture-convergence：
  42/42 pass（含判定真源覆盖与死 import 门禁，新模块已接真源）。
- 真实探针（2026-12-19 周六晚，腾讯批量 600000/000001/600519）：
  3/3 行到齐（2026-12-18 收盘价），快照如实判
  `state:undetermined, freshCount:0`、逐行 stale，未把周末旧价
  冒充新鲜；版本戳 `9b5841deea13ab11`。

## 如实口径
- 成果在 #1149 本地源，待中央统一攒批推送；未合并、未部署。
- 326 转完整 0、还剩 326，签收新增 0，不虚报。
- 未验：自然盘中全市场轮次 scan 漏斗真实命中、正式入口/hub
  消费 `snapshot`/`scan` 字段（待中央集成防并行冲突）、
  profile 真实策略配置注入（阈值归原六形态/十四/36/22池口径，
  本层不自创）。
- 对应原编号（代表，逐号验收另计）：MD11/SYS42/C26 供数契约、
  POOL14/MD13 扫描、MD30/SYS38 缓存、FN107/C31 快照存储。

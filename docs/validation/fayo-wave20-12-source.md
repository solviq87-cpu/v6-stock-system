# Wave20 第12路：source-* 模块零调用者清单（只读核查）

- 快照时间：2026-12-19 12:32 UTC（20:32 北京时间）。核查期间并行线路仍在落盘（本轮扫描中新增 `muse-source-wave10.mjs`，且 `muse-integration-hub.mjs` 新增对 core-bridge/field-router 的 import），下表以该时刻本地源 `~/workspace/fayo-frontend-wiring-src` 为准，集成后须复扫。
- 范围：`V6_BO/public/nova/muse-source-*.mjs` 非测试模块共 **31** 个；调用方搜索覆盖 `V6_BO/**` 全部 `.mjs`/`.html`（含 `public/nova`、`server`、`muse-takeover`、`test`，共 457 个代码文件）。
- 口径：「生产调用者」= 非测试代码中对该模块的静态 `import/export ... from` 或动态 `import()`。仅在字符串/注释里出现文件名（如 field-router 注册表的 `adapter: 'muse-source-*.mjs'`）不算调用——已核查全仓无按 `adapter` 字符串动态加载的代码（`routeField` 仅把 adapter 名透传到返回值，`muse-source-field-router.mjs:483`），字符串登记不会执行适配器任何函数。
- 结论：**27/31 个模块生产零调用者**；仅 4 个被非测试代码 import（见文末对照表）。27 个中 17 个只有 adapter 字符串登记、10 个连字符串登记都没有（仅测试或无人引用）。

## A 类：仅 adapter 字符串登记、无生产 import（17 个）

登记处均为 `muse-source-field-router.mjs` 的 `adapter:` 字段（mcp、efunds-indexhub 另在 `muse-source-openbox-efunds-focus-guard.mjs:26/46` 有字符串登记，该文件自身亦为零调用者）。这些模块的解析/守卫函数在生产路径上从未被执行，路由表给出的 readiness 只是登记口径，不等于已接通取数。

| 模块 | field-router 登记行 | 测试 import 数 |
|---|---|---|
| muse-source-altdata.mjs | 384 | 1 |
| muse-source-asia-linkage.mjs | 367 | 0 |
| muse-source-bondcb.mjs | 375 | 0 |
| muse-source-cloud.mjs | 345 | 1（同目录 cloud.test） |
| muse-source-eastmoney.mjs | 101 | 1 |
| muse-source-easytick-guard.mjs | 334 | 1 |
| muse-source-efunds-indexhub.mjs | 248 | 0 |
| muse-source-etfindex.mjs | 355 | 1 |
| muse-source-exchange.mjs | 313 | 1 |
| muse-source-futu.mjs | 223 | 1 |
| muse-source-fuyao.mjs | 159 | 1 |
| muse-source-mcp.mjs | 139/180/258 | 1 |
| muse-source-official-daily.mjs | 324 | 1 |
| muse-source-sector-anomaly.mjs | 295（另 289 注释提及） | 1 |
| muse-source-sina-extra.mjs | 79 | 1 |
| muse-source-tdx.mjs | 190/209 | 1 |
| muse-source-tencent-extra.mjs | 60 | 1 |

## B 类：无生产 import、无字符串登记（10 个）

| 模块 | 测试 import 数 | 备注 |
|---|---|---|
| muse-source-batch-failover.mjs | 2（自有测试 + batch85 测试） | 调度/故障切换逻辑未被任何生产代码引用 |
| muse-source-openbox-efunds-focus-guard.mjs | 1 | 其登记的 mcp/efunds 字符串同为未执行 |
| muse-source-radar-zzshare.mjs | 1 | — |
| muse-source-wave6.mjs | 1 | — |
| muse-source-wave7.mjs | 0 | **全仓代码零引用**（仅 docs 提及），且无测试文件 |
| muse-source-wave8.mjs | 1 | — |
| muse-source-wave9.mjs | 1 | — |
| muse-source-wave10.mjs | 1 | 本轮扫描期间新落盘 |
| muse-source-wudao-waizao-speed.mjs | 1 | — |
| muse-source-zhitu-biying-rank.mjs | 1 | 注释明示「不喂 muse-source-mainflow」（:3） |

## 连测试调用者都没有的模块（4 个）

`asia-linkage`、`bondcb`、`efunds-indexhub`（A 类，仅字符串登记）与 `wave7`（B 类，代码零引用）。其余 23 个零生产调用者至少有 1 个测试 import，函数本身有离线测试覆盖，但不构成生产接线证据。

## 对照：有生产 import 的 4 个模块

| 模块 | 生产 import 方 | 实际调用深度（快照时刻） |
|---|---|---|
| muse-source-core-bridge.mjs | muse-integration-hub.mjs:35 | hub import 6 个函数并在 :469-471 re-export、:468 登记 `SOURCE_BRIDGE_WIRING`，但 hub 内无调用点、全仓无 re-export 的下游调用者；hub 被 muse-candidate.html:195-196 import，故模块会被加载、函数未被驱动 |
| muse-source-field-router.mjs | muse-integration-hub.mjs:36；muse-source-core-bridge.mjs:21 | hub 实际使用了 `ROUTER_SCENARIOS`/`ROUTER_FIELDS`（:55、:468 计数）；core-bridge 调用 `routeField` |
| muse-source-mainflow.mjs | muse-source-core-bridge.mjs:24 | 经 core-bridge 间接可达，hub 未驱动 core-bridge 前不执行 |
| muse-source-speed-anomaly.mjs | muse-source-core-bridge.mjs:23 | 同上；另在 field-router:281 有 adapter 字符串登记 |

即：真正被入口链（candidate.html → integration-hub）触及的 source 模块只有 field-router 的注册表数据；core-bridge/mainflow/speed-anomaly 为「已 import、未调用」，其余 27 个连 import 都没有。hub 的 source-bridge 接线似在进行中（注释「中央集成7」，hub:27-34），完成后本清单须复扫再定性。

## 风险与建议（仅清单层面，不改共享文件）

1. **登记冒充接通风险**：A 类 17 个模块在路由表里带 `ready/daily-ready` 等 readiness，但无任何执行路径；对外汇报时应表述为「适配器已写、未接线」，不得计入已接通数据源。
2. **wave6–wave10 注册表型模块**（含 wave7 零引用）与 field-router 注册表并行存在，两套登记口径有漂移风险；建议集成时明确唯一真源，其余降为证据文档或删除。
3. **batch-failover** 是调度层（全市场周期/重点股间隔/故障切换），零调用意味着限频与故障切换策略目前不在生产路径上，与「多源融合/故障切换」目标的差距应单独登记，不要被单个适配器的 ready 状态掩盖。
4. 复扫命令口径：对每个 `muse-source-*.mjs` 在 `V6_BO/**`（.mjs/.html）中区分 import 引用与字符串提及；动态 `import()` 全仓无一指向 source-*（已核查）。

本文件为只读核查产物，未修改任何共享文件，未推送。

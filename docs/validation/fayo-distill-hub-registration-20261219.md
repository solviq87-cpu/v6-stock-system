# 蒸馏模块 hub 注册清单核对（04 中央接线准备，2026-12-19）

成果在 #1149 本地源，待中央统一攒批推送；未合并、未部署、零新增费用。
326 转完整 0、还剩 326，签收 453/1229 新增 0，不虚报。

## 核对结论（注册前）

| 模块 | hub 注册 | 正式入口 live/live-entry/candidate | 生产调用者 | 判定真源 |
|---|---|---|---|---|
| muse-distill-core | 无 | 无 | 仅测试 | 有（payloadRejection 实调用） |
| muse-distill13-screening | 无 | 无 | 仅测试 | 有（信封强标志） |
| muse-distill14-strategy-calc | 无 | 无 | 仅测试 | 注册核对时无；并行线已于同批补齐（拒绝信封/行不产因子证据，专项含该回归） |
| muse-distill15-backtest-risk | 无 | 无 | 仅测试 | 注册核对时无；并行线已于同批补齐 |
| muse-storage-snapshot（16） | 无 | 无 | 仅测试 | 有（多处实调用） |

架构门禁（muse-architecture-convergence「判定真源覆盖」）复核：
补齐后全仓无未接真源模块（NO-TRUTH 空集）。

## 本批已安全注册

`V6_BO/public/nova/muse-integration-hub.mjs` 尾部追加式注册（不改既有行）：

- `DISTILL_MODULES`：命名空间 `{core, screening13, strategy14,
  backtest15, storage16}`，中央/宿主经 hub 统一调用。
- `DISTILL_WIRING`：`hubRegistered:true, formalEntryWired:false,
  dispatchIntegratedClaim:false, countsAsReal:false, signoffDelta:0,
  acceptance:'not-formally-accepted'`。
- 不进 `INTEGRATION_WIRED` 计数（防不可加总污染 326/1229 台账，
  红队 R 类问题同口径）；不认领 `dispatchIntegrated` 编号；
  不改 326 台账状态。
- 安全性依据：五模块导出名与全仓 nova 模块零碰撞（脚本核对）、
  仅依赖 muse-wiring-state 无循环 import、hub 消费方均为具名
  import（加导出不影响既有消费方）。
- 永久回归 `V6_BO/test/muse-distill-hub-registration.test.mjs` 2/2，
  含经 hub 真调用（拒绝信封不放行、快照创建 ok）与口径断言。

## 冲突面（功能重叠，中央裁决前不得双路并行接同一调用点）

1. 事前风控两套：core `preTradeCheck`（checks 明细、含新鲜报价/
   停牌/涨跌停锁定）vs 15 `preTradeRiskCheck`（verdict、含流量/
   撤单上限）。模拟盘/回测调用点只能选一套或明确分工
   （建议 15 为订单级门、core 为快照新鲜度前置），禁止两套各判一半。
2. 样本外切分两套：core `rollingOosSplits`（train/valid/test 三段）
   vs 14 `walkForwardSplits`（train/test+purge/embargo）。复盘/
   自动学习统一口径后只留一个入口，另一标研究辅助。
3. 缓存两套：core `createUniqueParamCache/cacheKey/ManifestWatermark`
   vs 16 `MaterializedCache`（版本戳失效键）。供数/指标缓存须统一
   失效键口径，避免同数据两套缓存一新一旧。
4. 筛选两层：13 `runScreeningFunnel/cascadeScreen(core)` vs 既有
   22 池/全市场扫描/六形态十四条件。13 只做漏斗编排、零内置阈值，
   接入时 profile 必须来自原规则配置，不得另立选股标准；
   入选恒 `signal:false`。
5. 快照三口径：core `validateSnapshot`（15 秒新鲜门）vs 13
   `snapshotMeta`（溯源元数据）vs 16 `createSnapshot/verifySnapshot`
   （不可变版本戳）。分工：16 管存储版本、core 管即时决策新鲜度、
   13 管筛选溯源展示，中央接线时按此分工防互相替代。

## 中央串行清单（本批未做，防并行冲突）

1. 正式入口接线：muse-live.html / muse-live-entry.mjs /
   muse-candidate.html 消费 DISTILL_MODULES 的具体卡片/流程
   （快照校验接供数扫描、13 漏斗接 22 池候选、14 因子/截断验证
   接复盘、15 风控/次根撮合接模拟盘、16 快照/列式库接历史供数），
   须真实回包逐卡验证后才可谈转完整。
2. dispatch-truth / 326 台账逐号绑定：五模块代表编号（见各蒸馏
   凭据）由中央 ledger 逐号绑定，不以 hub 注册冒充逐项完成。
3. 上述五处功能重叠的统一裁决与调用点收敛。
4. 在途新蒸馏文件（muse-distill13-supply-scan、
   muse-distill14-feishu-cards 等下一波成果）完成并过判定真源/
   专项后，再按同一命名空间方式补注册，本批未注册半成品。
5. hub-shape R1/R2 整改为并行线在途（核对时其专项 1 例红、
   文件正被编辑），与本次注册无关，攒批前以其终态复跑为准。

## 验证

- 蒸馏五模块专项 + hub 注册专项合跑 30/30 pass。
- architecture-convergence + central7-hub-wiring 通过；
  hub-shape 1 例红为并行 R2 整改在途（见上），非本次注册引入
  （本次仅 hub 尾部加导出，summarizeHubShapes 不受影响）。
- 未验：正式入口真实回包、盘中、真机、飞书实发、逐号转完整。

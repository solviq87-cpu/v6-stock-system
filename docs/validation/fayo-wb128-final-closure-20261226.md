# WB-128 · 四处真实缺陷修复、原八阶段 24 核验点与 1229 项同步收口

继承 `3dd9dea3d2a79b6fd93d1ed0c55b840259b8dcbf`（WB-127）。本轮只做真实代码、真实模块调用、真实 HTTP 接线与逐项验收；不以档案查询接口、证据哈希或重复报告代替实际业务功能。

## 一、四处真实缺陷的根因与修复

| 缺陷 | 原实现问题 | 真实修复 | 真实结果 |
|---|---|---|---|
| 1 模拟成交/次日复盘 | `businessLoop` 把 267 笔账本撮合写作成交、132 笔平仓写作次日复盘 | 267 笔逐笔标 `paper-simulated`／`fillsAreRealTrades:false`；接入 `daily-pick-review.js::reviewOriginalPriceWindow` 对每笔模拟买入按原任务书五期限 `[1,3,5,10,20]` 逐笔做真实历史后效核对；补齐逐笔约束/成本/风险 | 267 笔模拟成交标记完整、audit ok；135 笔买入逐笔核对，次日 observed 132、unavailable 3（末尾无后续交易日，不补零）；五期限 observed 依次 132/128/126/120/108，未成熟期限如实 unavailable，算术不一致 0；957 条成交约束、费用 27388.74 逐笔对账一致、T+1 强制、`performanceStatistics` 真实执行 |
| 2 因子同分数/序号注入 | 304–313 行 `mkRows` 给所有因子赋同一个动量 `score`，掺 `idx % 3` 后标 `simulated:false` | 改用 `public-research-factors.json` 的 5 个**独立公式** + 21 根当日可知真实未复权日线，附公式/来源/许可证/实现 SHA256；用 `factor-redundancy.js::spearman` 逐对去冗余、留出期逐日截面 IC 做样本外增益验证 | 5 个公式、4 个真实产出有限值（2592 次/因子）、第 5 个因档案无真实成交额如实 `ACTUAL_CNY_AMOUNT_REQUIRED`；5 个值向量哈希互不相同；10 对 Spearman 0.07~0.54、冗余对 0；108 天样本外 IC 描述性、晋级 0 |
| 3 日报重复引用 | 330–335 行 109 天日报全部引用同一份 `health.factors` | 新增 `taskbook-real-verification-runtime.cjs`，按当日可知前缀逐日调用 `freezeHealthBaseline`/`evaluateFactorHealth`/`assessGlobalTrialBudget`，形成版本链、审批与回滚 | 109 天逐日真实学习，109 份健康结果互不相同、109 个版本 ID、版本链完整；`noFutureData:true`、futureLeakDays=0；影子试验 109 天、正式因子退役 0、晋级 0、正式权重未改、可回退 |
| 4 核验点口径错置 | 498–499 行用 Radar `R01–R24` 冒充长版任务书 24 个核验点 | 恢复 12月23日长版总任务书「最新直接指令指定的八阶段」唯一开发顺序（①基线/P0→②行情证据底座→③调度容错持久化权限→④回测模拟风控评价→⑤攻防因子→⑥自主学习净化→⑦统一融合接口冻结→⑧完整回归与 MUSE 交接），按 8×3 建立 24 核验点，每项绑定任务书原文与**真实业务功能结果**判定 | 24/24 真实业务验收通过；R01–R24 明确回归为唯一台账「Radar→原24项对应」原编号，仍按 1229 项逐号保留 |

## 二、真实运行链接线与凤凰字段联调

- 新增正式只读入口 `/api/fayo/taskbook-verification`，与既有 `/api/fayo/total-taskbook-closure` 同挂 `V6_BO/src/server/bootstrap.js::createDashboardServer.dispatch`；复用主链 `handle` 的同一 token／只读／`requireEditor` 门禁，只读身份 403 `PERMISSION_DENIED`、POST 405、重复查询标识 400。
- `server.js` 字节未改、零第二套行情/策略/学习/回测系统；冻结指纹 456 文件 `43ee211c…`、25 文件 `7c04181f…`、SEEDS=26 均未变。
- 凤凰 42 条契约与定版界面 151 个真实回包字段逐字段联调 `mismatches=0`；POOL01–POOL22、八组后端接口要求（45 引用/41 唯一）、C01–C40 卡片按原编号逐项核证。
- 隔离夹具真实 HTTP 联调：新增 WB-128 入口的摘要／阶段／核验点查询、门禁拒绝、重复标识、`section=verification` 全部实测通过。
- `/api/fayo/lineage-acceptance?id=<原编号>` 不再只回档案：真实执行本轮业务功能运行时并返回 `liveBusinessVerification`（对应核验点、真实业务结果、五期限复盘统计、凤凰字段联调、正式签收=false），以实际业务功能替代"档案查询接口／证据哈希／重复报告"充当完成。

## 三、验收与回归

- `wb128-real-verification.test.mjs` 7 项、`wb127-total-taskbook-closure.test.mjs` 8 项：组合 15/15/0。
- `fayo-integration-http-1229.test.js` 真实 HTTP 启动联调 1/1/0（含 10 项 `NO_SOURCE_ROUTE` 解除、42 契约回包、盘中 8 项、WB-127/128 入口）。
- `npm run check` failures=[]、`git diff --check`=0；免费 Linux `ubuntu-24.04` 真实 util-linux `flock` 复验同一批测试（workflow 已加入 `wb128-real-verification.test.mjs`）。
- 冻结指纹门禁由既有 6 个平台测试各自核验；不因平台差异硬编码指纹、不降低断言。

## 四、1229 项台账与原编号验收结果更新

- 分母与口径不变：1229 = 949 已签收继承 + 174 技术通过待裁定 + 4 项正式登记待确认 + 106 剩余；六类分母 `949/62/121/47/8/42` 未动。
- `fayo-wb128-per-number-acceptance-update-20261226.json`：19 个与本轮修复直接相关的原编号逐项登记「本轮真实业务验证结果 + 对应核验点」，交阿音逐项裁定；`submittedToArbiter:true`、`formallyAcceptedNew:0`、`denominatorChanged:false`，不擅自正式签收、不修改唯一台账正式状态。
- 106 项剩余沿用 WB-126 的 106/106 逐个五类等效方案尝试与证据 SHA256，判定 96 项需本人现场授权回执、9 项需未来真实事件、1 项需外部授权；三类最少必要操作集中列明，不笼统阻断其他任务。经本轮复核没有可自主完成却被误归类的项目，故不虚假减少剩余数。

## 五、最少必要操作（仅保留无法替代的实际障碍）

1. 96 项：所有者在已授权编辑设备上按该项原验收对象完成一次现场读屏／逐值核对并签回执。
2. 9 项：等待原标准指定的真实交易日／观察期自然到达，用既有只读入口取同日冻结回执。
3. 1 项：取得原标准指定的外部授权或供应商真实只读回执，由所有者确认后归档。

三类均不需要新增开发、费用或重复测试；`commit-status-coverage`／`V6 PR Commit Coverage` 结构性状态缺口仍交阿音裁定。

## 六、边界

零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值、不削弱权限与验收门禁、不重复开发/有效测试、不降低标准、不伪造证据、不擅自正式签收。本轮不宣称 1229 项全部完成：106 项原标准要求的本人/未来事件/外部授权条件如实保留。

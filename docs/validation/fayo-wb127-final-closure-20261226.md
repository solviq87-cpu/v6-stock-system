# 绯曜 FAYO｜WB-127 长版总任务书六大类统一闭环与 1229 项同步收口

继承 WB-126（955b2306）并继续执行 2026-12-23《绯曜FAYO全系统工程质量、攻防智能、底层架构与业务闭环统一优化总任务书》与原 1229 项遗留验收。本轮交付可运行编排运行时、真实历史行情样本外业务闭环、真实 HTTP 回包与逐项核证，不以台账、报告、契约或申请冒充完成；949 项已签收不重做、不新增验收分母。

## 一、六大类逐项交付

| 类 | 交付运行时/入口 | 真实结果 |
| --- | --- | --- |
| 一 行情真实性与统一底座 | `total-taskbook-closure-runtime.cjs` → `marketFoundation()` | 24 只 / 389 交易日 / 9336 根未复权日线，字段合同零违规；主源新浪、备用腾讯免费分时，50 行真实重放净救回 50、未恢复 0；分层刷新、持久化、异常恢复、无人值守均引用真实档案 SHA256，不补零、不拿估算量冒实际成交量 |
| 二 选股到次日复盘完整闭环 | `businessLoop()` 复用 `createPaperOrderLedger` / `a-share-price-limit` | 留出段 109 个真实交易日、研究候选 20 日跳过末 5 日动量 → 次日开盘限价买入 → T+1 后可卖 → 持有 3 日卖出：**267 笔真实成交（135 买 / 132 卖）**，账本 audit ok、费用真实计入、31 条成交约束逐条登记（涨停/跌停/整手/资金/缺档）、次日复盘 132 笔；对照消融（无动量因子同资金同日）给出净收益差 14114.27、最终权益差 1715、回撤差 2.6142%、费率差 5532；descriptive-only，不宣称盈利、不改正式策略 |
| 三 公开源码蒸馏复用 | `distillationLoop()` | 16 个策略研究家族映射到 32 个既有核心模块（32/32 存在并核 SHA256）；64 项因子候选按 8 组×8 归入研究目录；市场状态、板块联动、多因子融合、评分反证、失效条件均复用既有模块；独立增益以第二类真实样本外消融验证，未证实不晋级 |
| 四 内部自主学习与净化 | `learningLoop()` 复用 `forward-signal-observer` / `factor-health` / `factor-global-trial-budget` / `factor-candidate-prereg` | 24 个真实冻结信号，HORIZONS [1,5,20,60] 四期限后效全部真实观察（非收益认证）；109 天每日学习日报；因子健康诊断 3 因子 within-thresholds、weightsChanged=false；影子候选 0 晋级、0 删除正式因子、全局试验预算 0/6 未消耗；原版本可回退，不依赖外部大模型 |
| 五 架构统一与凤凰接线 | `architectureLoop()` + 正式只读入口 | 新增 1 个编排运行时并复用既有模块，`server.js` 字节未改、零第二套系统；42 条凤凰契约与定版界面 142 字段 mismatches=0；POOL01–POOL22 逐项核原编号状态、真实接口回包证据 SHA256、生产只读回执与最少必要操作；R01–R24 逐项核证；凤凰交接八组后端接口要求（45 个编号引用、41 个唯一编号）逐项核状态/证据 SHA256/契约关联；C01–C40 卡片逐项核 targetRoutes 与 195 条真实路由（126 条命中）；九窗口布局属凤凰独立分支，本仓库无可核清单故如实登记不臆造编号 |
| 六 八阶段/24 核验点/1229 项验收 | `acceptanceLoop()` | 8 阶段、24 核验点逐项核证；1229 项 = 949 已签收继承 + 174 技术通过待裁定 + 4 正式登记待确认 + 106 剩余；106 项五类等效方案与证据 SHA256 沿用 WB-126 落盘，最少必要操作集中列明 |

## 二、真实生产调用链接入

- 新增正式只读入口 `/api/fayo/total-taskbook-closure`，经 `fayo-integration-runtime.cjs` 的 `ROUTES` 挂在 `V6_BO/src/server/bootstrap.js` 的 `createDashboardServer.dispatch`（由生产 `server.js` 顶层调用）；`bootstrap.js`、`server.js` 本轮均未修改。
- 复用 `authorizeWithMainChain` 主链同一 token / 只读 / requireEditor 门禁；只读身份 403 + `PERMISSION_DENIED`（data=null），POST 405，重复查询标识 400，未知 section 400。支持 `view=summary` / `view=detail` / `section=foundation|business|distillation|learning|architecture|acceptance` 只读查询。
- 隔离夹具真实启动 HTTP 服务实测回包（含新入口摘要、明细、分节、门禁）；免费 Linux `ubuntu-24.04` 真实 util-linux flock 环境复验同一 HTTP 测试与 WB-127 单元验收。

## 三、复验结果

- 新增 `V6_BO/tests/wb127-total-taskbook-closure.test.mjs` 8/8/0；扩展 `V6_BO/tests/fayo-integration-http-1229.test.js` 真实 HTTP 联调 1/1/0（约 40 秒，含新入口多轮真实回包）。
- 组合复验 43/43/0（含冻结指纹门、WB-125/126 收口、凤凰/盘中运行时、WB-127 与 HTTP 联调）；`npm run check` failures=[]；`git diff --check`=0。
- 冻结接口未变：`diagnosticImplementationManifest` 456 文件 / `43ee211c…b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181f…b11`；SEEDS=26；`server.js` 字节未改。
- `evolution-workflow-diagnostic-version.test.js` 的 symlink 子测试在 Windows 报 `EPERM`（创建符号链接需系统权限），属既有 Windows 环境门，非本轮代码回归、未降低断言；已加入免费 Linux CI 第一 step 在真实 Linux 环境复验。

## 四、最少必要操作（集中列明，不笼统阻断其他任务）

| 类别 | 项数 | 最少必要操作 |
| --- | --- | --- |
| owner-action-required | 96 | 所有者在已授权编辑设备上，按该项原验收对象完成一次现场读屏/逐值核对并签回执 |
| future-real-event-required | 9 | 等待原标准指定的真实交易日/观察期自然到达后，用既有只读入口取同日冻结回执，不预填、不补零 |
| external-authorization-required | 1 | 取得原标准指定的外部授权或供应商真实回执（只读），由所有者确认后归档 |

三类均不需要新增开发、新增费用或重复跑有效测试；逐项证据与命中 SHA256 见 `fayo-wb126-lineage-acceptance-1229.json` 与 `fayo-wb127-total-taskbook-closure-20261226.json`。盘中 8 项的代码与离线证据已交付并经真实 HTTP 联调，剩余仅为原标准要求的真实时段取证（集合竞价 09:15–09:25、双端即时价、原生涨速、真实带分事件一律不冒充）。

## 五、边界

零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值、不削弱权限与验收门禁、不重复开发/有效测试、不降低标准、不伪造证据、不擅自正式签收。本轮零新增正式签收；174 项技术通过仍待阿音逐项裁定，4 项正式登记仍待所有者确认，`commit-status-coverage` / `V6 PR Commit Coverage` 既有结构性状态缺口继续交阿音裁定。

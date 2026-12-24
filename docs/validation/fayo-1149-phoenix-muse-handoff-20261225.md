# 绯曜 FAYO · 凤凰（MUSE）交接索引 · 剩余任务与完成证据清单

- 生成时间：2026-12-25
- 交接基线：本地与 PR #1150 候选分支同为 `2524a82f0f6b4d6f50d92089154df1ba1a3e8153`；本地分支 `workbuddy/fayo-wb04-local-20261223`，远端/PR 分支 `workbuddy/fayo-lineage-coverage-20261223`。
- 定位：整合阶段交付索引，供凤凰（MUSE）接续核对。只做索引与集中登记，不新增需求、不改正式台账/状态/分母/签收，不合并、不部署、零新增费用。
- 统一复验证据：`docs/validation/workbuddy-staged-uniform-recheck-20261225-16.json`（UNIFIED-17，head 2524a82f）。

## 一、完成证据清单（按批次）

| 批次 | 成果 | 证据文件 |
|---|---|---|
| WB-107～110 | 研究/终端/就绪/完整四条链只读明细接线 | `V6_BO/docs/validation/workbuddy-{evidence-workbench-task-schema-receipt,terminal-workbench-timing-breakdown,readiness-dtl-receipt-rows,complete-workbench-run-evidence80p}-20261224.json`；`docs/validation/workbuddy-staged-uniform-recheck-20261224-14.json`（UNIFIED-15） |
| WB-111 | 凤凰技术交接对照、十项字段逐项映射、封单占流通市值消费链补齐 | `V6_BO/docs/validation/workbuddy-phoenix-handoff-field-mapping-20261224.json` |
| WB-112 C1/C2/C3 | 台账差集、衰减五类、运行验收区别与成本缺项只读明细 | `V6_BO/docs/validation/workbuddy-{research-ledger-diff-readout,intelligence-decay-reasons,deep-research-acceptance-readout}-20261225.json`；`docs/validation/workbuddy-staged-uniform-recheck-20261225-15.json`（UNIFIED-16） |
| WB-113 C4/C5 | 风险工作台运行时明细、第三链需求映射只读文本、自指基线门归一化 | `V6_BO/docs/validation/workbuddy-{risk-workbench-runtime-readout,tianshu-readiness-mapping-readout}-20261225.json` |
| WB-114 | 交易成本压力回测完整业务闭环（主入口→引擎→回执/风控判定→原用户页→断言同步） | `V6_BO/docs/validation/workbuddy-complete-workbench-cost-stress{,-display}-20261225.json` |
| WB-115 A-D | 九项核心能力集中收口：日期名册/覆盖审计 CLI、v2 滚动回测 CLI、涨跌停整数分严格门复用、跨日观察池回执语义收口 | `V6_BO/docs/validation/workbuddy-{audit-archived-funds-dated,research-runner-walk-forward-v2,history-session-inventory-limit-gate,eight-point-watch-journal-receipt}-20261225.json` |
| 整合第一批 | UNIFIED-17 统一复验 + 自指基线门真实根因修复 | `docs/validation/workbuddy-staged-uniform-recheck-20261225-16.json` |

三处交接文档：`HANDOFF.md`、`DEPLOYMENT.md`、`docs/validation/fayo-1149-handoff-latest.md`（均已同步至 WB-115，最新条目见文件头部）。

## 二、九项核心能力闭合状态（三份只读审计实证）

| # | 能力 | 状态 |
|---|---|---|
| 1 | 原始行情证据/来源身份/时点/交易日历校验 | 已闭合：`market-data-evidence.js`/`quote-observation-view.js`/`public-market.js`/`data-source-lineage.js`/`market-snapshot-quote-time.js` → `em.js`、`server.js`、`research-workspace-job.js`；三条日历链 fail-closed |
| 2 | 主源热备切换、交叉校验、同花顺 | 已闭合：`em.js:1728` 三源 [em,tx,ths]、`market-request-governor`、`quote-cross-check`/`public-market`、`market-failover`、`ths-close-history`/`ths-snapshot-evidence`；`37c0300e` 继承裁决见四 |
| 3 | 历史行情/复权/板块名册/覆盖完整性 | 已闭合 + WB-115 A 补 CLI 执行入口 |
| 4 | 调度/持久化/容错/自动恢复/无人值守 | 已闭合：`continuous-research-ops`、`account-process-lock`、`cloud-records-cas-store`、`runtime-trace`/`scheduledTraceForTimers` 十条 `tracedInterval`、10 个 workflow；无外部守护属真实阻塞 |
| 5 | 选股/决策/模拟成交/持仓/退出/复盘闭环 | 已闭合：`em.js` 主池→`decision-center`→`daily-pick-review`→`paper-session`→`closing-card-snapshot`→五期限复盘 |
| 6 | 样本外回测/交易成本/可成交性/组合风控 | 已闭合 + WB-114（costStress 闭环）、WB-115 B/C（v2 walk-forward CLI、整数分严格门复用） |
| 7 | 攻防策略/市场环境/板块联动融合 | 已闭合 + WB-115 D（跨日观察池回执语义一致性） |
| 8 | 开源因子复用/多因子评分/增益验证/正反证据 | 已闭合：`open-source-research-signals`、`extended-factor-engine`、`factor-marginal-contribution`/`factor-redundancy`/`factor-model-comparison`、`evolution-research-statistics` |
| 9 | 内部自主学习/动态评价/净化淘汰/影子验证/回滚 | 已闭合（参数注册器 `learning-profile-registry.rollback` 为真实原子写回链）；影子因子模型回滚执行器属真实阻塞 |

## 三、剩余任务清单（真实阻塞集中登记，不反复消耗积分）

1. **同花顺接入继承裁决**：提交 `37c0300ef45a07169c1c7822c8e4bd8a5febd943`（新增 `hithink-history.js` 等）不在本地对象库，`git cat-file -t`/`git log --all` 均无、`hithink-history.js` 全仓不存在；按「直接继承、禁止重复开发」不新建模块，需裁决是否合入该提交。
2. **CI 定时与外部监督**：10 个 workflow 全无 `schedule:`；`workbuddy-auto-update.yml:3,110` 与 `config/repository-auto-update-owner.json` publisher=retired；`SAFE_AUTO_UPDATE_OPERATIONS.md:86` 未启用计划任务/消息渠道；`system-readiness.js:389-390` 明示服务完全失联须外部监督确认。需部署与人工批准。
3. **影子因子回滚执行器 / 净化淘汰写操作**：`factor-shadow-evolution.js:781-787,805-806`、`factor-shadow-worker.js:719-723` 明确 `requiresOriginalHumanApproval:true`、不自动撤销既有档案；补执行器落在 `policyFiles=16` 与 456 闭包内，需裁决。
4. **22.b 候选因子接入预注册/影子晋级**：`candidate-factor-registry.js:76-93`、`close-shanghai-index.js:88-95` 自报 `promotionEligible:false`；需多交易日独立样本、完整试验历史与人工批准。
5. **策略分母与 adaptive 三规则分类**：`strategy-registry-coverage.js:121,133,140-149` 明确需 C/QS/DAT 裁定，且该文件在 456 闭包内。
6. **过拟合正反证据闭合**：`evolution-research-statistics.js:1018,1031-1033,1059` 需完整同期非重叠收益矩阵与持久化诊断。
7. **正式验收边界**：供应商授权、真实交易时段、真实线路、外部权威账本、跨年官方日历（`config/research-calendar-2026.json` 至 2026-12-31）、5/20/60 真实交易日、HTTPS/持久化恢复/真机验收、C03/C37 正式签收。
8. **凤凰九项评分**：仅作候选策略研究，须多交易日样本外回测、交易成本及实际可成交性验证后才考虑正式使用；禁止缺失补零与固定 3% 亏损承诺；本人筛选总市值口径仍为沪深主板 50-150 亿元，不与流通市值混用。
9. **环境门**：Windows 0700/0600、util-linux flock、python3、symlink/fsync EPERM、隔离 HTTP fixture 超时、网络 CONNECT 502/schannel；C37 86/62/24、C03 40/33/7（[13,14,16,22,27,29,38]）、相邻组合既有失败需 Linux CI 复核。
10. **需裁决的小项**：`scripts/eight-point-closure.js:55` 注释与 holding-watch 事后覆写、第二套 status 枚举；HTTP 侧 `watchJournal` 持久化需私有路径/人工批准；tshare 总市值映射会改 IN 闭包指纹。

## 四、接口冻结面与最终回归验收现状

- 冻结：原 V6_BO 接口、策略池、研究与历史档案；`diagnosticImplementationManifest` 456 文件 / 指纹 `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`；`buildSignalRuleSourceManifest` complete/25；`SEEDS=26`、`policyFiles=16`、`research-workspace files=24`、`signal-rule-manifest FILES=25`；1229 项五类（949/43/123/8/64/42）与 C03/C37 正式签收状态。
- CI 根因修复结论：交叉核查 workflow 引用路径、steps id、`package.json` check 转发链（`V6_BO/scripts/check-fayo.js` + `audit-fayo-integration-gates.js`），未发现可自主修复的真实配置缺陷；yml 语法由 Linux actionlint 覆盖。本批唯一根因修复为 `history-session-inventory-limit-gate.test.mjs` 的 `git show HEAD` 自指基线门钉到不可变批前 SHA，2 行、未放宽门。
- 统一复验（UNIFIED-17）：新测试组合 44/44/0（修根因后）、十文件相邻组合 100/95/5（5 项 0700 环境门）、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check` 0、语法通过；条件跳过 0、不计通过。
- 不把局部通过当作全系统验收：以上为只读定向复验，正式验收仍需上述真实条件。

## 五、凤凰交接指针

- 十项字段逐项映射与九项评分硬约束：`HANDOFF.md:43-55`、`docs/validation/fayo-1149-handoff-latest.md:31-41`、`V6_BO/docs/validation/workbuddy-phoenix-handoff-field-mapping-20261224.json`。
- 已有东财四池、同花顺、新浪接口清单与合法复用条件见上述映射证据；零新增接口、零重复开发。
- 证据目录：根 `docs/validation/`（1642 文件，含 15 份 staged-uniform-recheck，最新 UNIFIED-17）、`V6_BO/docs/validation/`（39 文件，含 WB-114/115 六份证据）。

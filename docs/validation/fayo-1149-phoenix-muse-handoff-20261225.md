# 绯曜 FAYO · 凤凰（MUSE）交接索引 · 剩余任务与完成证据清单

- 生成时间：2026-12-25
- 交接基线：WB-118 整合 `a77917d4`（WB-117 `29f1d797` 与 PR #1149 最新候选 `4baad166` 无损合并，双亲保留、merge-base `c8250563`、零冲突）；WB-118 收口提交 `7e47716acc817805af8bf9b6979ad8cb88d815a3` 已用替代网络通道补齐推送并核实远端一致；WB-119 在此基线上接续收口。本地分支 `workbuddy/fayo-wb04-local-20261223`，远端/PR 分支 `workbuddy/fayo-lineage-coverage-20261223`，每批推送后以 `git ls-remote` 核实远端 SHA。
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
| WB-117 | 裁决 6=A：`tshare` 真实总市值完整接线 + 最终闭包指纹 `7d5186f0…` 冻结 + 21 常量一次同步 | `docs/validation/workbuddy-total-market-cap-wiring-20261225.json` |
| 整合第一批 | UNIFIED-17 统一复验 + 自指基线门真实根因修复 | `docs/validation/workbuddy-staged-uniform-recheck-20261225-16.json` |
| WB-118 | #1149 最新候选无损整合 + 台账六类核实 + 62/121 闭合判定 + 38 处证据链接修正 + 168 提交逐提交冒烟 + 完整回归 | `docs/validation/workbuddy-wb118-unified-integration-20261225.json`（UNIFIED-18） |
| WB-119 | 筑底启动两观察信号 + 独立次日低开风险评价与 veto 门 + 真实样本外编排与六类专有指标 + 机会池隔夜风险只读投影 + 完整回归 | `docs/validation/workbuddy-wb119-core-closure-20261225.json`（UNIFIED-19）；三份侦察 `wb119-launch-breakout-recon-20261225.json` / `wb119-overnight-gap-recon-20261225.json` / `wb119-backtest-ci-display-recon-20261225.json` |
| WB-116 | 用户裁决 A/A/A/A/B/A/A：同花顺逐字继承与真正热备、影子环境回滚执行器、策略分类草案、观察池私有卷持久化、CI 失败根因、总市值口径 | `docs/validation/workbuddy-hithink-hotstandby-20261225.json`、`docs/validation/workbuddy-strategy-classification-draft-20261225.md`、`docs/validation/workbuddy-fingerprint-and-market-cap-ruling-20261225.json` |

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

1. **同花顺接入继承裁决 —— 已闭合（裁决 1=A）**：`37c0300ef45a07169c1c7822c8e4bd8a5febd943` 经一次 `git fetch` 可达，父提交 `5adcd247` 即当前分支 merge-base，已 `git merge --no-ff` 逐字继承（原 SHA 未改写、5 文件无冲突面）；真正热备链实证与 opt-in 边界见 `workbuddy-hithink-hotstandby-20261225.json`。
2. **CI 定时与外部监督**：10 个 workflow 全无 `schedule:`；`workbuddy-auto-update.yml:3,110` 与 `config/repository-auto-update-owner.json` publisher=retired；`SAFE_AUTO_UPDATE_OPERATIONS.md:86` 未启用计划任务/消息渠道；`system-readiness.js:389-390` 明示服务完全失联须外部监督确认。裁决 5=B：暂不解禁，先修当前 CI 失败，避免意外执行和费用。
3. **影子因子回滚执行器 / 净化淘汰写操作 —— 已闭合（裁决 2=A，仅影子环境）**：新增 `src/core/shadow-rollback-executor.js`，只接受 `environment='shadow'`，复用原 `learning-profile-registry.rollback` 原子写链，严格门保持 `requiresOriginalHumanApproval:true`/`approvedUses:[]`/`productionWeightsChanged:false`，append-only 回执不覆盖既有档案，正式权重不动；补执行器**落在 456 闭包与 policyFiles 之外**，未改闭包内文件。
4. **22.b 候选因子接入预注册/影子晋级**：`candidate-factor-registry.js:76-93`、`close-shanghai-index.js:88-95` 自报 `promotionEligible:false`；需多交易日独立样本、完整试验历史与人工批准。
5. **策略分母与 adaptive 三规则分类 —— 草案已出（裁决 3=A），裁定未做**：`docs/validation/workbuddy-strategy-classification-draft-20261225.md` 给出 C/QS/DAT 三方职责与逐条建议，未改台账、未改 `strategy-registry-coverage.js`（该文件仍在 456 闭包内）、未改 1229 项五类与分母。
6. **过拟合正反证据闭合**：`evolution-research-statistics.js:1018,1031-1033,1059` 需完整同期非重叠收益矩阵与持久化诊断。
7. **正式验收边界**：供应商授权、真实交易时段、真实线路、外部权威账本、跨年官方日历（`config/research-calendar-2026.json` 至 2026-12-31）、5/20/60 真实交易日、HTTPS/持久化恢复/真机验收、C03/C37 正式签收。
8. **凤凰九项评分**：仅作候选策略研究，须多交易日样本外回测、交易成本及实际可成交性验证后才考虑正式使用；禁止缺失补零与固定 3% 亏损承诺；本人筛选总市值口径仍为沪深主板 50-150 亿元，不与流通市值混用。
9. **环境门**：Windows 0700/0600、util-linux flock、python3、symlink/fsync EPERM、隔离 HTTP fixture 超时、网络 CONNECT 502/schannel；C37 86/62/24、C03 40/33/7（[13,14,16,22,27,29,38]）、相邻组合既有失败需 Linux CI 复核。
10. **需裁决的小项**：`scripts/eight-point-closure.js:55` 注释与 holding-watch 事后覆写、第二套 status 枚举仍保留。HTTP 侧 `watchJournal` 持久化**已闭合（裁决 4=A）**：`src/server/http-watch-journal.js` 复用 `V6_USER_SETTINGS_DIR` 原私有设置权威，客户端不可传路径，与离线 CLI 同严格门/只读回执，`src/server/research-worker.js` 二次跑同一 `runCompleteWorkbench`，8/8/0。
11. ~~需单独裁决：闭包指纹新基线 + 真实总市值接线（裁决 6）~~ **已闭合（WB-117，单独裁决 A）**：`tshare` 真实总市值已完整接线（两条四池映射 → items 逐字段挑选 → 复盘/短线消费链 → 只读明细），与流通市值独立口径、不混用、不补零、不改正式阈值；最终闭包指纹 `7d5186f02d1479e8ab7841cf1f217c8c2d6332a30e8d4dda82da4fd26ca4afc9`（456 文件名单不变）、signal manifest complete/25 `35480dd4…`，21 个测试常量与 7 处真实测试合同断言一次同步，历史证据保留原值。见 `docs/validation/workbuddy-total-market-cap-wiring-20261225.json`。

12. **WB-118 整合后真实剩余（集中登记，不循环消耗积分）**：3 项合并基线漂移自指门（`readiness-dtl-data-receipt-rows-display` / `research-ledger-diff-readout` / `tianshu-readiness-mapping-readout`）因 #1149 侧对 `operations.js`(39 行)、`research.js`(7 行)、`tianshu.html`(426 行) 的独立修改，工作树相对批前不可变基线的差异不再只有本批追加段；本批已把 5 处自指门钉到各批前不可变 SHA（`9a2b9679`/`be9953c8`/`cd775109`/`cad02af9`/`63fc9678`），3 项转绿、此 3 项**不放宽、不覆盖历史证据**，待原负责人按不可变 SHA + 差异归一化重钉。62 待开发中 C39 项、121 待集成中 C26 项为真实缺口，47 候选复核按原验收条件补证交原负责人裁定，8 盘中待验与 42 外部阻断按实际条件登记；详见 `docs/validation/wb118-integration-development-closure-20261225.json`。`research-context-request-budget.test.js` 12/13/1 为既有失败（在 `2524a82f` 与接线前 HEAD 上同样存在，非本批引入）。

13. **WB-119 收口后真实剩余（集中登记）**：本批已闭合筑底启动两观察信号、独立次日低开风险评价与三处 veto 门、`launch-gap-holdout` 样本外编排与六类专有指标、机会池隔夜风险只读投影（详见 `workbuddy-wb119-core-closure-20261225.json`）。仍需外部条件或原负责人裁定：① 3 项合并基线漂移自指门（第 12 项，不放宽、不覆盖历史证据）；② 冻结门组合 196/193/3 中的 3 项同源自指门；相邻组合 161/159/2 中 2 项既有 Windows 环境门（offline CLI、learning HTTP），经 HEAD 版 `server.js` 基线对照确认非本批引入；③ WB-119 专项样本外验证的合法授权全市场历史行情、完整交易日历与供应商原始回执（跨年官方日历仅至 2026-12-31），未取得前不调整正式规则/权重/阈值、不承诺收益或上涨概率；④ 完整 Linux 回归、C03/C37 正式签收、凤凰九项评分正式化、真实卡片逐卡接线与真机双端验收（平台侧，不得把只读诊断计为逐卡双端验收）；⑤ 策略分母 C/QS/DAT 裁定（草案已出）、47 候选复核按原验收条件补证、62 待开发中 C39 与 121 待集成中 C26 真实缺口禁止擅自开发。

## 四、接口冻结面与最终回归验收现状

- 冻结：原 V6_BO 接口、策略池、研究与历史档案；`diagnosticImplementationManifest` 456 文件 / **WB-119 收口后最终指纹** `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`（历史链：原 `8ed5dc7b…` → 裁决 1=A 继承 `dc04a878…` → 裁决 6=A 接线 `7d5186f0…` → WB-118 整合 `cacae711…` → WB-119 本值；456 名单不变）；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；`SEEDS=26`、`policyFiles=16`、`research-workspace files=24`、`signal-rule-manifest FILES=25`；1229 项编号/分母/验收标准不变，最新六类为 949/62/121/47/8/42（见 `wb118-taskbook-reconciliation-20261225.json`），C03/C37 未正式签收。
- CI 根因修复结论：交叉核查 workflow 引用路径、steps id、`package.json` check 转发链（`V6_BO/scripts/check-fayo.js` + `audit-fayo-integration-gates.js`），未发现可自主修复的真实配置缺陷；yml 语法由 Linux actionlint 覆盖。本批唯一根因修复为 `history-session-inventory-limit-gate.test.mjs` 的 `git show HEAD` 自指基线门钉到不可变批前 SHA，2 行、未放宽门。
- 统一复验（UNIFIED-17）：新测试组合 44/44/0（修根因后）、十文件相邻组合 100/95/5（5 项 0700 环境门）、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check` 0、语法通过；条件跳过 0、不计通过。
- 不把局部通过当作全系统验收：以上为只读定向复验，正式验收仍需上述真实条件。

## 五、凤凰交接指针

- 十项字段逐项映射与九项评分硬约束：`HANDOFF.md:43-55`、`docs/validation/fayo-1149-handoff-latest.md:31-41`、`V6_BO/docs/validation/workbuddy-phoenix-handoff-field-mapping-20261224.json`。
- 已有东财四池、同花顺、新浪接口清单与合法复用条件见上述映射证据；零新增接口、零重复开发。
- 证据目录：根 `docs/validation/`（含 15 份 staged-uniform-recheck 最新 UNIFIED-17，WB-118 五份：`workbuddy-wb118-unified-integration-20261225.json`(UNIFIED-18)、`wb118-taskbook-reconciliation-20261225.json`、`wb118-integration-development-closure-20261225.json`、`wb118-evidence-links-20261225.json`、`wb118-per-commit-smoke-20261225.json`；WB-119 四份：`workbuddy-wb119-core-closure-20261225.json`(UNIFIED-19)、`wb119-launch-breakout-recon-20261225.json`、`wb119-overnight-gap-recon-20261225.json`、`wb119-backtest-ci-display-recon-20261225.json`）、`V6_BO/docs/validation/`（含 WB-114/115 六份证据）。

## 六、WB-120 统一裁决交接与接收核实

- 裁决来源：用户 15:08《【FAYO统一裁决】》，由阿音代表用户承担技术裁决与验收，替代 15:06 的逐项裁决回复；不再逐项提出选择题，在已有授权内持续推进，单项阻塞不停止整个任务，全部可自主完成事项闭合后统一交付。
- 批前不可变 SHA（经核实、按裁决第 5 条钉住）：`7aea0622695fde34504dca477453191195d0e26c`；候选分支 `workbuddy/fayo-lineage-coverage-20261223` 仍独立，未合并 dev、未部署、未上线。
- 台账：1229 项唯一台账与六类 949/62/121/47/8/42 分母不变；949 已签收不重做；C/QS/DAT 维持原正式口径；影子回滚仅影子、正式权重不动；凤凰九项评分维持候选研究（验证有效后再提交晋级申请）；定时发布/publisher 暂不解禁。
- 本批完成：47 项候选逐项按原标准复核补证（43 项证据齐备可提交阿音裁定、4 项需补证）；42 项外部阻断逐项登记真实阻断与解除条件（不擅自采购或解除权限限制）；8 项真实交易时段只读验证安排（2026-12-25 15:08 已收盘，待下一真实交易时段，不实盘交易、不实发通知、不伪造结果）；C26/C39 共 65 项逐项核实点名证据并登记真实剩余动作；现有 CI 失败根因定位与最小修复。
- CI 根因与修复：`V6 CI` run `51743382623` 的 `Draft batch preflight without repeating complete acceptance` 因 `scripts/ci/runner.cjs` → `changedDocs(p)` 末尾 `git diff --check 4baad166 HEAD` 失败：两个文件以 CRLF 提交进 blob，共 384 行被判 trailing whitespace。仅将 `V6_BO/docs/validation/workbuddy-complete-workbench-run-evidence80p-20261224.json` 与 `V6_BO/tests/governance-factor-attempt-coverage-readout.test.mjs` 行尾 CRLF→LF，内容逐字等价（JSON 解析、`node --check` 通过），不降低任何断言、不掩盖真实变化。`V6 PR Commit Coverage` run `51743382684` 因 PR #1150 commits=162 中 #1149 侧并入提交缺 `v6/per-commit-smoke` 状态而失败，属合并历史结构性状态缺口，不擅自发布状态、不改门禁，交阿音裁定。
- 指纹核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；修复文件不在闭包内，指纹与 WB-119 一致。
- 一次必要复验：`npm run check` failures=[]；修复后 `git diff --check 4baad166` 通过；draft 四组合 49/49/0；Windows 五组合 56/49/7（7 项均为 `ci-smart-runtime.test.js` 的 symlink/EPERM 环境门，须 Linux 真实复验后再分类，失败不得直接计为通过）；条件跳过 0。C03/C37 通过 Linux 及原验收门禁后交阿音统一裁定，不提前认定完成。
- 数据条件（裁决第 3 条）：腾讯/新浪合法免费历史行情源只读探测可达（18/30 根真实日线，未落生产数据），东财源不稳定已如实登记；跨年官方日历已取得国务院办公厅 2027 年节假日安排权威原文（国办发明电〔2026〕10号，2026-11-05）；【WB120后最终收口裁决 #3】已取得上证函〔2026〕4229号与深证会〔2026〕492号休市公告原文，按原系统格式补齐 `V6_BO/config/research-calendar-2027.json`（365 日显式 sessions / 243 交易日）并验证跨年切换 5/5，2026 内置日历与冻结接口不变、BSE 原站证据未取得、FLAGS 不认证交易资格；详见 `docs/validation/fayo-wb120-calendar-2027-closure-20261225.json` 与 `fayo-unified-ruling-free-data-20261225.json`。使用现有免费 GitHub Linux CI 与合规推送通道（代理 http://127.0.0.1:51220），不新增费用、服务器或付费服务。
- 本批证据：`docs/validation/fayo-unified-ruling-20261225.json`、`fayo-unified-ruling-candidate-recheck-20261225.json`、`fayo-unified-ruling-external-blockers-20261225.json`、`fayo-unified-ruling-intraday-20261225.json`、`fayo-unified-ruling-c39-c26-20261225.json`、`fayo-unified-ruling-ci-rootcause-20261225.json`、`fayo-unified-ruling-free-data-20261225.json`。
- 凤凰实际接收结果：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已更新并核实最终 SHA、CI 结论与指纹；凤凰（MUSE）侧九项评分正式化、真实卡片逐卡接线与真机双端验收仍属 MUSE 侧事项。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据。

## 七、WB120 后最终收口裁决、最终整合与凤凰（MUSE）交接

- 裁决来源：用户 16:04《【FAYO｜WB120后最终收口裁决】》，阿音已核对最新远端提交 `99e976b5`，由其承担技术裁决与验收；直接执行、不再反复请示，单项阻塞不停止整个任务，全部可自主完成事项收口后一次性交付。
- 批前不可变 SHA：`99e976b57337212eb444d5a27ec73365771e7a84`（用户裁决时核实的远端提交）；本批提交序列 `cb64f4ca`（裁决 #3/#1）→ `9a35bc41`（裁决 #2/#5）→ `80ad698b`（裁决 #4）→ 本交接提交；最终远端 SHA 以推送后 GitHub API 核实为准，见最终报告。候选分支 `workbuddy/fayo-lineage-coverage-20261223` 仍独立，PR #1150 仍 open/draft、未合并 dev、未部署、未上线。
- 台账不变：1229 项唯一台账与六类 949/62/121/47/8/42 分母不变；949 已签收不重做、禁止重复计数；C/QS/DAT 维持原正式口径；影子回滚仅影子、正式权重不动；凤凰九项评分维持候选研究；定时发布/publisher 暂不解禁。62/121 内部闭合判定 A46/B39/C65/D33=183 分布不变。
- 裁决 #1：47 项候选按各自原验收条件复核，不叠加其他任务验收条件；REPORT03/REPORT12/REPORT13/UI12 复用 `fayo-1149-development.json` 对应 *Proof 索引共 17 份既有证据文件，禁止重复开发；47/47 证据齐备，全部提交阿音技术签收（不擅自签收）。证据 `fayo-wb120-final-candidate-recheck-20261225.json`。
- 裁决 #2：C03 40/33/7、C37 86/62/24 与原基线一致；Linux 主 CI 草稿预检通过，`V6 CI` verify/verify-web success，`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard`、`V6 Per-Commit Smoke`（per-sha 收据与 per-commit-evidence）success；Windows 0700/0600、flock、symlink/EPERM 归为环境差异，失败不计通过、不提前认定 C03/C37 完成。第一亲链 11 提交真实逐提交冒烟 421/6/0（6 项为已登记的自指基线漂移门），不伪造状态、不降低门禁、不重复跑无关测试。证据 `fayo-wb120-regression-acceptance-20261225.json`、`wb120-per-commit-smoke-20261225.json`。
- 裁决 #3：上交所 `c_20261223_10841920.shtml` 与深交所 `stcn id=10140063` 公告原文哈希留证；按原格式补齐 2027 研究日历，七个休市区间、五个周末休市声明、复市日与沪深公告逐项一致；跨年切换 2026-12-31 → 2027-01-01..03（休市）→ 2027-01-04（首个交易日）无缺口无重叠；来源发表日期 2026-12-23 不倒填；冻结接口（BUNDLED_CALENDAR 仍指 2026 文件）与 456/25 指纹不变。证据 `fayo-wb120-calendar-2027-closure-20261225.json`、`V6_BO/tests/research-calendar-2027-crossyear.test.js`（5/5/0）。
- 裁决 #4：日历/数据条件阻塞解除后，A46 直接继承、B39 并入候选复核补证、C65 逐项补证登记（剩余仅原日序列/同日冻结原档/观察期）、D33 按实际条件登记；8 项盘中验证本轮延期、42 项外部阻断保留且不再反复排查，不影响其他任务推进。证据 `fayo-wb120-remaining-1229-closure-20261225.json`。
- 裁决 #5：筑底启动与隔夜低开风险沿原任务验收三契约——前一日缺真实风险证据不得默认低风险（最小加严：`gap===null && category===null` 返回 insufficient-data/unknown，保留时钟、既有 G4 断言不变）；次日 9:25 竞价证据与前日预测分离（三段状态机、previous 仅作阶段/时钟门、post-open 独立类别）；未验证策略不得改变正式准入（researchOnly/canTrade/canNotify/certifiedLive/weightsChanged 与 server.js 三处 veto、四处 nextDayLimitProb 形态不变）。组合 40/40/0。证据 `fayo-wb120-launch-gap-acceptance-20261225.json`、`V6_BO/tests/overnight-gap-final-acceptance.test.js`。
- 接口冻结核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；本批新增/修改文件均不在冻结闭包内，指纹与 WB-119 一致。SEEDS=26、policyFiles=16、research-workspace files=24、signal-rule-manifest FILES=25 未变。
- 一次必要统一复验：`npm run check` failures=[]；`git diff --check 4baad166 HEAD` 0；`changedDocs` 草稿预检复现 OK；关键组合（日历 5/5/0、裁决 #5 40/40/0、draft 49/49/0、Windows 五组合 56/49/7 环境门）条件跳过 0；工作区干净。
- 凤凰（MUSE）交接：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已同步并核实最终 SHA、CI 结论与指纹；九项评分正式化、**原卡片逐卡接线**与**真机双端验收**由 MUSE 侧接手，验证有效后再提交晋级申请；零新增接口、零重复开发。证据目录 `docs/validation/`（本批 9 份 WB-120 证据 + 日历配置与两个测试文件）。
- 剩余集中登记（交阿音统一裁定，单项不停止任务）：`V6 PR Commit Coverage` 合并历史结构性缺 `v6/per-commit-smoke` 状态（不擅自发布状态、不改门禁）；C03/C37 正式签收与 3 项自指基线门、2 项 Windows 环境门；47 项候选技术签收结论；C65 原数据/观察期；8 项盘中延期、42 项外部条件；BSE 2027 原站休市证据未取得；凤凰九项评分与真机双端验收属 MUSE 侧。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不重做 949 项已签收。

## 八、WB-121 真实历史样本外回测、5 项失败统一核对与最终统一交接

- 指令来源：用户《请主代理直接继承 G1～G3 已完成的全部成果，不要重复开发……完成真实历史样本外回测，核实筑底识别、次日低开风险、误报漏报率及交易成本，不以单元测试代替实际效果验证》；直接继承 WB-119 已闭合的 LAUNCH-G1/G2、GAP-G1～G3、BT-G1/G2、DISPLAY-G3，零重复开发、零新增回测引擎、不调参、不改正式权重/阈值、不扩范围、不放宽验收标准。
- 提交与远端核实：`14adcc3508b2d8841d2f9e3176e5f7bd90661b08`（WB-121 真实历史样本外回测与实际效果验证）已推送候选分支 `workbuddy/fayo-lineage-coverage-20261223`；GitHub API 核实 PR #1150 head=`14adcc35…`、state=open、draft=true、merged=false、commits=170；本交接提交及最终 SHA 以推送后再次核实为准，见最终统一交接报告。
- 关联测试 5 项失败统一核对：冻结常量组合 196/193/3 + 相邻组合 161/159/2 共 5 项，逐项定位为 3 项既有合并基线漂移自指门（钉不可变 SHA `be9953c8` / `cd775109` / `63fc9678` 与 #1149 侧独立修改 operations.js / research.js / tianshu.html）与 2 项既有 Windows 环境门（symlink EPERM、隔离 learning HTTP 服务未启动）；`batchIntroduced=0`、`existing=5`。本批未改任何源码或测试断言，不放宽门禁、不改写原负责人基线、不虚假签收；Linux CI 复验确认环境差异，失败不计通过。证据 `docs/validation/fayo-wb121-real-history-holdout-20261225.json`。
- 真实历史样本外回测（不以单元测试代替实际效果验证）：合法免费公开源、零新增费用、不落生产行情数据；新浪不复权 400 根真实日线 × 6 标的（600519/601318/600036/000001/000858/601899），腾讯 qfq 仅价格口径交叉核对、不混入未复权成交/限价判定；共同交易日 400（2025-05-09～2026-12-25），`splitDay=280`，样本内 280 / 样本外 120 个交易日（2026-07-03～2026-12-25）；720 名义单元、714 个有次日证据的可评价单元，末日 6 单元保留未知、不补零；严格门拒绝 mock/simulated/fixture/synthetic/dummy/stub/test-sample 来源标识。可复现输入 `docs/validation/fayo-wb121-holdout-real-input-20261225.json`（SHA `4f5a0f451290b17e6e3e178fd0ac956c851864d53765414dd4e47b656b4b9535`）。
- 真实执行：复用既有 `evaluateEarlyOpportunity`（60 根真实未复权收盘 bar 滚动）、`evaluateOvernightGapRisk` / `riskOverridesOpportunity` / `gateOpportunity`、`validateLaunchGapHoldout`、`costStress`、`barsToIndicators`；CLI `node V6_BO/tools/research-runner.js launch-gap-holdout docs/validation/fayo-wb121-holdout-real-input-20261225.json` 真实执行 status=0，CLI 与进程内报告 `datasetFingerprint=56cf14956d4666f79cd231040c43f2ed66f62d59ac88673ac460e302d69e78f5` 一致，六类指标均 `descriptive-only`。
- 实际效果（描述性观测，不构成收益承诺、校准概率、因果或独立样本认证）：筑底识别信号命中 129，其中 `early_ma_convergence`=16、`early_macd_near_zero`=16（G1/G2 如实统计、无补零）；次日低开风险 level low=704 / elevated=10 / high=0 / unknown=0，类别 overnight-gap-down=461 / none=253，低开 >3% 10 次、>5% 0 次、veto 0，平均缺口 -0.1997%；混淆矩阵 TP=17/FP=14/FN=351/TN=332（denom=714），误报率 0.0405、漏报率 0.9538（沿用"同股命中/未命中日期与次日收盘方向"既有口径，非全市场漏选率）；突破失败 8/714（0.0112）；最大不利波动 -7.1509%；往返成本口径 2×8+2×10+5=41 bps，四场景成本压力零成交（`selectCandidates=null`、`returnPct=0`），仅登记成本敏感性与口径、不宣称收益或可成交认证；次日 9:25 竞价证据与前日预测分离，前日缺证据返回 insufficient-data/unknown、不默认低风险。
- 证据链保护测试：`V6_BO/tests/real-history-holdout-effect.test.mjs`（4/4/0）仅保护输入/证据/CLI/5 项分类逐链一致，明确"实际效果验证来自真实 CLI 执行，不以单元测试代替"。一次必要统一复验：关联 8 文件组合 49/49/0、`npm run check` failures=[]、`git diff --check 4baad166 HEAD`=0、工作区提交后干净；本批仅新增 3 文件（1 测试 + 2 证据），未改任何正式源码。
- CI 结论（head_sha=`14adcc35…`）：6 次运行中 5 项 success（`V6 CI`、`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard` PR/push 两次、`V6 Per-Commit Smoke`）；`V6 PR Commit Coverage` 于 `Check exact PR head against each real per-SHA test result` 步骤 failure，经查该 workflow 连续 8 批（7aea0622、9d2e293b、99e976b5、cb64f4ca、9a35bc41、80ad698b、b014c939、14adcc35）均 failure，属既有合并历史结构性缺 `v6/per-commit-smoke` 状态，交阿音统一裁定，不擅自发布状态、不改门禁、不伪造结论。
- 接口冻结核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；SEEDS=26、policyFiles=16、research-workspace files=24、signal-rule-manifest FILES=25 未变；本批新增文件均不在冻结闭包内，指纹与 WB-119/WB-120 一致。
- 凤凰（MUSE）交接：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已同步 WB-121 真实回测结论、SHA、CI 与指纹；凤凰九项评分正式化、**原卡片逐卡接线**与**真机双端验收**仍属 MUSE 侧，验证有效后再提交晋级申请；零新增接口、零重复开发。证据目录 `docs/validation/`（本批 2 份 WB-121 证据 + 1 个证据链保护测试）。
- 剩余集中登记（交阿音统一裁定，单项不停止任务）：3 项自指基线漂移门与 2 项 Windows 环境门、C03/C37 正式签收、`V6 PR Commit Coverage` 结构性缺状态、47 项候选技术签收结论、C65 原数据/观察期、8 项盘中只读验证延期、42 项外部条件阻断、BSE 2027 原站休市证据、凤凰九项评分与真机双端验收。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不重做 949 项已签收、不放宽验收标准。

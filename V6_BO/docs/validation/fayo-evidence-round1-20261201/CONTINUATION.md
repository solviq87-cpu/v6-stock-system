# 第八专项第一批续接：原条件证据、参与计划和可信度分离

基线：f64df38cfeeb31b2608765fe08df6fa28011ed68；本次修改3个原生产文件和1份新增测试，不新建交易/推送/归档系统。核对最新主线 19cf8d9e9b69fc258dad4799d12142aad184427b 与唯一其他开放PR #650 的头 00227c1dea9ec14d51cd6615d72ea1236e4441b5：三处原生产文件的 blob 与本专项前一提交完全一致。主线和本分支已分叉，未自动合并其他专项。

## 已有实际远端验证（仅前一提交）

f64df38c 的6个 GitHub Actions 工作流成功：46501670763（PR V6 CI）、46501615640（push V6 CI）、46501670729 / 46501615641（浏览器）、46501670721（提交覆盖）、46501615786（冒烟）。PR CI 的 verify job 142141022373 包含 Verify source and run tests、全源构建、离线真实服务启动等成功步骤。不能将前一提交的 CI 结果继承为本次新提交结果。

## 修复与局限

1. research36 原36策略入口：证据声明的冲突/撤回/失效、附加时钟、显式证券别名、失效期限纳入门禁；技术指标原日线窗口也检查这些声明。保留原实验输入与合成测试，不能把它们视为真实收益。
2. participation-plan 原参与计划：市场环境审核不再丢弃原始字段，复用原 contextVisible；显式证券身份冲突、当前确认的无效来源/撤回/迟到证据不能激活参与条件；当前信号证券和策略身份改变使旧计划失效。保留原报价15秒门禁、费用、风控、计划版本及交易禁权。
3. research-decision-review 原个股详情：新 traceReview 分离“原报告命中”与“原时点、证券、字段、单位、条件比较均可核对”；在原研究时点而非较晚查看时点检查证据。相同引用和字段不同值的冲突进入缺口；同源不同指标不认证独立性。旧 reported counts 为兼容保留，增加 reportedCountsOnly，原研究下一步核查列表接入缺口。没有重构 UI；旧界面仍需最终集成展示新字段。
4. 该详情新增四维保守等级投影：来源真实性 D（没有独立供应商认证），工程可靠性 D（报告不拥有独立运行回执），策略有效性仅在条件可追溯时 C、否则 D，当前机会质量 D（报告缺少完整准入及效果证据）。不合成总分、不输出概率、不授权交易/推送。C/D不是整套系统评级，B/A/S 未接入独立效果回执前不可授予。

## 十大证据类别原模块映射（文件存在不是验证通过）

| 类别 | 原有模块/原路径 | 待证明的内容 |
|---|---|---|
| 数据真实性 | market-evidence-quality, market-data-evidence | 独立来源及原始记录真实性 |
| 行情时效完整性 | quote-observation-view, quote-source-window-quality | 盘中样本、来源/时效及完整性 |
| 策略因子有效性 | research36, research-validation-suite, strategy-evidence-replay | 独立冻结的历史与前向评价 |
| 市场及板块 | market-sector-stock-linkage, market-sector-pattern-linkage | 同时点归属、持续性、反证 |
| 个股入选排序 | candidate-rationale, research-decision-review | 真实生产候选的完整原始引用与漏选对照 |
| 形态启动修复 | pattern-outcome-study, a-share-patterns | 独立提前量、假信号、样本外结果 |
| 参与与风险 | participation-plan, participation-plan-replay | 原风险、价格及成交条件的可靠性 |
| 推送效果 | production-signal-journal, investment-assistant-message | 正式发送和送达回执、后验固定期限 |
| AI学习 | fayo-model-evidence-audit, model-forward-evaluation | 原模型与新模型的公平、独立比较 |
| 工程联动 | research-evidence-bundle, unified-run-audit | 具体调用及正式运行回执 |

每个未来认证须绑定来源、冻结版本/指纹、观察/可得/记录时点、适用范围、有效期/撤回条件及验证方法。不存在的来源或缺少真实样本保持待验证。

## 评级与实证标准

D：缺失、无效、冲突或验证失败。C：可追溯的理论/计算，不证明效果。B：已获得有明确范围、版本和固定评价目标的初步真实实证，报告样本分母与未成熟/失败记录；不把同源指标数当独立样本。A：事前冻结方案、独立历史测试集、时间隔离及固定交易成本和可成交限制，提供对照、全部试验和结果，按预注册最小有意义效果、显著性校正和检验功效达标。S：在A基础上独立真实前向观察和实际运行证据同样达标。统计门槛按具体目标和样本依赖设定，不凭空规定统一胜率、天数或笔数。参考 Bailey 等 2017（https://scholarworks.wmich.edu/math_pubs/42/）与 Harvey/Liu/Zhu 2016（https://www.nber.org/papers/w20592）。本次只接通保守 C/D 投影，不声称完成高等级自动认证。

## 本次测试与任务状态

新增 tests/fayo-evidence-condition-participation.test.js，包含正常基线、无效证据、市场原字段、原证券身份、确认来源、同源冲突、旧历史与当前查看时间分离等回归。由真实整库CI执行；本地容器不能解析 GitHub raw 域名，未取得完整依赖，未在本地运行该整套新测试。原30项状态不可因新增代码自动变绿。本轮加强 02.04/02.05/02.06、03.01—03.06、04.01/04.02/04.04—04.06；05策略效果和真实运行仍需真实样本和独立回执，不能标绿。第一批仍未全部验收。回滚仅revert本次提交，原档案与数据不动。

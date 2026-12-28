# 版本增量与交付自检

## 固定范围与核验口径

以下 D 代表 ZhuLinsen/daily_stock_analysis 的 `bc82188b023a8f7080d2b6a9392ddd8aba913bd5`。T 只代表 **shy3130/tick-stock-panel** 的 `1b4514013aa0769b1cd07800998a5a170b8e90e3`。表内短哈希额外定位引入或修订行为的历史提交，行为以固定快照复核。F 指绯曜隔离开发快照 `f8fa47425631819c8c971caaf28921dee5e9d361`，M 指 #1149 独立分支 `20e76e24f2ebaead6b483861feeb8a4e5e30fd0f`。F 代码路径默认相对 V6_BO，M 相对 V6_BO/public/nova，T 的 app 和 tests 相对 backend。映射沿用 #168 的 items.csv，均为关联项，不新增编号。

| 盘点口径 | D | T |
|---|---|---|
| Git 非浅克隆，遍历本地全部引用及 HEAD 可达历史 | 全部 1272，HEAD 1272，148 标签，git describe 为 v3.36.0-35-gbc82188b | 全部 2362，HEAD 1459，另有 903 不在 HEAD 祖先链，93 标签，git describe 为 v0.5.3 |
| HEAD 日志最末根提交及最新提交，按提交日期计 2026 年 12 月条目 | 4a003c94 初版至 bc82188b，77 条 | d93dc0cb v0.1.19 至 1b451401，70 条 |
| 受跟踪的 README 类 Markdown、docs 下 Markdown、Actions 工作流 | 6、66、8 | 18、43、5 |
| 文件名符合 test_*.py、*_test.py、*.test.{js,ts,jsx,tsx} 或 *.spec 同扩展名 | 534 文件，其中 tests 380、apps 154 | 700 文件，其中 backend 494、frontend 154、packages 50、mcp-server 2 |

统计可以用 `git rev-list --count --all`、`git rev-list --count HEAD`、`git log HEAD --format='%cs %H %s'` 和 `git ls-tree -rz --name-only HEAD` 重建。盘点覆盖已取回的引用和全树文件名，逐个追溯下表中的实现、历史补丁与测试。没有逐行审查每一个历史版本，测试文件计数也不能换算成用例通过数。D 的 README 工作台 GIF 已在主研究中核过，此处对照 docs/agent-trajectory-eval.md、analysis-context-pack.md、decision-signals.md、screening-engine.md 与实际代码，重点追查演示未呈现的失败分支。T 的 README 第 87 行明示首页使用演示行情，screenshots 中有 21 张 PNG。另看了 AI对话助手、AI复盘、个股分析报告三张图中的浮层问答、按日复盘与报告追问，对照 docs/ai-integration.md 和 docs/release-v0.5.3.md。截图中的价格、总结和建议均不能充当真实证据。没有用户视频或 kyu520 源码。

## 三方差异与实施落点

D 默认按项目 MIT 处理，保留版权及许可是代码复用前提。排行器另按文件标头的 Apache-2.0 审查。T 工作台根目录 MIT 仅作为文件来源线索，身份不一致和子包限制未消除，本附录不引入代码或包。尤其 `packages/tivelo-market-cn` 的 PolyForm Noncommercial 1.0.0 与 MIT 条款须按具体文件及组合处理，未将该依赖装入测试环境。行情、模型、新闻及外发授权分开。以下所有条目只完成研究和表内列示的测试，未在 F 或 M 增加接线，未执行商业 API、真实外发、生产升级或页面验收，性能收益均未测，正式销账为 0。

| 固定源及实际机制 | F、M 对照与取舍 | 原任务与验证范围 |
|---|---|---|
| D e8ff2ae6 的 evals/agent_trajectory/metrics.py 中 compute_trajectory_metrics、compute_stage_trajectory_metrics 和 compute_stock_scope_metrics 分别核预期工具、阶段和标的范围。相同工具与参数的重复调用、失败后重试、缓存复用分列。run_eval.py 的 _evaluate_sample 按样例报告，违规可出现在成功退出的报告中。 | F 的 server.js 中 /api/research/agent-status 仅编辑者可读，取 factor-research-agent.js 的 readAgentStatus。src/core/runtime-trace.js 已有 workerReceipt 与 importWorkerReceipt。直接沿用追踪，在离线回放中按证券、截止时刻、快照版本核收据，避免把工具被调用当作取到可用证据。M 的 muse-p3bc-ev.mjs 已引入 muse-p3bc21-authority.mjs 的 verifyEvidenceArtifact，可沿用原件复核，缺解析器时保留缺口。 | FN092、C21、SYS06、SYS40。D 的 test_agent_trajectory_metrics 与 test_agent_trajectory_run_eval 通过，真实执行器及模型未跑。 |
| D bc82188b 的 src/agent/tools/analysis_tools.py 中 _handle_calculate_ma 在可用均线为空时先返回数据不足，防止 0 等于 0 被当作多头排列。600bd8cf 的 src/daily_market_context_guardrail.py 中 apply_daily_market_context_guardrail 识别风险标签、仓位约束、保守文本，将激进买入降为观察，并由 _sync_softened_dashboard_fields 同步看板。 | F 的 src/core/recommendation-evidence-review.js 中 reviewRecommendationEvidence、signal-evidence-chain.js 中 createSignalEvidence 已有审核和冻结入口。给同一信号对照缺指标、全零、旧行情、风险否决，统一核对列表、详情、推送和回放的动作、原因与依据。M 的 muse-real-cards-b.mjs 引入 muse-card-evidence-display.mjs 的 evidenceDisplay，仅能列出字段状态。放弃按模型文字与阈值改写真实信号，保留原始冻结判据。 | C09、C21、SYS06、SYS13、STR07。D 的 test_daily_indicator_tool_results、test_daily_market_context_guardrail、test_phase_decision_guardrail 通过。尚未证实 F 有同一缺陷。 |
| T 842a4d86 的 app/strategy/ai_generator.py 中 AIStrategyGenerator.validate_code 解析语法树，检查入口、执行后端、元数据、信号和安全规则。ai_iterator.py 中 AIStrategyIterator.iterate 保留改动前的当前草稿回测，模型漏调时补测，末轮修改后补一次最终版。_backtest_evidence 对失败或缺指标返回空统计和错误。test_ai_iterate.py 另测较新失败替换早期成功、保存 research_only 草稿。 | F 的 src/core/factor-research-agent.js 中 validateConfig 已强制 researchOnly 及 canTrade=false，src/core/fayo-model-evidence-audit.js 有 forwardScopeReport。只适合独立核对最后一版参数及样本指纹与回测收据，版本不同继续待验证。拒绝执行模型生成代码。T 这些流程没有证明样本外、成本、滑点、无未来函数或多策略交叉均成立。 | SYS05、SYS39、STR07、STR08、C21。T 本项静态核对，测试依赖阻塞见下。 |
| T 98c0180f 的 app/custom/assistant/chat_service.py 中 chat_stream 对 actions.py 的 PRIVATE_READS 五类本地敏感读取逐次确认，独立于写动作免确认偏好。PendingRegistry 用进程内事件按 call_id 区分批准、拒绝和超时。轮次确认可设置为零关闭，_truncate_history 最多 16 条，_guard_input_budget 用粗估字符量加输出预留。 | F 的编辑权限与只读预览必须继续独立。M 的 muse-p2b-route.mjs 已引入 muse-p2b-permission-guard.mjs 的 routePermissionGuard。只取拒绝与超时分列，沿原权限链核会话、设备、动作和证据，不新增免确认通道。进程内等待表无法证明崩溃后持久幂等。 | C39、SYS25、SYS26、SYS28。离线直接调用 PendingRegistry，三种结果与处理后重复决策均符合预期。未测浏览器确认和跨进程。 |
| D 22b11ea4 的 src/services/screening/ranker.py 中 _build_bounded_ranking_prompt 在候选大于 3 时选用紧凑输出，并记录降级。_RANKING_COMPACT_FIELDS 不含完整结构中的 invalidators、watch_items 等字段。该文件明确派生自 AlphaSift 9f522747caafd3c0b1ddb7e14d5cf44c8580b6cf，Apache-2.0。 | F 的 src/core/local-model-learning-proposer.js 中 codedRequest 按本地端点、模型摘要、版本及词典散列缓存公共词典，proposeLocalModel 冻结输入并复核指纹。保留已有缓存。仅在非证据性排序摘要评估缩短文本，禁止裁掉失效条件、证据引用、数据时间、样本和周期。无引入模型 SDK 的理由。 | C21、C32、FN101、SYS39。D 的 test_screening_ranker 通过，无实测 Token 节省。 |
| T 2e2cbb81 的 app/services/market_recap.py 中 effective_system_prompt 给自定义提示附加客观分析约束，recap_market_stream 与看板共用 market_overview_builder.py 的 build_market_overview，通过 meta、delta、error、done 传输。 | 提示文本不验证每个数字。F 的 src/core/decision-evidence.js 中 verifyFinancialRaw、riskEvidence 和 M 的 verifyEvidenceArtifact 可校验实际原件。保留现有冻结 UI 与本地模型。若校验复盘，先按数据时点和证券核原件，再核推送和复盘引用的版本，解析失败显示证据缺口。 | C09、C21、C39、SYS07、STR08。T 静态核对，未实跑模型或流式页面。 |
| T 10051fb0 快照的 app/services/diagnostics.py 中 sensitive_diagnostic 匹配凭据、URL 和部分绝对路径，chat_service.py 的 _classify_exception 对命中项隐藏细节。 | F 的 src/server/client-error-diagnostics.js 中 diagnosticUrl 已清理查询参数、身份信息、Webhook 路径，redactDiagnosticText 处理文本。保留 F 的处理，给模型、日志和运行追踪只传错误类别、阶段和收据标识。M 的 evidenceDisplay 仅列字段名和状态，沿用这一边界。 | SYS15、C39。T 实测示例中 URL、Bearer、Windows 路径及 /home/foo 被识别，/workspace/foo、/tmp/foo 未命中，普通错误不命中。未验证实际泄露。 |
| D 03dd26ac 的 scripts/ci_test_shard.py 中 partition_test_files 以历史耗时降序将整文件分给总耗时最低组，未知样本取中位数，拒绝重复文件。scripts/ci_gate.sh 接 .github/workflows/ci.yml 的三组矩阵。45d9a0ee 的 scripts/check_ai_assets.py 另核开发技能副本、入口和 CI 表格一致性。 | F 的根 scripts/ci/impact.cjs 有依赖图和变更选测，runner.cjs 有耗时记录，V6_BO/scripts/run-full-regression.sh 已限制测试进程。保留全量门禁，只有获得同资源逐文件计时后才适合在组内均衡调度，合并时要核全清单无缺无重。M 与 F 的分支结果按提交分开统计。技能副本核验可用于项目已有双份指令，禁止引入 D 的开发代理配置。 | SYS32、SYS49、SYS50。D 的 test_ci_test_shard、test_ci_workflow_contract、test_check_ai_assets 通过。未跑托管 CI。 |
| D 0924dce2 的 scripts/check_static_assets.py 中 check_static_dir 从 index.html 取 /assets/ 引用逐个检查。T 的 .github/workflows/release.yml 执行 scripts/generate_manifest.py 中 generate，对排除运行数据后的程序文件分块散列。app/services/upgrade_guard.py 的 UpgradeGuard._classify、_sync_live、_build_report、restore 支持用户改动备份与按路径恢复。 | F 的 scripts/sw-cache-version.js 中 computeCacheHash、check 已绑定预缓存，根 scripts/ci/release-compatibility.cjs 核 SHA256SUMS。保留两处，不替换 WorkBuddy。独立比对实际落地目录、入口引用、静态文件版本和工作进程版本。T 按大小及修改时刻缓存摘要，不能替代正式发布的完整性验证。M 的 isolatedEntryIssuesFor 还要求隔离入口注册表。 | SYS32、SYS33、SYS34、SYS48、SITE05。D 的 test_static_assets_consistency 和 T 的 test_upgrade_guard 通过，仅临时目录与受控夹具，真实升级、恢复与正式入口均未动。 |

## 离线实测细节

从固定提交单独导出临时目录，Python 3.12.14、pytest 9.2.0，清空业务环境，以 Python 审计钩子阻断 socket 外联。D 同一轮 10 文件 275 passed，40.60 秒，1 个 anyio 与 pytest 弃用警告。T 升级保护单文件 27 passed，2.24 秒，3 个警告涉及 anyio、asyncio_mode 未识别及 Starlette TestClient。两轮命令如下，分别从 D 根目录和 T 的 backend 目录执行。

```bash
python -m pytest -q tests/test_{agent_trajectory_metrics,agent_trajectory_run_eval,check_ai_assets,ci_test_shard,ci_workflow_contract,daily_market_context_guardrail,daily_indicator_tool_results,phase_decision_guardrail,screening_ranker,static_assets_consistency}.py
python -m pytest -q tests/test_upgrade_guard.py
```

T 另用 asyncio.run 调用 PendingRegistry，设置 0.02 秒超时，逐次注册 run_backtest 后分别批准、拒绝、等待过期，随后再次 resolve 均返回 None，未调用回测执行器。脱敏探针直接调用 sensitive_diagnostic，使用示例文本，无凭据。以上探针未计为 pytest 用例。

T 的 test_market_recap_prompt.py 首次收集缺 Polars，加入已隔离的 Polars 2.2.0 后重试。该文件与 test_ai_strategy_meta_normalize.py 经 app/market_time.py 依赖 tivelo_market_cn，test_ai_generator_prompt.py 经 app/indicators/pipeline.py 依赖 tivelo_data，三者均在收集阶段中止。未引入相关包或替身。通过的离线用例与未运行的链路分开记录，耗时仅描述运行环境。

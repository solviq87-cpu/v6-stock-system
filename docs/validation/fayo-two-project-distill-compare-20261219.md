# 两项目与绯曜逐模块对比清单（蒸馏复用，纳入 #1149）

日期：2026-12-19。范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，
本文件随统一攒批推送，未合并、未部署、不签收、零新增费用。
方法：只读公开仓库目录/许可证/README/模块清单，**未下载、未运行外部代码**
（本地约束优先）；绯曜侧以本地源模块清单与语义注册表实查为准。
性能对比（同数据耗时/CPU/内存）未做——需运行外部代码或引入依赖，
须另行批准后在隔离环境做，不得以本文冒充已验证。

## 0. 两项目身份与许可证（先核实，后复用）

| 项目 | 仓库 | 受审版本 SHA | 许可证结论 |
|---|---|---|---|
| tick-stock-panel（TSP） | shy3130/tick-stock-panel | `1b4514013aa0769b1cd07800998a5a170b8e90e3`（2026-12-19） | 根目录及 `backend/`（pyproject 明示）为 **MIT**；但 `packages/tivelo-*` 四包（contracts/data/extensions/market-cn）为 **PolyForm Noncommercial 1.0.0 AND MIT**，NOTICE 明说：Tivelo 实现按 PolyForm 非商业许可、不提供商业许可，个人自有资金自用另有附加许可，MIT 仅覆盖此前已授予部分。`tivelo-backtest` 为外部依赖不在仓内，许可证未核 |
| daily_stock_analysis（DSA） | ZhuLinsen/daily_stock_analysis | `bc82188b023a8f7080d2b6a9392ddd8aba913bd5`（2026-12-19） | **MIT**；`src/services/screening/**` 衍生自 AlphaSift，为 **Apache-2.0**（THIRD_PARTY_NOTICES 明示，逐文件头标识） |

**红线结论**：TSP 最有价值的 Tivelo 数据/契约层恰在 PolyForm 包内，
**不得整包复制进绯曜**（会给所有者自主与未来用途上锁）；只能借鉴公开
设计原理、独立实现。TSP `backend/app/**` 的 MIT 部分如复制须保留版权与
许可声明；DSA 复制须保留 MIT 声明，screening 部分另守 Apache-2.0。
两项目的数据源授权均不随代码许可证转移（TickFlow 套餐、AkShare 上游等
另算），与既有行情源结论一致，不新增独立上游。

## 1. 任务编号复用方式验证

验证方法（实跑）：解析本地语义注册表
`V6_BO/public/nova/muse-semantics*.mjs`、`muse-wiring-*.mjs` 的
`id/title` 对，得 **553 个原编号**（FN/C/ACT/EV/POOL/REVIEW/R/SYS/MD/
FLOW/UI/RT/STR 等），与 326 中央台账、1229 进度文件互斥口径一致。

复用规则（本清单强制执行）：

1. **不新造编号**：外部模块一律映射回原 1229 编号；下表只列已实查到的
   代表编号，逐号全集由中央集成用 ledger 绑定，映射不到的标「待中央
   绑定」，不得自创 TSP-xx/DSA-xx 冒充任务编号。
2. **多对多但逐号验收**：一个外部模块可服务多个编号，但每个编号仍须
   自有真实回包/原反例证据；模块建成 ≠ 编号转完整（326 仍剩 326，
   签收 453/1229 新增 0，本清单不改变）。
3. **复用方式四级**：直接引入（独立组件、许可证干净）／适配复用
   （改接口后用）／只借鉴设计（独立实现）／不引入（无关或冲突）。
4. 冻结项不动：UI/导航/40 卡/22 池/六形态/十四条件/36 规则、全市场
   10 分钟、重点 5–10 秒、即时 15 秒，不采用对方阈值替代原规则。

## 2. TSP 逐模块对比（绯曜状态：已有成熟／未实现／已有但弱）

| # | TSP 模块（路径） | 绯曜对应（本地源） | 绯曜状态 | 复用方式 | 对应原编号（代表） | 验证方式 |
|---|---|---|---|---|---|---|
| T1 | Polars 向量化扫描/批量指标（backend/app/indicators/pipeline.py、strategy/engine.py） | muse-technical/oscillators 等逐股 JS 计算、muse-market-scheduling | 已有但弱（无列式批量层，全市场靠分批轮询） | 只借鉴设计：JS 侧先做批量预计算+分层缓存；引 Python/Polars 须另批 | POOL14、MD13、SYS08、FN105/FN108 | 同一真实名册对比耗时/请求数/结果一致性（待批准隔离实测） |
| T2 | Tivelo Data 校验/版本/快照/契约（packages/tivelo-data、tivelo-contracts） | muse-source-supply、field-router、dispatch-truth、envelope | 已有但弱（判定层强、供数层弱，326 根因） | 只借鉴设计（PolyForm 禁复制）：快照不可变、数据契约、版本指纹独立实现 | MD11、SYS42、C26、REPORT04 | 快照重放一致性、契约拒绝反例、跨快照拒绝 |
| T3 | Tivelo Backtest/模拟撮合/记账（backend/app/backtest/*，引擎为外部包） | muse-paper-equity、takeover batch4、回测判定层 | 已有但弱（缺撮合/账本执行层真实闭环） | 借鉴设计+MIT 部分适配（evidence/worker/guardian 思路）；引擎本体未核许可证不引入 | C22、FN019、FN106/FN109、C10、C27、SYS29 | 同信号回放对账、资金守恒、拒单分页、任务取消真值 |
| T4 | DuckDB+Parquet 历史存储（repository/duckdb_mixin、parquet.py） | muse-daily-bars、K线缓存 FN107 判定 | 未实现（无列式历史库） | 适配复用候选：先评估 JS 侧等价（本地文件+索引），不擅自迁架构 | FN107、C31、SYS31 | 增量更新、查询耗时、损坏恢复 |
| T5 | 指标预计算/分层缓存（factors/materialize_cache、repository/cache_mixin） | muse-dispatch-cache-d、MD30 排名缓存口径 | 已有但弱 | 只借鉴设计：物化缓存失效键=数据版本+参数指纹 | MD30、SYS38、C31 | 缓存命中/失效反例、旧缓存不冒充实时 |
| T6 | 多周期K/分钟回测/动态复权/回放（backtest/minute_replay、etf_minute、price_basis） | muse-multitimeframe-kline（新浪七档）、workbench-market | 已有但弱（复权未核、分钟回放缺） | 借鉴设计：复权口径标注、未完成K只观察、防未来函数 | ACT10/ACT11、UI05、FN015 | 多周期同股同日对账、信号确认时刻起算 |
| T7 | 压力支撑/成交密集区/关键价位（indicators/levels.py） | muse-price-position、volume-structure、cost-structure | 已有但弱 | 借鉴设计（MIT 可适配算法思路，阈值用绯曜原规则） | 待中央绑定（证据类 EV07/C40 方向） | 与六形态/十四/36 辅助证据交叉、不重复计票 |
| T8 | 策略组合/因子挖掘/相关性去重/样本外（factors/*、backtest/mining、walkforward） | muse-patterns6、fourteen-recheck、indicator-governance | 已有但弱（因子层薄） | 只借鉴设计；挖掘不得自动改正式策略 | C20/C21、FN011、FN093、R17、SYS39 | 样本外验证、相关性去重、同族只计1票 |
| T9 | 全市场异动监控/事件总线/告警持久化去重（services/abnormal_moves、alert_store、strategy/monitor） | muse-selfcalc-signal、source-speed-anomaly、radar-offline | 已有但弱（离线强提醒未实现） | 借鉴设计：告警落盘+去重键+确认状态机 | POOL08、EV11、C38、C09、SYS14/SYS23 | 异动插队时间链、重启防重、漏报反例 |
| T10 | 数据源插件化/能力探测/批量限频（data_providers/capabilities、rate_limits、tiers.yaml） | muse-source-field-router、batch-failover、deadline | 已有成熟（分字段多源矩阵已建） | 借鉴细节：运行时能力探测不硬编码套餐表 | MD13、SYS08、待中央绑定 | 主备切换、限频退避、能力误报反例 |
| T11 | 统一API网关/权限/契约/MCP（services/api_gateway、api_tokens、mcp-server/） | server/muse-server-*、wiring-permissions、source-mcp | 已有但弱（server 入口未全接） | 借鉴设计；MCP 只读先行 | RT 系列、SYS28、待中央绑定 | 服务端真身份校验、敏感值不进页面/日志 |
| T12 | 回测任务隔离/持久化/异常恢复/并发（backtest/worker、guardian_runtime、jobs/daily_pipeline） | muse-p3a69-local-backend、atomic-claim | 已有但弱 | 借鉴设计：worker 峰值内存、退出指标、断点续跑 | C22、SYS31、待中央绑定 | 杀进程恢复、并发预算、结果归属核对 |
| T13 | 模拟盘（strategy/paper*.py、position_policies） | muse-paper-equity、C10/C27 判定 | 已有但弱 | 借鉴设计+MIT 适配思路，账本隔离不拼接 | C10、C27、UI07、SYS28/SYS29 | 委托/成交/拒绝核对、资金守恒 |
| T14 | 涨跌停/交易规则（price_limits.py、etf_rules、lots） | muse-candle-structure、patterns6 部分 | 已有但弱 | 适配复用候选（MIT，保留声明；规则以 A股现行口径复核） | 待中央绑定 | ST/北交所/科创板边界反例 |
| T15 | 拼音搜索（pypinyin，payh→平安银行） | workbench 腾讯 smartbox 搜索 | 已有但弱（北交所码表缺） | 借鉴设计：本地拼音首字母索引补码表 | C05、ACT01 | 前导零、连搜只显最后、串股防护 |
| T16 | 前端面板/图表（frontend/ React+Tailwind） | 冻结 UI muse-live.html | 已有成熟（冻结） | 不引入（禁止替代冻结产品页） | UI05/UI07/UI09 | — |
| T17 | TickFlow 数据通道/套餐能力（tickflow_provider、tiers.yaml） | 腾讯+新浪主链、东财补充 | 已有成熟（免费链） | 不引入为必需链（付费套餐/授权另算）；免费档仅登记待本人确认 | — | 零费用红线核对 |
| T18 | 桌面打包/OCR导入/系统通知（desktop.py、pytesseract、winotify） | 无（手机+国内入口优先） | 未实现且非当前需求 | 不引入（与 1229 无关，不扩范围） | — | — |

## 3. DSA 逐模块对比

| # | DSA 模块（路径） | 绯曜对应 | 绯曜状态 | 复用方式 | 对应原编号（代表） | 验证方式 |
|---|---|---|---|---|---|---|
| D1 | 决策仪表盘报告结构（formatters、feishu_card_builder） | muse-card-evidence-display、飞书卡片待实发 | 已有但弱 | 借鉴版式字段序，数值换绯曜真实证据、缺数标未判定 | R21、EV07、REPORT04 | 卡片字段与证据原件逐项对账 |
| D2 | 大盘复盘先行/阶段护栏（core/market_review、daily_market_context_guardrail、phase_decision_guardrail） | muse-sector-board、flow-market-pool-stock、Radar | 已有但弱 | 借鉴编排：市场→池→选股门控，护栏可审计不改阈值 | REVIEW02–07、R02/R11、FN010 | 极端环境压低结论反例、广度真值 |
| D3 | 多源并行/字段级降级/P0超时（data_provider/base、analysis_timeout_partial） | source-field-router、source-deadline | 已有成熟（语义同构） | 借鉴细节：超时≠失败≠零值、逐股隔离 | MD20、SYS38、C26 | 单源失败不拖垮整批、缺口标注 |
| D4 | 新闻/公告/催化证据层（search_service、intelligence_service、FN084 对应面） | muse-source-altdata、newsEvidence 判定 | 已有但弱（明显缺口） | 借鉴设计：官方披露优先、带时点防未来、只作证据不作信号 | FN084、RT076、C40 | 发布时间/原文链接、未来函数反例 |
| D5 | 多渠道推送渲染（notification*、notification_sender/、email_card_renderer） | 飞书通道未实发 | 未实现（最后一公里） | 借鉴设计：卡片渲染/截断/重试/回执，真实发送待本人配置 | R21、C25、SYS14/SYS23、FLOW07/08 | 失败不自动重发、防错收件人、回执记录 |
| D6 | 定时任务韧性（scheduler、core/trading_calendar、analysis_run_marker） | muse-market-scheduling | 已有但弱 | 借鉴设计：交易日门控、断点续传、运行标记防重 | 待中央绑定（复盘13项方向） | 非交易日不跑、T+N 跟踪续跑 |
| D7 | 智能导入/代码补全（services/import_parser、image_stock_extractor） | FN117 表格导入判定、腾讯搜索 | 已有但弱 | 借鉴设计：逐行校验、串股防护 | FN117、C05、ACT01 | 撞键反例（000001 类）、导入回读 |
| D8 | 策略问股编排（strategies/*.yaml、agent/） | 六形态/十四/36 原规则 | 已有成熟（规则本体） | 只借编排骨架（多策略并行→裁决→预算护栏），不借策略本体 | C29、EV02、FN011 | 同类指标不重复计票 |
| D9 | 回测/结果评估（core/backtest_engine、services/backtest_service、decision_signal_outcome） | 回测判定层、review-learning | 已有但弱 | 借鉴设计：信号结果跟踪与复评估闭环 | C22、FN019、待中央绑定 | 信号确认时刻起算、样本外 |
| D10 | 告警服务（services/alert_service/alert_worker/alert_indicators） | selfcalc-signal、radar | 已有但弱 | 借鉴设计：告警规则与 worker 分离、噪声控制（notification_noise） | C38、C09、POOL08 | 去重/静音回读、漏报反例 |
| D11 | 数据能力探测（services/data_capability_service、doctor_service） | source 矩阵、健康检查 | 已有但弱 | 借鉴设计：能力自检报告喂系统健康卡 | 待中央绑定 | 能力误报反例、健康状态真值 |
| D12 | Web 工作台/历史报告检索（api/、apps/、history_service） | 冻结 UI、复盘中心13项 | 已有成熟（冻结） | 只参考历史检索呈现，不替换界面 | REVIEW 系列 | — |
| D13 | 多市场/LLM评分买卖点/付费搜索与 token 源 | A股限定、真实证据原则 | 冲突 | 不引入 | — | 红线核对 |
| D14 | screening 选股（src/services/screening，Apache-2.0 衍生） | 22 池/全市场扫描 | 已有但弱 | 借鉴设计优先；如复制守 Apache-2.0 并保留声明 | POOL14、MD13 | 排名/行业上限口径复核 |

## 4. 纳入 #1149 的优先序（服务 326，不扩范围）

1. **先做（直接喂 326 供数/证据根因）**：T2 快照契约独立实现、
   T5 物化缓存失效键、D3 超时语义细节、T10 能力探测细节。
2. **再做（业务闭环）**：T9/D10 告警持久化去重、D1/D5 飞书卡片与
   推送回执、D4 官方披露证据层、T6 复权口径与分钟回放、T3/T13
   撮合记账执行层。
3. **评估后做（架构级，须批准）**：T1 列式批量计算、T4 列式历史库
   ——先同数据隔离实测再决定，不擅自引入 Python 依赖或迁移后台。
4. **不做**：T16/T17/T18、D13，及一切 PolyForm 包代码复制、
   对方策略阈值、LLM 评分买卖点。

## 5. 本清单验证记录与未验项

已验：两仓受审 SHA、根/包级许可证原文（TSP PolyForm+MIT 双轨、
DSA MIT+AlphaSift Apache-2.0）、模块目录清单、绯曜本地 218 个
nova 模块与 server/takeover 清单、553 个原编号实查提取。
未验：外部代码实际性能/正确性（未运行）、tivelo-backtest 许可证、
TickFlow 免费档真实可用性、逐号全集映射（待中央 ledger 绑定）。
本清单转完整 0，326 还剩 326，签收 453/1229 新增 0。

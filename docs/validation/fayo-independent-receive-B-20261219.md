# 独立审查分支 B 接收凭据（2026-12-19）

- 来源：`review/fayo-1149-followup-20261219`，SHA `8ac82ec002dd3e13958f3370334abebe5c512176`；报告 `docs/validation/fayo-1149-independent-20261219/README.md`（44385e0）。B 代码基线为 batch91 `8d86162e`，41 文件（changes-b.tsv）。
- 方法：逐文件取 B 与基线版生成补丁，对本地源三方适配，未整分支覆盖。本地在 batch91 后已有 batch92/93/94 与 remaining7 任务C 等并行推进：31 个补丁干净应用；`muse-core-chain/muse-live-entry/muse-pipeline/muse-wiring-semantics` 三方合并（后三者各 1–2 处冲突双保留，见下）；新文件 `muse-source-deadline.mjs`、`push-log-readout.mjs`（本地子集此前缺失）、`test/muse-source-audit-1149.test.mjs`、`tests/fayo-1149-{decision,handler,scheduling}.test.mjs` 引入。
- 适配改动（非 B 原文）：① pipeline 证据 unknown 同时保留本地 strategyBlocked 与 B 的 patterns.excess/identityConflict；② live-entry displayState 同时保留本地 countingVerdictFinal（影子取严）与 B 的外部来源待核分支；③ wiring-semantics audit1229 保留 batch94 防御（null/非数组降空计 invalidEntries、无原表 signedCount 非法回退 453）+ B 的 originalRows 逐号对账（带原表时 signedCount 非法抛错），返回保留 invalidEntries；④ push-log-readout 信封校验接判定真源 isRejectedOk（log 行内失败投递为合法历史，不深扫），否则本地架构门禁因该文件未接真源失败；⑤ mod0912 导出 ORIGINAL_TASK_IDS，测试在本地子集缺 items.csv 时回退只读索引、原表存在时以原表为准并交叉核对索引。
- 与 B 的残余差异均为本地最新推进（batch92–94/任务C）与上列适配，非 B 补丁缺失；26/41 文件与 B 逐字一致。
- 未合并、未部署、未操作真实账户、未发真实通知；签收口径不变（453/1229，新增 0）。B 未改新版双入口 HTML，A 的候选页修复未移植（报告明示勿整页覆盖），相关组如实标部分/不适用。

## 36 组分类（已复用 20 / 修改后复用 15 / 已被最新解决 0 / 不适用 1）

行情 8 组（quotes.md）：
| # | 组 | 分类 | 证据 |
|---|---|---|---|
| Q1 | MD07/08/12 双源身份与时钟（core-bridge） | 已复用 | 补丁干净应用；source-audit 双源反例通过 |
| Q2 | MD13/15/16/30/36 即时决策 15 秒复核（core-bridge） | 已复用 | 同上；MD13/16/36、MD30 两反例通过 |
| Q3 | MD34–36 分钟仅发现、确认需报价粒度（speed-anomaly） | 已复用 | MD34–36 反例通过 |
| Q4 | MD10/11/13 缓存异形键与重派回执（batch-failover） | 已复用 | MD10、MD11 反例通过 |
| Q5 | MD02/04/12 腾讯批量与新浪北交所码（tencent/sina-extra） | 已复用 | MD02/12 反例通过 |
| Q6 | MD07/30 主力资金来源/单位/口径（mainflow 等） | 已复用 | 主力反例通过 |
| Q7 | MD04/07/08 日期/盘口/分时/请求截止（closure4/quote-backup/minute-series/deadline 新文件） | 已复用 | MD07、MD04 反例通过 |
| Q8 | 任务14 七档畸形与周月未完末根（multitimeframe-kline） | 已复用 | 任务14 两反例通过 |

前端 6 组（frontend.md，A 分支修复，B 仅部分移植）：
| # | 组 | 分类 | 证据 |
|---|---|---|---|
| F1 | 候选页 401 深链/初始化复活/角色失效（muse-candidate.html） | 不适用 | B 未改候选页、A 修复未移植；本地候选页无 decisionClock/normalizeStockCode。需另任务逐段适配，勿整页覆盖新版双入口 |
| F2 | 搜索迟到回包/非法行（候选页+预览页） | 修改后复用 | 预览页部分已应用（clearCardQuery/代次失效/非法码提示）；候选页部分同 F1 未移植 |
| F3 | 报价无效/K线空假 done、末根过期掩盖（候选页+wiring-stock） | 修改后复用 | wiring-stock lastValidDay 已应用；候选页 done 逻辑未移植 |
| F4 | 预览 state 500 假完成/zeroHit（wiring-preview） | 已复用 | 补丁干净应用，stateError 明示 |
| F5 | 920xxx 市场判定/交易时段/decisionClock（候选页+core-chain） | 修改后复用 | core-chain decisionClock 三方合并（保留任务C策略证据）；候选页 normalizeStockCode 未移植 |
| F6 | 无名册降级/外部注入隔离（候选页+live-entry） | 修改后复用 | live-entry 注入硬化三方合并（保留影子取严）；候选页逐卡降级未移植 |

台账 2 组（ledger.md）：
| # | 组 | 分类 | 证据 |
|---|---|---|---|
| L1 | OUT03 只报计数冒充核对（semantics-mod0912） | 修改后复用 | B 补丁+ORIGINAL_TASK_IDS 导出与测试原表回退适配；OUT03 三反例通过 |
| L2 | SIGNED-1..453 占位掩盖缺号（wiring-semantics audit1229） | 修改后复用 | 与 batch94 防御合并；semantics 新增两测试+batch94 测试通过 |

补充 20 组（README 表）：
| # | 组 | 分类 | 证据 |
|---|---|---|---|
| S1 | MD30 慢取数跨午休用起始时钟（core-chain） | 修改后复用 | 三方合并保留任务C；decision MD30 反例通过 |
| S2 | MD16 无效新价替旧价续期（pipeline） | 修改后复用 | pipeline 三方合并；MD16 反例通过 |
| S3 | SYS02 非法月抛错（takeover-01） | 已复用 | SYS02 反例通过 |
| S4 | EV01–03 重复/空白/超额形态抬升（pipeline） | 修改后复用 | 同 S2；EV02 反例通过 |
| S5 | R08 同股同刻冲突 Radar 计新鲜（pipeline） | 修改后复用 | Radar 反例通过 |
| S6 | SYS24 错股/跨日/未来回执冒认（pipeline） | 修改后复用 | SYS24 反例通过 |
| S7 | STR08/12 未来/异股/未成熟样本学习晋级（pipeline） | 修改后复用 | STR12 反例通过（真实交易日历仍缺，报告原注） |
| S8 | 36.a/SYS29 可卖为零按持仓卖出（pipeline+takeover-04） | 修改后复用 | 36.a 反例通过 |
| S9 | STR06 金额/费用/日期/限价/版本冲突（pipeline+core-order） | 修改后复用 | STR06 反例通过 |
| S10 | SYS15/25 服务端异常回显私有标记（server handler/write） | 已复用 | 补丁在 batch93 本地版上干净应用；handler HTTP 反例通过 |
| S11 | SYS22 等待定时器 unref 提前结束（closure3/runtime/write/server-write） | 已复用 | unref 移除/releaseWithin 已应用 |
| S12 | EV13/MD30 腾讯 267 行整批作废（minute-series） | 已复用 | 盘后段分离反例通过 |
| S13 | SYS24 拒绝信封带 log 仍报可用（push-log-readout） | 修改后复用 | 本地缺文件引入 B 版+接 isRejectedOk；handler SYS24 反例、架构门禁通过 |
| S14 | EV13 缺压力显示突破否/趋势未知入分母（multitimeframe） | 已复用 | EV13 未判定反例通过 |
| S15 | STR02 无首次提示凭据宣称剔除涨幅（multitimeframe） | 已复用 | STR02 反例通过 |
| S16 | EV13/STR01 改汇总档位/同族票挂载（kline-business） | 已复用 | kline-business B 新增测试通过 |
| S17 | SYS08/MD30 分片/旧价触发全市降级（market-scheduling） | 已复用 | scheduling 三反例通过 |
| S18 | MD16 未来 1ms/冲突/模拟行获资格（scheduling+supply） | 已复用 | classifyFreshness 未来判定收紧；scheduling 反例通过 |
| S19 | MD13 拒绝/模拟行算分片实收（market-scheduling） | 已复用 | 子例「错误行不算覆盖」适配前本地已通过（已被最新解决的子例），整组仍按 B 应用并通过 |
| S20 | SYS25/UI05 模拟浏览器缺 origin/忽略 URL（3 测试夹具） | 已复用 | candidate/live/formal 测试夹具补丁应用并通过 |

## 测试证据（Node v24.22.1，本地；B 原跑 Node 22）

- 适配前：B 反例 staging 跑本地代码 30 项通过 1、失败 29（handler 因 push-log 缺失未计）。
- 适配后：`test/muse-source-audit-1149.test.mjs tests/fayo-1149-{decision,handler,scheduling}.test.mjs` 32/32 通过。
- 受影响面第一波 27 文件：283 项通过 280、失败 2（架构门禁 push-log、mod0912 缺 items.csv），两处适配后复跑 110/110 通过；跳过 1（LIVE）。
- 第二波（source-* 全量+batch89/91/92/93/94+live/candidate/semantics）：514 项通过 513、失败 0、跳过 1。
- 未跑全量（并行任务持续改动中）；正式入口/真机/盘中/飞书/写闭环未验，不签收。

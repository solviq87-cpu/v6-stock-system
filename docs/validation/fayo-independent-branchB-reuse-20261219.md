# 独立审查分支 B 36 组整改接收台账（任务 A）

- 来源：`review/fayo-1149-followup-20261219` @ `8ac82ec002dd3e13958f3370334abebe5c512176`；报告 `docs/validation/fayo-1149-independent-20261219/README.md` @ `44385e08`。
- 目标：本地源目录（草稿 PR #1149），未合并 dev、未部署、不切生产、不操作真实账户、不发真实通知、零新增费用。禁止整分支覆盖：逐文件与 B 版比对，本地较新改动（batch92–94、remaining7 任务 C、UI 恢复任务 B）保留，只核 B 补丁是否在位。
- 方法：按报告 `changes-b.tsv` 41 文件逐一取 B 版与本地比对（28 文件逐字节一致；13 文件本地为 B 补丁 + 后续叠加的超集，差异经逐段核对无 B  hunk 丢失）；原反例测试原样复跑（见末尾）。
- 36 组构成：行情 Q1–Q8（quotes.md 前表）、前端 F1–F6（frontend.md 前表）、台账 L1–L2（ledger.md 前两组）、补充 S1–S20（README 补充表）。
- 汇总：**已复用 17 组、修改后复用 17 组、剩余 2 组**（F1、F5 的候选页补丁只在 A 分支、B 无此补丁）；另 F2/F3/F6 的候选页子段同属 A 分支待逐段适配（B 部分已复用），不计整组剩余。复用合计 34/36 组。

## 行情 Q1–Q8（全部已复用，文件与 B 逐字节一致）

|组|关联项|判定|证据|
|---|---|---|---|
|Q1|MD07/08/12 双源身份/时钟|`muse-source-core-bridge.mjs` 一致|
|Q2|MD13/15/16/30/36 即时确认 15 秒|同上 + `muse-source-supply.mjs` 一致|
|Q3|MD34–36 分钟仅发现|`muse-source-speed-anomaly.mjs` 一致|
|Q4|MD10/11/13 缓存/重派回执|`muse-source-batch-failover.mjs` 一致|
|Q5|MD02/04/12 腾讯批量/新浪北交所|`muse-source-tencent-extra.mjs`、`muse-source-sina-extra.mjs` 一致|
|Q6|MD07/30 资金口径|`muse-source-mainflow.mjs`、`muse-minute-fund-flow.mjs` 一致|
|Q7|MD04/07/08 五档/日期/总等待|`muse-closure-batch4.mjs`、`muse-quote-backup.mjs`、`muse-minute-series.mjs`、新增 `muse-source-deadline.mjs` 一致|
|Q8|任务14 七档校验/缓存隔离|`muse-multitimeframe-kline.mjs` 一致|

## 前端 F1–F6

|组|关联项|判定|证据/剩余|
|---|---|---|---|
|F1|C01/C06/C13 候选页 401 深链复活|**剩余**：补丁只在 A 分支候选页，B 未改 `muse-candidate.html`（B 版与第 91 批逐字节一致，本地同 B）；README 明示 A 候选修复须逐段适配、勿整页覆盖，待适配后复验|
|F2|C05/C06/C40 搜索迟到回包|修改后复用：`muse-wiring-preview.html` 与 B 一致；候选页子段同 F1 待 A 段适配|
|F3|C06 报价/K线假 done|修改后复用：`muse-wiring-stock.mjs` 与 B 一致；候选页子段待 A 段适配|
|F4|C03 预览市场失败假完成|已复用：`muse-wiring-preview.html` 与 B 一致|
|F5|C06/MD07 920xxx 市场误判、decisionClock 注入|**剩余**：候选页 `normalizeStockCode`/`decisionClock: Date.now` 注入只在 A 分支，本地候选页/正式页均无；核心链侧 `decisionClock` 重验已在（`muse-core-chain.mjs` S1），缺入口注入段，待 A 段适配|
|F6|任务13 D2/D5/D6 名册降级/注入面|修改后复用：`muse-live-entry.mjs` 含 B 补丁 + batch92 空配置防御 + 326 D 组 executionSupply 叠加；候选页标题子段待 A 段适配|

## 台账 L1–L2

|组|关联项|判定|证据|
|---|---|---|---|
|L1|OUT03 假完成|已复用：`muse-semantics-mod0912.mjs` 含 B 补丁，本地另加 `ORIGINAL_TASK_IDS` 只读索引供无原表子集回退（有原表仍交叉核对）|
|L2|已签 453 占位符掩盖缺号|修改后复用：`muse-wiring-semantics.mjs` audit1229 为 B originalRows 逐号对账 + batch94 防御合并版（带原表时 signedCount 非法仍抛错）|

## 补充 S1–S20

|组|关联项|判定|证据|
|---|---|---|---|
|S1|MD30 慢取数跨午休|修改后复用：`muse-core-chain.mjs` 含 B decisionClock 重验，本地叠加 remaining7 策略证据组装|
|S2|MD16 无效新价续期|修改后复用：`muse-pipeline.mjs` 含 B 补丁，叠加 strategyEvidence 决策段|
|S3|SYS02 非法月抛错|已复用：`takeover-01.mjs` 一致|
|S4|EV01–03 重复/空白证据抬升|修改后复用：同 S2 pipeline|
|S5|R08 Radar 冲突计新鲜|修改后复用：同 S2|
|S6|SYS24 通知回执冒认|修改后复用：同 S2|
|S7|STR08/12 学习晋级|修改后复用：同 S2|
|S8|36.a/SYS29 可卖为零卖出|修改后复用：pipeline + `takeover-04.mjs` 一致|
|S9|STR06 订单交叉校验|修改后复用：pipeline + `muse-core-order.mjs` 含 B 补丁叠 batch94 空入参防御|
|S10|SYS15/25 异常回显私有标记|修改后复用：`server/muse-server-handler.mjs`、`muse-server-write.mjs` 含 B 脱敏，叠 batch93 构造校验|
|S11|SYS22 等待定时器 unref|修改后复用：`muse-wiring-runtime.mjs` 一致，`muse-closure-batch3.mjs`/`muse-wiring-write.mjs` 含 B 补丁叠 batch94 上限钳制；服务端仅后台续租/迟到清理保留 unref（与 B 同口径）|
|S12|EV13/MD30 腾讯 267 行|已复用：`muse-minute-series.mjs` 一致|
|S13|SYS24 拒绝信封带 log|修改后复用：`push-log-readout.mjs` 含 B 校验，本地另接判定真源 `isRejectedOk`（信封层）|
|S14|EV13 缺压力假突破否|已复用：`muse-multitimeframe-kline.mjs` 一致|
|S15|STR02 提示前涨幅假宣称|已复用：同 S14|
|S16|EV13/STR01 K线业务挂载复算|已复用：`muse-kline-business.mjs` 一致|
|S17|SYS08/MD30 调度分层口径|已复用：`muse-market-scheduling.mjs` 一致|
|S18|MD16 未来/冲突/模拟行资格|已复用：调度 + `muse-source-supply.mjs` 一致|
|S19|MD13 拒绝/模拟行算实收|已复用：同 S17|
|S20|SYS25/UI05 模拟浏览器夹具|修改后复用：`test/muse-candidate-entry-d2d6.test.mjs` 一致、`muse-live-entry.test.mjs` 叠 D 组口径、`muse-live-formal-entry.test.mjs` 守卫已随 UI 恢复改为冻结壳 13 ID + 候选供数 id 全集（原 parity 废止）|

## 原始反例复验（本地，Node，`env -u LIVE`）

- `test/muse-source-audit-1149.test.mjs` + `tests/fayo-1149-{decision,handler,scheduling}.test.mjs` + `test/muse-semantics.test.mjs` + `test/muse-semantics-mod0912.test.mjs` + `test/muse-kline-business.test.mjs`：**149/149 通过**，含报告 pair-audit91 的 27 条原始反例（MD07…SYS24 拒绝信封）全部通过；未改第 91 批该 27 条全失败（报告 checks.txt pair-unfixed91）。
- `test/muse-candidate-entry-d2d6.test.mjs` + `test/muse-live-entry.test.mjs` + `test/muse-live-formal-entry.test.mjs`：**13/13 通过**。
- 未验：F1/F5 及 F2/F3/F6 候选页子段（A 分支段适配后须浏览器复跑 401 深链/搜索迟到/920xxx）；真机、自然盘中、真实回包、飞书实发、生产鉴权均未验，不计签收（新增签收 0）。

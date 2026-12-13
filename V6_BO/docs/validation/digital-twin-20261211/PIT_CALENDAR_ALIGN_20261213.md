# PIT 日历对齐层与 500 上限资源评估（原 04.a/b，2026-12-13）

## 原问题

原 04.a「按历史交易日真实名册扫描全市场」、04.b「覆盖当时股票、新股、退市股、
停牌股和特殊状态」未验收。现有 BaoStock EOD 研究桥
（`V6_BO/src/core/baostock-eod-research-bridge.js`）把等长对齐隐式写在三处：
单包股票 `<=500`、每票 `rows.length===tradeDates.length`、逐行
`row.date===tradeDates[i]`，失败只抛一句通用错误。审查者无法区分：超 500
上限、尾部缺行、多行、中间缺口导致整体错位、重复代码/重复日期、日历本身
损坏。也无法回答「500 上限到底卡在哪一层、放宽要多少资源」。

## 本切片（可审查最小增量）

新增纯函数层 `V6_BO/src/core/pit-calendar-alignment.js`，桥接层改走该层，
语义与门禁**逐项不变**：

- 单包上限仍为 500（`MAX_STOCKS_PER_BUNDLE`），日历长度仍为 32..10000；
  本切片不放宽、不无界扫描。
- 每票仍须与声明日历等长、逐位同日；不前填、不容忍缺口；停牌日仍须以
  显式行存在（tradestatus 语义仍归桥接层）。
- 报告区分 `length-mismatch`（missing/extra 计数）、`date-mismatch`
  （含首个错位下标、期望/实际日期、实际日期是否在日历内）、
  `duplicate-code`、`duplicate-row-date`、`invalid-row-date`、
  `invalid-code`、日历侧 `invalid-date/duplicate-date/out-of-order/
  too-short/too-long`，以及与对齐无关的 `overStockCap`。
- 报告有界：每票最多 5 条、总计最多 20 条错位样本；病态包不能生成无界报告。
- 纯函数、确定性：不读时钟、不改输入、报告冻结，含 SHA-256 指纹；
  重复执行得到逐字节相同报告，可识别重复计数而非静默重算。
- 桥接返回新增 `calendarAlignment` 字段（加法兼容，旧消费者忽略即可）；
  公司行为日期成员检查由 `dates.includes` 线性扫描改为日历 Set。
- `certifiesFullMarket:false` 写死在报告里：对齐只证明行与**声明日历**
  对齐，不证明历史名册完整、新退停覆盖、来源许可或首次可知时间。
  04.a/b 验收状态不变（42/80、356/452）。

## 小规模性能/资源实测（本地隔离，合成数据，2026-12-13）

合成周一至周五日历 + 合成代码，仅测对齐/桥接成本，不代表真实交易日历、
真实名册或全市场结论。Node v24.22.1，本机单次运行，量级参考：

| 路径 | 规模 | 结果 |
|---|---|---|
| 对齐层单遍 | 500×250=125,000 行 | ~6–11 ms（约 0.05–0.09 µs/行） |
| 对齐层单遍 | 500×1,000=500,000 行 | ~29 ms |
| 对齐层单遍（现行日历上限） | 500×10,000=5,000,000 行 | ~662 ms |
| 桥接全链（含 validateImport/适配） | 50×250 | ~121 ms，输入 JSON 1.93 MiB，转换后 payload 0.77 MiB |
| 桥接全链 | 100×250 | ~283 ms，输入 3.86 MiB，payload 1.53 MiB |
| 桥接全链 | 150×250 | ~303 ms，输入 5.78 MiB，payload 2.30 MiB |
| 桥接全链 | 500×250 | **拒绝**：转换后超过追踪器 4 MiB 安全输入上限（约 633 ms 后 fail-closed） |

结论：**500 上限当前不是实际瓶颈**。真正的绑定约束依次是：

1. 下游 `adaptAuthorizedHistory` 转换后 payload 4 MiB 上限——250 日窗口下
   约 260 票量级即触顶（150 票 payload 2.30 MiB 线性外推），远低于 500。
2. 采集会话 10 分钟上限（桥接层既有门禁）：500 票逐票两次查询共 1,000 次
   顺序查询，平均每查询预算 0.6 秒，真实采集可行性未经 DAT 证实。
3. 输入包体积：500×250 合成包 JSON 约 19.3 MiB；与资源预算既有
   「行情输入 30 MiB」读取门槛同量级，真实字段更宽时可能先触顶。
4. 对齐层本身最便宜：即使现行最坏组合 500×10,000 也在 1 秒内；
   放宽股票数时对齐成本线性增长，不是决策障碍。

因此「把 500 放宽到全市场」在工程上先要解决分批/分片与 4 MiB 消费合同，
而不是改一个数字。本切片不做该放宽。

## 需 C/DAT 裁定的接口与回执（本 PR 不擅自决定）

请 C/DAT 在 Issue #168 回执以下字段的裁定值与生效范围，DTL 再按裁定接线：

| 字段 | 现值 | 需裁定 |
|---|---|---|
| `maxStocksPerBundle` | 500 | 是否维持；若分片，每片上限与片间身份（`datasetId`+`shardIndex/shardCount` 或等价键） |
| `maxCalendarDates` | 10000（下限 32） | 历史重演窗口长度与分窗规则 |
| `maxBarsPerBundle` | 无显式值（由 4 MiB payload 间接限制） | 是否显式化，避免「对齐通过但消费拒绝」 |
| `adaptedPayloadLimitBytes` | 4 MiB（追踪器） | 全市场分批消费合同：消费者按片消费还是合并后消费、合并上限 |
| `collectionSessionMs` | 600,000（10 分钟） | 500 票/全市场顺序查询可行性；是否允许跨会话拼包及其首知时间口径 |
| 历史名册字段 | 无（桥接只收代码+行情） | 逐日名册：`code, listDate, delistDate, statusOnDate（正常/停牌/ST/退市整理等）, firstKnownAt, sourceVersion` |
| 回执字段 | 对齐报告指纹 | DAT 供数回执须含：`datasetId, asOf, calendarSource, rosterCoverage（分子/分母）, alignmentFingerprint, shardManifestHash` |

解除条件：C/DAT 给出上表裁定 + 合法逐日历史名册/状态与同源行情、首知版本
后，DTL 沿原历史入口按分片补缺日并逐日回放；在此之前 04.a/b 维持未验收，
不以对齐报告冒充全市场认证。

## 自审六项

1. 原始问题：隐式等长校验不可审查、500 上限归因不清——已显式化并实测归因。
2. 重复开发：复用既有桥接/适配/validateImport 全部门禁，只抽出对齐层；
   与开放 PR #1067–#1072 无文件重叠（本切片只动桥接、对齐新模块、新测试、本文件）。
3. 新逻辑错误：快路径仅在日历已校验且逐位相等时跳过日期解析；重复日期
   在错位路径仍检出；500/501、缺口、重复、坏日历均有测试。
4. 对现有功能影响：合法包行为不变（旧桥接测试全过）；非法包仍 fail-closed，
   仅错误信息更具体；返回对象加法新增字段。
5. 闭环：数据（声明日历+行日期）→计算（对齐报告+指纹）→存储（随桥接结果
   返回，消费者可落盘）→消费（桥接 fail-closed 门禁）完整；历史名册闭环
   明确留给 DAT 合同，不假装闭合。
6. 测试过但不可用风险：合成日历只证对齐语义；真实全市场仍缺名册/许可/
   分片合同，已在上表登记，不升级认证边界。

## 原入口接线与实际消费（智能化闭环定位）

- **接在哪个原入口**：原 BaoStock 研究入口链不变——采集包 →
  `V6_BO/scripts/baostock-eod-research.js runOnce` →
  `normalizeBaoStockBundle`（桥接）→ 私有研究历史 JSON →
  `factor-daily-research-cycle.js checkSource` 经
  `adaptAuthorizedHistory` 消费。对齐层只插在桥接内部，不另建引擎、
  不改历史文件格式（下游按原格式读取，测试已断言）。
- **被谁消费**：①桥接自身 fail-closed 门禁（错位/超上限在落盘前拒绝，
  坏数据不进入研究积累）；②`runOnce` 回执新增 `calendarAlignment`
  摘要（status/日历长度/对齐票数/行数/指纹），操作者与后续研究
  调度据此判断本批数据可否进入分析，重复运行指纹相同识别为
  `unchanged` 不重复计数；③C/DAT 审查据报告区分缺陷归属
  （上限/缺口/身份/日历）做纠错路由。
- **闭环服务方式**：发现（对齐缺陷显式分类）→分析（缺陷归因与
  资源瓶颈实测）→假设（分片/消费合同裁定表）→验证（指纹+原入口
  回执复跑）→纠错（按 kind 路由 DAT/C/DTL）→积累（只有对齐通过的
  批次进入历史积累）→适配（裁定后按分片接线）。不调正式策略/
  权重/阈值，未验证不自动晋级：对齐通过不等于名册完整或策略可用，
  `certifiesFullMarket:false` 与 04.a/b 未验收状态保持。
- **如何验证**：`node --test V6_BO/tests/pit-calendar-alignment.test.js
  V6_BO/tests/baostock-eod-research-bridge.test.js
  V6_BO/tests/factor-research-pipeline-e2e.test.js
  V6_BO/tests/calendar-contract-reuse.test.js` 25/25；其中原入口消费
  测试实际走 `runOnce` 落盘+复跑，断言回执指纹稳定、历史格式不变。

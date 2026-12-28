# 16号底层存储蒸馏（TSP/Polars/DuckDB/Parquet）

日期：2026-12-19。成果在 #1149 本地源，待统一攒批推送，未合并、
未部署、不签收、零新增费用。未下载、未运行外部代码，未引入
Python 依赖。

## 许可证与复用方式

| 来源 | 许可证 | 复用方式 |
|---|---|---|
| TSP `packages/tivelo-*`（快照/契约/瘦存储胖计算） | PolyForm Noncommercial 1.0.0 AND MIT | 只借鉴公开设计原理，独立实现，禁复制 |
| TSP `backend/`（repository/cache 思路） | MIT | 借鉴设计，未复制代码 |
| Polars（列式批量/惰性扫描） | MIT | 借鉴列式+投影下推思想，JS 等价实现 |
| DuckDB（进程内列式查询/分区文件直查） | MIT | 借鉴分区+投影思想，不引入引擎 |
| Apache Parquet（分区列式文件格式） | Apache-2.0 | 借鉴按日分区思想，不写 Parquet 文件 |

架构级引入 Polars/DuckDB 引擎须同数据隔离实测+批准后另议，
本批不擅自迁移技术栈、不建第二套系统。

## 实际落地（非只报告）

新增 `V6_BO/public/nova/muse-storage-snapshot.mjs`（独立实现，
接判定真源 `payloadRejection`）+ 专项
`V6_BO/test/muse-storage-snapshot.test.mjs`：

1. **不可变快照契约** `createSnapshot/verifySnapshot`：dataset/
   source/asOf/schema 必填、行过判定真源、schema 外字段剥离、
   版本戳=内容指纹、深冻结；篡改/跨数据集拒绝、跨快照标 stale。
2. **物化缓存失效键** `MaterializedCache`：键=数据集@数据版本#
   参数指纹；数据版本或参数变化旧值永不命中；过期只标 stale
   带 ageMs，不冒充新鲜；未来条目 invalid。
3. **列式历史库** `ColumnarHistoryStore`：按交易日分区、分区内
   列数组存储；增量追加幂等（同值跳过）、异值整批冲突拒绝零
   写入、串行队列防并发交错；查询投影下推只读请求列，缺失
   如实 missing 不填零；序列化带分区校验和，恢复时损坏分区
   隔离登记、其余分区可用。

对应原编号（代表，逐号验收另计，不新造编号）：FN107/C31/SYS31
历史存储查询、MD30/SYS38 缓存口径、MD11/SYS42/C26 供数契约与
证据链、POOL14/MD13 全市场扫描供数。模块建成≠编号转完整。

## 验证

专项 4/4 通过：快照篡改/跨快照、缓存版本失效/stale、列式
幂等/冲突整批拒绝/投影、50 路并发追加串行化、损坏分区隔离
恢复。架构门禁同跑 1 项失败为并行 13 号新模块
`muse-distill13-screening.mjs` 未接判定真源，非本模块，待其
整改后中央全量复跑；本模块已接真源且实调用。

## 未验/下一步

未接正式入口供数链（待中央统一集成，避免并行冲突）；真实全
市场名册规模性能（5582 只×多日）未实测；Parquet 文件落盘与
DuckDB/Polars 引擎引入未评估批准。326 还剩 326，转完整 0，
签收 453/1229 新增 0，不虚报。

## 16再下一波：历史库持久化适配器（2026-12-19 晚）

宿主注入 storage，刷新恢复校验和；内存态如实标注。只 #1149
本地源，未推送、未合并、未部署。

- `muse-storage-snapshot.mjs` 新增
  `createPersistentHistoryStore({storage, storageKey, maxBytes})`
  + `createHistoryMemoryStorage` + 品牌核验
  `isPersistentHistoryStore`（防伪造形状冒充持久化）：
  - 注入 localStorage 式适配器（getItem/setItem，缺一抛
    `history-storage-adapter-invalid`）：构造即恢复，分区
    校验和逐个核验，损坏分区隔离登记（state=partial、
    quarantined 列日期）且原文保留、后续写入不抹掉；整档
    非 JSON/结构非法/读失败 fail-closed（state=corrupt，
    读写拒绝、不覆盖原档）。
  - 未注入：明示 `persistence:'memory-only'`、`durable:false`、
    append 结果 `persisted:false`，不冒充跨刷新。
  - append/appendBars 串行落盘（默认键
    `fayo-history-store-v1`，上限默认 4.5M 字符防 localStorage
    配额静默截断）：落盘失败（配额/超上限）整批回滚到写前
    状态报 `persistence-failed`，不留内存假历史、不毒化可
    重试；存储被另一实例改动（分歧）拒绝覆盖并毒化，须
    重建。原始 ColumnarHistoryStore 不外露防绕过落盘。
  - `status()` 报 persistence/durable/state/quarantined/
    分区数/行数/version/storedChars。
- `KlineCache`（muse-market-scheduling）接受品牌持久化历史库
  注入，新增 `historyStatus()`；未注入默认内存库明示
  memory-only。merge 日K闭合根经 appendBars 真落盘，
  `historyLast.persisted` 如实。
- 正式页 muse-live.html：探活 localStorage 可写才注入
  （隐私模式/禁用传 null 明示 memory-only），状态经
  `window.__FAYO_HISTORY_STATUS__()` 查看。

验证：新增专项 `muse-storage-history-persistence.test.mjs`
6/6（注入落盘刷新恢复校验和一致、内存标注、损坏分区隔离+
原文保留+整档 corrupt 不覆盖、配额/超上限回滚、双实例
分歧毒化、KlineCache merge 落盘刷新读回+伪造形状不采信）；
连同 storage-snapshot/history-wiring 合跑 16/16；架构/
正式入口/UI 恢复/调度关联 42/42；distill13-supply-scan
首跑 1 项失败为 13 号并行改动中途状态，复跑 7/7。

未验：真机 localStorage 配额与隐私模式实测、全市场规模
落盘体积/耗时、IndexedDB 异步适配器（现为同步适配器口径）。
326 还剩 326，转完整 0，签收新增 0，不虚报。

## 16再下一波：全市场规模实测 + IndexedDB 异步适配（2026-12-19 深夜）

只 #1149 本地源，未推送、未合并、未部署、零新增费用。
实测脚本 `docs/validation/fayo-distill16-scale-bench.mjs`
（合成确定性样本 5582 只，仅测体积/耗时，不进业务判定；
价格 3–1503 元、成交量 6–8 位，列式 JSON 全 ASCII，
字符数≈字节数）。耗时在 20 子代理并行共享 CPU 下测得，
波动大（单日追加 46–518ms），只作量级参考；体积为确定值。

### 体积（确定值）

| 天数 | 行数 | 落盘字符 |
|---|---|---|
| 1 | 5,582 | 248,718 |
| 5 | 27,910 | 1,243,568 |
| 20 | 111,640 | 4,974,284 |
| 60 | 334,920 | 14,923,169 |
| 120 | 669,840 | 29,846,814 |
| 250 | 1,395,500 | 62,182,763 |

单日约 0.25MB。同步 localStorage 整档适配器默认 4.5M
上限在**第 19 日**即 `history-storage-too-large` 整批拒绝
（回滚不留假历史）；且每次追加整档序列化两次（备份+落盘），
20 日累计约 18.9 秒（并行负载下），第 20 日单次约 1.8 秒，
随总量线性恶化——同步整档不可扩展到全市场历史。

### 异步分片适配器落地

`muse-storage-snapshot.mjs` 新增
`createAsyncPersistentHistoryStore` +
`createIndexedDbHistoryStorage` + `createAsyncHistoryMemoryStorage`：

- 按「交易日 × 16 分片（代码数值取模）」分记录落盘，
  两级清单（根清单列日期、日期清单列分片校验和/行数/
  字符数）为提交点，先写分片后写清单，崩溃孤儿分片
  不被清单引用即不生效。
- 全市场单日追加写入恒定约 249K 字符（不随历史增长）；
  单股 60 日回填进已满分区写入 989,830 字符，约为
  整日分区方案估算 14.92M 的 1/15。
- 损坏分片隔离登记（其余分片可用）、触碰隔离分片写入前
  拒绝且原文保留；清单损坏 fail-closed 不覆盖；外部改
  清单分歧毒化；落盘失败整批回滚（内存+盘上尽力恢复，
  恢复失败毒化）；超 `maxStoredChars`（默认 200M，约
  800 日量级）拒绝。品牌核验与同步版同 WeakSet，
  KlineCache 直接接受。
- 旧同步整档 `legacyRaw` 自动迁移分片、旧档保留不删。
- IndexedDB 适配器：单 objectStore 字符串记录、事务
  提交确认、打开阻塞/超时（3 秒）抛错供回退；不可用
  抛 `history-indexeddb-unavailable`。
- 正式页 muse-live.html：IndexedDB 优先，失败回退
  localStorage 同步整档，两者皆无明示 memory-only；
  IDB 数据损坏走 corrupt 不回退覆盖。
- 指纹改数值 float64 位混合、版本戳按代码排序内容
  计算（追加序/整档恢复序/分片合并序同内容同版本，
  行序契约不变）、恢复分区校验和懒算。单日环节最小值
  （5 次取 min）：列式追加 12.8ms、指纹 4.8ms、
  JSON 序列化 4.5ms、分片提取 7.3ms。

### 耗时（并行负载下，量级参考）

异步逐日追加 250 日累计约 46.6 秒，单日写入恒定；
250 日全量恢复约 39.2 秒（139.55 万行，版本戳一致）；
单股 250 日查询 3.2ms、单日截面查询约 0ms、版本戳
缓存后 0.3ms。恢复/追加耗时主要为 JSON 解析与校验和
指纹，真实浏览器 IDB 事务耗时未测。

### IndexedDB 评估结论与风险

- 配额由浏览器/磁盘决定，无固定保证；250 日约 62MB
  在桌面浏览器通常可行，iOS Safari 配额与隐私模式
  行为须真机实测，未验前不冒充。
- 存储压力下浏览器可回收站点数据；是否申请
  `navigator.storage.persist()` 持久化豁免由宿主决定，
  本批未擅自申请。
- 多标签页并发写靠清单分歧毒化兜底（后写者拒绝），
  无跨标签锁；如需多标签同写再评估 Web Locks。
- 全量恢复把全部历史载入内存：250 日全市场 bench
  heap 约 375MB（含样本与存储字符串），手机不可直接
  全量预载；当前正式页仅 KlineCache 稀疏日K，量级
  安全。启用全市场历史预载前须做日期窗口懒加载。
- 字符串记录保留校验和/隔离/迁移统一口径；改存
  structured-clone 对象可省 JSON 解析，列为后续评估，
  本批不换格式。

验证：新增专项 `muse-storage-async-indexeddb.test.mjs`
7/7（分片写入量、隔离触碰拒绝、清单损坏、分歧毒化、
落盘回滚、旧档迁移、伪 IDB 往返、5582×3 规模）；
连同 snapshot/history-persistence/history-wiring
23/23；正式入口/UI 恢复关联合计 27/27。架构门禁
44/45，唯一失败为并行新模块
`muse-cards-c1-public-evidence.mjs` 未接判定真源，
非本模块，待其整改后中央复跑。

未验：真实浏览器 IndexedDB 事务/配额、iOS 真机、
隐私模式、多标签并发、全市场 250 日真机内存。
326 还剩 326，转完整 0，签收新增 0，不虚报。

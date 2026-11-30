# 云可靠性专项：数据输入与实际消费交接

基线：`15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`。工作分支：`work/fayo-cloud-reliability-20261130`。本目录只登记此专项的数据增量，不新增原任务总数，不把隔离通过登记为生产通过。代码由总管统一提交、合并及检查。

## 两轮开发的实际修复

第一轮追踪腾讯原始文本 → `fetchBatchSnapshotTx` → `fetchBatchSnapshot` / `fetchAllStocksTx` → 原账户缓存、候选投影及持仓风险消费者，重现并修复：

| 缺口 | 修复及真实消费者证据 |
|---|---|
| 同证券、同原时点的不同报价被底层去重隐藏，上层冲突门禁看不到另一份证据 | 同时点数值矛盾保留 `sourceConflict` / `quoteSourceConflict`，禁用交易和通知；真实原 `ingestPx` 不写价格缓存，`paperAuthorityQuotes` 不放行。第三份相同副本不能洗掉冲突；严格更新的干净报价可替代旧冲突。 |
| 已有 `quoteSourceConflict` 别名未被共享观察视图承认 | `quoteUseEligibility` 与 `quoteSnapshotFields` 统一承认；原 `holdings.compute/checkNow/watch` 保留估值用途且不发送基于冲突数据的风险提醒。候选投影保留否决。 |
| 空白/异常数值被 `+` 转为 0 / NaN | 复用原 `observedFlowNumber`，未知为 `null`，真实 0 保持 0；金额/市值沿用原换算。缺昨收/成交量仍不能进入原模拟账户执行报价。 |
| 腾讯回包的市场前缀被丢弃 | 核对回包市场与请求股票；沪市指数 `sh000001` 不能冒充深市 `000001`。 |

第二轮复核实际发布与同类路径，完成：

- 全 A 发布仍保留冲突原价及原时点作观察，不能重新赋予“近期有效”、交易或通知资格。保留主备现有裁决：同原时点正常主源副本不能覆盖显式冲突；正常主源恢复和独立备用源规则不变。
- `txMarket` 对北交所 `92` 的判断优先于沪市 `9`；原东财报价、日线、竞价、板块、日资金与批量资金六条路径同样使用正确的 `0.92xxxx`。沪市 B 股、沪深股票、旧北交代码和显式指数代码有正常对照。没有新增端点或改变请求预算。
- 腾讯报文外层股票身份与正文 `f[2]` 必须一致；正文另一证券或缺失身份不得进入账户。两份原有测试仅补齐真实报文应有的证券字段，原断言保持。

未改策略评分、业务候选内容、风控结论、账户权限或推送实现；本专项没有外部行情请求、SDK 调用、真实通知、交易、部署或私有数据写入。

## 原编号关联

原始标题来自 `docs/FAYO_D_80_TASK_REGISTER_20261127.md`，以下是对已有项的增量证据，不表示整项最终认证：

| 原编号 | 本次关联 |
|---|---|
| D06 / D07 | 主备切换、同源冲突、干净新时点恢复与合法重复去重 |
| D11 / D14 / D16 / D17 | 全 A、竞价、板块、资金路径的北交证券身份修正 |
| D27 / D28 | 原时点与接收时间不混用，保持同日及原 15 秒边界 |
| D30 / D31 / D37 | 数值/单位、真实零与未知、重复及乱序处理 |
| D41 / D42 / D46 / D77 / D78 | 共享契约到候选、账户和持仓通知的实际消费与兼容回归 |
| D01 / D02 / D04 / D73 | 复用原目录并记录授权未知，不把包装源或登记路线当成独立授权实时源 |

原 60 项及 F 项不另起编号、不重新计数；本次结果由总管附到现有对应的采集质量、持仓风险及集成验收行。F 项的研究判断、业务候选与效果由分析专项负责，本补丁未将其登记为通过。

## 与分析专项保持的原字段契约

| 数据/字段 | 含义和消费要求 |
|---|---|
| `code` | 六位证券代码；必须与市场、外层报文及正文证券一致。显式带市场指数代码仅由已有支持路径使用。 |
| `quoteSource` / `quoteProvider` / `source` | 报价以 `quoteSource` 为准；已知供应商身份别名矛盾即否决。`source` 有时描述资金/策略，不能直接覆盖报价来源。包装源不是新上游。 |
| `quoteAt` | 该行价格的供应商原时点，毫秒；不由 `receivedAt`、保存时间、请求日期、当前时间或另一行报价补造。 |
| `receivedAt` | 实际收到该行的本机时点，毫秒；须满足原时点不晚于接收、接收不晚于消费。缺失/非法仍不能用于执行。 |
| `tradeDate` | 北京时间交易日期；与报价原时点的日期相符，执行报价与消费日一致。 |
| `quoteMode` / `mode` | 保留已有别名；任一个明确历史、研究、模拟、导入等否决不能被另一个显示别名抹去。 |
| `quoteFreshness` / `quoteStatus` / `freshness` | 供应用途视图；`recent-unverified` 不表示交易所认证或获得账号权限。消费时按原始行重新核验，不信任缓存的旧布尔值。 |
| `sourceConflict` / `quoteSourceConflict` / `conflict`；`evidenceStatus` / `quoteStatus = conflict` | 全部是原有否决形式。候选复制通过 `quoteSnapshotFields` 保守归并到 `sourceConflict`，兼容旧记录，不给调用方增加授权字段。 |
| `quoteMissingReason` / 视图 `missingReason` | 显式保留缺失、冲突、过期等原因。不会通过空字符串/0 冒充可用数据。 |
| `canTrade` / `canNotify` | 由原源及消费者门禁共同决定；共享显示视图自身默认 false。策略调用方不得自行补 true、补交易许可或替代独立风控。 |
| `price/preClose/open/high/low`；`volume`；`amount`；`mktcap/floatCap`；`pct/turnover` | 腾讯现有快照口径保持：价格、原报文成交量手数、成交额转元（×10⁴）、市值转元（×10⁸）、百分数字段。下游若需要股数须沿用对应适配器转换，不能把另一套 public-market 的 share 口径直接拼接。未知数值为 null，真实零保留。 |
| 日线 `src/source`、`rows[].date`、`receivedAt`、`frequency:1d`、`adjust:qfq` | 复用原 `klineObservation` / `dailyProviderRowsValid`；按收盘确认、目标交易日、来源连续性、复权口径判断，可显示滞后原因。不使用执行报价 15 秒时限把历史日线一概判废，不用接收时间“更新”原历史日。 |
| 资金 `fundsSourceTimestamp/sourceTimestamp`、`fundsRetrievedAt/retrievedAt`、`fundsUnit/unit`、`fundsMethod`、`fundsTradeDate` | 复用原资金视图；别名冲突、单位/方法未知、无源时点不冒充已验证实时资金。原收件时间限定的监视用途仍明确为 local-receipt-only，不授予交易权限。 |
| 新闻 `publishedAt`、`receivedAt`、`revisedAt`、`sourceRevisionId`、`eventId` | 复用原 `news-evidence-journal`；发布时间、收件时间、修订和实际归档可知时间分开，不能按报价时效处理或用补采日改写历史。 |
| 保存/版本 | 新闻原 `recordedAt/sequence/eventHash/previousHash`，个股观察原 `observedAt/recordedAt/revision/observationHash`，研究工作区原 `recordedAt/sequence/revision/hash` 及 run 的 `codeVersion` 沿用，不建第二账本。原报价行没有全局 `datasetVersion`，不得伪造；消费证据由承载记录的版本/散列和本次源码版本共同定位。保存成功时间必须来自持久写入回执，不能拿报价接收时间代替。 |

涉及存储的持久化、回读和重放修复由同专项持久化负责人记录；本文件不把引用字段存在视为恢复演练成功。

## 现有来源与依赖盘点

`source-inventory.json` 按原登记逐条列出 122 条路线；保留其原适配器、上游组、用途和访问状态。两份原审计 CLI 已运行：旧 14 项目录完整；扩展目录 122 路线、81 个自报上游组，独立上游/合法实时授权认证数仍为 0。登记、代码路径存在及实际可用分别记录。

| 实际路径/来源 | 既有触发与用途 | 失败/替代规则与本次边界 |
|---|---|---|
| 东财/腾讯现有批量报价；新浪全 A 列表 | 原后台全 A 周期 90 秒，主信号循环 5 秒，消费者按需取报价；实际出站仍服从共享预算及交易窗口，不是供应商更新保证 | 主源逐证券有效才沿用，否则独立备用；腾讯每批 60，只对原未尝试证券补一次，连续 4 批异常提前结束。403/429/限制响应不能用另一传输绕过。新浪只有时分、无原日期时原时点未知。 |
| 东财/腾讯既有日线；本地历史缓存 | 日线原周期/复权校验；内存淘汰 30 分钟，盘中回源原 5 分钟节流，磁盘仍按交易日校验 | 来源滞后保留 dated-bars/source-lagging，不能把缓存写入日当行情日；既有熔断/补齐预算保持。本次只离线回归。 |
| 东财快讯 101 / 104 两栏目 | 原后台每 2 分钟；启动按栏目最多 3 页 × 100 条；原新闻档案和可知时点 | 原 Promise.allSettled 保留成功栏目，完整性不足不宣称完整风险快照。没有新抓取或频率调整。 |
| `baostock`、`eastmoney-public-history` | 原目录仅两条 guarded-research；是既有研究范围登记 | 本次未调用 SDK、历史 API 或改变权限，在线可用范围未重新认证。 |
| Ashare、mootdx、efinance、cninfo、six-photo 包装路径及其他登记来源 | 原 permission-review / registered-only 等状态 | 本次全部只读目录，未激活。包装 SDK 不增加上游授权；研究备用仍不能交易/通知/训练。 |
| ifind、choice、itick、joinquant、tushare 等需凭据/计划路径 | 沿用原凭据/计划/客户端条件 | 未读取秘密、未申请费用或访问权；缺条件保持未知/未启用，不改为可用。 |

供应商实际更新间隔、当前网络可用性、现场失败原因和持续性不能由离线代码审计认证，逐条 JSON 中保持 null/未测。任何切换仍须满足原授权、可归属源时间、证券/单位一致、用途质量门禁和独立风险许可。

## 验证证据与复现

运行环境：Linux、本地现有 Node `v24.22.3`。所有新增报价及身份输入明确为隔离夹具。实际加载原生产函数，禁止网络/子进程出口；持仓使用一次性临时目录和发送捕获器。没有仅新增一个未调用的校验器。

| 回执 | 范围 | 结果 |
|---|---|---|
| `before.tap` | 同一 15 用例读取不可变基线源码 | 2 通过 / 13 失败；失败是上述业务断言，不是依赖或环境失败 |
| `after.tap` | 相同新增用例读取当前修复 | 15 / 15 通过，0 跳过 |
| `related-regression.tap` | 原批次发布、主备、候选、原报价时点、账户、持仓、日线相关 11 文件 | 109 / 109 通过，0 跳过 |
| `route-regression.tap` | 市场预算/限制、竞价、资金、来源目录、日线路由 9 文件 | 73 / 73 通过，0 跳过；与上表有重叠，不加总宣称独立用例数 |
| `round2-market-before.tap` / `round2-identity-before.tap` | 第二轮新增错误市场/正文身份反例，修前保留 | 分别 13/14 与 14/15，通过失败分开记录 |

```bash
V6_CLOUD_BASELINE_REF=15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb node --test --test-reporter=tap V6_BO/tests/cloud-quote-consumption-integrity.test.js
node --test --test-reporter=tap V6_BO/tests/cloud-quote-consumption-integrity.test.js
node V6_BO/scripts/audit-data-source-lineage.js
node V6_BO/scripts/audit-market-source-catalog.js
```

本模块未声称性能提升；保留原合法批量/请求合并与有界失败规则。整体性能测量、两轮交叉检查及发布检查记录由总管汇总，不用测试耗时替代生产吞吐或实时延迟。

## 部署、兼容及回退

没有新增环境变量、依赖、外部服务、表或持久文件格式，没有数据迁移。只替换合并并通过检查的程序；保持当前私有卷。旧报价记录含原 `quoteSourceConflict` 时新消费者更严格；旧记录无该标记保持原门禁。未知数值由 0/NaN 纠正为 null，依赖这些字段的现有消费者已做关联回归。

回退只回退程序，不回放旧业务数据；回退会恢复本文件列出的输入校验缺口，应暂停依赖这些报价的自动用途并由总管重新验收。不能用本地绿灯宣称线上全天运行、实际交易日来源有效、飞书送达、账号设备保持或备份恢复已完成；这些按本专项整体的独立证据验收。

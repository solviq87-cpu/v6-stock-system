# 历史新闻及后复权行情归档交接

开发基线为 `dev@fdf171efb22c56973580b4d3804eade50cd4ebc3`。沿用东财快讯的追加式新闻链、中心已有后复权回执库和读取 API。两个开放 PR 的初始文件清单未涉及下列源文件。逐文件 SHA-256、实测时钟、HTTP 请求及指纹见 [history-receipts.json](history-receipts.json)。

| 位置与字段 | 复现条件及原影响 | 本次修复 |
|---|---|---|
| `news-evidence-journal.js / providerInput、prepareProviderBatch` | 第一次见到快讯时供应商已给出合法 revisedAt。旧转换丢掉该时刻，重放同条快讯多出一版，同批两种修订时刻被合并 | 首次观察另存可选 firstObservedEditionRevisedAt，原发布、源修订、本地接收和入档分别保存。供应商时钟参与版本指纹和矛盾检查 |
| `news-evidence-journal.js / indexEvent、checkNext` | 一次没有修订时钟的更新插在两个带时钟的更新之间，使后到的旧版本成为最新 | 写入时按同一来源与事件检查所有历史版本中已知的最大修订时刻。遇到冲突，返回拒绝数量及事件 ID，沿用已有链头 |
| `news-evidence-journal.js / queryAt`、`news-signal-evidence.js / reference` | 空白或仅零宽字符的标题、正文在历史页可计为完整研究依据，信号读取器同时认定缺失 | 归档与信号读取器复用 `news-sentiment.js` 原可见文本判据。既有档案也在读取时重新判定，字节与哈希保持原值。信号版本引用透传首次捕获时已有的源修订时刻 |
| `intelligence-history.js / readReceiptHistory` | 旧回执晚导入中心后，导出的日线和日历 knownAt 仍可能早于入库。相同代码、日期和源的值冲突只返回键名 | 用实际归档事务时钟作为中心可用时间，保留原采集时钟与回执事件哈希。冲突摘要可回查首个值和首个矛盾值各自的回执、原始哈希及行号，所有后续原始回执仍保留。冲突行继续隔离 |
| `intelligence-history.js / normalizeHistoryReceipt` | 盘中获取日 K，收盘后用正式导入入口存档。先前读取时可能进入后复权研究行 | 与该采集器原有 16:00 上海时区门槛共用同一时间函数。在日线输出中剔除未到采集窗口的行，摘要报告 unclosedRows；可保留同一文件中的已闭合历史行 |

## 真实接口与对照

2026-12-01 12:35:33.062–12:35:34.447 UTC，按既有东财快讯请求格式读取栏目 101、5 条。HTTP 200，原文档 3386 字节，5/5 均有新闻标识及发布时间。5/5 缺少原文入口，5/5 未提供上游修订时间。HTTP 探针未请求账户信息。前次省略请求跟踪参数的请求未取得列表。在同一批已接收响应上运行两版生产归档函数，均接受 5 条新的摘要，第二次相同输入新增 0，完整正文研究证据 0/5。该批没有触发首见修订条件。仅保留请求元数据、公开标识、统计及哈希，未将供应商摘要正文提交仓库。

同日 12:35:00.741–12:35:03.690 UTC，600000、2026-11-23 至 27 日东财日 K（后复权 fqt=2、klt=101）一次 HTTP 503。此观察支持“当次研究回执获取失败”。响应原因及长期可用率未知。

### 本地资源样本

Node v24.22.3/Linux，各版本独立进程。每组用同一批 5 条真实快讯作首次归档、重复抓取、按首次入档时点回放，隔离临时目录，每版 1 轮预热加 10 轮计时。CPU 为含预热 11 轮的进程 CPU 增量，RSS 为进程峰值，磁盘按一个目录最终文件字节求和。两组计时阶段外网请求均为 0。

| 观测 | 基线 | 候选 |
|---|---:|---:|
| 每轮中位耗时 ms | 8.236 | 6.240 |
| user / system CPU 毫秒 | 39.685 / 37.909 | 37.740 / 33.646 |
| 峰值 RSS KiB | 42572 | 42888 |
| 每轮归档文件字节 | 6655 | 6655 |

这些值受文件系统缓存、执行顺序和共享主机负载影响。这个短样本无法估计生产 p95、开盘行情与风控延迟，亦未证明统计显著的性能改进。

## 验证

原生回归 `V6_BO/tests/evidence-acquisition-history.test.js` 使用隔离目录。相同 9 项在准确旧基线上 1 通过、8 失败，候选 9/9。原兼容用例覆盖旧格式首次记录在新时刻补获修订时钟，保留原文件字节。新反例覆盖首次修订、重复、矛盾、时钟倒退、无时钟中间版本、不可见正文、盘中日线晚导入、归档时钟及冲突版本引用。

在 `V6_BO` 执行下列两个组合。第一组 98/98、第二组 221/221，均为零跳过。两组有测试重叠，计数分别保留。

```bash
node --test tests/evidence-acquisition-history.test.js tests/intelligence-history.test.js tests/news-evidence-journal.test.js tests/news-signal-evidence.test.js tests/fayo-a-news-integrity.test.js tests/fayo-d-restored-batch2-boundaries.test.js tests/news-evidence-content-coverage.test.js tests/news-current-projection.test.js
node --test tests/{research-risk-center*,assistant-news-digest-producer,production-signal-evidence,monetary-policy-chronology,intelligence-history,center-history,deep-research-evidence,news-producer-dispatch-recheck,news-final-recommendation-gate,investment-assistant-news-recheck,news-evidence-http,news-evidence-content-coverage}.test.js
```

## 接入、回滚及未知项

新闻现有 `captureProviderBatch → appendBatch → queryAt`、信号绑定和推送重检继续使用同一事件/版本标识；历史研究中心从既有 `readCenterHistory → composeCenterHistory` 路径取得修正后的时钟。交易权限与通知权限沿用原门禁。实际通知、生产部署与双端实机签收均待总管现场验收。

新读取器保留旧新闻归档校验协议。旧版读取器采用严格的字段白名单，遇到含新可选时钟的首版记录会拒绝读取。总管集成时先同步读者再启写者。候选尚未部署时可直接撤销本次源代码与测试。若后续生产已写新格式，回滚先停止该写者并保留完整私有目录，再回退业务侧同时保留兼容读取器；禁止删除新记录、重写旧哈希或用运行前备份覆盖有效新增数据。后复权原始回执格式无迁移。

旧导入中未保存的上游修订时刻需等后续取得带时钟的供应商版本，无法从旧接收时间重建。旧格式历史写入规则允许“无修订时间后接较早修订时间”，本次保留旧链完整性协议，新增写入执行全链时钟上界。历史上可能已落库的此类异常仍需对实际私有档案独立复核。本次无用户私有库权限。东财快讯公开读取效果和后复权样本分别计数，上游长期授权、实际部署、供应商终稿时刻、更多市场覆盖及四体系样本外收益仍待验证。

## 巨潮公告原文、附件修订与 E3 交接

在已有操作员工具 `V6_BO/scripts/news-evidence.js` 增加 `inspect-cninfo` 和 `import-cninfo`。两者都接收三个本地绝对路径，依次为许可回执、已获准取得的巨潮目录 JSON 和原始 PDF。许可回执含 `permissionScope`、`permissionRef`、六位 `code`、`announcementId`、`url`、`catalogueSha256`、`pdfSha256`。许可引用应指向本地已有授权依据，工具只校验声明及使用范围。一次检查使用 `inspect-once`，具备私有归档许可时才可指定 `private-research-archive`。该 CLI 不发起外网下载。

E3 #664 已有受限的离线 Poppler 解析器。本增量只从已安装的 `fayo-e3-pdf-pages.js` 取页，缺该模块、沙箱不可用、解析失败、分页有截断或警告时返回未取得。主服务普通新闻操作无此依赖。总管可先集成 E3 解析器与其测试，再接入此命令。实测的 E3 提交为 `07989c41bb44aa50fb226aa35c49522a41e88951`，解析器 Git blob 为 `7069e6ecc64e715f0abb83f03a05790cf6e97a48`。E3 的文本定位、业务表格和线索提取继续由原模块负责。[E3 PR](https://github.com/solviq87-cpu/v6-stock-system/pull/664)

原文入口校验目录与附件两份原始字节哈希、公告 ID、发行证券代码、官方附件地址、同 ID 的冲突、撤回及标题与正文首页的公司代码和报告名。能提取正文的 PDF 仍可能有扫描页、图示和复杂表格。只读检查返回正文哈希、页数、按布局观察到的多数字列行数，不宣称具体财务单元格经过机器核实。午夜的目录时间保留中国当地披露日期，`publishedAt` 留空；研究读取器根据实际入档时点对齐。取得私有存档许可后，现有 journal 可记录原始附件哈希、目录哈希、文本、页分隔符及版本，价格、策略和正式推送门禁独立保留。未持久化 PDF 原始字节，必须由有权保存原件的一方保留其哈希对应的文件。

从实际目录取得贵州茅台三季报 1225649896，再在独立工作目录组合两个 PR 的实现，用本地已取得原件执行一次 `inspect-cninfo`。193430 字节 PDF 的 SHA-256 为 `96ba51ebf414f841bce79b3ba019927df2f795142392e12e96a9d559e96ebb9b`。提取 12 页、22970 字符、163 行含多列数值，正文 SHA-256 为 `50ca77c1044831e14d52acc2d8fea172c2a5a4b35b1c08f6bb207d2698d6f7c8`。披露日为 2026-10-31，日内首次披露时刻未知。此次读取没有向新闻库追加真实文档。单份公告检查无法估计跨公司 PDF 覆盖率。 [核验元数据](document-review-receipt.json) · [原始公告](https://static.cninfo.com.cn/finalpage/2026-10-31/1225649896.PDF)

运行 `node --test V6_BO/tests/cninfo-document-import.test.js`。独立 E3 组合 9/9，通过 PDF 声明与许可、撤回、完整页、错证券、修订幂等、复制重试、午夜时间、通用 JSON 导入及不产生真实推送等边界。其余新闻与时点相关组合共 107/107，包含这九项，不累加。真实 PDF 只走只读路径；测试归档使用明确的隔离合成正文。新字段遇到旧读者的实测结果为：基线读者和候选均能读旧档，添加一份新格式附件后旧读者拒绝整本，新读者仍读两条，旧首条字节完全一致。升级须先同步所有读者；若已写新档，回退业务时继续保留兼容读者，或保留全部原件、版链和私有卷并停止新写入，由总管离线核验恢复方案。

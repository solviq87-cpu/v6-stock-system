# H02：原公告附件取得观察

**低额度保存草稿，禁止据本批签收或直接整合。** 首批 a437 后继续核查发现两个既有 raw-journal 消费者需要配合排除本批新增 namespace：event-candidate-tracking 在验证完整链后仍把辅助记录计入 totalEvents/100条上限（真实反例2≠1）；fayo-policy-macro-study 的非精确 policy anchor 可误将元数据作为原文证据。尚未修改这两个文件，唯一修改归属交总管；自有新增回归目前明确失败，日志 `consumer-before.log`，另有 `policy-before.json`。

另一个未完成门禁是新测试的环境可移植性：当前默认 unit 需要实际 bwrap/Poppler，且 pinned b78 reader 通过 git show 取历史；现远端普通 V6 CI 是浅克隆且不保证安装沙箱。下一步应固化旧可信读器为 SHA 绑定 fixture、将实际 CLI/沙箱/HTTP 验证复用到已配置沙箱的原 financial browser 路径，并使普通合同 unit 采用明确注入夹具；不可取消运行时沙箱、跳过断言或把本机通过冒充远端可运行。该改造尚未实施。

本次草稿另外已收紧组件 observedAt 至实际容器解析完成后、读取期间 ENOENT 不当初始缺失、主关联失效返回未知；保存这几处及原失败测试后停止写入，由总管继续。停止前最后一组52/52是增加上述交叉 consumer 失败断言之前的本机定向，不是最终草稿通过报告。

工作线：第四阶段。基线 `c196662d01e1c7a30ea1c2a3ff71143af4cf9a88`；独立分支 `work/fayo-stage4-document-components-20261203`。不修改 server、冻结 readFile、财报解析器、正式页面、版本、生产配置或原权威数据。

## 实际缺口与消费者

原三文件导入只认证主 PDF 的目录身份、字节及沙箱提取；财报 coverage 已正确保留 `referenced-not-resolved`，没有错误宣称全部附件齐全。本批新增的是逐附件的本地取得/缺失证据，不能把这个工程缺口登记为已发生的数据泄漏或财报误判。

实际链路：原 `scripts/news-evidence.js` 显式 CLI → 原 `cninfo-document-import.runDocumentCommand` → 原 `news-evidence-journal.appendBatch` → 原编辑者专用 `/api/research/news-evidence`。正式页面摘要由该文件唯一负责人另批接入；本批不是双端完整签收。

原 `inspect-cninfo`/`import-cninfo` 三文件行为与主记录四键 attachment 不变。新增 `inspect-cninfo-components`/`import-cninfo-components` 仍只接收 receipt、catalogue、主 PDF 三个入口路径，不接收网络请求。三个文件须在同一私有目录，子文件只按 receipt 同目录 basename 读取。

receipt 在原七个主文档字段之外增加：

```json
{"components":{"schemaVersion":1,"entries":[{"componentId":"table-1","role":"table","announcementId":"1235","url":"https://static.cninfo.com.cn/finalpage/2026-11-10/1235.PDF","file":"table.pdf","sha256":"实际预登记的64位SHA256","permissionScope":"private-research-archive","permissionRef":"已有授权引用"}]}}
```

role 仅允许 supplement/table/explanation/revision，表示操作者声明的关系，不代表系统已证明关联。每个附件还须在本次实际读取并匹配哈希的原 catalogue 中具有相同证券、公告身份和有效官方 PDF 路径。file/sha256 可为 null，表达未提供；其他输入字段（包括 obtained/downloadedAt）拒绝。明确未找到的初始叶文件记 missing；符号链接、私有权限不符、超限、身份变化、非 PDF、哈希/来源冲突、沙箱失败全部拒绝，主记录不写入。不下载、不解包、不自动 OCR。

## 档案与回滚兼容

新组件观察复用原 schema1 envelope：source=`cninfo-document-components`，bodyScope=`declared-body`，publishedAt=null，securities=[]；严格有界 JSON 位于原 body，未新增任何持久 envelope/attachment/FLAGS/uncertainty 字段。主 source/sourceRevisionId、PDF 字节哈希、bodyHash、原判断全部保留。

每次观察绑定主 source/eventId/pdfSHA/bodySHA/catalogueSHA/证券/URL。本地 observedAt 不充当公布/下载时点。stable manifest 排除重试读时钟，内容、范围或缺失状态改变才追加新观察。missing→obtained 只追加 companion，不改主 eventHash；同一观察重试原记录复用。主修订/撤回后不匹配旧观察，历史查询仍使用原 cutoff。

新 queryAt 排除辅助 namespace 的新闻数量、关注度、共识与研究支持；仅在匹配的原主记录增加 documentComponents。原 server 风险缓存只消费 eastmoney-fast-news；其他逐股读取以证券关联过滤，空 securities 不产生股票风险、事件或提醒。原档案 headHash 仍包含全部事件，保留完整性及游标身份。

精确旧 `b78af47d432ee90b1b42f4a373d4ca5b86f737d2` journal 真实读取新增全链；旧 normalize 输出及哈希一致，旧读器的辅助记录 eligibleForResearchSupport=false，逐股查询不会出现空证券元数据。回滚程序无需删除新档案；旧全局列表可能将这些无公布时点的辅助记录显示为 unknown，不承诺旧页面理解新字段。不要回滚合法追加数据。

## 私有 HTTP 投影合同

`result.rows[].documentComponents`（仅原 CNINFO PDF）：

- status：unknown / partial / obtained-within-declared-scope；无记录、空清单、身份不匹配、主记录失效均保留 unknown。
- scope=`operator-declared-components-only`；completeSetCertified=false，semanticContentsVerified=false，parentRelationIndependentlyVerified=false；canTrade/canTrain/canNotify=false。
- 有效观察具有 evidenceEventHash、manifestHash、observedAt、recordedAt、primary、counts:{declared,obtained,missing}、components[]。
- components[] 的 status、reason、sha256、bytes、contentType、typeValidation 均来自本批实际本地核验；missing 时实际值为 null。原路径和自由文本不入该结构。
- all obtained 仅表示声明范围内取得，不是全部公告附件完整、财务数值正确、独立来源认证或已完成语义解析。

旧记录缺字段时，页面必须继续显示未知，不能回填完整或0风险。该字段只读；原编辑权限/no-store/禁 POST/损坏档案 unknown 继续生效。

## 边界、证据与成本

无新增依赖、采集器、后台或存储目录。复用本仓库 bounded-evidence-json 的目录/路径/FD 身份检查、原 E3 bubblewrap/Poppler 容器验证和原 immutable journal。输入上限：receipt32KiB、catalogue2MiB、主文件读取沿原8MiB（原沙箱仅接受2MiB），最多8个附件，每个2MiB，主文+附件总16MiB。附件只支持实际沙箱验证 PDF 容器；未提供该平台工具则拒绝取得认证，不降级到未沙箱解析。串行最多9次原受限解析，每次原12秒超时/8秒CPU/512MiB地址空间；不在 HTTP 或行情热路径执行。

定向涵盖真实生成 PDF → 原沙箱、缺失后取得/重试、主哈希不变、历史截止、撤回、目录/授权/文件类型/大小/符号链接反例、generic JSON 拒绝绕过、旧 b78 全链读回、真实原 CLI/私有 HTTP/查看权限拒绝/损坏未知。测试用 PDF 明确合成，不能充当公开公司公告、自然交易日、iPhone送达或生产验收证据。首轮最低Node检查46/47，唯一失败是新测试误取不含 asOf 的当前 query 返回字段；改为实际原主记录 recordedAt，原错误日志保留，不登记运行时缺陷。

现场限制：完整附件集合、实际授权原件、非 PDF、语义表格内容、发布/手机实机及长期运行仍分别待验。删除本批程序改动即可回退代码，保持原不可变档案；不要清空或重写真实目录。

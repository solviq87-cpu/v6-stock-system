# 绯曜 FAYO E3｜首批独立开发交接（2026-12-01）

## 实际状态
- 基线 dev: c958da0c151255dc72abd762726e884cc3a3aadd；独立分支 work/fayo-evidence-facts-events。
- 新增两个无第三方依赖的 CommonJS 源级解析模块、两个 node:test 测试文件。未修改现有生产代码、原归档、共享入口、权重、风控、双端 UI。
- 本地 Node v22.16.0 执行 node --test tests/fayo-e3-cninfo-intake.test.js tests/fayo-e3-text-evidence.test.js，最终 26/26；四个文件的 Git blob SHA 与仓库提交文件一致。政策日期测试首次 25/26，修复“拟本办法”误识别后重跑 26/26。
- 容器不能解析 github.com，不能克隆完整工程或访问真实源 API。使用 GitHub 授权接口读代码、建分支、提交；没有运行完整工程、全量回归、真实 API 或持续服务。网页检索仅是公开页面可读性证据，不代表部署端访问、授权或数据接口可用。
- E1 统一契约尚未取得。本批为源级结果而非另建统一证据协议；未接入全局中心/主动补证/生产推送。后续必须由 E1 提供契约并通过实际联动验收，当前不宣称25项完成。

## 基线已读代码及风险
- src/core/news-evidence-journal.js：已有追加归档、修订/撤回、哈希与历史时点查询；复用，不建新账本。仅正文哈希匹配并不认证发布者。
- src/core/security-lifecycle-evidence.js：已有解禁、质押、退市标题线索及同源冲突隔离，不能证明实际实施。
- src/core/event-path-review.js：已有政策与公司业务关系审查，原文包含检查不证明唯一定位。
- src/core/deep-research-evidence.js、src/core/fayo-policy-macro-study.js：已有深度研究、宏观与政策声明的时点门禁；不替换。
- scripts/optional-research-sources.py：巨潮现有入口仅第1页、20条；使用供应商时间及标题，不是正文/完整性证据。其 catalog 对 cninfo 标为 permission-pending，不能擅自放开。
- 以上是重点文件阅读和默认分支代码搜索，不是全仓逐文件审计。搜索索引与固定基线可能不同，重点文件按固定 SHA 读取。

## 新模块及消费边界
1. src/core/fayo-e3-cninfo-intake.js
   prepareCninfoEvidence(pages,{code,start,end,now})：接受已合法取得的原始 JSON Buffer、页号、实际接收时点。最多20页，每页2MiB及100条；校验六位代码、日期、ID、固定PDF相对路径；保留原始字节哈希及 JSON Pointer。午夜时点不作为可知秒级发布时间。相同ID不同内容、同PDF多ID及非法同行隔离，跨页重复保留所有收据。缺失/空/部分结果均不声明完整市场覆盖或无风险。仅标题/元数据，未取 PDF。
2. src/core/fayo-e3-text-evidence.js
   locateClaims(row,excerpts,{asOf})：必须由既有 journal 的已验证、截止时点当前版本选择提供 row；模块本身只检查正文哈希和基本时序，不验证整条归档链、当前版本或发布者身份。唯一精确原文匹配给出 UTF-16 偏移；重复或缺失不定位。
   reviewPolicyDateClues(row,{asOf})：提取有限格式明确日期线索；征求意见、解读、引用、拟定、延期、冲突日期、无完整正文等保守降级。effectiveDate 永远 null；effectiveDateClue 不是已生效结论。未做全文语义推理或财务表格解析。
   两模块均无外部访问、执行、持久化和通知能力；所有研究结果不可自动授权交易或推送。调用者不得将不可信文本当指令或 HTML。

## 官方渠道首轮目录（网页检索 2026-12-01）
状态“页面可读”仅指本轮网页检索返回公开内容/索引；未验证自动 API、频率、再分发授权及真实数据采集。默认不新增网络请求。
| 渠道 | 入口 | 首轮状态/证据范围 |
|---|---|---|
| 巨潮 | https://www.cninfo.com.cn/new/index?lang=zh | 页面可读，公告索引；现有批量API许可待审 |
| 上交所 | https://www.sse.com.cn/disclosure/listedinfo/announcement/ | 检索页面可读，动态数据未测 |
| 深交所 | https://www.szse.cn/disclosure/notice/company/ | 本所上市/终止上市公告可读，非完整发行人公告库 |
| 北交所 | https://www.bse.cn/disclosure/vocational.html | 披露/监管栏目可读，接口未测 |
| 上证e互动 | https://one.sse.com.cn/list/tzzgx/ | 交易所官方入口可读，问答不等于正式披露或经营事实 |
| 深交所互动易 | https://www.szse.cn/marketServices/investor/ | 官方服务说明可读，实际问答接口未测 |
| 国务院 | https://sousuo.www.gov.cn/zcwjk/policyDocumentLibrary?q=2026&t=zhengcelibrary | 文件库搜索页面可读，原文与解读须分开 |
| 证监会 | https://www.csrc.gov.cn/csrc/c101971/zfxxgk_zdgk.shtml?channelid=17d5ff2fe43e48 | 行政处罚决定列表可读，文书正文未批采 |
| 发改委 | https://www.ndrc.gov.cn/xxgk/wjk/wap_index.html | 文件库可读，页面明确只显示最新500条 |
| 财政部 | https://www.mof.gov.cn/zhengwuxinxi/redianzhuanti/quanguocaizhengshouzhiqingkuang/ | 财政收支发布索引可读 |
| 人民银行 | https://www.pbc.gov.cn/ | 候选入口；统计发布链路未核实 |
| 国家统计局 | https://data.stats.gov.cn/dg/website/page.html | 国家数据检索页可读，指标接口和修订未测 |
| 工信部 | https://www.miit.gov.cn/search/zcwjk.html?category=183&tpl=14&websiteid=110000000000000 | 文件库可读；发文日与网页发布日期分别保存 |
| 商务部 | https://www.mofcom.gov.cn/zcfb/ | 政策发布目录可读，正文与解读分别归档 |
| 上市公司正式披露站 | 逐发行人确认官方域名 | 候选，未建立全市场白名单 |

## 开源研究初步取舍（不是全文代码审计）
- https://github.com/clawyi-com/china-market-data 、https://github.com/tiantianlaolao/astock-data-toolkit 、https://github.com/rootSunc/CNEquity ：项目说明可见公告/财务/宏观及增量数据组织相关能力；详细实现、许可证及上游授权待查。避免引入独立数据湖。
- https://github.com/akfamily/akshare ：模块入口可见巨潮公告、投资者关系、财务报表、新闻等适配函数。https://github.com/akfamily/akshare/issues/7336 记录过巨潮字段不匹配且已修复，真实 SDK 版本兼容仍需验证；不得将包装器当独立消息源。
- https://github.com/docling-project/docling 、https://github.com/adbar/trafilatura ：PDF/文档、网页正文提取候选。未安装、未引入、未实际解析测试；后续做隔离沙箱与耗时/内存对照。
- OpenCTI、OpenRefine、Apache Tika、Scrapy、Playwright、Great Expectations、Pandera：仅任务候选，尚未完成针对性源码研究，不宣称已集成。

## 原25项任务覆盖台账
P=有局部实现或重点审查，不是完成；N=本轮未完成。
| 编号 | 本轮状态 | 下一步 |
|---|---|---|
| 1 | P | 全仓非行情缺口盘点 |
| 2 | P | 合规真实公告源连通与E1映射 |
| 3 | P | 正文定位已有；隔离PDF/附件解析、页码坐标缺失 |
| 4 | N | 财报表格、币种单位期间及合并口径 |
| 5 | N | 业绩预告/快报/更正的版本关联 |
| 6 | N | 经营、现金流、资产负债实际取证 |
| 7 | N | 股东、分红、回购、增减持原文 |
| 8 | P | 复用既有生命周期线索；质押、解禁、冻结真实证据 |
| 9 | N | 调研与IR原文、日期及发布者 |
| 10 | N | 传闻与回应关系 |
| 11 | P | 同文档去重及正文定位；新闻跨源转载未实现 |
| 12 | P | 有限生效日期线索；政策原文采集未实现 |
| 13 | N | 宏观原始值、修订、时间、单位 |
| 14 | N | 景气度与产业链数据 |
| 15 | N | 订单、产能、库存、进出口 |
| 16 | P | 基线已有声明关联模块，实际业务取证未完成 |
| 17 | N | 问询、调查、处罚原始文书 |
| 18 | P | 基线已有退市标题线索，诉讼、违约与退市原件未补齐 |
| 19 | N | 审计与经营风险 |
| 20 | N | 支持和反面证据检索，交E1协作 |
| 21 | P | 单代码精确匹配；同名实体消歧待做 |
| 22 | P | 原始JSON哈希和位置、正文哈希与偏移；PDF坐标及完整版本链联动待做 |
| 23 | N | 版本变化增量事件（仅研究事件，不发送正式推送） |
| 24 | P | 解析失败显式报告；真实健康探测、访问控制和重试未实现 |
| 25 | P | 26条合成专项测试通过；真实样本、准确率、覆盖率、资源对比、全量回归均未完成 |

## 验收命令与限制
在 V6_BO 目录执行：
    node --check src/core/fayo-e3-cninfo-intake.js
    node --check src/core/fayo-e3-text-evidence.js
    node --test tests/fayo-e3-cninfo-intake.test.js tests/fayo-e3-text-evidence.test.js
本轮本地末次测试 26/26，75.11153ms（Node 测试框架总时长，不是生产吞吐或内存测量）；无新增第三方依赖。
四个已核对的 Git blob SHA：
- cninfo-intake.js 367ed5fc69937edde6c2f82feab2cc438b7e8338
- cninfo-intake.test.js ef8663dee0ce9b8bab4cecb248974c6d5b632cdd
- text-evidence.js 71e6beb64af9b559611284548d00893bf21da5f1
- text-evidence.test.js 55dedbf44791a57b26aa6a620bc8ad145ddc5eb1

## 集成下一步
先获取 E1 正式契约和 E3 允许使用的来源规则；在联网授权环境获取少量真实原始响应、记录权限/时间/哈希，隔离解析PDF正文及表格。复用现有 journal 的已验证当前版本选择与原数据许可门禁，核对源级输出后再做E1映射、源级安全测试、真实样本、完整回归。无证据处继续为未知，不以空列表、元数据或测试样本伪造业务覆盖。总管审查后方可合并。

# 行情源挖掘第3轮 · 开源新项目路（wave3-opensource2）20261219

范围：vn.py、QUANTAXIS、easyquotation、Ashare(mpquant)、pywencai、free-stock-data 类 GitHub 项目、china stock api、stock-api(npm)、sina/tencent quotation 库、legu（乐咕乐股）、xueqiu 爬虫库、ths 同花顺库。背景：前两轮已审计 17 开源项目、去重约 8 上游家族（AkShare/efinance/BaoStock/qstock/adata/mootdx/pytdx 等），缺口为盘中主力/涨速/异动。

方法与红线：**只读公开仓库文档、PyPI/npm 元数据与第三方索引；未下载、未安装、未执行任何外部代码，未调用其接口，未登录、未取 Cookie/token**。零新增费用口径不变。证据分级：A=项目官方仓库/文档/PyPI 自述；B=第三方索引转述的提交/发布日期（仅维护状态参考）；C=推断，已标注。盘中可用性、延迟、限频一律**未验**。

## 结论先行

1. **本轮 12 类点名对象 + 顺带发现的 6 个同类项目，去重后没有新增独立免费上游。** 全部落回已知家族：东财、新浪、腾讯、同花顺（含问财/客户端协议/官方扶摇）、通达信 TCP、雪球、乐咕乐股、集思录，外加「需券商/付费账号才有数据」的网关层（vn.py 的 XTP/TORA、RQData、XtQuant）和「自配同步节点、无数据本身」的本地引擎（free-stockdb）。
2. **唯一对缺口有字段级增量的是同花顺客户端协议库 thsdk**（`panghu11033/thsdk`，PyPI 2.0.4，2026-12-18 发布）：文档自述有 `daily_capital_flows`「当日累计的分档资金统计」、`market_short_term_events` 短线异动、竞价异动表、五档/逐笔。这正是扶摇官方 API 锁住（code=2004）的主力分档，在同花顺口径下理论上可与东财四档形成第二口径。**但三重阻断使其不能直接进生产**：仓库无 LICENSE 文件（根目录无许可证，代码默认保留全部权利）；核心是捆绑的二进制「运行组件」（旧版文档自述封装 ths 底层 C 动态库），不可审计、与「不执行外部代码」红线冲突；靠内嵌临时游客账号/本人账号会话取数，授权性质与官方扶摇完全不同，稳定性与条款风险未明。定位：**登记为待批准隔离验证候选，不采用、不运行**。
3. **pywencai 能查「今日主力资金净流入排行」但不算新源、不适合盘中**：上游就是同花顺问财（与扶摇/thsdk 同家族），现必填本人 Cookie、需 Node.js 执行其 JS、高频会被屏蔽（README 自述）；原版 PyPI 停在 0.13.1（2025-05-06），2026 年出现社区 fork 声称原版因问财反爬指纹换代全量 403（B 级，未验）。自然语言查询的延迟、字段口径、刷新时点均未标定，只能作低频人工核对思路，不进自动链路。
4. **雪球（pysnowball 等）是已知家族的补全，不是新家族**：有 `capital_flow` 资金流向趋势/历史/成交分布（大/中/小单分布）、实时行情、五档（pankou），口径为雪球自有计算，理论上是主力第三口径；但必须自取本人 token（`xq_a_token`+`u`），PyPI 版停在 0.1.0 多年未更新，2025 年的 MCP 封装也只是转封装。账号凭证进自动链路与所有者自主/安全口径冲突，**不采用**；仅登记口径存在。
5. **vn.py 与 QUANTAXIS 都是框架不是数据源**：vn.py 本身不带数据，A 股行情要靠中泰 XTP/华鑫 TORA 券商账号或 RQData/XtQuant 数据服务账号；QUANTAXIS 的 QAFetch 就是 pytdx 通达信+东财+同花顺+Tushare+BaoStock 的再封装。两者 Tick/五档字段齐全但主力/涨速/异动均无原生字段，只能自算。引入等于引入整套交易框架，零增量、纯供应链面，**弃**。
6. **涨速缺口本轮仍无解**：12 类对象里没有任何一家提供新的原生涨速字段。东财 clist 涨速（窗口未标定）+ 自算 1/3/5 分钟标注窗口，维持 wave2 定版。异动缺口同样无新家：thsdk 的短线异动/竞价异动是同花顺家族内第二通道（与扶摇个股异动同口径家族），pywencai 无异动榜，雪球/乐咕/新浪腾讯库均无。
7. **乐咕乐股（legu）与盘中三缺口无关**：只有估值/拥挤度/巴菲特指标/基金仓位等日级衍生指标，AkShare 的 14 个 `_lg` 接口已覆盖；2026-09 有上游对部分 IP 返回 403 的报告（AkShare PR #7423）。不新增、不跟进。
8. 维护与许可证总览：活跃且许可证干净的只有 vn.py（MIT）、QUANTAXIS（MIT）、stock-api（MIT）；Ashare、thsdk、jyApiZx/thsapi（闭源 DLL）无许可证或闭源，**代码禁止复制进仓库**；pywencai/pysnowball/easyquotation 为 MIT/Apache 但上游数据授权为零（Cookie/token/公开接口），许可证只解决代码层。

## 上游映射（本轮对象 → 已知家族）

```mermaid
flowchart LR
  subgraph UP[真正上游 · 均为已知家族]
    EM[东方财富]
    SINA[新浪 hq]
    TENC[腾讯 qt/ifzq]
    THS[同花顺 问财/客户端协议/扶摇]
    TDX[通达信 TCP 7709]
    XQ[雪球]
    LG[乐咕乐股]
    JSL[集思录]
    BRK[券商柜台 XTP/TORA · RQData/XtQuant 账号]
    NODE[自配同步节点 数据出处不明]
  end
  BRK --> VN[vn.py 网关层 本身无数据]
  TDX --> QA[QUANTAXIS QAFetch]
  EM --> QA
  THS --> QA
  SINA --> EQ[easyquotation]
  TENC --> EQ
  JSL --> EQ
  SINA --> AS[Ashare 无许可证]
  TENC --> AS
  THS --> PW[pywencai 问财 Cookie]
  TENC --> SA[stock-api npm]
  SINA --> SA
  EM --> SA
  SINA --> ST[star / sinafinance 等 quotation 小库]
  TENC --> ST
  LG --> AKLG[AkShare _lg 接口 已覆盖]
  XQ --> PS[pysnowball / xueqiu_mcp token]
  THS --> THSDK[thsdk 客户端协议 无许可证+二进制]
  THS --> THSAPI[jyApiZx/thsapi 闭源DLL 交易为主]
  EM --> CH[chstockdata]
  TENC --> CH
  SINA --> CH
  TDX --> CH
  THS --> CH
  NODE --> FSD[free-stockdb 本地引擎]
```

读法同 wave2：封装个数 ≠ 源个数。本轮所有箭头都指向已有家族，没有一条指向新上游；同花顺家族内部出现三条通道（扶摇官方 API、问财网页、客户端协议 thsdk），通道不同但**计算口径同族**，互证价值低于跨家族对照，且后两条授权性质弱于官方 API。

## 逐项目审计

| 项目 | 真实上游（自述） | 代码许可证 / 数据授权 | 维护状态 | 主力 | 涨速 | 异动 | FAYO 判定 |
|---|---|---|---|---|---|---|---|
| vn.py `vnpy/vnpy` | 本身无数据；A 股靠 XTP（中泰）/TORA（华鑫）券商网关，或 RQData/XtQuant 数据服务，均需账号 | MIT（核心与网关）；数据授权随账号 | 活跃：4.x 系列持续发版，2026-11-11 仍有推送（B） | ❌ TickData 无资金分档，自算 | ❌自算 | ❌ | 框架非数据源；需开户/付费账号，零费用口径排除。TickData 字段模型可作命名参考，不引入 |
| QUANTAXIS `yutiansut/QUANTAXIS` | QAFetch 再封装：pytdx 通达信、东财、同花顺、Tushare、BaoStock；Rust 生态另有 sina/qq/ctp 网关 | MIT；数据无授权 | 2.1.0-alpha2（2025-10-25 自述），2026-09-18 有推送（B）；生态庞杂、部分 Rust 组件以 Docker 微服务分发 | ❌（东财/通达信转述） | ❌ | ❌ | 与已有直连链完全重叠；QASU 增量 Diff 落盘思路已有自有归档替代，弃 |
| easyquotation `shidenggui/easyquotation` | 新浪、腾讯、集思录（完整数据需 Cookie） | MIT 自述（旧 setup 分类器曾写 BSD）；数据无授权 | 0.7.7，PyPI 最后发布 2025-03-25（wave2 已登记），低活跃 | ❌ | ❌自算 | ❌ | wave2 已审，本轮无变化；全市场快照与现有新浪/腾讯链重叠，弃 |
| Ashare `mpquant/Ashare` | 新浪+腾讯双核自动切换 | **无许可证**，默认保留全部权利 | 最后推送 2025-12-24（B），无 release | ❌ | ❌自算 | ❌ | wave2 已审；**禁止复制/分发代码**，端点即新浪/腾讯已直连 |
| pywencai `zsrl/pywencai` | 同花顺问财网页接口，自然语言查询 | MIT，但 README 明示不赞成商用、高频会被屏蔽；数据需本人 Cookie | PyPI 0.13.1（2025-05-06）后原版停更；2026 社区 fork `houying12/pywencai-fix` 声称原版因指纹换代全量 403（B，未验） | △可查「今日主力资金净流入排行」（同花顺口径，字段/时点未标定） | ❌未见原生涨速字段 | ❌无异动榜（可查涨停名单） | 同家族非新源；Cookie+Node 执行 JS+反爬对抗不进自动链路；仅登记低频人工核对思路 |
| free-stock-data 类：free-stockdb `hello245m/free-stockdb` | 本地引擎，数据源靠自配 sync_url 同步节点，官方不提供数据 | MIT（引擎代码）；节点数据出处/授权不透明 | 活跃：2026-12-16 有提交（wave2 已登记） | ❌ | ❌ | ❌ | wave2 已拒绝，本轮维持：同步节点不可审计，拒绝 |
| free-stock-data 类：chstockdata（PyPI，本轮新发现） | 直连公开厂商接口：腾讯（主）→mootdx 通达信→新浪兜底，东财 datacenter/push2ex、同花顺、财联社、交易所、巨潮；自述非官方接口、限频为社区观察 | Apache-2.0；数据无授权 | 活跃：0.4.4（2026 下半年，B）；自述源自 TradingAgents-astock 抽取、部分端点逆向移植 a-stock-data | △fund flow 为东财/新浪日度口径转述；另有 easy-tdx 做通达信 L1 资金流重构（自算口径） | ❌ | △涨停/炸板池为东财 push2ex 转述 | 无新源；「僵尸报价检测」「东财串行节流+抖动」写法可只读参考；不作依赖 |
| china stock api（泛称） | 无单一权威项目；检索结果均为上述家族的再封装或 Skill 文档。历史上有网易财经 `api.money.126.net` 一族（旧版 stock-api 曾封装，现行版已移除） | 各异 | 网易一族现行可用性未验、无维护项目背书 | ❌ | ❌ | ❌ | 不单独立项；网易端点仅登记为历史家族，未验不采用 |
| stock-api `zhangxiangliang/stock-api`（npm） | 腾讯→新浪→东财自动兜底，TypeScript 零依赖 | MIT；README 明示第三方公开接口、商用/生产自查条款 | 活跃：v2.7.3（2026-06-24）后仍有提交（B） | ❌仅报价/K线/搜索/诊断 | ❌自算 | ❌ | wave2 已审；前端兜底顺序可参考，无新源 |
| sina/tencent quotation 小库（`hustcer/star`、Go 版 sinafinance 等） | 新浪 `hq.sinajs.cn` / 腾讯 `qt.gtimg.cn` 直连解析 | 多为 MIT 或未声明（逐个未深审） | 多为个人小项目、低活跃（B） | ❌ | ❌自算 | ❌ | 与现有直连链同端点同字段，零增量，不逐个跟进 |
| legu 乐咕乐股 `legulegu.com` | 自有站点计算：指数/市场 PE/PB、巴菲特指标、大盘拥挤度、股息率、基金仓位、股东人数等日级指标 | 无开源库；AkShare `_lg` 接口为 MIT 代码转述，数据无授权 | 站点持续更新；2026-09 报告部分 IP 被上游 403（AkShare PR #7423，A 级转述） | ❌ | ❌ | ❌ | 与盘中三缺口无关；AkShare 已覆盖 14 接口，不新增 |
| xueqiu 爬虫库：pysnowball `uname-yang/pysnowball`（mpquant fork 同源）+ xueqiu_mcp 等封装 | 雪球 APP/网页接口；少量模块另接东财（可转债）、中证指数、港交所 | Apache-2.0（仓库标注）；数据必须自取本人 token，无再分发授权 | PyPI 0.1.0 多年未更新；2025-04 出现 MCP 转封装（MIT），本体低活跃 | △`capital_flow` 趋势/历史/成交分布（雪球自有口径，大中小单分布） | ❌ | ❌ | 主力第三口径仅登记；本人 token 进自动链路与安全口径冲突，不采用 |
| ths 库：thsdk `panghu11033/thsdk`（本轮重点） | 同花顺客户端协议：内嵌临时游客账号或本人账号/扫码登录，会话存 `account.session`；228 项业务能力自述 | **无 LICENSE 文件**（仓库根目录与 PyPI 页均未见许可证）；核心为捆绑二进制运行组件（旧版自述封装 ths 底层 C 动态库）；数据授权随账号、非官方 API | 极活跃：2025-08-26 建仓，PyPI 2.0.4 于 2026-12-18 发布（A） | ✅文档自述 `daily_capital_flows` 当日累计分档资金（同花顺口径）；旧版另有 `big_order_flow` 大单流向 | ❌未见原生涨速字段（分时/逐笔可自算） | ✅`market_short_term_events` 短线异动、竞价异动表、涨停/炸板池（同花顺口径） | **唯一字段级增量候选，但无许可证+二进制不可审计+临时账号授权三重阻断**；登记待批准隔离验证，不运行、不进生产 |
| ths 库：jyApiZx/thsapi | 同花顺交易接口 DLL 直连券商 + 通达信行情 DLL（HqApi，7709） | 闭源 DLL，MCP 封装自称开源；需本人券商账号登录 | 活跃：2026-12 仍更新（B） | ❌（通达信 L1 五档/逐笔） | ❌ | ❌ | 交易通道非行情源；闭源二进制+实盘账号，明确排除 |
| ths 库：同花顺官方 Financial-API/扶摇 | 同花顺官方服务，免费 Key/OAuth | 仓库 MIT；数据权限以账号授权为准 | 2026-06-09 建仓，活跃（wave2 已登记） | ❌主力被锁 code=2004 | ❌ | ✅个股异动/涨停池 | 维持 wave2 定位不变；与 thsdk/pywencai 同家族、授权性质最干净 |

## 增量判定（相对 wave2 定版）

- **主力**：定版维持「东财四档唯一免费盘中口径、单口径风险明示」。本轮新增的只是**候选登记**：thsdk 同花顺分档（字段存在性为文档自述 A 级、真实返回未验）与雪球 capital_flow 分布（口径存在、token 阻断）。两者都不满足「零费用+授权干净+可审计」三条件，不能改定版。若未来要破单口径，优先级仍是 wave2 的通达信客户端 Zjl_HB / 富途资金流（待本人登录验证），thsdk 排其后且需先过许可证与二进制审计关。
- **涨速**：无增量。维持东财字段（窗口未标定强制标注）+ 自算 1/3/5 分钟。
- **异动**：无新家族。thsdk 短线异动与扶摇个股异动同属同花顺口径，只能算通道备份不能算口径互证；定版「东财盘口异动 + 扶摇个股异动双口径」不变。
- **工程参考（只读、不引入依赖）**：chstockdata 的僵尸报价检测与东财节流写法；stock-api 的兜底顺序；QUANTAXIS 的增量落盘 Diff 思路（已有替代，仅对照）。其余不跟进。
- **台账计数**：本轮对象不新增上游家族计数；thsdk/pywencai/扶摇在台账中应合并为「同花顺家族」一个故障域下的三条通道，分别标注授权类型（官方 Key / 本人 Cookie / 临时账号+二进制），禁止计为三个源。

## 未验与冲突登记

- thsdk `daily_capital_flows` 的分档定义（档位阈值、是否含主力净额、更新时点、批量上限、临时账号权限与限频）：文档未展开，**未运行验证**；如需验证，须先经批准在隔离环境审计其二进制组件与许可证缺失问题，再决定是否运行。本报告未下载其任何文件。
- pywencai 原版 2026 年是否全量 403、社区 fork 是否可用：仅 fork 自述（B 级），未验；且涉及反爬指纹对抗，不拟采用，验证亦无必要。
- pysnowball `capital_flow` 当前是否仍可返回、字段口径与时点：需本人 token，未验，不拟采用。
- 网易财经 `api.money.126.net` 历史端点当前可用性：未验，无维护项目背书，不采用。
- vn.py/QUANTAXIS/stock-api 的最新推送日期、chstockdata 版本日期为第三方索引（B 级），与官方页面可能有出入；不影响去重结论。
- easyquotation/Ashare/free-stockdb/stock-api/扶摇条目与 wave2 一致，本轮仅复核无变化，未重复深挖。

## 主要来源（公开页面，2026-12-19 查阅）

- vn.py 仓库与网关清单：https://github.com/vnpy/vnpy
- QUANTAXIS 仓库与 QAFetch 上游：https://github.com/yutiansut/QUANTAXIS ；https://deepwiki.com/yutiansut/QUANTAXIS/5.1-data-fetching
- pywencai 仓库、声明与 Cookie 要求：https://github.com/zsrl/pywencai ；PyPI 版本：https://pypi.org/project/pywencai/ ；社区 fork 自述：https://github.com/houying12/pywencai-fix
- thsdk 仓库（无 LICENSE、临时账号、二进制运行组件自述）：https://github.com/panghu11033/thsdk ；PyPI 2.0.4 与 API 清单：https://pypi.org/project/thsdk/
- jyApiZx/thsapi 闭源 DLL 说明：https://github.com/jyApiZx/thsapi
- 同花顺官方 Financial-API：https://github.com/Hithink-Tech-Org/Financial-API
- pysnowball 接口清单与 token 要求：https://pypi.org/project/pysnowball/0.1.0/ ；xueqiu_mcp 转封装：https://github.com/liqiongyu/xueqiu_mcp
- legu 接口与 403 报告：https://github.com/akfamily/akshare/pull/7423
- stock-api 上游兜底与免责：https://github.com/zhangxiangliang/stock-api/blob/main/README.md
- chstockdata 数据源表与许可证：https://pypi.org/project/chstockdata/0.4.4/
- easyquotation 上游与 MIT 自述：https://pypi.org/pypi/easyquotation
- Ashare 无许可证与最后推送（wave2 来源复核）：https://quantarenas.com/github/market-data/

# 开源行情项目上游去重审计（wave2）20261219

行情源深挖 9/15。只读公开文档、仓库说明、PyPI/npm 元数据与第三方索引；**未下载、未安装、未执行任何外部代码，未调用其接口**。零新增费用口径不变。

证据分级：A=项目官方仓库/文档/PyPI 页面自述；B=第三方索引转述的提交/发布日期（维护状态参考，非实测）；C=推断，已标注。盘中可用性、延迟、限频一律**未验**，不在本文冒充。

## 结论先行

1. **14 个点名项目 + 7 个新发现项目，去重后只剩约 8 个上游家族**：东方财富、新浪、腾讯、同花顺（含问财/官方扶摇）、百度股市通、通达信 TCP 协议、BaoStock 自有服务、Tushare Pro 自有服务。另有交易所/巨潮/雪球/集思录等长尾，只在 AkShare、a-stock-data 里零散出现。
2. **真正独立的上游（自有服务+自有计算口径）只有三家**：BaoStock（盘后历史）、Tushare Pro（积分/付费，零费用口径下基本排除）、同花顺官方 Financial-API/扶摇（免费 Key，主力分钟被锁）。通达信协议是第四条独立链路，但免费服务器 2026-09 起多方报告返回空、且非官方授权，不能进生产主链。
3. **主力资金不是交易所原生字段**，是各厂商按单笔金额分档的计算值。东财口径经 AkShare/efinance/qstock/adata/stock-sdk/a-stock-data 六个封装拿到，仍然是**同一个数、一票**，互证无效。能形成第二口径的只有同花顺（THS）与东财（DC）对照，Tushare 的 `moneyflow_dc`/`moneyflow_ths` 名字已自证来源。
4. **涨速原生字段只有两处**：东财 clist 的涨速/5 分钟涨跌（AkShare 全市场快照字段、qstock 异动榜间接）、通达信报价包的涨速字段（pytdx `reversed_bytes9`，mootdx2 改名 `rise_speed`）。其余项目都要靠快照差分自算，必须标注窗口，不得冒充厂商涨速。
5. **盘口异动原生榜只有东财一家**（`stock_changes_em` 及其封装 qstock `realtime_change`、stock-sdk `marketEvent`、a-stock-data 异动层），同花顺官方有「个股异动」为第二家。efinance、adata、Ashare、easyquotation、stock-api 均无原生异动榜。
6. 对 FAYO 的净增量：**没有新独立免费上游**。新项目（a-stock-data、stock-sdk、mootdx2、tdxhub-sdk、ashare-data-lite）价值在字段字典、限流/降级写法与端点清单，可作只读参考；引入为依赖不增加源、只增加供应链与许可证面。

## 上游映射图

```mermaid
flowchart LR
  subgraph UP[真正上游]
    EM[东方财富 push2/push2his/push2ex/datacenter]
    SINA[新浪 hq/vip]
    TENC[腾讯 qt/ifzq]
    THS[同花顺 hexin/问财]
    BAIDU[百度股市通 PAE]
    TDX[通达信 TCP 7709 / 本地 vipdoc]
    BAO[BaoStock 自有服务]
    TS[Tushare Pro 自有服务]
    HT[同花顺官方 Financial-API 扶摇]
    MISC[交易所/巨潮/雪球/集思录]
  end
  EM --> AK[AkShare]
  SINA --> AK
  TENC --> AK
  THS --> AK
  MISC --> AK
  EM --> EF[efinance]
  EM --> QS[qstock]
  THS --> QS
  SINA --> QS
  EM --> AD[adata]
  THS --> AD
  BAIDU --> AD
  SINA --> AD
  TENC --> AD
  SINA --> AS[Ashare 无许可证]
  TENC --> AS
  SINA --> EQ[easyquotation]
  TENC --> EQ
  MISC --> EQ
  TENC --> SA[stock-api]
  SINA --> SA
  EM --> SA
  TDX --> PY[pytdx 无许可证 已停更]
  PY --> TP[tdxpy]
  TP --> MO[mootdx]
  TP --> M2[mootdx2 / tdxhub-sdk]
  BAO --> BAOC[baostock 客户端]
  TS --> TSC[tushare SDK]
  EM -.口径来源 DC.-> TS
  THS -.口径来源 THS.-> TS
  HT --> HTC[官方 CLI/SDK/MCP]
  EM --> ASD[a-stock-data 新]
  TENC --> ASD
  THS --> ASD
  TDX --> ASD
  MISC --> ASD
  TENC --> SDK[stock-sdk 新]
  EM --> SDK
  SINA --> SDK
  TENC --> LITE[ashare-data-lite 新]
  SINA --> LITE
  EM --> LITE
```

读法：箭头越多不等于源越多。东财一断，AkShare/efinance/qstock/adata/stock-api/stock-sdk/a-stock-data 的东财部分**同断**；新浪+腾讯一断，Ashare/easyquotation/stock-api 的报价同断。

## 逐项目审计

| 项目 | 真实上游（自述） | 代码许可证 / 数据授权 | 维护状态（B 级索引） | 主力 | 涨速 | 异动 | FAYO 判定 |
|---|---|---|---|---|---|---|---|
| AkShare `akfamily/akshare` | 东财、新浪、腾讯、同花顺、交易所、雪球等公开站，函数名后缀 `_em/_sina/_ths` 自证 | MIT；README 限定学术研究，数据无授权 | 活跃：1.20.78（2026-12-12，第三方对比文）；高频发版修爬虫 | ✅东财四档+同花顺个股资金流，两口径 | ✅东财快照涨速/5分钟涨跌字段 | ✅`stock_changes_em` 盘口异动、`stock_board_change_em` 板块异动、涨停六池 | 字段字典参考；不作依赖、不计新源 |
| efinance `Micro-sheep/efinance` | 东方财富单一上游（pyproject 自述 base on eastmoney） | MIT；README 另写「仅供学习交流，不得商用」，与 MIT 冲突 | 0.5.8（2026-03-18）；仓库 2026-07-17 仍有推送 | ✅东财个股/板块四档（含当日分时资金流） | ❌无原生，自算 | ❌无 | 与 AkShare 东财部分完全重叠，弃 |
| qstock `tkfy920/qstock` | 东财、同花顺、新浪；自述爬虫参考 tushare/akshare/efinance | MIT；部分选股/回测功能仅知识星球会员（离线包） | 停滞：PyPI 1.3.8（2025-03），约 21 个月无新版 | △资金流模型/北向，东财口径 | △`realtime_change` 异动榜含火箭发射等，间接 | ✅`realtime_change` 22 类（火箭发射/快速反弹/大笔买入/封涨停板等），东财口径 | 停更+会员墙，弃；异动分类可参考 |
| adata `1nchaos/adata` | 同花顺、百度股市通、东财；实时报价新浪+腾讯、五档腾讯+百度、分笔股市通 | LICENSE 为 Apache-2.0，但 setup.py 分类器写 MIT，**自相矛盾** | 仓库 2026-10-31 有推送；PyPI 2.9.5（2025-12-26），发版慢 | ✅`get_capital_flow_min/get_capital_flow`，百度/东财口径（百度 PAE 资金流 2026-05 已被报告下线，见 a-stock-data 变更说明） | ❌ | ❌无盘口异动榜（有北向/情绪） | 多源融合写法可参考；代理设置功能与合规口径冲突，不引入 |
| Ashare `mpquant/Ashare` | 新浪+腾讯双核，自动切换 | **无许可证文件**，默认保留全部权利 | 最后推送 2025-12-24，无 release | ❌ | ❌自算 | ❌ | **禁止复制/分发代码**；仅知其端点即新浪/腾讯，已直连 |
| easyquotation `shidenggui/easyquotation` | 新浪、腾讯、集思录（分级/ETF，完整数据需 Cookie） | README 称 MIT；旧 setup.py 分类器写 BSD | 0.7.7，PyPI 最后发布 2025-03-25；仓库 2026-02-28 有推送，低活跃 | ❌ | ❌自算 | ❌ | 全市场快照与现有新浪/腾讯链重叠，弃 |
| stock-api `zhangxiangliang/stock-api` | 腾讯→新浪→东财自动兜底（TypeScript，零依赖） | MIT；README 明示第三方公开接口、商用/生产自查条款 | 活跃：v2.7.3（2026-06-24）后仍有提交（2026-11 索引） | ❌（仅报价/K线/搜索/诊断） | ❌自算 | ❌ | 前端兜底顺序可参考；无新源 |
| pytdx `rainx/pytdx` | 通达信行情服务器 TCP 协议 | **无许可证** | 1.72（2019-08-26），已归档级停更 | ❌（分笔可自算） | △报价包涨速字段 `reversed_bytes9` | ❌ | 禁止引入；协议知识已被 tdxpy 承接 |
| tdxpy `mootdx/tdxpy` | 同上，pytdx 衍生 | MIT；声明「只作学习交流，不得商用、机构勿用」与 MIT 冲突 | 0.2.7（2024-03-10），休眠；2026-09 报告与现服务器字节布局不兼容、K线/盘口/逐笔返回空 | ❌自算 | △同 pytdx 字段 | ❌ | 在线协议链已失效报告多方一致，不进生产 |
| mootdx `mootdx/mootdx` | 通达信在线服务器 + 本地 vipdoc 文件 | MIT；同上非商用声明 | 0.11.7（2024-05-04），仓库最后提交 2024-07-16 | ❌自算 | △同上 | ❌ | 仅「读本地通达信 .day/.lc 文件」一条仍成立，需用户本机客户端；在线部分弃 |
| BaoStock `baostock.com` | **自有数据服务**（匿名 login），上游出处未公开披露 | 客户端 BSD；**BSD 只覆盖客户端代码，不覆盖数据再分发**（站点条款未明示 API 数据再分发） | 复活活跃：0.9.3（2026-07-10），另有 0.9.4（2026-09-21，第三方对比文） | ❌ | ❌ | ❌（涨停靠盘后推导） | ✅盘后日线/5分钟/复权因子交叉校验，维持现有定位；当日日线 17:30 后入库 |
| Tushare `waditu/tushare` + Pro | **自有服务** api.tushare.pro；资金流明分 DC（东财）/THS（同花顺）口径，涨停另有开盘啦 KPL | SDK BSD-3；数据靠 token+积分/单独付费授权 | GitHub SDK 实质提交停在 2020-03；PyPI 1.4.29（2026-03-25）；服务持续运营 | ✅盘后：`moneyflow`(2000分)/`moneyflow_dc`/`moneyflow_ths`(5000分) | ❌（`rt_k` 实时快照 200元/月，无涨速字段） | △盘后 `limit_list_d` 涨跌停/炸板（5000分），无盘口异动 | 零费用下仅 120 分免费日线，与 BaoStock 重叠；主力/涨停均需付费积分，排除 |
| 同花顺 Financial-API `Hithink-Tech-Org/Financial-API`（新，官方） | **同花顺官方服务**，免费 Key/OAuth | 仓库 MIT（文档/CLI/SDK）；数据权限以账号授权为准，无公开商用条款/定价 | 2026-06-09 建仓，活跃（2026-12 仍更新） | ❌**主力资金快照/历史被锁**（code=2004 客户端专用，官方 README 亦称资金流为端内能力） | ❌ | ✅个股异动、涨跌停池、炸板池、连板天梯、龙虎榜 | ✅维持现有扶摇定位：涨停/异动官方第二口径；主力仍靠东财 |
| a-stock-data `simonlin1212/a-stock-data`（新） | 37 个来源聚合：腾讯/同花顺/通达信官网盘后包/百度/新浪/东财/交易所/巨潮等，单文件 Skill | Apache-2.0 | 极活跃：v3.11.2（2026-12-18） | ✅东财分钟/120日/板块四档（东财口径） | △炸板池含涨速（东财 push2ex） | ✅打板层四池+同花顺涨停揭秘+异动 | 端点清单/限流防封/备用源速查为本轮最佳只读参考；是 Skill 文件非库，不作依赖 |
| stock-sdk `chengzuopeng/stock-sdk`（新） | 腾讯、新浪、东财、巨潮（TypeScript 双包） | ISC | 活跃：v2.5.0（2026-11-28），2026-12-07 有提交 | ✅`fundFlow` 深层为东财数据中心；`quotes.fundFlow` 为腾讯当日快照（腾讯口径，待验字段） | ❌未见原生 | ✅`marketEvent`：涨停池/个股异动/板块异动（东财口径） | 前端 TS 场景与 FAYO 形态最接近，可作字段/命名空间参考；仍无新源 |
| mootdx2 / tdxhub-sdk（新） | 通达信协议（自称原生驱动+tdxpy 双轨）+ 本地文件；mootdx2 另加巨潮公告 | MIT（PyPI 元数据） | mootdx2 至 1.7.4、tdxhub-sdk 0.4.0（2026 下半年） | ❌明示需分笔自算或外接 Level-2 | ✅`rise_speed` 字段正名 | ❌ | ⚠️与「2026-09 起服务器返回空」报告冲突：自称原生驱动修复未经我方验证，且下载执行需另行批准；只登记待验，不采用 |
| ashare-data-lite（新） | 腾讯、新浪、东财（基金净值）、交易所（申赎清单） | MIT，明示数据遵循各来源条款 | 0.1.1（2026-10-29），新项目 | ❌ | ❌自算 | ❌ | 降级保持周期/复权一致的写法可参考；无新源 |
| free-stockdb `hello245m/free-stockdb`（新） | 本地引擎，**数据源靠自配 sync_url 同步节点，官方不提供数据本身** | MIT（引擎代码） | 活跃：2026-12-16 有提交 | ❌ | ❌ | ❌ | 同步节点数据出处/授权不透明，**拒绝**；本地落盘思路已有自有归档替代 |

## 去重计数规则（供 126 源台账使用）

1. 计数单位 = **上游家族 × 端点族 × 计算口径**，不是封装包个数。例：东财主力四档无论经几个包调用只计 1；东财 DC 与同花顺 THS 主力计 2（口径不同）；腾讯报价与新浪报价计 2（通道不同、数值应一致，作通道互证不作口径互证）。
2. 每个台账条目必填：上游家族、端点、口径（原生/厂商计算/自算+窗口）、授权类型（官方免费 Key/客户端免费/非官方公开接口/付费）、许可证冲突标记。
3. 故障域合并：同一上游家族的全部封装共享一个熔断器；东财 IP 风控触发时六个封装同时降级，不得逐个重试放大请求量。
4. 许可证三层分开记：封装代码许可证 ≠ 数据使用授权 ≠ 再分发授权。MIT/Apache/BSD/ISC 只解决第一层；Ashare、pytdx 连第一层都没有，代码不可复制进仓库。

## 对现有主备方案的修正建议（不改已定口径，仅登记）

- 主力：东财四档为唯一免费盘中口径（单口径风险明示）；同花顺官方锁主力、Tushare 双口径需 5000 分，均不能在零费用下做第二口径。盘后可用 Tushare 免费档以外途径复核——无，维持「厂商计算」标注。
- 涨速：东财字段窗口未标定前，继续自算 1/3/5 分钟并标注；通达信涨速字段随在线协议失效报告一并降为不可用，不再列为备选。
- 异动：东财盘口异动（直连或经 AkShare 字段表）+ 同花顺官方个股异动，构成双口径；qstock/stock-sdk/a-stock-data 的异动均为东财转述，不重复计数。
- 新参考物优先级：a-stock-data 端点/备用源清单 > stock-sdk 命名空间与腾讯资金流快照字段（待盘中验）> ashare-data-lite 降级一致性写法。其余不跟进。

## 未验与冲突登记

- mootdx2「原生驱动」是否真能连通现通达信服务器：与多方 2026-09 返回空报告冲突，未下载验证；如需验证须先经批准隔离运行。
- stock-sdk 腾讯 `quotes.fundFlow` 字段口径（是否即腾讯 ff 资金流、是否已失效）：文档未展开，待盘中只读核对现有腾讯链时顺带确认，不单独发请求。
- BaoStock 0.9.4、AkShare 1.20.78、efinance 推送日期等维护数据来自第三方索引/对比文（B 级），与官方页面可能有出入；不影响去重结论。
- adata 百度资金流、easyquotation 集思录 Cookie 路径的当前可用性未验，且不拟采用。

## 主要来源（公开页面，2026-12-19 查阅）

- AkShare 仓库与许可证：https://github.com/akfamily/akshare
- efinance 许可证与元数据：https://github.com/Micro-sheep/efinance/blob/main/LICENSE ；https://github.com/Micro-sheep/efinance/blob/main/pyproject.toml
- qstock 数据来源自述：https://pypi.org/project/qstock/
- adata 数据源表与实时源说明：https://pypi.org/project/adata/2.8.4/ ；维护/许可证索引：https://awesomerepos.com/1nchaos/adata
- Ashare 无许可证与最后推送：https://awesomerepos.com/mpquant/Ashare
- easyquotation 上游与 MIT 自述：https://pypi.org/project/easyquotation/
- stock-api 上游兜底顺序与免责：https://github.com/zhangxiangliang/stock-api/blob/main/README.md
- mootdx 仓库/非商用声明：https://github.com/mootdx/mootdx ；tdxpy 衍生关系与声明：https://pypi.org/project/tdxpy/
- 通达信协议失效报告（第三方）：https://easytick.cn/blog/faq
- BaoStock 版本与定位对比：https://article.juejin.cn/post/7719517009503879178
- Tushare 积分/付费权限表转述：https://github.com/dreamcats/tushare-cli/blob/HEAD/docs/permissions.md ；`moneyflow_dc` 官方文档：https://tushare.pro/document/2?doc_id=349
- 同花顺官方 Financial-API：https://github.com/Hithink-Tech-Org/Financial-API
- a-stock-data 覆盖与版本：https://agentfilter.com/agents/a-stock-data
- stock-sdk 仓库与许可证：https://stock-sdk.linkdiary.cn/en/
- mootdx2 能力自述：https://pypi.org/project/mootdx2/
- ashare-data-lite 来源与许可证：https://pypi.org/project/ashare-data-lite
- free-stockdb 同步节点模式：https://github.com/hello245m/free-stockdb

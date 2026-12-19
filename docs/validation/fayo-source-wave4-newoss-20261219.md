# 行情源挖掘第4轮 · 2025-2026新开源/新服务/高校学术路 20261219

范围：只查2025年后新出现的GitHub股票数据项目、新数据API创业公司/新服务、高校/学术数据平台。背景：前三轮已查约100家，开源17-18项目去重约8上游家族（东财/新浪/腾讯/同花顺/通达信TCP/雪球/乐咕/集思录等），缺口=盘中主力/涨速/异动/全市场批量/独立备用。
方法与红线：browser.search公开页面核实上游、许可证、授权额度；未下载/未安装/未执行任何外部代码，未注册、未取Key、未调用需Key接口，未运行无许可证二进制。零新增费用。证据：A=官方仓库/官网/文档自述，B=第三方转述/实测帖，C=推断标注。盘中延迟/新鲜度一律未验（2026-12-19周六）。

## 结论先行

1. **仍无新独立上游。** 2025-2026新项目数量爆发（MCP/Skill形态为主），但去重后全部落回已知家族或「托管服务上游未公开」。新形态≠新源：MCP、Skill、数据湖、AI终端都是包装层。
2. **本轮唯一字段/批量级增量候选是新创业服务EasyTick的免Key整篮子快照**：一次请求全A股约5582只、免注册、按IP滚动24h整篮子10次/按代码60次（A，官网事实页+博客）。10次/天撑不起盘中轮询，只够收盘后全市场快照交叉校验；上游与交易所授权未公开，无主力/涨速/异动（官方明示只有快照/K线/分时/五档/复权因子/WS）。已写隔离守卫适配器（见末），未调用其接口、未实测。
3. **QuantDash与EasyTick高度同构，禁止计为两家独立源**：同为2026年新托管API、同用`CN_Stock`篮子命名、全市场一次拉取、统一`.SH/.SZ`后缀、AI友好文档。QuantDash公开材料以SEO软文为主（免费Key额度未公示、120次/分钟为第三方宣传B级），SDK闭源（示例仓MIT、SDK本体不开源，A）。是否同运营方/同上游未证实（C），验证前合并为一个故障域登记。
4. **zzshare是新托管接口里字段最全的免费候选，但上游全黑**：40+接口含资金流向/涨停复盘/龙虎榜/情绪/板块热度，匿名可用、Token免费注册提频，实时日线需Token且20次/分钟（B转述README），客户端MIT（B）。服务端数据出处、主力口径、批量上限均未公开，不能当独立源，只能登记为本人注册后对账候选。
5. **新MCP服务三家（开合OpenBox/悟道Wudao/腾讯NeoData）额度与时段决定其定位**：开合免费1000积分/天、37工具免费、A股主力资金估算在会员档（A）；悟道免费50次/天且09:15-10:30暂停调用（A）——盘中开盘段直接不可用，排除盘中；NeoData是腾讯金融科技（FiT）官方数据MCP（A/B），四档资金流历史回溯2023-06、五档盘口（B实测帖），但单次≤10只、接入走Skill网关而非公开自助API，属腾讯家族不算新上游。
6. **高校/学术路2025-2026无新平台**：CSMAR（希施玛）、CNRDS、CCER（北大）、RESSET（锐思）、CnOpenData均为2025年前老平台，2025-2026只有各校新订购/试用通知；全部校园IP/edu邮箱/固定终端账号制，无盘中API、无个人免费额度。学术开放数据集（HuggingFace L2归档等）是历史静态包且再分发授权存疑，不补盘中缺口。
7. **新开源项目许可证总体干净（MIT/Apache为主），但代码许可证≠数据授权**，且出现新风险形态：easy-tdx（通达信协议净室重写，MIT）有EXE杀软误报风波与「仓库消失」评论（B，未验）；HF上的全市场L2历史归档（6.51TB、gated）来源为「供应商导出」，再分发合法性未明，禁止下载使用。

## 路1：2025后新GitHub开源项目

| 项目（新建时间） | 真实上游（自述） | 代码许可证/数据授权 | 额度/批量 | 主力/涨速/异动 | 判定 |
|---|---|---|---|---|---|
| akshare-one `zwldarren/akshare-one`（2025-03-29，A）+ akshare-one-mcp（2025-04-08） | AKShare再封装；MCP版源序东财→新浪→同花顺→雪球 | MIT；数据无授权 | 随上游限频 | 转述东财/同花顺 | 已知家族再封装，弃 |
| openbb-hka / openbb-akshare / openbb-tushare `finanalyzer`（2025-09-24，A） | AKShare+Tushare，雪球需Key | 未核（扩展层）；数据随源 | 随源 | ❌ | OpenBB看板层非数据源，弃 |
| Yquoter `YottaAlpha/Yquoter`（2025年中大/华工四名学生创立，A） | 内置spider（未具名公开网页）+Tushare/SEC EDGAR/Alpaca/yfinance插件 | Apache-2.0；自述不持有/不转售数据许可、spider仅个人非商用 | 随源 | ❌ | 框架+爬虫，学生项目非高校平台；无新源，弃 |
| easy-tdx `handsomejustin/easy_tdx`（2026-05 fork pytdx重写，B） | 通达信TCP协议净室实现+新浪/巨潮；五档/逐笔/资金流（L1重构自算） | MIT自述；数据无授权；附EXE曾被杀软报Trojan（作者称误报，B） | 直连通达信服务器 | △资金流为L1重构估算 | 通达信家族新客户端，非新源；二进制不运行；协议实现思路只读参考 |
| CNEquity `rootSunc/CNEquity`（2026-06-28，A） | 通达信协议/东财/新浪/巨潮/同花顺（含扶摇）/交易所官网，86数据集本地Parquet湖 | Apache-2.0；自述数据另受上游许可、仓库不附数据 | 本地日更，非盘中 | △fund_flow=东财转述 | 数据湖工程层非数据源；行级溯源/PIT设计可参考，不引入 |
| jiuzhang-algor `Ksyniko`（2026，B）/ Open-BS-King（2026-12，MIT，A）/ openfinlens `5777-wq`（2026，B） | 分别AKShare聚合（腾讯/同花顺/新浪/东财）；新浪主/腾讯备+东财财报；腾讯主/东财备 | MIT（前两者自述）；数据无授权 | 随源 | ❌/转述 | AI终端/看盘终端，非数据源，弃 |
| astock-mcp-server（2025，B）/ stock-mcp `boy-373`（2025-12，B）/ local-datasource（2026-06-24，A）/ doridata（2026，B） | BaoStock+新浪；腾讯→新浪；AKShare+yfinance等；新浪/腾讯/东财/Tushare/QMT | MIT（前两者）；数据无授权 | 随源（自述新浪约60次/分钟级） | ❌ | MCP/连接器包装层，已知家族，弃 |
| a-stock-data / chstockdata / TradingAgents-astock | 腾讯/东财/新浪/同花顺/通达信等37源直连 | Apache-2.0 | 随源 | 转述 | wave3已审，本轮不重复计数 |
| HF数据集：venvoo L2归档（2017-2026，6.51TB，gated）/ phields L2逐笔 / financial-analyst-data-lite（2026-05-24，Apache-2.0自述）/ LimpidAutumn a-hist | 「供应商导出」/未具名L2/通达信F10等/腾讯新浪经AKShare | 数据许可未明或与上游冲突；gated需申请 | 静态包，非实时 | 历史逐笔可自算（静态） | 再分发授权存疑+非盘中，禁止下载使用；仅登记存在 |

## 路2：2025后新数据API创业公司/新服务

| 服务（出现时间） | 能力（公开文档口径，未实测） | 免费额度（授权） | 上游/独立性 | 判定 |
|---|---|---|---|---|
| **EasyTick** easytick.cn（2026-12上线推广，SDK 0.1.1于2026-12-15，A/B） | 沪深京A股含退市/ETF/指数/可转债：快照、K线（日K自1990、分钟线自2025-11-20）、分时、五档、复权因子、WS推送（旗舰版）；整篮子一次全市场约0.2-0.3秒（B） | **免Key按IP滚动24h：整篮子10次、按代码快照60次、批量单次≤10只**；注册免费版无整篮子（快照+单只日线）；付费99/199/399元/月（周付25/50/100）；SDK自述MIT开源（B） | 上游/交易所授权未公开；无资金流（官方明示） | **本轮增量候选**：收盘后全市场快照交叉校验；盘中/主力/涨速/异动均不补；商用展示授权未明 |
| QuantDash quantdash.net（2026年中软文推广，B） | A股/ETF/港股/美股K线+全市场实时快照（universes=["CN_Stock"]） | 免费Key可体验（额度未公示）；120次/分钟为第三方宣传 | 上游未公开；SDK闭源、示例仓MIT；与EasyTick同构（C） | 与EasyTick合并故障域；软文证据等级低，注册验证前不登记为独立源 |
| zzshare `zzquant/zzshare`+quant.zizizaizai.com（2026活跃，B） | 40+接口：日线/分钟/实时快照rt_k、资金流向、涨停复盘、龙虎榜、情绪、板块热度、财务五表；兼容Tushare规范 | 匿名可用（低频）；Token免费注册提频；rt_k需Token、20次/分钟（B）；单股日线单次≤1000条/跨度≤1500天 | 服务端上游全未公开；客户端MIT（B） | 字段最全的新免费候选；本人注册后对账主力口径与同源性，未验前不接 |
| 开合OpenBox openboxskill.cn（GitHub仓2026-11-28，A） | 期货期权为主+A股板块/涨停梯队/宽度/筛选；76工具，值带时间/过期/来源 | 免费1000积分/天、37工具免费；会员98元/月10万积分/30天；主力资金估算/龙虎榜机构席位在会员档 | 上游未公开；只读MCP | 免费档可作涨停/宽度低频核对候选；主力在付费档，零费用不补缺口 |
| 悟道Wudao stock.quicktiny.cn（杭州瞬微，2026，A） | 63工具：行情/涨停生态/题材资金/竞价/龙虎榜/研报 | 免费50次/天、30次/分钟，**09:15-10:30暂停**；付费1000-5000元/年 | 上游未公开；与连板天梯共账号 | 开盘段停服，盘中排除；盘后复盘50次/天仅小样本核对 |
| 腾讯NeoData（腾讯金融科技FiT，2026 Skill化，A/B） | 81工具：行情/五档盘口/四档资金流（历史回2023-06，B）/龙虎榜/两融/北向持股 | 单次≤10只（B）；额度未公开；经Skill网关接入，无公开自助API文档 | 腾讯家族（与腾讯行情同故障域） | 不算新上游；若已有WorkBuddy通道可作资金流历史核对，不单独接入 |
| AllTick/iTick/TickDB/ashareapi/必盈/DataBull等 | — | — | — | wave3已审，本轮不重复 |

## 路3：高校/学术数据平台

| 平台 | 性质与出现时间 | 访问/额度 | 盘中价值 | 判定 |
|---|---|---|---|---|
| CSMAR希施玛 / CNRDS中国研究数据服务平台 / CCER（北大中国经济研究中心）/ RESSET锐思（含高频L2历史库）/ CnOpenData | 均为2025年前老平台；2025-2026仅见各校订购/试用通知（如武汉大学2026-11试用CnOpenData、清华2026-04 RESSET讲座、中科大2025-10试用RESSET） | 校园IP/edu邮箱/图书馆固定终端；个人无免费额度、无自助API | 历史/日频/月频为主；RESSET高频为历史L2包 | 无新平台、无盘中源；用户无高校身份则不可达，排除 |
| AFAC金融智能数据集（2026-08发布，B） | 竞赛测评样本+文献+冠军方案，非行情数据 | 公开下载（口径未核） | ❌ | 与行情缺口无关 |
| 学术论文配套数据集（FinMultiTime等，经HF分发） | 沪深300日线等静态面板，源头Yahoo/BaoStock | MIT自述（数据权利随源头） | ❌静态 | 已知家族静态包，弃 |

## 增量判定（相对wave3定版）

- **主力/涨速/异动：无增量。** 新服务中带主力字段的（zzshare资金流向、开合会员估算、NeoData四档）要么上游/口径未公开、要么付费档、要么腾讯家族≤10只；涨速仍无新原生字段；异动仍东财+扶摇双口径。
- **批量/独立备用：弱增量一个。** EasyTick免Key整篮子10次/24h可作收盘后全市场快照第三路对账（查腾讯/新浪是否同错），但上游未公开，不能证明独立，盘中不可用，定版主备不变。
- **台账防重复**：QuantDash与EasyTick合并登记；NeoData并入腾讯家族；全部新MCP/Skill/数据湖/终端项目不新增上游计数；HF L2归档登记为「授权存疑禁止下载」。

## 已开发隔离适配（未推送、未调用外部接口）

- `V6_BO/public/nova/muse-source-easytick-guard.mjs`：EasyTick免Key额度守卫（整篮子10次/按代码60次/滚动24h/批量≤10只口径常量）+快照行归一（无时刻/过期/未来时刻/价格缺失一律undetermined不填零；主力/涨速/异动字段出现即invalid拒绝；强制标注upstream=undisclosed-not-independent、kind=postclose-crosscheck-only）。不抓取、不含Key、不进盘中主链。
- 测试 `V6_BO/test/muse-source-easytick-guard.test.mjs` 6/6通过（本地自有代码）。

## 未验清单（不得冒充已验）

1. EasyTick：免Key额度真实触发、整篮子字段全表/数据时刻/盘中延迟、与腾讯/新浪同源性、上游与交易所授权、商用展示条款、SDK许可证原文。验证需在交易日用免Key额度对账（消耗10次/天额度，须批准后执行）。
2. QuantDash与EasyTick运营方/上游关系；QuantDash免费额度确数。
3. zzshare：服务端上游、资金流向口径（四档阈值/恒等式）、rt_k批量上限、匿名限频确数、许可证原文。需本人注册Token后对账。
4. 开合/悟道：A股工具字段与数据时刻、免费档实际可用工具清单、上游。
5. easy-tdx仓库现状与EXE误报结论（B级评论未核）；HF L2归档数据权利链。
6. 全部新服务盘中新鲜度：本轮周六离线，均未验。

## 主要公开来源（2026-12-19查阅）

- EasyTick官方事实页/FAQ/免Key额度：https://easytick.cn/blog/llms-full.txt ；https://easytick.cn/blog/faq ；上线帖：https://www.v2ex.com/t/1264776 ；第三方实测：https://article.juejin.cn/post/7719517009503879178
- QuantDash示例仓（SDK闭源声明）：https://github.com/quantdash-net/QuantDash ；软文口径：https://juejin.cn/post/7676901441975074842
- zzshare：https://github.com/zzquant/zzshare ；https://pypi.org/project/zzshare/0.4.19/ ；限频转述：https://reporank.net/en/repo/zzquant-zzshare.html
- 开合OpenBox：https://openboxskill.cn/mcp/ ；https://github.com/openboxskill/openbox-mcp
- 悟道Wudao：https://github.com/jcdreamjc/wudao-mcp ；https://data.quicktiny.cn/agent-discovery.html
- 腾讯NeoData：https://www.skillsdirectory.com/skills/infometa-tencent-fintech-neodata ；横评实测：https://juejin.cn/post/7713060527443296275
- akshare-one：https://github.com/zwldarren/akshare-one ；akshare-one-mcp：https://github.com/zwldarren/akshare-one-mcp ；openbb-hka：https://github.com/finanalyzer/openbb-hka
- Yquoter：https://github.com/YottaAlpha/Yquoter ；CNEquity：https://pypi.org/project/cnequity/0.21.0/ ；easy-tdx：https://www.v2ex.com/amp/t/1216216
- jiuzhang-algor：https://github.com/Ksyniko/jiuzhang-algor ；Open-BS-King：https://github.com/lianggang941023-dev/Open-BS-King ；openfinlens：https://github.com/5777-wq/openfinlens
- HF数据集：https://huggingface.co/datasets/venvoo/china-a-share-l2-level2-limit-order-book-tick-data ；https://huggingface.co/datasets/phields/a-share-l2-trades ；https://huggingface.co/datasets/yifishbossman/financial-analyst-data-lite
- 高校平台：https://ems.whu.edu.cn/info/1588/313091.htm ；https://lib.tsinghua.edu.cn/info/1068/7954.htm ；https://swift.szu.edu.cn/xsyj/sjzy.htm

# A股行情源 Wave15（任何合法渠道，只A股六项）

范围：报价五档、盘中主力/大单、涨速放量、个股/板块异动、全市场批量榜单、分时多周期K。
8路并行新查，不重复前14轮约200家；分字段分场景多源互补；同上游只算通道备份；
pending/excluded 永不 primary；零新增费用、未注册未开户未付费未绕限制、未下载运行外部代码。
主备定版不变：腾讯批量+新浪校验、东财主力异动（厂商计算标注）、涨速自算。

## 本轮新发现（pending，不冒充接通）
- **PandaStock/pandaData**：公共测试账号免注册22接口，全A+行业/概念实时快照、分钟历史1–60、个股DDX；五档字段/DDX时点/限频数值/上游均未披露，优先盘中实测。https://lobehub.com/mcp/d-asce-pandastocksdk
- **Pipeworx china-stocks**：免Key托管MCP，成交额/涨跌幅榜、概念榜、分钟K；逐工具标注东财/腾讯/新浪/交易所上游，只算通道备份。https://gateway.pipeworx.io/china-stocks/mcp
- **tdxdata（MIT）/pytdxdata**：通达信2026-09新协议实现，五档+多周期K；同上游，3秒/请求、批量快照受限，pytdxdata许可证与15分钟延时口径待核。eltdx/AxData端点目录最全但许可证禁生产，只借鉴目录。
- **FinchX韭研公社异动**：本轮唯一相对新异动上游，登录条件未明，pending。https://github.com/sanshi2026/FinchX
- **KK资本MCP**：免密钥盘后涨停复盘/晋级率/题材生命周期，无封单额无盘中，上游未披露。https://keiicapital.cn/mcp-server
- **长桥OpenAPI**：重点股资金分布+CN异动，≤500订阅、境内IP实时；大陆开户资格阻断，pending。**中泰XTP**：全市场L2逐笔自算，券商审批pending。
- **BaoStock**：5/15/30/60分钟盘后补数（约20:00入库，量股额元），无1分钟无逐笔。**JQData**分钟/Tick快照试用口径待官方确认。
- DataBull/AShareHub/TickFlow：日线财务低频补充，须注册或无盘中，pending。

## 硬结论
- 龙虎榜席位是收盘后披露，盘中只能异动预估并标注估算；承接无厂商原生字段，封单流通比/封单成交额比自算。
- 悟道免费档09:15–10:30暂停，竞价与早盘涨速不可用（wave14已登记，本轮守卫代码强制）。
- 无新免费独立源补齐盘中主力/原生涨速；同花顺官方快照差分自算涨速仍是批量主口径（Key待本人领取）。

## 适配
`V6_BO/public/nova/muse-source-wave15.mjs` + 测试5/5：22源注册表、快照差分涨速守卫（5分钟窗/同股/源时点）、
封单承接自算守卫、龙虎榜盘中席位拒绝守卫、免费暂停窗守卫。待统一代理攒批推送 #1149，未合并未部署。

## 盘中待验（下一交易时段）
PandaStock五档/DDX时点/快照行数/限频、Pipeworx免费额度、tdxdata新协议存活与时延、FinchX异动免登录与否、
KK定版时点对拍；注册类（iTick/JQData/DataBull/AShareHub/同花顺Key）与开户类（长桥/XTP）须所有者决定。

# A股行情源 Wave16（任何合法渠道，只A股六项）

范围：报价五档、盘中主力/大单、涨速放量、个股/板块异动、全市场批量榜单、分时多周期K。
8路并行新查（券商开放平台、MCP市场、GitHub新项目、财经媒体、量化平台、新兴数据商、交易所官方、垂直异动站），
不重复前15轮约200家；分字段分场景多源互补；同上游只算通道备份；pending/excluded 永不 primary；
零新增费用、未注册未开户未付费未绕限制、未下载运行外部代码。
主备定版不变：腾讯批量+新浪校验、东财主力异动（厂商计算标注）、涨速自算。

## 本轮新发现（pending，不冒充接通）
- **MCP市场封装层**：TickHub-CN（149工具）、ashare-mcp/charmyue（30工具）、stock-data-mcp（47工具）、
  boy-373托管报价（唯一免安装免Key端点，维护不活跃）、jiangyj545/Kinneyzhang/niuheilong/xiaobinzhe。
  底层仍腾讯/新浪/东财/AkShare/BaoStock/通达信，代码许可证≠数据授权，只算通道备份。
- **GitHub新项目**：stock-analysis-mcp（东财聚合+五档竞价，MIT）、easy_tdx MAC协议（原仓库404待核）、
  gotdx MAC对照、cli-anything-tdx-tq（绑Windows客户端）；free-stockdb/guidebee数据再分发授权不明排除。
- **数据商注册档**：DataBull免费500次/天含tick端点、QuantSonar免费100次/天日线估值、
  Wind AIFin积分制、通联Datayes/优矿研究档；量脉六项宣称最全但主体授权未披露，排除待证明。
- **量化新档**：BigQuant Free 92表日频（本地拉数需数据SDK权限）、米筐RQData CLI字段含五档tick但商业授权试用1G/日。
- **券商官方**：银河格物MDGA L1全市场快照五档、中信CATS、PTrade L2逐笔，全部需开户/审批，登记待授权。
- **垂直聚合**：连板网开放下载、恢恢量化免登录聚合快照（个股明细付费）、梧桐复盘题材；均无个股主力净额。
- **财经媒体线关闭**：华尔街见闻/一财/证券时报/上证报/21财经/界面/雪球均无官方行情API，展示≠授权。

## 重要变化（官方）
- 深市ETF实时申购/赎回数量与笔数四字段据数据商通知2026-11-30起停发，须标缺失不得用旧值；沪市未确认。
- 主动ETF每日开市前PCF为前一交易日组合，盘中IOPV持续发布；PCF不得冒充盘中持仓。
- 两融/转融通/质押/龙虎榜仍日度或盘后披露，无盘中官方产品。

## 适配
`V6_BO/public/nova/muse-source-wave16.mjs` + 测试5/5：29源注册表、ETF实时申赎停发守卫、
主动ETF PCF时点守卫、代码许可证≠数据授权守卫、日频不冒充盘中守卫。
待统一代理攒批推送 #1149，未合并未部署。

## 盘中待验（下一交易时段）
boy-373端点存活与延迟、TickHub/ashare-mcp口径、easy_tdx仓库去向与MAC存活；
注册类（DataBull/QuantSonar/Wind/BigQuant/米筐）与开户类（银河/CATS/PTrade）须所有者决定。
盘中主力/原生涨速仍无免费新解。

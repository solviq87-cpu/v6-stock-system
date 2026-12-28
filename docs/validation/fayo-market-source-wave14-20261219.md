# A股行情源 Wave14（不限腾讯/同花顺/通达信/富途，任何合法渠道）

范围严格 A股六项：报价五档、盘中主力/大单、涨速放量、个股/板块异动、全市场批量榜单、分时多周期K。
分字段分场景多源互补；单项可用纳入；同上游封装只算通道备份不算独立源；pending/excluded 永不 primary；零新增费用、未注册未付费未绕限制、未下载运行外部代码。

## 新渠道（本轮核实，厂商宣称待盘中实收）
- 马上雷达 a-share-mcp：匿名15次/日·单次5只，免费Key 300次/日·单次20只，会员2000次/日。批量实时行情含主力净流入、盘中异动筛选、盘中资金回放（行业/概念五档资金）。定位重点股主力/异动校验，额度决定不能全市场高频。板块资金流自述东财+同花顺混合，不算独立。
- zzshare：匿名低频、Token免费。rt_k实时快照、stk_mins分钟K、plates_list/rank板块、uplimit_hot涨停热门板块。定位批量快照/分钟K/板块排名校验。
- 悟道 stock.quicktiny.cn：需注册Key。anomalies异动（date/code）、capital-flow（market/stock/sector）、sector-analysis板块轮动。日期型异动只作证据不冒充盘中事件。
- ashareapi：abnormal异动偏离/盯盘名单、auction集合竞价；免费广度已实测（wave9），异动/竞价条款待核。
- 智兔 zhituapi：板块/个股资金流、集合竞价表现、涨跌停表现；Key与条款待核。
- EasyTick：免Key体验五档/K线/分时/全A篮子，额度低、条款待核；重点股五档/K校验。
- TickDB：统一契约快照/目录，Key待核，重点股/批量校验。
- 今日投资 investoday：stock-quote/realtime-merge个股+行业概念，Key待核，重点股校验。

## 通道备份（不算独立源）
emshare（东财上游）、OpenFinLens（腾讯主东财备）、marketingdashboard（腾讯/东财代理）、a-stock-data端点目录（37源混合）。只借鉴端点与降级字段（stale/asof/source），不重复计数。

## 排除
开盘啦/选股宝无官方公开API，逆向抓包不接；thsdk无许可证+二进制+内嵌账号不运行。

## 适配
`V6_BO/public/nova/muse-source-wave14.mjs` + 测试5/5：23源注册表、额度守卫（anon/free/member）、厂商主力口径/单位/源时点守卫、异动日期≠盘中守卫、五档交叉盘口守卫。待统一代理攒批推送 #1149，未合并未部署。

## 盘中待验（下一交易时段）
马上雷达主力口径/延迟/额度实扣、zzshare匿名限频与rt_k时点、悟道/智兔Key免费额度、ashareapi异动竞价条款、EasyTick五档时点、TickDB/今日投资Key。主力仍厂商计算标注，涨速继续自算。

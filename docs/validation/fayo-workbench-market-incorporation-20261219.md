# 独立盯盘工作台行情成果纳入 #1149（2026-12-19）

原始源码无法导出（空间构建器托管），仓内为实测等价实现，明确标注
`equivalentImplementation:true`，不冒充原始源码。工作台继续独立运行，
界面不并入绯曜。

## 文件
- `V6_BO/public/nova/muse-workbench-market.mjs`：腾讯 smartbox 搜索
  （代码/名称/拼音）、单请求新浪报价+五档+三指数供数、统一供数入口
  `fetchWorkbenchSupply`（报价+多周期K线）、5秒刷新代际/同戳去重、
  异动识别（涨跌幅/3分钟/放量/20日突破，未确认去重，异动≠信号）、MA。
- 复用已有不重复：新浪五档解析 `muse-source-sina-extra.parseQuoteText`；
  多周期K线 5/15/30/60/日/周/月 `muse-multitimeframe-kline`。
- `V6_BO/test/muse-workbench-market.test.mjs`：真实样本（2026-12-18
  收盘 sh600519 五档 117股=1.17手、三指数）+搜索/去重/异动，6/6。
- `docs/validation/fayo-workbench-market-handoff-20261219.md`：交接原文
  同步入仓（请求方式/字段映射/单位/刷新/公式/异常/真实回包）。

## 已复用/已接入
新浪报价五档指数、腾讯搜索、多周期K线、刷新去重、异动识别均可经
`fetchWorkbenchSupply/searchStocks/detectWorkbenchAnomalies` 供核心链与
卡片消费；缺失/停牌标 missing 不填零，时点与抓取时刻分离。

## 尚未接入/未验
- hub/正式入口中央注册与真实回包逐卡：待统一集成线攒批（避免并行冲突）。
- 盘中 5 秒刷新延迟稳定性、北交所搜索（smartbox 不收录已证伪，须另备
  码表）、新浪K线复权口径、后台离线强提醒（两边均未实现）。
- 推送：本地待统一代理攒批推送 #1149，未合并未部署，SHA 以远端读回为准。

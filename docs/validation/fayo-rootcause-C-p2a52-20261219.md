# P2-A B4 45 + C3 7 producer 供数根因整改（2026-12-19）

#1149 独占新建三件，未改共享分发/正式入口、未推送、未合并、未部署、不签收：
`V6_BO/public/nova/muse-p2a-producer-feed.mjs`、
`V6_BO/test/muse-p2a-producer-feed.test.mjs`、本文件。

## 根因与整改

根因（`fayo-rootcause-zero-complete-20261219.md`）：B4 45 项字段
深消费（`muse-p2a-complex52`）与 C3 7 项内键契约
（`muse-backend-producers` p2aProducers/readP2aField）判定层齐全，
但无 producer 把真实归档/行情字段喂进判定，空载荷全 missing，
转完整连续为 0。

整改：补统一供数入口，不新造判定、不重复开发生产者：

- `produceP2A52Payloads(sources, ctx)`：`sources{quote 行情,
  archive 归档, backend 后端标志}` 经已有生产者组装
  `payloadByRoute`——normalizeRow 白名单归一（只保留原始行真有
  的键，裸行不被补键洗成业务行）、priceCondition、focusList、
  lockStatus/lockPhone/lockDevices 安全投影、configProjection、
  holdingsMarket（Σqty×price，缺价整项 null）、
  klineVolumeAmount（量额+单位，单位不猜）、windowReturns
  （窗口收益复算）、ratePct（mood.upRatio 由涨跌家数派生）、
  p2aProducers 七内键。行情 observation
  （code/price/priceType/at/source/tradeDay，core-chain/source
  报价字段）按 code 喂候选行 `currentCardObservation.quote`
  并给持仓行补价；count/shown/sentToday 由行数与当日时点派生，
  totalSignals/totalScanned/totalStocks 等分母不臆造、须归档供。
- `feedP2A52FromProducers(sources, ctx)`：供数包双读判定——
  complex52 深消费 + fdget158 `extractField` 形状判定，逐组
  输出 supplied/consumed/okNull/convertible 与逐条 blockers。
  可转完整候选 = supplied（无缺供数输入）且深消费
  consumed/ok-null 且 fdget158 形状不 invalid/missing
  （FD161 condition 契约可省略，形状 missing 属合法省略除外）。
- 缺输入记 `missingInputs` 且该条不计 supplied，绝不填零/填
  null/借旧日期洗 consumed；roster 不自派生（防同包自证绑定），
  只认 ctx/sources 外部名册；provenance 只透传调用方声明，
  countsAsReal/responseVerified/success 恒 false。

## 逐组可转完整（离线合成归档/行情字段全供数实跑，非真实回包）

| 组 | 条数 | supplied | 深消费 | 可转完整候选 |
| --- | ---: | ---: | --- | --- |
| B4-wire08单位定键（FD138/160/024/025/105/157/182/200/229） | 9 | 9 | 9 consumed | 9/9，组可转 |
| B4-候选整行（FD140/116/173/178/196/225/243） | 7 | 7 | 7 consumed | 7/7，组可转 |
| B4-信号关注模板政策（FD141/161/126/092/096） | 5 | 5 | 5 consumed | 5/5，组可转 |
| B4-持仓推送复盘窗（FD101/013/158） | 3 | 3 | 3 consumed | 3/3，组可转 |
| B4-对象契约（FD006/149/150/262/263） | 5 | 5 | 5 consumed | 5/5，组可转 |
| B4-权限配置标量（FD048–053/077–084/259/260） | 16 | 16 | 16 consumed | 16/16，组可转 |
| C3-内键真值7（FD004/005/017/091/118/119/261） | 7 | 7 | 6 consumed + FD004 ok-null（failures=0 退避 null 合契约） | 7/7，组可转 |
| 合计 | 52 | 52 | 51 consumed + 1 ok-null | B4 45/45、C3 7/7 |

反例锁定（测试）：空供数 52 条全 missingInputs、逐组不可转；
缺 quote.observations 时 FD182/200/229 缺供数阻断 wire08 组；
旧行情 tradeDay/at 记 stale、候选串名 invalid、timing 未来
时点阻断；缺 pushLog.detail/config.investmentAssistant 时
FD017/FD261 缺供数（列表不冒充回执），C3 其余 5 条可转；
明文口令不进供数包。实跑发现：候选行 `source:'archive'`
触发模拟包守卫整路由 blocked——真实归档行须带真实来源标签，
producer 不改名洗白，此口径待中央确认。

## 测试

`node --test test/muse-p2a-producer-feed.test.mjs` 7/7 通过；
关联回归 complex52 + fdget158 + backend-producers +
p2a52-card-candidate/feed + p2a-card-candidate 合计 48/48
通过（fail/cancelled 0）。未跑全量，待中央攒批统一全量+CI。

## 分开统计与剩余（不虚报转完整）

- 实际功能：52 条统一供数入口成立，合成全供数下逐组可转
  完整候选 52/52；1229 分布与正式签收 453/1229 不变，
  新增签收 0、干净轮次 0。
- 仍缺真实证据，转完整须中央裁决：①调用方把真实归档
  （池/matches/持仓/推送/复盘/模板）与真实行情（指数/
  observation/K线量额单位/涨跌家数）及后端标志
  （diag/lock/config/devices）按 sources 形状接进来——本入口
  不取数、不联网；②外部 roster 名册与可信 tradeDay；
  ③C3 七内键生产真值确认（冲突整组移 E3 口径不变）；
  ④正式入口集成、登录真实回包逐卡、盘中时效、真机、
  全量回归与正式签收归中央攒批/主工程。

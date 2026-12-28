# 11 下一波：326 真实历史批量验证推进 consumed（批次 c，2026-12-19）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未推送、未合并、未部署、不签收、不申请交付，零新增费用，
> 未调用付费 API。新建 `V6_BO/public/nova/muse-real-batch-c.mjs`
> + `V6_BO/test/muse-real-batch-c.test.mjs`，不改他人文件。

## 方法（真实 2026-12-18 收盘，正式入口注入）

- 基线（批次 b，21:27）：consumed 15 / undetermined 1（FD173）/
  missing 79 / rejected 84 / incomplete-denominator 30 /
  classified 69 / classified-isolated-contract 48；40 卡指标
  有值 64（唯一绑定 40）/ 缺失 232 / 未判定 1，真达卡 8。
- 本批真实取数 fetchedAt 2026-12-19T14:41:45.810Z：批次 b 同
  供数（新浪 17 报价+腾讯交叉+东财涨停 50/炸板 17/跌停 12+
  日K 等）**新增腾讯 aStock 榜单全分页真实扫描**：24 页
  （count=200）共 **4605/4605 只去重对账完整**，范围为沪深
  主板+创业板（前缀 000/001/002/003/300/301/302/600/601/
  603/605，**不含科创板/北交所**，如实标注 scope）。
  广度复算：涨 1477 / 跌 2919 / 平 209，
  `upRatio=32.0738`（百分点）。焦点股 600000 扫描价 10.41
  与新浪报价一致（不一致整批停供数，代码内硬门）。
- 池行交叉核验（东财池 vs 腾讯扫描，异源）：涨停 50/50、
  炸板 16/17（688210 科创板在扫描范围外）、跌停 12/12，
  入范围行名称/价格全一致——consumed 池行证据由自报升级为
  双源互证。
- 富集（`enrichRouteTableC` 纯函数，扫描完整才供）：
  ① `state.dashboard.mood.upRatio` + `dashboard.breadth`
  （家数/样本/范围/来源）；② matches coverage：
  `totalScanned=4605/totalStocks=4605/hasMore=false/
  nextCursor=null/liveCertified=false`，但
  **`completeForScope=false`**——扫描范围窄于全市场且信号池
  含科创板行，不把适配器局部扫描冒充后端全市场扫描完成，
  FD173 因此仍 undetermined（理由由「分母缺失」变为
  「coverage 未齐」，证据推进、判定不虚升）；
  ③ kline `dataQuality.amountMethod=reported`（仅末行额）、
  `quoteAt`=焦点股报价时点、`learningEligible=false`
  （59/60 行额 null+未复权，不入学习样本）；
  ④ analyze `flowWhy` 由新浪 MoneyFlow 日级净额真实值组文
  （主力净流入 2552.00 万元，厂商分档非盘中实时明示）。
- 正式入口单链 `createLiveEntryMount → injectRealPayloads`
  （11 路由）`→ dispatchLive` 逐项 326；同供数喂 40 卡
  `verifyRealCardsB`（卡层剔除样本池三路由，同批次 b 口径）。
  adapter-mapped 标注来源，不冒充后端回包。

## 结果（如实，转完整 0）

- 326：`ok:true` **0/326**；**consumed 15（不变）**：
  FD138、FD140、FD141、FD160、FD161、FD116、FD178、FD182、
  FD196、FD200、FD225、FD229、FD243、FD024、FD025；
  undetermined 1（FD173，理由升级见上）；missing **79（不变）**；
  rejected **95**（基线 84，+11）；incomplete-denominator 30；
  classified **58**（基线 69，−11）；
  classified-isolated-contract 48。合计 326。
- rejected +11 归因已实测排除本批：p3a-write-isolated 组
  base（未富集）与 enriched 同为 classified 58 / rejected 11
  （FN055、FN086、FN087、FN093、FN108、FN101、FN105、FN078、
  FN082、FN083、FN077），空供数该组 69 全 rejected——是批次 b
  后并行线判定变严（classified→rejected），非本批富集引入，
  也不冒充本批成果。
- 反例：空供数重跑 consumed 15 + FD173 共 16 条全部回落
  missing，无假 consumed。
- 40 卡：指标 **有值 75（64→75，+11）**、唯一绑定
  **48（40→48，+8）**、缺失 **218（232→218）**、未判定
  **4（1→4）**；真达卡仍 8（C01/C02/C03/C05/C06/C07/C17/
  C38），全指标有值仍仅 C05。新增有值逐项：
  mood.upRatio×4 卡（C01/C02/C17/C38）、matches
  totalScanned/totalStocks/hasMore/liveCertified（C03）、
  analyze flowWhy、kline learningEligible/amountMethod（C06）。
  未判定 +3 为如实供数结果：nextCursor=null、
  completeForScope=false、历史 quoteAt 判 stale——供了真值
  但不满足新鲜/完整口径，不改判有值。
- **转完整 0/326，剩余 326**，正式签收 453/1229 新增 0。
  consumed 不变的原因如实：B4 45 中行情可供上限仍 15+1
  （wave05 已分区），其余 29 为后端真值；本批推进的是
  consumed 证据强度（池行双源互证、广度真集）与卡层有值，
  不以局部扫描范围冒充全市场 complete 换 FD173。

## 缺什么补什么（下一批可推进项）

1. FD173 转 consumed 须全市场（含科创/北交）扫描分母真源
   或后端 coverage 回包；腾讯 aStock 范围不足已实证，
   盘中可用腾讯名册链（5582 只）复扫再议，仍须标注范围。
2. 两融 external.items.margin（C01/C02/C17/C38 共 7 字段×4）
   须交易所/后端两融真值，行情报价不能替代，未供。
3. kline hasMore/nextEnd 语义（下一页结束日含/不含边界）
   无契约样本，未供不猜；amount 59 行 null 须东财/归档额。
4. MD17/MD18（batch82-market missing 2）入参
   （sources/tradingDays/barDays）无 /api/ 路由载体，
   正式入口注入面结构缺口，待中央给路由或 ctx 通道；
   日线连续性可用指数日K日期作独立交易日历真源。
5. 326 派发耗时本批 167s（并行负载下），批量/缓存问题仍在
   （fix-D 已登记），真机逐项全量不可用。

## 实测

- 专项 `muse-real-batch-c` 4/4（页解析/拒绝信封、扫描去重
  广度、池交叉、富集口径/不完整不供/不改入参）；与
  real-batch-b 合跑 8/8，fail/cancelled 0。未跑全量
  （并行 20 路同目录改动，全量由中央攒批门禁跑）。
- 三计数分开：接线层台账不变（已接 150 + 隔离 176）；
  本批 consumed 15 / 卡有值 75 为真实历史证据层；
  转完整 0/326、正式签收 453/1229 新增 0。真实后端回包
  逐卡、正式入口登录、真机双端、自然盘中、飞书实发、
  真实写闭环、全量回归与 CI 终态均未验。

# 18件组装/生产者逐件注入正式入口（2026-12-20）

口径：只 #1149 本地源，未推送/未合并/未部署，零新增费用。
剩余 309 不变，本批转完整 0、签收新增 0（共性注入，
待中央按受影响编号批量验收，不自报销账）。

## 注入（逐件，真接通非 import 贴标）

新增 `muse-assembly18-entry.mjs`，经 `muse-live-entry.mjs`
挂载面 `mount.assembly18` 暴露 18 个命名空间，宿主页面可直接调用：

| # | 件 | 命名空间 | 绑定/范围 |
|---|---|---|---|
|1|03-scan-closure|scanClosure|扫描51编号|
|2|market-evidence|marketEvidence|16项证据|
|3|review-prices|reviewPrices|复盘价格防未来函数|
|4|wiring-batch11|wiringBatch11|C29换手/EV03|
|5|a18-report-recalc|a18Report|REPORT01/02/07/12|
|6|c05-search-public|c05Search|C05公开搜索5582名册|
|7|cards-c1-public-evidence|cardsC1|C03/C04/C22/C31/C37/C39/UI05/MD17/MD18|
|8|dispatch-cache-d|dispatchCache|326批量派发缓存|
|9|distill15-paper-closure|paperClosure15|模拟双账七编号|
|10|indicator-governance|indicatorGovernance|指标组治理20组|
|11|industry-wikidata-selfbuilt|industrySelfBuilt|Wikidata+自建分类|
|12|minute-fund-flow|minuteFundFlow|仅纯解析 enabled=false|
|13|p1a-m09x|p1aM09x|模块09提取22|
|14|p1b-recon-health-denominator|reconDenominator|对账分母30|
|15|p1b-research38a-pipeline|research38a|研究38前半19|
|16|p1b-research38b-radar|research38b|研究38后半19+雷达|
|17|p2a-producer-feed|p2aProducer|P2-A52供数入口|
|18|p2b-route|p2bRoute|路由权限契约（不改共享派发）|

- 全部纯函数：无请求/无存储/无真实写（逐件 grep 核实）。
- 拒绝信封入参经判定真源 payloadRejection 整批未判定；
  空输入各件如实 missing/未判定/public-partial，不造绿；
  countsAsReal 恒 false、signoffDelta 0。
- minuteFundFlow 授权未确认+盘中未实测：只暴露解析器，
  supplyEnabled=false，不供数不进信号。

## 复扫与验证

- import 图 BFS（根 muse-live.html）：274 文件可达 227
  （注入前 208），18 件+桥接件全在可达集；剩余不可达 47
  为未授权源隔离件/候选裁决件/MD18离线件等，不注入冒充。
- 专项 `muse-assembly18-entry.test.mjs` 逐件空输入探针+
  拒绝信封反例；合跑 under-entry/architecture-convergence
  15/15 pass。

## 差最后一步 / 未验

- 各件真实供数/真实回包逐编号验收与中央批量销账；
  盘中、真机、登录回包、飞书实发仍外部另计。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。

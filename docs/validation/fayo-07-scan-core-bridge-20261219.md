# 07下一波 ScanExecutor 真实 fetchBatch 接核心链/正式入口（2026-12-19）

## 断点（03遗留）
`ScanExecutor` 已有分片增量发布/补缺切备/轮次留痕，但正式入口/核心链
无人注入真实 `fetchBatch`，全市场轮次无执行载体。

## 文件边界（与06供数接线协调）
- 不改 `muse-source-supply.mjs`（06 的 fetchersByField/健康/熔断面）：
  腾讯分片经 `supply.quoteBatch(codes,{crosscheck:false,failover:false})`
  共享供数健康记账；主备切换只由 MarketScheduler 决定，不在供数层
  再叠 failover 冒充调度切换。
- supply 无新浪批量面（仅单股 quoteSina）：备源分片走同一既有适配器
  `fetchSinaQuotes` 批量，行标 `source:'sina'`；待06补 sinaBatch 后
  本桥切换，缺口如实登记不擅改供数层。
- 正式入口 `muse-live.html` 只加三处：桥单例（与核心链共用同一
  `coreMarketScheduler`，异动/重点/全市场同一队列防饿死）、核心链
  点击后台启动一轮（不阻塞，10分钟均匀分片）、快照摘要进 wired 行。
  名册为页面已取回包 code-name 汇总，标注「非权威全名册」，不冒充
  5582只全市场；权威名册接口接通后换入参即可。

## 实现
- 新增 `V6_BO/public/nova/muse-scan-core-bridge.mjs`：
  `createScanFetchBatch`（按调度 source 取分片，串日/拒绝/模拟/串股/
  无正价行过滤，抛错由执行器计失败切备）+
  `createScanCoreBridge`（onShard 哪批先回先入库存、时点不倒退；
  在途不重复开轮；snapshot 逐行15秒门 eligible/未判定计数+选中股
  扫描行；wiredLine 单行证据进核心链）。
- 真实探针发现并修复：供数信封内 `snapshot.ok=false`（周末旧时点
  不可发信号）被整信封深扫 `payloadRejection` 误杀真实腾讯回包；
  改只认顶层拒绝（经判定真源浅层判定），逐行仍过真源，回归锁定。

## 验证
- 新增 `V6_BO/test/muse-scan-core-bridge.test.mjs` 3/3：腾讯过滤+
  新浪标源、450只分片增量入库存+空批切新浪补缺+快照/wired、
  live 接线静态守卫。
- 关联：architecture-convergence + live-formal-entry +
  live-ui-restore 合计 20/20 pass。
- 真实回包探针（2026-12-19 周六，目标日2026-12-18）：腾讯
  600000=10.41@16:14:49、000001=11.70@16:15:00；新浪同价
  600000@15:34:58、000001@16:30:00，双源真实行入桥。

## 如实口径
- 转完整 0，326 还剩 326，签收新增 0，不虚报。
- 未验：自然盘中连续两轮10分钟覆盖、异动插队真实时延、权威全
  名册、真机；扫描行仅核心链证据，15秒门未过未判定不产信号。
- 本地 #1149 源待中央统一攒批推送，未合并、未部署、零新增费用。

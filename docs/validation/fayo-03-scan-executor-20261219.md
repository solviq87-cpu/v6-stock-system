# 03号 扫描调度执行器（2026-12-19）

## 断点
`MarketScheduler` 此前只有纯逻辑（产任务描述），核心链只单股派发已取行并回报，
无人真正按轮拉全市场；下一交易日「全市场10分钟连续两轮/异动插队/重点
5–10秒源时点vs收到时点」无执行载体。

## 本批实现（owner 文件，未碰中央串行文件）
`V6_BO/public/nova/muse-market-scheduling.mjs` 新增 `ScanExecutor`：
- 注入 `fetchBatch({source,codes,kind,task})` / `nowFn` / `sleepFn` / `onShard`，
  浏览器与 Node 同构，不开自有定时器、不写死数据源。
- `runFullRound(codes)`：基类10分钟均匀分片计划逐片派发，哪批先回来
  `onShard` 增量发布不等凑齐；空行/低覆盖经 `reportOutcome` 只重排缺码
  切备源；轮次记录 startedAt/publishedAt/deadlineAt/expected/scanned/
  missing[{code,reason}]/complete/overdue/publishes/逐片记录。
- `runFullRounds(codes,2)`：下一轮不早于上一轮开始+600000ms，逐轮留痕，
  单轮快不冒充连续按时。
- `runFocusRound(codes,{anomalyReason})`：异动插队（reason 必填）或重点
  5–10秒节流；逐码 sourceAt/receivedAt/refreshed/staleRepeat，
  同时间戳旧价不算刷新成功。
- 抛错/无 rows 如实计失败切备源；拒绝/模拟/串股行不计实收；缺码原因
  （failKind/dead-letter/stopReason）逐码留痕，complete 不虚报。

## 验证
`node --test test/muse-market-scheduling.test.mjs` 15/15（含新增3：
450只空批补缺切备增量发布、连续两轮间隔600000且缺码留痕、
异动插队先于全市场且同戳不刷新）；关联 remaining7-taskc +
fayo-1149-scheduling 11/11。

## 未验/待中央
- 正式入口/核心链尚未注入真实 fetchBatch 驱动 ScanExecutor（中央串行
  文件，待19/20号统一集成，避免并行冲突）；注入后下一交易日按
  runFullRounds(名册,2)+runFocusRound(异动票) 实测留痕。
- 自然盘中覆盖率、异动真实插队时延、腾讯/新浪真实回包时点未验。
- 326 转完整 0、剩余 326，不虚报；未推送（中央攒批）、未合并、未部署。

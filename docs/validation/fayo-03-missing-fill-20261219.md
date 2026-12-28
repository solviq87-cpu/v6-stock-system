# 03再下一波：高覆盖缺码只补缺码语义（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，未推送、未合并、未部署。

## 缺陷（探针复现）

`MarketScheduler.reportOutcome` 覆盖达标（≥`minCoverageRatio`）即计成功，
缺码只列名不补：49/50 缺 1 只时执行器只调一次源、整轮 `complete:false`，
明明只补 1 只可补回却无人补；缺码原因只有执行器兜底的
`missing-in-shard`，逐码拒绝原因（陈旧/冲突等）未随缺码登记。

## 实现（`V6_BO/public/nova/muse-market-scheduling.mjs`）

- 高覆盖缺码：整批仍计成功（`status:'ok'`、健康计成功、不计降级、
  不整轮失败），只把缺码入队补缺任务（已收 49 只不重复打源）。
  补缺同 kind/cycleId/shardIndex、立即到期，仍受源限频与
  anomaly>focus>full 优先级；补缺在队期间该分片不算 done
  （`cycleStatus.complete=false`），补回后才 complete。
- 有界：最多 `maxMissingFillRounds`（默认 2，可注入，至少 1）轮部分
  补缺；补缺空回/低覆盖走既有失败路径退避切备源并受 `maxAttempts`
  约束。部分补缺轮次耗尽进 `deadLetter`
  （`kind:'partial-missing-exhausted'`），缺码仍列名不冒充 complete。
- 逐码登记原因：`reportOutcome` 新增 `missingReasons` 入参
  （Map/对象，字符串或 `{reason,sourceAt,ageMs}`）；执行器把被拒行
  原因（`stale-quote`/`duplicate-conflict`/拒绝/模拟等）传入，
  未返回码默认 `missing-in-shard`，补缺轮次继承首轮原因不洗白。
  结果带 `missingDetails:[{code,reason,sourceAt,ageMs}]`、
  `missingFill:{requeued,taskId,codes,round,maxRounds,exhausted,details}`、
  `missingRequeued`。
- 轮次登记：`runFullRound` 缺码项带 `fillAttempts`/`fillExhausted`，
  轮次带 `missingFill:{fillDispatches,attemptedCodes,filledCodes,
  exhaustedCodes}`；分片记录带 `requestedCodes`/`missingFillRound`/
  `missingDetails`/`missingFill`。`runFocusRound` 新增 `missing`
  （补缺后仍缺码+原因+补缺次数）。`missingByCycle` 改为本轮当前
  缺码集（补回移除、不重复堆积）。

## 验证

- 新增永久回归 `V6_BO/test/muse-03-missing-fill.test.mjs` 6 项：
  49/50 只补 `['600049']` 一轮补回 50/50 complete 且发布 49→50；
  永不返回补缺有界 2 次切备源、登记
  `{reason:'missing-in-shard',fillAttempts:2,fillExhausted:true}`；
  `reportOutcome` 计成功不降级、补缺任务只含缺码、自定义原因登记；
  补缺轮次耗尽进 deadLetter；补缺在队分片不 done、补回 complete；
  陈旧被拒登记 `stale-quote` 并补回。
- 合跑：missing-fill + market-scheduling + 03-offline-acceptance +
  03-scan-executor-n3 = **31/31 pass**（离线验收期望已更新为带
  fillAttempts/fillExhausted 的缺码登记）。
- 关联消费者：batch91 + distill13-supply-scan + scan-core-bridge +
  06-quotebatch-wiring + 06-scan-trigger = **33/33 pass**。
- 已知无关失败：`muse-remaining7-taskc` 1 项（live 入口已改
  `new KlineCache({historyStore})`，测试仍断言字面 `new KlineCache()`），
  为并行改动既有问题，非本批引入，未擅改他人文件。

## 如实口径

- 转完整 0，326 还剩 326，签收新增 0，不虚报。
- 未验：真实盘中高覆盖缺码补缺时延/覆盖、正式入口注入真实
  fetchBatch 后的补缺链路（待中央集成）、真机。下一交易日盘中
  验收表可直接用轮次 `missingFill`/`missing` 登记核对。

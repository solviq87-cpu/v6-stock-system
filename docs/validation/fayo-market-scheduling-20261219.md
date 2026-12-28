# 行情调度验证凭据（2026-12-19）

范围：全市场 10 分钟、重点 5–10 秒、异动插队、15 秒即时未判定、
K 线缓存增量、主备动态切换。只新增独占文件，未改共享文件、未推送、
未合并、未部署、零新增费用；正式签收仍 453/1229，新增 0，
1229 分布不变（full37/partial715/generic0/missing477）。
本层为纯逻辑（不发请求、不开定时器、now 注入），真实盘中实收未验。

## 复用已有调度分批（不重写）

- `V6_BO/public/nova/muse-source-batch-failover.mjs`
  `BatchFailoverScheduler`：腾讯/新浪 200 只分片、全市场 10 分钟均匀
  排片、重点间隔钳制 5–10 秒、熔断/指数退避/429 立即熔断、半开探活、
  主备来源标注（备源 `isBackup=true` 不冒充主源）、`freshness` 决策
  15 秒、`mergeQuotes` 旧结果不覆盖新结果。
- `V6_BO/public/nova/muse-multitimeframe-kline.mjs`：`SINA_SCALES`
  七档与 `planKlineFetch` 选档/优先级（重点七档、全市场只日 K）。
- 新增 `V6_BO/public/nova/muse-market-scheduling.mjs`
  （`MarketScheduler extends BatchFailoverScheduler`、`decisionGate`、
  `gateAndRequeue`、`KlineCache`）只补缺口；测试
  `V6_BO/test/muse-market-scheduling.test.mjs`。

## 探针确认的原缺口（修复前实测）

1. 无异动层级：调度器只有 focus/full，异动与重点同级排队。
2. 15 秒过期只有 `fresh=false/stale`，无「未判定」语义，下游易误作
   否定信号；过期代码无自动复核排队。
3. 主备只按请求成败切换：空行回报 `ok:true` 被计成功（东财全程
   0 行同类风险）、连续 9 秒慢响应主源不切换、低覆盖缺码无重排。
4. 全市场 `cycleStatus.complete` 只看分片派完，缺码也算完成。
5. `planKlineFetch`：重复码重复计划、畸形码入计划、周/月 K 以 bar
   日期判当日永不命中、无增量根数、无合并/冲突处理。

## 落地逻辑与验证（专项 11 组）

| 项 | 逻辑 | 验证 |
|---|---|---|
| 全市场 10 分钟 | 5,582 只→28 片×200，均匀排入 600,000ms，可行性如实标；`verifyCoverage` 逐码对账名册，缺 1 码 `complete=false` 并单列 missing，分片派完不冒充覆盖齐 | 测试 1 |
| 重点 5–10 秒 | 请求 1 秒钳到 5 秒、60 秒钳到 10 秒并报 clamped；间隔内请求排到 nextFocusAt 不丢弃 | 测试 2 |
| 异动插队 | anomaly>focus>full 立即到期、不受重点节流（仍受源 1 秒限频）；reason 必填留痕；与排队/在途异动去重；防饿死：全市场到期等待时连续优先派发达上限（默认 10）先派最老全市场分片，异动洪水不拖过期 10 分钟轮次 | 测试 3–4 |
| 15 秒即时未判定 | `decisionGate`：age≤15,000ms 才 eligible；过期/无时点/未来时点一律 `verdict='未判定'`、`canSignal=false`，不产出否定结论；`gateAndRequeue` 未判定代码自动排重点复核不丢弃 | 测试 5 |
| 主备动态切换 | `reportOutcome` 带 rows 逐码核覆盖：空行永不计成功、失败重排由 pickSource 切备源并标 isBackup；低覆盖（<0.5，可注入）只重排缺失代码不重复打已收代码；慢响应（>15 秒）或全行旧时点计降级，连续 2 次（可注入）主动熔断切备源，冷却后半开探活成功自动切回且降级计数清零；无 rows 回报标 `coverageUnverified` 不冒充已核；双源全挂如实 `all-sources-down`+retryAt | 测试 6–8、11 |
| K 线缓存增量 | 复用 planKlineFetch 选档，外层去重/拒畸形码、周/月 K 当日已拉命中；命中只拉增量 datalen（自上次 bar 估根数+2 重叠，封顶 240）；合并：forming 根可更新、已闭合根数值冲突不静默覆盖并标 `needsFullRefetch`、串股/串档拒绝、按 time 去重排序封顶 | 测试 9–10 |

阈值（minCoverageRatio 0.5、degradedThreshold 2、slowMs 15 秒、
maxConsecutivePriority 10）均为调度运维参数可注入，非策略阈值，
未改正式策略/权重/交易规则。

## 测试证据

- `node --test test/muse-market-scheduling.test.mjs`：11/11 通过。
- 关联回归合跑（market-scheduling + source-batch-failover +
  multitimeframe-kline + multitimeframe-core）：34/34 通过，
  fail/cancelled 0。
- 专项测试数与签收分开：新增 11 组，功能完成数 0（未接正式入口），
  签收新增 0。

## API sol 消耗

gpt-5.6-sol 1 次：prompt 144 / completion 2,000 / total 2,144 tokens，
返回 content 为空，照计、未重试、未采信；结论均为本地探针与测试证据。

## 剩余 / 待主工程集成

1. 未接线：`MarketScheduler` 无人调用（文件边界不改共享入口）。
   集成时接线层须：定时驱动 nextTask→真实 fetch（腾讯/新浪批量）→
   reportOutcome 带 rows/latencyMs 回报；异动检测产出 reason 后
   enqueueAnomaly；策略判定前过 decisionGate；K 线拉取按
   KlineCache.plan 的 datalen 执行并 merge 回缓存。
2. 真实未验：自然盘中全市场 10 分钟覆盖实收、重点 5–10 秒实收、
   异动真实触发、主源真实故障/空行时备源接管时延、K 线增量真实
   回包合并、正式入口/真机/飞书。非交易时段全行旧时点会计降级，
   接线层须在非交易时段停调度或调 degradedThreshold。
3. 停牌等合法缺码会进低覆盖重排，超 maxAttempts 进 deadLetter
   如实暴露；名册侧停牌标注接入后可豁免，当前不猜。

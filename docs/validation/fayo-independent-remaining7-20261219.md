# 独立线剩余 7 组整改凭据（2026-12-19）

> 本文件由各组分节追加。正式签收仍以主工程为准，本凭据不计签收新增。

## 任务C：第 2/3/5 组 + 两架构失败

范围：`muse-market-scheduling` / `muse-workbench-market` /
`muse-kline-business` / `muse-selfcalc-signal` 此前仅被测试引用
（全仓 grep 证实），贯通正式业务调用；策略证据（六形态/十四/
36 规则/22 池挂载、突破站稳回踩）进决策；后台持久化闭环核查；
架构检查 `test/muse-architecture-convergence.test.mjs` 两失败
根因核查。不合并、不部署、不发真实通知、不改正式策略/权重/
阈值/交易规则、零新增费用。

### 改动文件

- `V6_BO/public/nova/muse-core-chain.mjs`
  - 新增 `buildStrategyEvidence()` 并在 `runCoreChain` 新鲜与
    stale 两条路径真调用四模块，组装 `strategyEvidence`：
    - 调度：`gateAndRequeue` 15 秒决策门（未判定自动排重点
      复核）、重点派发 `nextTask`→`reportOutcome` 带 rows 核
      覆盖、异动 `enqueueAnomaly` 插队复核、`KlineCache`
      增量计划+七档 merge（闭合冲突标 needsFullRefetch）。
    - K线业务：`buildKlineBusiness` 七档结构证据，
      `attachToPatterns6/Fourteen/Rules36/Pools22/Radar`
      五消费方真挂载，新增 0 票、不造入池/雷达事件、不升级
      裁决；消费方缺失/形状不符如实 rejected 登记不半挂。
    - 工作台：注入 `workbenchFetchImpl` 时
      `fetchWorkbenchSupply` 真供数（报价五档三指数+七档）+
      刷新代际守卫；未注入用核心链已取报价/分时/日线
      `detectWorkbenchAnomalies`+`movingAverage`，供数状态
      如实 `not-injected` 不假装。异动 `signal=false` 只观察。
    - 自算：`evaluateSelfCalcSignal`（分时序列+原生盘口封单+
      关口；关口调用方优先，否则此前 20 日高点自算并标注
      `calculated:daily-bars-prior-20d-high`，样本不足未判定）。
  - 结果新增 `strategyEvidence/klineBusiness(+cardRows)/
    selfCalcSignal/workbenchMarket/marketScheduling` 及调度器/
    缓存实例（供入口跨调用保留）；摘要带策略证据一行；
    `missingInputs` 如实登记 `decisionGate-undetermined/
    klineBusiness/workbenchSupply`。
- `V6_BO/public/nova/muse-pipeline.mjs`
  - 证据阶段真消费 `strategyEvidence`：串股/伪造票数/
    `canUpgradeVerdict`/挂载改计数/异动冒充信号 →
    `strategy-evidence-forged` 降 incomplete；调度门未判定 →
    `strategy-gate-undetermined` 降 incomplete 不产信号；
    突破站稳回踩提示/失效、工作台异动进证据详情、trace 与
    candidate 裁决说明。研究口径不改十四/36/形态正式计数，
    不单独升级或否决 candidate（不自创正式策略阈值）。
  - 模拟扫描覆盖 `strategyEvidence`（模拟证据上限不放行）。
- `V6_BO/public/nova/muse-live.html`（正式入口）
  - 模块级保留 `MarketScheduler/KlineCache/createRefreshGuard/
    workbenchUnacked` 跨调用注入核心链，传 `poolsView`
    （22 池挂载真输入）与 `workbenchFetchImpl`；核心链结果
    展示调度门/K线挂载五项/工作台异动/自算结构关口。
- `V6_BO/test/muse-remaining7-taskc.test.mjs`（新增 5 例）
  - 正式调用方静态核查、核心链贯通（五挂载 attached、
    工作台供数 ok 三指数、异动排调度、自算
    `pullback-held/signal-prompt`、pipeline trace/计数不变）、
    stale 门未判定排复核仍 blocked、pipeline 决策三态
    （提示进说明/门未判定与伪造降 incomplete/失效不否决
    正式判定）、后台持久化重启重放。

### 架构两失败根因（核查结论）

- 原两失败（`fayo-wave20-17-arch.md` 定位）：①
  `muse-task12-p3a-p3bc-isolated` 弱 ok 自写判定；② 12 个
  新落盘模块未接判定真源。根因：各并行路只跑自有专项、
  落盘前未跑架构门禁。
- 本任务开工时复核：12 模块均已 import `muse-wiring-state`、
  弱 ok 已清、附带 NUL 字节已清，门禁 13/13（该整改由并行
  线先行落盘，非本任务冒领）；本任务改动后保持全绿，
  未删测试、未加豁免、未降标准。
- 期间门禁一度再红 1 条：并行新落盘 `push-log-readout.mjs`
  未接真源（同类根因复发）；该模块作者随后自行接
  `isRejectedOk` 信封判定，复跑恢复全绿（作者线并新增 push-log 信封原反例，门禁扩至 14 例，收尾复跑架构+任务C 19/19）。本任务未改该
  文件，避免与作者线冲突；流程结论不变：新模块落盘前
  必跑架构门禁，攒批推送前统一复跑。

### 后台持久化闭环核查

- 现状：`V6_BO/server/`（auth/write/handler 等）仍为候选
  隔离层，不监听端口、无生产宿主调用方，真实 apply/readback
  与持久化 store 由主工程集成注入（README 明示），本任务
  未冒充已接生产。
- 闭环实测（新增测试）：文件型幂等 store（同步
  get/set/delete+entries）+ `recordSecret` 注入，
  handler POST `/api/holdings` apply→readback 核对
  `verified` 且记录落盘；模拟进程重启（全新
  auth/executor/handler+同一文件 store，重新登录）同
  幂等键重放 `replayed=true/state=verified`，apply 只
  执行 1 次。会话 store 仍内存（重启须重新登录，如实）；
  跨进程原子占键仍须主工程注入 claimStore。

### 测试证据（本地离线夹具，非真实回包/盘中验收）

- `node --test test/muse-remaining7-taskc.test.mjs`：5/5。
- 关联合跑（taskc+core-chain+pipeline+multitimeframe-core+
  source-core-bridge+batch84-core-closure+live-entry+
  architecture-convergence+batch83-architecture-wiring）：
  124/124，fail/cancelled 0。
- 四模块自有专项+core-chain+pipeline+架构先行合跑：112/112。
- 未跑全量（攒批口径，统一代理推送前全量+CI 为准）；
  共享工作区并行线持续落盘，期间出现过 pipeline 同步
  冲突标记，同步合并后双方改动均保留并复跑全绿。

### 未验 / 剩余（如实登记）

- 自然盘中真实回包：工作台供数延迟/五档、七档 K 线末根
  口径、调度重点 5–10 秒实收与异动真实触发、封单真实
  盘口、突破站稳回踩真实序列，均未验。
- 正式入口真机双端、飞书实发、写闭环真实后端、生产
  持久化 store/claimStore 注入与重启恢复，待主工程集成。
- 板块三源 records 未接核心链（自算板块轨如实
  `sector-records-missing` 未判定）；关口正式策略来源
  待主工程注入 `selfCalcLevel/levelSource`。
- 专项/功能/签收分开：新增专项 5 例全过；四模块已进
  正式业务链（partial）；正式签收新增 0，干净轮次仍 0。

### 附记：push-log 信封真源升级（复核补强）

- 复核发现作者线 `isRejectedOk` 接入仅为令牌式过门禁：
  `{ok:true,meta:{ok:false},log:[]}`、`{OK:false,log:[]}`、
  `{ok:true,simulated:true,log:[]}` 仍报有效历史，通道设置
  嵌套拒绝仍报 `configured`；`locked:'unlocked'` 反被误杀。
- 整改 `push-log-readout.mjs`：信封判定接
  `payloadRejection+simulatedMarker` 真源，剥离业务键
  （`log` 行内失败投递、通道 `public/private/diagnostics/
  continuity` 业务子对象）后只核信封；描述符拷贝不触发
  getter，访问器信封 fail-closed；`ok/success/status`
  严格口径保留未放宽。通道三入口
  （`projectPrivateChannel/projectChannelOverview/safeSettings`）
  同接信封真源，业务 `missing` 不误杀。
- 永久回归新增于 `muse-remaining7-taskc` 第 6 例
  （SYS24 原反例+嵌套/键名变体/模拟/getter/行内失败/
  未锁定/通道嵌套拒绝与 missing）；合跑
  remaining7+architecture-convergence+handler 21/21。
- 全量复跑（test+tests）：2523 例，2521 pass / 1 fail /
  1 skipped（LIVE 离线跳过），两架构失败已消。唯一 fail 为
  `muse-core-order` 首例 flaky：双账 `checkedAt` 须精确相等
  （不同快照 fail-closed，模块口径不变），夹具两次
  `Date.now()` 跨毫秒即误判 missing；夹具改共用同一时点后
  该文件连跑 3 次 7/7。攒批推送前仍须统一全量复跑为准。

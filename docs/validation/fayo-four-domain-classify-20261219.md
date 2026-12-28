# 四域分类核对：22池/十四/六形态/36规则（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149（核对时 head
`ec5e3dd`，batch81 后），未合并、未部署、不签收。只新增独占文件
`muse-four-domain-classify.mjs` + 测试 + 本凭据，未改共享文件
（core-chain/pipeline/shell/batch10 均未碰），避免并行线冲突。

## 最新代码分类（逐域）

| 域 | 真源 | 现分类 | 接近完成缺口 |
|---|---|---|---|
| 22池 POOL01–POOL22 | `poolBoard`/`POOL_DEFS`（shell）+ `POOLS22`（batch1） | 逐池 ready/empty/missing/stale/forbidden/simulated/error/locked，candidates/state 无行数组/limits 日期已修（并行线E） | 无整域完整性汇总；有池 ready 易误读 22 池齐全 |
| 十四条件 | `fourteenView`（batch10）+ `recheckFourteen`（独立复算）+ core-chain 结构拦截 | ok/partial/invalid，viewOverclaims 已暴露 | `evidenceBoard.conditions` 仍误用 strategy36 状态（登记，未改共享 shell） |
| 六形态 | `computePatterns6`/`patterns6Evidence`（patterns6）+ core-chain 无 spec 接入 | 结构指标可复算，样本不足 metrics=null，无 spec 全 unknown | 正式 spec 阈值归主工程策略层，未自创；无整域 judged 汇总 |
| 36规则 | `strategy36View`（batch10）+ core-chain rules36 研究口径 | research_candidate/not_matched/insufficient/disabled/matched 分列，不升级 hit | **仅 1 条 evaluation 也判 ready**；未核 catalog/evaluations 恰 36、id 唯一、两边一致 |

1229 口径不变：full 37 / partial 715 / missing 477；POOL01–POOL22
在 P1-A（116 条业务视图）内仍 partial；十四/六形态/36规则为核心链
26 组中的组级 partial，无独立签收编号增量。正式签收 453/1229，新增 0。

## 本线补齐（接近完成项）

新增纯函数 `classifyFourDomains({poolBoard, fourteenRecheck,
patterns6, patterns6Evidence, strategy36View})` 分类门：

- 22池：按规范全集 POOL01–POOL22 核齐全/唯一/ready-empty 行数一致，
  剩余逐池报编号+状态，重复/未知池/行数矛盾降 partial。
- 十四：ok 须 total/judged 14 且 hit+miss=judged、无 unknown、
  无 viewOverclaims 才 complete；剩余逐条 `fourteen-1..14`。
- 六形态：指标 6/6 且证据 6 条可判（value/op/threshold 齐全）才
  complete；无 spec 指标齐全只 partial（no-spec-unknown），不判命中。
- 36规则：catalog 与 evaluations 恰 36、id 唯一且集合一致、status
  已知、counts 不矛盾才 complete；view ready 但不齐标 viewOverclaims；
  `formalHit` 恒 null，研究候选/旧 matched 永不升级。
- 总状态 complete/partial/missing/blocked 分开，模拟/拒绝为 blocked
  不冒充 missing；剩余按规范全集计算，不按返回数凑满。
- complete 仅指分类完整可判，不等于正式签收。

集成点（主工程/后续）：core-chain/candidate 页以四域现结果调用
本门展示整域状态与剩余清单；`evidenceBoard.conditions` 改接
fourteenRecheck 后与本门同口径。

## 分开统计

- 专项：新增 7/7 通过（本地隔离，仅新模块）；全量回归归统一攒批。
- 实际功能 partial；真实签收 453/1229 新增 0；干净轮次仍 0。
- API sol：546 tokens（单次小审查，采纳重复/错配/剩余按全集三点）。
- 剩余：正式入口集成、真实回包逐池/逐条、形态 spec 阈值、
  rules36 正式口径、evidenceBoard 十四状态改接、真机/盘中/飞书/
  写闭环、全量回归与签收归主工程/外部，未冒充。

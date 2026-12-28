# 任务C：takeover 接入运行链路 + 永久回归（2026-12-18）

- 新增 `V6_BO/public/nova/muse-pipeline.mjs`：全系统链路编排
  守卫(权限/跨日/回包身份) → 行情融合(fuseQuotes/pickFresher/calcSpeed/mainFundFlow/orderBook)
  → 池筛选(poolState/dedupeBatch) → 形态6/十四/36(judgeEvidence 三态+覆盖核查+防未来)
  → 雷达(radarEvents/dedupeMoves) → 模拟盘风控(reconcileLedgers/concentration/T+1/limitFill/回撤)
  → 通知回执状态机(不实发) → 复盘(reviewWindows/hitRate/strategyHealth/证据门)
  → 验收门禁(signoffGate 无基线永不自签)。takeover-01..06 在链路中真实调用，trace 留痕。
- 守卫贯穿：串股拒绝/剔除留痕、15秒决策时效、缺失 unknown 不填零、估算不作信号、
  双账冲突 blocked、provenance 强制标注（simulated 上限 candidate-simulated）。
- 阈值口径：形态/十四/36 的 op+threshold 由调用方传入，编排不自创策略阈值；
  candidate 组合口径为编排默认（VERDICT_POLICY），待主工程确认。
- 全量逐项核查 `auditChainCoverage()`：本地可枚举 474 项逐项核
  （C329 绑定空载荷零 executed + 40 卡空回包不 ok + 105 路由权限 fail-closed），474/474。
  1229 权威清单与正式签收在主工程 #168/#1148，本地标 unverifiable-locally，不冒充全核。
- 新增测试：`muse-pipeline.test.mjs` 6 项（模拟回包标注、串股/旧行情/双账反例）；
  `muse-regression-l6.test.mjs` 23 组 R01–R23 汇总五级 P0/红队/L6 三批全部已整改原反例。
- 全专项 `node --test V6_BO/test/*.test.mjs`：203/203（基线174+新增29），0 fail/cancelled/skipped。
- 未验/剩余：真实回包逐卡、盘中真实行情接线、飞书实发、写闭环、真机、1229 逐条正式验收与签收（归主工程）；pipeline 尚未挂正式入口，仅供主工程集成复用。不合并、不部署、零新增费用。

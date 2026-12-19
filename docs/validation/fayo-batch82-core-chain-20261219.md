# batch82 行情时效接核心链（2026-12-19）

此前 batch82 16 编号（MD01/02/03/04/06/07/10/11/12/13/14/17/18/27、
SYS01/02）只在 integration-hub 按编号派发，核心链 runCoreChain
（候选页实际调用）零调用，属「模块写了没人调用」。本批接核心链。
未合并、未部署、不签收、零新增费用；推送归统一代理串行攒批。

## 接法（muse-core-chain.mjs）
- 新增 `auditCoreMarketTimeliness` + 结果字段 `marketTimeliness`
  （results/counts/rejectedIds/undecidedIds/gate，
  acceptance 恒 not-formally-accepted），summary 末尾显
  `行情时效batch82:passX/拒Y/未全Z/缺W`，候选页 summary 直接可见。
- 核心链实值复核 3 项，调用方自报同编号不覆盖（ignoredAutoIds 登记）：
  MD07 主备双源报价（备份非 ok 不作证据、单源 missing 不冒充复核）、
  SYS01 交易阶段（isTradingDay/minutes）、
  SYS02 行情日对目标日（stale 路径同样复核登记，不升级 stale）。
- 其余 13 项核心链无证据入参（源授权/覆盖/熔断/耗时/排序/限频/
  快照/去重/全市场覆盖/缺页/文档/日线连续/指标依赖），须调用方经
  `marketEvidence:{编号:载荷}` 传真实证据才复核；缺失如实 missing
  登记进 missingInputs，不造数、不以单股链冒充全市场覆盖等。
- 硬门禁：任一 rejected（主备同时点价差>0.5%/minutes 越界/跨日/
  证据不合格）裁决降 blocked 并写明编号与原因，pipeline 阶段原样
  保留供核对；missing/incomplete 只登记不阻断、不升级裁决
  （是否要求 16 项齐全才可 candidate 归主工程定，本批不擅改
  candidate 判据）。

## 验证（夹具构造，不冒充真实回包/盘中）
- 新增 muse-batch82-core-chain.test.mjs 6 组：双源一致 3 pass/13 缺、
  主备同时点冲突 MD07 拒 blocked、单源 MD07 missing、minutes=9999
  SYS01 拒 blocked、stale SYS02 跨日拒不升级、marketEvidence
  MD13 过期拒 blocked 且自报 SYS01 不覆盖、备份 stale 不作证据。
- 专项 batch82 核心链+时效 23/23；核心链回归 60/60；
  hub/flow/candidate-hub/p1a 关联 17/17，fail/cancelled 0。
- architecture-convergence 1 fail 为并行线新模块
  muse-card-tier-verify 未接判定真源，非本批文件，未改其冒充通过。
- API gpt-5.6-sol 单次小审查 436 tokens：指出 MD07 口径误杀
  （本批仅同时点精确相等才拒，已收窄）、SYS01/02 节假日判据
  （isTradingDay 由调用方给，候选页现为星期近似，真实交易日历
  归主工程）、13 项缺失不阻断可绕过（已如实登记，齐全门禁
  归主工程定）。未降门禁。

## 分开统计 / 剩余
- 1229 分布 full37/partial715/missing477 不变；真实签收
  453/1229 新增 0；干净轮次仍 0。pass 只指离线复核通过。
- 剩余：13 项真实证据生产者（源注册表/全市场覆盖/限频计数等）
  未接、候选页未传 marketEvidence、真实交易日历、正式入口集成、
  真实回包逐卡、盘中实收（全市场10分钟/重点5–10秒/决策15秒）、
  飞书实发、真机、全量回归与正式签收归主工程/外部，未冒充。

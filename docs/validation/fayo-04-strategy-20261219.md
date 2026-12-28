# 04形态策略（2026-12-19）

- 范围：六大形态、十四条件、36规则、多周期K线及策略执行（20子代理分工04号）。
- 复现缺陷：十四条件 `at` 为无时区字符串/垃圾值时，`recheckFourteen` 只记录 `at-unparseable-or-no-timezone` 仍判 hit 14/14、status ok，未知新旧证据冒充可判；经 core-chain 数值还会进 pipeline。
- 修复：`V6_BO/public/nova/muse-fourteen-recheck.mjs` 时点不可解析与无时点同口径降 `unknown`，不改策略阈值、不自创形态 spec（无 spec 仍 unknown）。
- 回归：新增 `V6_BO/test/muse-04-strategy.test.mjs` 3项；关联 fourteen-recheck/module14/patterns6 合计 15/15 pass。
- 未验：真实 analyze/strategy36/matches 回包、正式入口、盘中、真机。326转完整不虚报，待中央统一攒批推送 #1149，未合并未部署。

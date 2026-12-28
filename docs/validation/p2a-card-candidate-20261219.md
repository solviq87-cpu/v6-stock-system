# P2-A158 字段消费接卡片/候选逐卡核验（2026-12-19）

#1149 独占文件，未改共享分发/正式入口、未推送（待中央攒批）、未合并、未部署、不签收：
`V6_BO/public/nova/muse-p2a-card-candidate.mjs`、
`V6_BO/test/muse-p2a-card-candidate.test.mjs`、本文件；
另修 `muse-p2a-fdget158.mjs` 一处存量误判（见下）。
API sol 骨架（6,778 tokens）、Muse 审查修正与实测。

## 接了什么

此前 P2-A158 只有 `extractField/consumeRoute` 与集成 hub 单编号分发，
卡片执行器与候选池不消费。本线新增：

- `p2aSpecsForCard/consumeCardP2A`：按注册表卡片路由∩P2-A 22 路由逐卡消费；
  无回包=missing 不填零，拒绝/模拟包=blocked 不消费，脱敏不回显，
  blockers 点名 invalid/missing/needs-backend 编号。
- `executeCardWithP2A`：经 `executeCardQuery` 取数后消费其 payloadByRoute，
  异常不吞。
- `consumeCandidateP2A`：候选 8 路由（shortline/matches/quant-picks/
  auction-resonance/preseal/intraday-strong/wash-trend/fast-stock-moves/watch，
  共 69 条）meta 门 `gate.metaUsable`：任一路由无回包、meta 字段
  （count/boardFallback/marketFrozen/snapshotRetained/totalSignals）缺失、
  简单/中等 invalid、拒绝/模拟包，任一即不可用并点名；复杂 needs-backend
  不阻断 meta 判定但明示候选行子键未验。metaUsable≠候选已验证。
- `auditP2ACardCoverage/verifyAllCardsOffline`：40 卡覆盖审计与逐卡离线核验。

审查修正（原反例复跑）：候选只给 1/8 路由时骨架判 metaUsable=true（假可用），
已改为缺路由即不可用，回归测试锁定。

存量 bug 修复：`extractField` 复杂类数组标量（FD080 items[].id、
FD081 items[].role、FD082 items[].ts、FD160 items[].name）此前因
「标量非对象」误判 invalid，现逐值走类型校验、合形记 needs-backend；
对象类整行仍须对象/null。C15 逐卡核验首跑揪出，修后复跑通过。

## 逐卡核验（离线合成全 22 路由回包，非真实回包）

覆盖：40 卡中 21 卡有 P2-A 字段、19 卡无（C04/C05/C10/C14/C19/C20/C21/
C22/C26/C27/C28/C29/C30/C31/C32/C34/C35/C36/C39，不计覆盖、不冒充）。
唯一字段 158，逐卡合计 274（共享路由重复 116，两数分开）。

| 卡 | 名称 | 字段 | 简单/中等/复杂 | ok | ok-null | needs-backend | blocked |
|---|---|---|---|---|---|---|---|
| C01 | 刷新与时点状态胶囊 | 27 | 9/10/8 | 18 | 4 | 5 | 0 |
| C02 | 市场脉冲 | 20 | 7/8/5 | 14 | 1 | 5 | 0 |
| C03 | 机会池（七池） | 65 | 5/49/11 | 47 | 7 | 11 | 0 |
| C06 | 个股详情 | 7 | 3/2/2 | 4 | 1 | 2 | 0 |
| C07 | 自动推送偏好与实发 | 21 | 8/4/9 | 2 | 0 | 7 | 12 |
| C08 | 持仓资产簿 | 12 | 7/3/2 | 0 | 0 | 0 | 12 |
| C09 | 风控巡检 | 12 | 7/3/2 | 0 | 0 | 0 | 12 |
| C11 | 推送记录与回执 | 5 | 0/3/2 | 0 | 0 | 0 | 5 |
| C12 | 检测中心 | 7 | 2/2/3 | 4 | 3 | 0 | 0 |
| C13 | 身份与访问 | 6 | 0/0/6 | 0 | 0 | 6 | 0 |
| C15 | 设备授权与管理 | 5 | 0/0/5 | 0 | 0 | 5 | 0 |
| C16 | 找回手机 | 3 | 0/0/3 | 0 | 0 | 3 | 0 |
| C17 | 板块主线与指数 | 20 | 7/8/5 | 14 | 1 | 5 | 0 |
| C18 | ETF 及大资金 | 5 | 4/0/1 | 4 | 0 | 1 | 0 |
| C23 | 复盘进化与学习 | 7 | 1/4/2 | 5 | 0 | 2 | 0 |
| C24 | 研究档案 | 3 | 1/0/2 | 1 | 0 | 2 | 0 |
| C25 | 通知路由与通道 | 5 | 0/0/5 | 0 | 0 | 5 | 0 |
| C33 | 系统就绪与版本 | 6 | 0/0/6 | 0 | 0 | 6 | 0 |
| C37 | 决策中心与每日选股复盘 | 7 | 1/4/2 | 5 | 0 | 2 | 0 |
| C38 | 机会雷达与异动盯盘 | 28 | 11/9/8 | 19 | 1 | 8 | 0 |
| C40 | 证据工作台与深度研究 | 3 | 1/0/2 | 1 | 0 | 2 | 0 |

合计（逐卡口径）：ok138/ok-null18/needs-backend77/blocked41/missing0/invalid0。
空回包逐卡：274 全 missing、ok0，无字段卡明示。

blocked 41 行如实登记不绕过：holdings 的 FD102 valuationStatus
契约值 pending/incomplete 与 push-log 的 FD017 result={} 触发共享
`payloadRejection` fail-closed 守卫（数据不完整/空 result 信封拒绝），
C08/C09/C11 全卡、C07 的 holdings 部分被阻断。即 FD102 契约值在卡片
路径上不可观测——是守卫有意口径还是误杀，待主工程裁决，本线不擅改共享守卫。

候选门：全 8 路由合成回包 metaUsable=true（69 条：ok49/ok-null7/
needs-backend13，子键未验编号 FD116/FD118/FD119/FD160/FD161/FD173/
FD178/FD182/FD196/FD200/FD225/FD229/FD243）；部分缺失、preRate
复算不符（FD217）均判不可用并点名。

## 测试

`node --test` 新测试 6 + p2a-fdget158 7 + wiring-cards/card-tiers/
card-evidence/batch76-candidate-hub/batch69-radar-p2a 关联回归，
合计 32/32 通过（fail/cancelled 0）。未跑全量（156 个测试文件），
待中央攒批统一全量+CI。

## 分开统计与剩余

- 实际功能：158 字段已接 21 卡逐卡消费与候选 8 路由 meta 门（离线）；
  简单34+中等72 可提取消费，复杂52 仍只判形状 needs-backend。
- 1229 分布 full37/partial715/missing477 不变；真实签收 453/1229 新增 0；
  干净轮次 0；success/responseVerified 恒 false。
- 剩余：复杂 52 待后端真回包定子键/单位/权限真值；FD102/FD017 与共享
  拒绝守卫口径冲突待主工程裁决；19 卡无 P2-A 字段属其他编号域；
  全部 158 登录真实回包逐卡、正式入口集成、盘中时效、真机、全量回归
  与正式签收归中央攒批/主工程，未冒充。
- API 消耗：gpt-5.6-sol 6,778 tokens（prompt 1,071/completion 5,707）。

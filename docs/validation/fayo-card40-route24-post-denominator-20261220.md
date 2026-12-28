# 40卡下一：runBatchD gaps透传+24路由补契约+POST分母统一（2026-12-20）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，未推送/未合并/未部署，零新增费用。剩余309不变，转完整0，正式签收453/1229新增0，responseVerified 0/40。承接 accept14 三项差最后一步。

## 1. runBatchD gaps 透传
- `muse-real-cards-d.mjs` 新增 `collectSupplyGaps(bSupply)`（只透传字符串原因、限64条/512字、畸形降空），`runBatchD` 回执带 `bSupplyGaps`。此前 bSupply.gaps 不进回执，字段掉线无原因登记。
- 实跑验证（2026-12-20 本轮）：`bSupplyGaps=["焦点股日K无 2026-12-18 末根（status=invalid），analyze 均线/kline 不供"]`，掉线原因如实登记，不用旧数据补。
- 并行线同名透传（`bSupply.gaps ?? []`）与本线重复键已合并为单一 `collectSupplyGaps(bSupply)`，测试断言键只出现一次。

## 2. 24路由补契约
- 新模块 `V6_BO/public/nova/muse-card-route24-contract.mjs`：三层（注册表/contract18/POST）皆无字段证据的24条路由逐条补最小契约，共79字段。字段按各卡 criteria/note 原文派生并逐条标注 basis；写路由3条（holdings/ops、lock/unlock、lock/trust）explicit-write 永不自动触发，敏感字段（unlock token、feishu masked）只记名不回显。
- 路由：mobile-digest/kline-marks/holdings/ops/risk-workbench/risk-workbench/alerts/lock/unlock/lock/trust/decision-sector-context/reference-indexes/learn-status/learnall-status/learn-fused/research/workspace/research/shortline/settings/feishu/system/readiness/decision-center/decision-center/account-summary/opportunity-radar/fast-stock-moves/signals/evidence/close-review-evidence/research/automatic-evidence/research/deep。
- `routeCoverage()` 派生复算：105路由=注册表32+contract18 52（其中49条补73无字段、3条与注册表重叠）+route24 24，未覆盖0。契约是前端提案，须后端脱敏真回包样本复核，空载荷 valued 0/79，不冒充接通。

## 3. POST分母统一
- `auditAllCards` 修复混算：`sharedDuplicateCount` 由 297-268=29 改为 GET 口径 297-181=116；新增 `denominator` 分层账，逐卡新增 `postContractFieldCount/postContractFields`。
- `unifiedCardDenominator()` 四层统一账：GET 唯一181/逐卡297/共享重复116；POST 唯一87/逐卡118/共享重复31（51镜像GET同路由同字段、36 POST独有，明确不进GET有值分母、永不自动触发）；contract18 99实例/96唯一路由字段/与注册表重叠4；route24 24路由/79字段。统一逐卡实例593（297+118+99+79，含共享与跨层重复），唯一路由字段388。
- `verifyRealCardsB` 与 `runBatchD` 回执带 denominator；runBatchD 另带 `contractLayers`（contract18 0/99、route24 0/79 实跑如实，不并入GET有值数）。
- 裁决统一：`adjudicateCardAssembly(cards, contractTotals)`，GET分母0但契约已补的18卡改判 `awaiting-supply`（待供数），`blocked-no-contract` 归0；未传 contractTotals 保持旧口径。

## 实跑与回归
- `runBatchD` 实跑 exit 0（tradeDay 2026-12-18）：有值99/缺失190/未判定8（297逐卡GET实例），唯一有值54，真达8卡 C01/C02/C03/C05/C06/C07/C17/C38，全指标仅C05；scan 新浪名册5582（腾讯榜单 TimeoutError 如实登记），search 5581。裁决：真正完整0/离线组装完成1/组装中7/外部登录14/待供数18/无契约0。
- 专项合跑45/45 pass：route24-contract（新3）、card-evidence、card-evidence-display、card-gap、card-contract18、card-tier-verify、real-cards-b、real-cards-d（含gaps透传/待供数新测）、wiring-cards、cards-c-group-supply。

## 差最后一步/外部
登录真实回包逐卡（responseVerified 0/40）；contract18 74 backend+19 explicit-write 与 route24 79字段真值（后端样本复核）；POST 36独有写路由回包证据（显式触发，不自动）；腾讯日K invalid 恢复后复跑；深市两融同日、盘中、真机。候选0新增。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。

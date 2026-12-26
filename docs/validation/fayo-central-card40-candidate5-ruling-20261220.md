# 中央滚动裁决：40卡 candidate 5卡逐卡（2026-12-20 加速批）

只 #1149 本地源，未推送/未合并/未部署，工作台未写仓库。
材料：fayo-card40-candidate-batch-20261220.md/.json（同一次真实
运行 01:25 CST，tradeDay 2026-12-18，valued112/missing179/
undecided6，真达8卡，errors={}）。中央独立复跑专项2/2 pass
（逐卡不冒充完整、空/模拟不送候选）。

## 逐卡裁决（分拆：1 A / 4 B）

| 卡 | valued | 裁决 | 理由 |
|---|---|---|---|
| C05 | 5/5 | **A 有条件转真正完整（公开/离线口径）** | 全指标齐备，合并名册5582/5582、探针正常，116口径已转完整；本批同批复现。条件：每次运行候选门全过否则回落；searchItems5581与名册5582差1须供数线确认（疑零价行）并登记，未确认前恒标adapter-mapped；/api/search登录回包另计、countsAsReal=false、不冒充后端/签收 |
| C01 | 14/27 | B 维持 last-step | 缺12字段为卡规格内后端快照/诊断时点（snapshotSchemaVersion/sessionRole/closeSession/configRevisionHint/diag等），非来源标注问题，公开源不能替代后端语义 |
| C02 | 14/20 | B 维持 last-step | 同上，snapshot 5字段缺失；广度/指数公开部分已齐不等于整卡完整 |
| C06 | 23/25 | B 维持 last-step（最接近） | paperHidden为后端语义、quoteAt契约null；amount双源交叉已闭合不替代登录/api/analyze回包 |
| C38 | 17/28 | B 维持 last-step | receiver status/revision/focus/minimumPriority、watch condition、后端触发词表定版均缺，本地local-身份不冒充后端接收器 |

## 与 REVIEW02-05 先例的区分
先例转完整前提：规格字段全部由公开源供齐+第二源逐只交叉一致，
仅来源为adapter。C01/C02/C06/C38 规格字段本身未供齐
（valued<total），缺的是后端语义真值，选A即以局部完整冒充
整卡完整，违反不降标准。C05 满足先例前提，故选A。

## 计数（批量口径）
- 40卡真正完整（公开口径）：0 → **1（C05，有条件）**；
  responseVerified 仍 **0/40**，后端回包签收不变。
- last-step：C01/C02/C03/C06/C07/C17/C38 共7卡，
  缺口逐卡见材料包，登录回包到账同链复跑逐卡复裁。
- 40卡与剩余307无交集证据（C05属116已完整口径），
  **剩余307不变**，销账0，签收453/1229新增0。
- 未验：登录真实回包逐卡、深市两融同日、盘中、真机、
  飞书实发、公开接口授权、searchItems差1确认。

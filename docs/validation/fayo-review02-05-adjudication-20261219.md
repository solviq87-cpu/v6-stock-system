# REVIEW02–05 规格封顶 partial 共同根因与裁决材料（2026-12-19）

范围：116 攻坚 6–11 组。#1149 本地源，未推送、未合并、未部署、零新增费用。

## 共同根因（非供数缺失）

- REVIEW02 涨停池 / REVIEW03 炸板池 / REVIEW04 跌停分析 /
  REVIEW05 连板梯队均在规格 63（`P1A_SPEC_EXTRACTOR_IDS`），
  `dispatchP1a` 走 `extractBySpec423 → dispatch423`。
- `dispatch423` 设计上最高 `partial`（逐项语义校验通过·真实
  回包未验），永不产 `ready`；`deriveP1aOk` 要求
  `state==='ready'`，故四号字段再齐也 `ok=false` 封顶。
  补字段无用。对照 REVIEW01/06/07 有专用提取器可 `ready`。

## 本批组装（裁决材料 + 后端供给面）

- 新增 `V6_BO/public/nova/muse-review02-05-adjudication.mjs`：
  `adjudicateReview0205({tradeDay, publicSupplyById,
  backendSupplyById})` 逐号组装裁决材料，verdict 分
  `candidate-public-caliber`（待中央口径/授权裁决）/
  `candidate-backend-supplied` / `last-step` / `conflict`，
  候选≠销账，`countsAsReal=false, signoffDelta=0`。
- 候选门（严于规格判定）：规格 partial 且 missing/conflicts
  空 + 日期=目标日 + 来源标注 + 完整性证据
  `complete===true` 且 `total(tc)=count=items.length` +
  代码六位唯一、行日一致、行标记（limitUp/broken/
  limitDown）齐；REVIEW05 梯队降序/档唯一/count=codes/
  合计=源池 total，且代码集与 REVIEW02 涨停池相等、
  `limitUpDays` 与所属档一致。缺完整性证据只列 last-step。
- 后端供给组装：宿主以同形状 `backendSupplyById` 供给过
  同门即 `candidate-backend-supplied`；公开与后端双供代码
  集不一致标 conflict 不取其一；后端不完整不掩盖公开候选
  （登记 `backendIncomplete`）。`ztReviewPool` 是局部涨停
  图谱，不自动映射冒充 REVIEW02 全市场涨停池。
- 公开供数补完整性证据：`muse-p1a-public-supply` 的
  REVIEW02/03/04/05 新增 `total/complete/fetchedAt/caliber`
  （此前 tc 对账只在取数内部、供给面丢弃，裁决无据）。
- 接入既有闭环：`assembleReviewClosure` 返回
  `adjudication0205`，四号 last-step 行携带 `adjudication`。

## 真实运行证据（2026-12-18 公开值实取，源失败 0）

- REVIEW02 candidate-public-caliber count=50/total=50
- REVIEW03 candidate-public-caliber count=17/total=17
- REVIEW04 candidate-public-caliber count=12/total=12
- REVIEW05 candidate-public-caliber 合计 50/total=50
  （3板2/2板8/1板40，与涨停池代码集/lbc 交叉一致）

## 中央裁决事项（二选一）

A. 裁决公开池口径可替代：东财 push2ex ZT/ZB/DT + lbc
   梯队，adapter-mapped 不冒充后端回包/内部池；公开端点
   无开放授权明示，授权边界须中央确认。裁决通过四号销账。
B. 不裁决公开口径：后端同形状供给（backendSupplyById）
   过同门后销账，供给形状见模块头注。

## 验证

- 新增永久回归 `muse-review02-05-adjudication.test.mjs` 5/5：
  公开完整证据四候选、缺完整性 last-step、池不完整/梯队
  串档 conflict、后端供给更强候选/双供不一致 conflict、
  闭环组装携带裁决。
- 关联 review-closure-09 + 12-public-supply103 合跑 12/12；
  架构门禁 13/13。

## 如实口径

- 销账候选 4（REVIEW02/03/04/05），正式销账 0，326 还剩
  326 项（中央裁决后更新），签收 453/1229 新增 0。
- 未验：中央口径/授权裁决、后端真实供给、盘中、真机、
  浏览器实点取数（CORS）。

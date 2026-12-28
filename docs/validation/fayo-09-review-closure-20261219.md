# 09 闭环机制：REVIEW01–13/C23 逐号组装（2026-12-19）

范围：#1149 本地源，未推送、未合并、未部署、零新增费用。
绑定原始编号不换任务：REVIEW01–13 + C23 共 14 号。

## 组装（局部成果集中闭环）

- 新增 `V6_BO/public/nova/muse-review-closure-09.mjs`：
  公开真实供数（`fetchP1aPublicSupply`，腾讯扫描广度、东财
  push2ex 涨停/炸板/跌停池、连板 lbc、行业聚合、龙头榜，
  adapter-mapped 标注）+ 宿主内部账本直供
  `internalSupplyById`（缺供不自产）+ pick-review 五期限
  绩效（首次提示凭据门）→ `dispatchP1a` 唯一判定真源逐号
  核证据 → 三类分列 evidence-complete / last-step /
  external，逐号 source/missing/conflicts/解除条件。
- 正式页 `muse-live.html` secReview 新增逐号闭环区：
  「取公开供数逐号闭环」按钮真取组装展示，内部供数认宿主
  `window.__FAYO_REVIEW_SUPPLY__`，pick-review 认留存回包；
  身份/交易日失效清旧，代际防慢旧覆盖。

## 真实运行证据（2026-12-18 公开值实取，源失败 0）

- 证据齐备候选 3：REVIEW01（腾讯扫描广度 ready）、
  REVIEW06（行业聚合 ready，caliber=industry 不冒充题材）、
  REVIEW07（龙头榜 ready）。候选非正式签收，
  countsAsReal=false，326 不在此改数。
- 只差最后一步 4：REVIEW02 涨停池 / REVIEW03 炸板池 /
  REVIEW04 跌停 / REVIEW05 连板梯队，字段齐备无缺失冲突，
  规格判定封顶 partial。最后一步二选一：中央裁决公开池
  口径可替代，或后端路由回包供给转 ready。
- 外部/内部账本 7：REVIEW08 竞价复盘内部归档
  （/api/auction-review 登录回包）；REVIEW09 选股分母/命中、
  REVIEW10 cohort、REVIEW11 策略样本、REVIEW12 明日计划、
  REVIEW13 历史档案均为内部账本真值，公开行情不得反推，
  解除字段逐项在模块 EXTERNAL 表；C23 首次提示凭据
  （freezeHash+首次提示时点+价+changeBasis）缺失列外部，
  pick-review 后端补字段契约解除。
- 内部供数注入验证：REVIEW09/11/12 供齐字段即转证据齐备
  候选（判定 ok 封顶原因明示）；REVIEW10 缺字段列
  last-step 逐项 missing。

## 验证

- 新增永久回归 `muse-review-closure-09.test.mjs` 4/4：
  公开供数三类分列、内部供数转候选/缺字段最后一步、
  C23 无凭据外部、本页接线守卫。
- 架构门禁 `muse-architecture-convergence` 13/13
  （判定真源实调用 payloadRejection）。
- 关联 live-ui-restore 1 项失败为并行线新增「飞书五类」
  二级目录未同步断言，非本批，已如实登记待中央攒批复跑。

## 如实口径

- 真正完整（正式签收）新增 0；证据齐备候选 3、最后一步
  4、外部 7。326 还剩 326 项，签收 453/1229 新增 0，
  不虚报。候选转完整须中央裁决公开口径/主工程签收。
- 未验：浏览器实点取数（CORS）、真机、盘中、登录回包
  逐号、内部账本真实供给。

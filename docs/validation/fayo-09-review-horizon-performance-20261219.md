# 09 再下一波：五期限绩效面接本页（2026-12-19）

范围：#1149 本地源，未推送、未合并、未部署。326 转完整 0、还剩
326 项，签收 453/1229 新增 0，不虚报。

## 原断点（探针复现）

- `muse-live.html` 复盘区只有 REVIEW01–13 逐项面，明示「五期限
  绩效面与独立复盘页仍未接通」；pick-review 回包仅核心链点击时
  edit 取数、本区未留存，绩效无展示面。
- `extractC23`（batch71-line06）对无首次提示凭据的 observed
  `windows[].change` 照计，且同 code 不同 freezeHash 行按 code
  去重丢弃（探针：两行同 code 异 freezeHash 只剩一行，change=50
  无凭据照显 observed）——提示前涨幅可能混入历史绩效。

## 本波实现

- 新增 `V6_BO/public/nova/muse-review-horizon-performance.mjs`
  （接判定真源 `payloadRejection`/`simulatedMarker` 实调用）：
  T+1/3/5/10/20 逐期限样本数/均值/中位/胜率（change>0）/零变化，
  未到期 pending、无法估值 unvaluable、缺窗 missing、冲突
  conflict、无凭据剔除、重复分列计数，样本为 0 恒未判定不填零，
  `countsAsReal=false`，不下健康/失效结论。
- 首次提示凭据门：样本进分母须同时带齐 freezeHash、首次提示
  时点（firstSignalAt/firstPromptAt/confirmedAt 显式字段，可解析
  且不晚于 asOf/今日）、首次提示价（firstSignalPrice/
  firstPromptPrice/freezePrice/entryPrice 正有限数；
  `rows[].price` 最新/收盘未分不冒充）、涨跌幅起点申报
  changeBasis ∈ {from-first-signal, first-signal, post-signal}。
  缺一即未判定剔除并计数，不默认 change 已剔除提示前涨幅。
  同 code 不同 freezeHash 分别计；同 code|freezeHash 同期限同值
  去重、异值整键冲突剔除；串日 dayMismatch、模拟/被拒信封整组
  未判定；change 域外（<-100 或 >10000）按无法估值。
- 本页接线 `muse-live.html`：secReview 新增五期限绩效区
  （`outReviewPerf` + 只读刷新按钮 `btnReviewPerf`，edit 路由经
  apiGet 权限守卫，查看/未知角色不发请求）；核心链点击取到的
  pick-review 留存 `lastPickReview`（含 day/role）供本面渲染；
  身份失效 clearAll 与派生失效 invalidateDerived 同步清留存并
  重渲染未判定，代际 `gen.reviewPerf` 防慢旧覆盖；CENTER_WIRING
  复盘缺口与区内文案同步更新（独立复盘页仍未接通如实保留）。

## 验证

- 新增永久回归 `V6_BO/test/muse-review-horizon-performance-09.test.mjs`
  6/6：无凭据剔除、起点未申报剔除、五期限统计与分列、同股异
  冻结分别计/同键冲突、未来凭据/畸形时点/price 冒充/串日/模拟
  未判定、本页接线静态守卫。
- 关联回归：live-ui-restore + live-formal-entry +
  326-module12-review-learning + architecture-convergence 21/21；
  batch71-line06 + batch83-architecture-wiring 19/19。

## 未验 / 待中央

- 真实 pick-review 登录回包未验：后端 rows 是否已带首次提示
  时点/价/changeBasis 未知，未带则本面如实全未判定（需主工程
  后端补字段契约）；真实样本量、盘中、真机双端未验。
- 候选页无 secReview，未同步（本页口径）；统一攒批推送归中央。

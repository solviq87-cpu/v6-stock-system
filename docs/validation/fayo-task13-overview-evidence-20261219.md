# 任务13：145闭环候选入口D项/40卡证据缺口展示接线（2026-12-19）

#1149 本地源，未推送、未合并、未部署、不签收。未调用付费 API。

## 核查结论（先分清已做/残留）

- D1–D6 此前已收口：D1 经 `createLiveEntryMount({getCtx:checkCtx})`
  派发带 `{now,tradeDay,roster}`；D2–D6 有专项
  `muse-candidate-entry-d2d6` 复跑。单卡证据缺口此前已接
  `evidenceDisplay/formatEvidenceDisplay`。
- 本轮残留：40 卡总览（btnCardAll）逐卡只有 P2-A52 本卡结论，
  无证据 verdict、无缺契约字段/note未见/无契约路由缺口列，
  表头无缺口汇总——总览看不出哪卡缺什么证据。

## 本轮接线（只改相关+测试）

- `V6_BO/public/nova/muse-candidate.html` 总览循环逐卡调用与单卡
  同源的 `evidenceDisplay(cardId, payload, {role:sessionRole??'view'})`，
  新增两列「证据verdict」「证据缺口（逐项列名，截断报总数）」
  （`formatEvidenceDisplay(ev,{limit:4})`，只记名不记值，
  拒绝字段不计证据、skipped 不计完成口径不变）；
  表头加汇总计数（缺契约字段卡数/项数、字段异常、拒绝载荷字段、
  note未见、含无契约字段路由卡数，逐卡实例、共享路由重复计数
  明示）；区文案同步。证据 verdict 与 P2-A52 本卡结论分列、
  互不升级；`responseVerified=false` 不变。
- 新增专项 `V6_BO/test/muse-candidate-overview-evidence.test.mjs`：
  候选页真实 onclick（假 DOM+fetch 桩，合成空回包），40 行、
  汇总与 `evidenceDisplay` 真源逐卡对账、C01 缺字段列名截断报
  总数、C04 note未见、C20 无证据、C36 本地、改输入清总览。

## 实测

- 专项 1/1；相关回归 16/16（d2d6 4 + evidence-display 4 +
  batch76-candidate-hub + live-entry）。候选页模块脚本
  `node --check` 通过。未跑全量（并行线同目录改动中，
  全量由统一代理攒批时跑）。

## 分开统计与剩余

- 145 仍 partial 封顶、可自主转完整 0/145 不变（转完整条件见
  `fayo-145-complete-conditions-20261219.md`，全卡外部/裁决）；
  40 卡 `responseVerified` 0/40；正式签收 453/1229，新增 0。
- 未验：真实回包逐卡、正式入口挂载、真机双端、自然盘中、
  飞书实发、真实写闭环。

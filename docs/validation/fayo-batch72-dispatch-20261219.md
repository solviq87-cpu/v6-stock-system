# batch72 新模块接派发/正式入口离线集成（2026-12-19）

十路并行适配 + 中央 hub 单次攒批推送草稿 PR #1149 同一分支
`feat/muse-frontend-wiring-20261218`。未合并 dev、未部署、未操作真实账户、
未发真实通知、零新增费用。明细 batch72-line01..10-20261219.md。

## 分开统计
- 专项测试：1131/1131 全量复跑（batch71 为 1003，新增 128，fail/cancelled 0）。
- 1229 分布：full 37 / partial 715 / generic 0 / missing 477（未变）。
- 真实业务签收：453/1229，本批新增 0。不申请交付/签收，干净轮次仍 0。

## 编号与业务（partial 内部接线，不升级层级）
- 中央 hub `muse-batch72-dispatch.mjs`：wire10 信封 prepare 前置，
  wire01 classify10 / wire02 evidence13 / wire03 FN038·FN043·FN046+study17+动作回读 /
  wire05 雷达研究8 / wire07 C03·EV08·EV09·EV10·EV12 按 id 精确派发；
  wire04 策略健康复算、wire06 C23/FN098/C21 证据段、wire08 FD9 定键、
  wire09 写守卫工厂经 hub 再导出供正式入口集成。
- 未知编号 fail-closed，结果封顶 partial，异常不抛；8 个 wire 模块中央补接
  判定真源 payloadRejection，hub 弱 ok 判定经架构门禁拦截后修正。
- 关键如实结论：核心链 reviewReturns 裸数组无逐样本溯源，健康只能
  unknown-no-provenance；EV10 invalidatedCount 仍被共享 gate 误杀待中央豁免；
  FN080 等信封重名 prepare 通过但共享旧 gate 仍误杀，以 blockedBy 暴露不洗白。

## 剩余缺陷/外部项
- hub 未接正式入口 dispatch423/semantics 共享派发（改共享层须主工程集成后
  原反例复跑）；真实回包逐卡、契约词表、RT095、真机、盘中、飞书、写实调、
  全量回归与正式签收归主工程/外部。旧登记缺陷 12 项口径未变。

## API 消耗（gpt-5.6-sol，十线+中央）
7010+9154+13736+29820+7150+15869+16992+15384+9692+17511+310 = 142628 tokens。

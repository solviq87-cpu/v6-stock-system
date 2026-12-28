# 绯曜 FAYO 前端接线第十批 · 20261218

基线：#1148 09c1545（19:55 交接，正式签收 451/1229 为主工程签收，未重复）× #1149 200d234。
按主工程 19:09 优先项整改：C01/12 诊断负结果、C03 通用缺档状态、C06 fourteenReview、C24/40 mode 与 date。

## 本批完成（我方文件）

- 新增 `muse-wiring-batch10.mjs` 纯函数专用读数：
  - `diagView`：/api/diag ok=false 且 financial.error 明确时分区显示，其余分区照常可读，不全局吞错。
  - `poolGenericState`：C03 通用查询与 poolBoard 共用判据（锁定 > 缺档/未就绪 > 真实空池），freezeUnavailable 不再报数据正常，缺档 count=null。
  - `fourteenView`：C06 fourteenReview 逐项 i/name/val/note，unknown 优先于 ok，核 tradeDate/quoteRecordId/quoteAt/receivedAt/evaluatedAt/evaluatorVersion，标注收盘复算。
  - `strategy36View`：C29 目录与 result.evaluations 分列，checks 逐项 field/op/threshold/unit/value/pass/evidence/missing，insufficient_data=未判定，研究只读。
  - `evidenceUrl`：C24/C40 templates 不传 symbol、evidence-gaps 传 symbol、signals 传 code+date 各一次，参数校验；C26 observations 带 provider=tencent。
  - `paperView`：C10/C27 双账户 pool/pre，仅 accounting reconciled 且 accountId 一致时核对金额与 checkedAt/revision/fingerprint，否则金额留空显 reason。
  - `scalarRows`：无字段契约卡（C04/10/19/20/21/22/26/27/29/30/32/35/39 等）按实际回包标量展示专用读数，缺失显 —，不把字段缺失显示成成功。
- `muse-wiring-cards.mjs`：通用查询 routeStates 接入上述判据（diag/七池路由）。
- 预览页新增第十批专用读数区；字段表无契约时走 scalarRows 实际回包展示。编辑路由查看者不请求，预览继续禁写。

## 四态更新（P3）

- 已完成（前端）：35/40 卡可实际查询 + 上述专用读数；C36 本地偏好。
- 待验证：桌面/390 真实点击、三股连切、390 横溢复测（主工程联检，本地无浏览器不冒充）。
- 待后台：29 条写/敏感/待契约路由（清单见第九批文档）、写闭环开启、逐卡正式验收与全量回归（主工程）。
- 未开发（前端）：C14/C28/C31/C34 敏感/写卡实调（按原受控操作，不为凑数开放）。

## 测试与消耗

- 专项测试 49/49 通过（含第十批 7 项），预览脚本语法检查通过，未跑全量（归主工程）。
- API：gpt-5.6-sol 2 次共 8,703 tokens（首调 6,342 推理耗尽空返回弃用；次调 2,361 产出经审查修正路由契约后收录），未用低档模型。

## 待集成

可独立完成项已推进至上述边界，进入待集成状态：剩余依赖主工程联检反馈、契约补齐与写开启授权。有反馈即跟批整改，不无效重复消耗。

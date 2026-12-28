# 架构收敛第二轮凭据（2026-12-18）

基线 9cc4488（架构根因轮），同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收。
红方独立审查（不复用蓝方测试）发现致命 2、高 6，本轮整改后干净轮次归零（仍 0）。

## 真正解决
1. 回包信封 schema（muse-wiring-envelope.mjs 单一真源）：形态/类型/矛盾
   （归一化重复键 ok:true+OK:false）/total-count 与全部数组矛盾/日期类型/
   深嵌超限统一 invalid，业务拒绝 rejected；ack 正向证据收紧
   （pending/queued/simulated/dryRun/applied:false 不算成功）。
2. 写后置条件：每路由语义核对（持仓数量/账户绑定、删除须有可识别集合
   才算缺席、关注开关矛盾、模拟盘账户状态、revision 必须推进、提醒/设备/
   待审批缺席证据、回测结果非负面）；verify 回调不能覆盖后置条件失败；
   writeReadback 同口径收敛（回读业务拒绝 verify 不能救活）。
3. executor 会话信任：会话须经服务端 registerTrustedSession 登记才可信，
   自造对象拒绝；revoked 变体、缺 sub/过期拒绝；自报角色与会话不一致
   零调用拒绝；结果带 trusted 标志；inFlight 键含 sub；调用方
   idempotencyKey 正确透传不再被多余字段拒绝。
4. 跨进程原子占键（server/muse-atomic-claim.mjs）：临时文件写完整后
   link() 原子发布无空窗；损坏/伪造占位 mtime 宽限期不偷；过期 rename
   抢回收；0600 权限、元数据大小上限、Unicode NFC 键归一。
   注：模块尚未接线到 executeWrite（进程内 Set 仍在），集成时由主工程注入。
5. semantics 入口 gate：归一化键名全集信封校验（OK/Error/全角/零宽/
   denied/failed/statusCode/ret 等）、包装层 data/result 拒绝、身份串项
   变体拒绝；args 数组路径同样过 gate；业务行内字段不误伤。

## 跑通（分开统计）
- 专项测试：425/425（418 + 7 永久回归 muse-closure-batch13.test.mjs，
  含跨进程占键子进程实测）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、
  盘中、飞书、写闭环实调未验；原子占键未接线。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 连续两轮独立无新致命/高风险未达成（本轮红方发现新致命/高风险，归零）。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调；getter 翻转类非 JSON 威胁未全防。
- D24、453 逐条清单不在本仓、真实凭据核查、自然盘中、真机、
  正式签收与集成归主工程。

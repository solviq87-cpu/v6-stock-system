# 实质开发整改第三批（2026-12-18 晚）

口径：不申请交付、不正式签收；正式签收仍 453/1229（主工程），本批新增签收 0。
范围：partial715 中可独立补闭环部分，按风险/模块批量。

## 真正解决
1. **FD 逐卡**（`V6_BO/public/nova/muse-closure-batch3.mjs`）：40 卡按 routes
   绑定 268 条字段契约逐卡校验（类型/值域/跨字段复核复用 field-semantics
   真源）；23 卡有字段绑定、17 卡为 0 如实列出不虚构；无回包全 missing、
   业务拒绝 rejected、全部通过也只到 partial。
2. **真实回包模拟契约核**：`simulateContract` 恒 simulated=true、
   countsAsReal=false，模拟只验契约形状不冒充真实回包；真实回包走同一
   `validateCardPayload` 入口逐卡核。
3. **写闭环隔离**：`createIsolatedWriteLoop` 二次确认 + planWrite 真源 +
   幂等键（重放不重执行、同键异载荷 conflict）+ 回读严格核对
   （不一致 readback-mismatch 不报成功）；apply/readback 隔离注入，
   未注入显 missing 不假执行；不发真实请求、不碰真实账户。
4. **正式入口集成候选**：`candidateEntryPlan` 市场→股票池→个股→K线依据
   四步路由/权限/跳过原因/FD 字段数清单，productionSwitch=false，
   供主工程集成，不切生产入口；候选页新增 FD 逐卡校验面板挂载。
5. **RT095 口径如实**：期望 V 与现行 EDIT_ONLY 冲突，`rt095Status` 恒报
   conflict-pending-main，安全优先不放开、不计已解决，待主工程裁决。

## 实际跑通
全专项 `node --test V6_BO/test/*.test.mjs` **356/356 通过**
（新增 `muse-closure-batch3.test.mjs` 6 条永久回归）。
未做真实回包、真机双端、后端写实调、盘中/飞书。

## 剩余重大缺陷
- partial715 真实回包逐卡验收、真机、盘中、飞书实发、写闭环实调未验。
- 17 卡无字段绑定待主工程补契约；RT095 待裁决；正式入口集成与签收归主工程。
- 连续两轮红蓝无新致命/高风险未达成，不申请交付。

## 无法独立解决
D24 外部阻断、453 逐条清单不在本仓、真实凭据核查、自然盘中、
真机、正式签收与集成归主工程。

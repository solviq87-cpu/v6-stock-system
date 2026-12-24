# 326 波06 字段供数·后端类 B4（2026-12-19 晚）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149，
> 未合并、未部署、未推送、零新增费用、不签收、不申请交付。
> 只改 owner 模块 `muse-backend-producers` + 自己专项测试 + 本凭据；
> 未碰中央文件（live-entry / integration-hub / dispatch-truth /
> muse-live.html），未碰 05 路 producer-feed / fdget158。

## 本路覆盖（B4 45 中后端类 24 条）

权限配置 16（FD048-053 lock/status、FD077-079 lock/phone、
FD080-084 lock/devices、FD259/260 config）+ 配置对象 2
（FD262 cfgSet / FD263 cfgRange）+ 对象契约 3（FD006 financial /
FD149 closeSession / FD150 closeSession.cards）+ 持仓 2
（FD101 items / FD105 summary.market）+ 推送 1（FD013 log）= 24。
FD261 属 C3 内键（15 路）、FD158 复盘窗归行情/归档路，不重复计数。
其余 B4 21 条（行情/候选/信号/关注/模板/政策）归 05 路。

## 改动

`V6_BO/public/nova/muse-backend-producers.mjs`（1286→1721 行）：

1. **新增逐条翻译器** `translateBackendRoutes(payloadByRoute, opts)`
   + `B4_BACKEND_GROUPS` / `B4_BACKEND_IDS`（24 条登记不重）：
   输入真实路由回包形状，逐条输出
   `{id, route, path, state, value, issues, source}`，
   state ∈ supplied / supplied-null / supplied-empty / partial /
   missing / invalid / rejected，source ∈ route-payload /
   derived-from-route / absent。
   - 缺回包/缺键记 missing 绝不造值（空输入 24 条全 missing）；
   - 拒绝/模拟信封（判定真源 `payloadRejection`/`simulatedMarker`）
     整路由 rejected，字段不采；嵌套 `financial.error` 亦
     fail-closed rejected，与 complex52 同口径不绕守卫；
   - null 合契约（financial/closeSession/role/boundPhone/masked/
     summary.market）记 supplied-null 与缺失分开；
     closeSession=null 时 FD150 记 missing 不造空 cards；
   - 空数组（devices/holdings/push-log/cards）记 supplied-empty，
     不冒充有数据；closeSession 无 tradeDate 子键记 missing 待样本；
   - 一致性逐条核：hasBoundPhone/bound 与掩码互斥、ownershipVerified
     恒 false（回包自称 true 记 invalid 不采信）、writable 与
     role/revision 派生冲突、cfgSet 超 cfgRange、summary.market 与
     行市值复算不一致、push-log shown/count/sentToday 对账、
     devices id 重复/role 非法/ts 未来/idleLeftHours 复算不一致；
   - summary.market 缺失时由行市值/qty×price 复算并标
     derived-from-route；summary.market=null 为回包明示估值未齐，
     不以派生值覆盖；
   - 敏感值不回显：未脱敏手机号 invalid 且 value 只回 `***`；
     cfgSet/cfgRange/financial/cards 内敏感键剥离并登记 invalid。
   - `countsAsReal/responseVerified/success` 恒 false，
     `formallyAcceptedNew` 恒 0：形状供数成立 ≠ 真实回包已验。
2. **生产者直收路由形状**（此前只认内部键名，真回包喂进来会丢字段）：
   - `lockStatus` 接受路由 `boundPhone` 掩码；hasBoundPhone=false
     却带号码记冲突；
   - `lockPhone` 掩码校验 + bound/masked 冲突 + ownershipVerified
     自称 true 记缺失；
   - `lockDevices` 接受 `{items, viewIdleHours}` 单参路由形状；
     role 非法/id 重复/ts 未来逐项登记（此前 role 静默 null）；
     idleLeftHours 无 now 时保留路由原值、有 now 复算并核对；
   - `configProjection` 接受路由 `writable` 真值（role 未知不再
     默认 false 冒充只读，role 已知派生并核冲突）；
     **cfgSet/cfgRange 不再原样透传**，敏感键剥离（堵口令/令牌
     随投影出包）；
   - `holdingsMarket` 负 qty/非正 price/负市值行不求和。

## 测试（实测）

- 本路专项 `node --test V6_BO/test/muse-backend-producers.test.mjs`：
  **19/19 pass**（原 13 + 新增 wave06 6 组：24 条全 supplied、
  缺回包不造、拒绝信封+明文不回显、config 敏感/writable 冲突+
  holdings 对账派生、生产者直收路由形状、空数组/null/partial 边界）。
- 关联消费方同跑（backend-producers + producer-feed + complex52）：
  40 项 39 pass，1 项 producer-feed「旧行情 stale」失败——
  该文件为 05 路并行在改（实测 mtime 14:19 UTC 仍在落地，
  其间 complex52 一度语法错误后恢复），失败与本路文件无关；
  30 秒后复跑 producer-feed 10 项 8 pass（并行未收口）。
  待中央攒批全量回归时复核，不在本路越界修 05 路文件。
- 全量回归未跑（中央串行攒批门禁），本路未推送。

## 剩余 / 阻断

- **转完整 0/24（本路），326 剩余不变；正式签收 453/1229 新增 0。**
  本路只补「路由回包形状→逐条供数翻译」一环，24 条真实供数仍须
  登录会话真实回包注入（lock/config/holdings/push-log/diag/state
  六路由）逐条复跑 + 中央裁决；合成形状样本只到候选。
- 中央集成需求（只提不直改）：`translateBackendRoutes` 尚未接
  live-entry/hub 正式入口；接线时把登录回包 payloadByRoute 喂入，
  supplied 逐条与 complex52 深消费 consumed 对账后再议候选。
- FD006/FD149/FD150 对象内键真值仍待后端样本（financial 子键、
  closeSession 除 tradeDate/cards 外子键无依据不臆造）。
- FD013 受理≠实收：log 供数成立不证明飞书实发，终端确认另验。

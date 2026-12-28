# P2-B69 权限契约可自主项清仓（2026-12-19，本地未推送）

范围：390 还需开发中 P2-B69（中等 61 + 复杂 8）。依据
`p2b-classification-guard-20261219.md` 与 p2bp3 line01–04。
口径不变：不扩前端白名单（`permissionFor` 未改）、不放开 RT095、
不把 T 字母等同 edit、不开预认证匿名入口、合法最高 partial
（ok 恒 false、acceptance 恒 not-formally-accepted）、不签收。

## 完成（可自主 51，中等 61 中）

共享派发 `dispatchIntegrated` 不再整批拦截中等项，改走逐条契约
`p2bContract`（`muse-p2b-permission-guard.mjs`，route=`p2b-contract`）：

- 路由类 29（RT073/016/003/019/049/105/088/072/081/082/017/018/
  078/079/091/092/005/009/029/032/033/035/053/054/055/056/097/
  098/102）：逐条 route+method+期望字母表（台账标题口径），核
  route 串项、method 非字符串、角色（E 须 edit、M 读 view 可达）、
  sessionRole 一致、authenticated、自报 executed。edit 合法但未入
  白名单如实 partial 并标 `whitelisted:false/pendingBackend:true`，
  不批量加白名单（release/source/auth 写路由同口径）。
- 专用路由 2（RT077/RT103）：业务参数域（观察 code/source/时点；
  测试推送 channel/confirm/幂等键/claimSent 须回执），method
  非字符串拒绝（修 mod050810 String() 强转口径差）。
- 动作类 11（FN051/052/054/056/057/058/059/060/061/062/064）：
  action/route/method 串项、edit 门（源码读同口径）、逐条参数域
  （受控源码解码后白名单路径、审批 decision、完整 deviceId、
  purpose+ticket、脱敏 masked、cfg 值域、sourceSave 受控 path+
  sha256）；明文口令入参拒绝不回显；confirm 过期/空 nonce 拒绝
  （重放账本归后端，`pendingStepUp:true` 如实标注）。
- 自定义 3（C14/C34/C35）：C14 须完整三步顺序（空/缺/乱序拒绝，
  严于底层前缀口径）、C34 受控路径、C35 非空 requests 且不入队。
- SYS/报告/状态 6（SYS11/25/26/27、REPORT09、STATE07）：值域与
  证据绑定——SYS11 心跳时点合法、SYS25 会话隔离+主体绑定、
  SYS26 设备隔离+decision、SYS27 完整 deviceId 字符串、
  REPORT09 四域各恰一条且须 evidenceRef+at（自报 passed 不过）、
  STATE07 拒绝证据窄豁免后全链 trace 校验。合法拒绝证据
  （decision=denied 等）不再被判定真源误杀，其余字段仍全量过闸。

接线计数：P2-B134 = 守卫 65 + 契约 51 + 阻断 18；
`P2B_WIRING.blockedRemaining` 69 → 18。

## 剩余 18（非自主，fail-closed 结构化拦截）

- T 字母 3（RT094/RT027/RT028）：字母定义待主工程裁决，
  `pending:'letter-definition'`，edit 合法路由亦不放行。
- 预认证 7（FN068/069/070/071/073/074/075）：参数域先核，
  域对亦拦截，`pending:'preauth-entry'`——窄入口须限速/一次性
  票据/用途绑定/后端鉴权承接，不借 edit 门控冒充登录前可达。
- 复杂 8（RT095 + A 类 RT030/031/034/036/037/038/039）：
  RT095 V/E 冲突待裁决（view/edit 均不放开），A 类待字母定义
  与预认证承接面。

另：51 条 partial 仍含后端权限/真实回包/正式入口/写闭环/
step-up 后端绑定/全量回归/正式签收未验，不计完成、不计签收；
390 口径下本批只清「契约接线」层，签收仍 453/1229 新增 0。

## 测试（专项）

- `muse-integration-hub-p2b`（重写）：134 全覆盖自报 executed
  不放行；51 条合法载荷逐条 partial；29 组反例 fail-closed；
  18 条剩余拦截含 RT095/T/预认证原反例。
- 相关专项：hub-p2b + p2b-guard + batch70 权限 + batch83/84 +
  p1a/p1b/p3bc 派发 60/60；semantics 四份 + 架构收敛 134/134。
- 本地全量 1397/1398，唯一 fail 为并行线 `muse-backend-gaps`
  FN100 缺陷探针断言过期（knownDefectsOpen 期望 1 实际 0，
  与本批 P2-B 无关，未擅改对方文件）。

## 文件

- `V6_BO/public/nova/muse-p2b-permission-guard.mjs`（新增契约层）
- `V6_BO/public/nova/muse-integration-hub.mjs`（派发接线+计数）
- `V6_BO/test/muse-integration-hub-p2b.test.mjs`（专项重写）
- 本文件。未推送、未合并、未部署、零新增费用；API 消耗 0
  （本地实施，未调用 gpt-5.6-sol）。

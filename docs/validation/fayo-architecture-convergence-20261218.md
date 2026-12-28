# 架构根因轮整改凭据（2026-12-18）

基线 59419b17（第十二批）+ cd48f389，同一分支
feat/muse-frontend-wiring-20261218 / PR #1149，不合并、不部署、不申请交付、不签收。
连续多批未收敛，按机制暂停零散补丁，集中架构根因审查。两路红方独立复攻
（不复用蓝方测试）结论均不干净，本轮发现新高风险，干净轮次归零（仍 0）。

## 根因判断
1. 枚举式防御 vs 契约式防御：拒绝/脱敏/权限靠枚举键名与变体，变体空间无界。
2. 同一判定多处重写：候选页/预览页/runtime/handler 口径互斥，页面层不强制走真源。
3. 真源未覆盖：takeover/pipeline/semantics 判定函数自判、透传原始对象泄漏。
4. 写闭环回声匹配 + 无正向 ack + 幂等靠约定；身份/权限靠调用约定。

## 真正解决（架构收敛，非逐点补丁）
1. 判定真源契约化：payloadRejection 键名/值统一归一（大小写/全角/零宽/同形字）、
   递归全部嵌套、中文状态、布尔拒绝标志、getter 抛错降级 error、不可枚举信封键直探；
   契约明确数组行 status/code 为业务行字段不算信封拒绝，行内强标志仍判。
   expired 日期串/ok 成功/error false/ok undefined 不再误报。
2. 真源覆盖全模块：takeover-01..06、pipeline、cards、shell、semantics-423 入口 gate
   全部接判定真源；全仓弱 ok 判定清零；架构测试断言覆盖矩阵防倒退。
3. pipeline 硬门：policy 只能收紧不能放宽、角色缺失默认拒绝、非交易时段阻断、
   池成员/证据/融合/双账拒绝不判 hit、输出整体 stripSensitive。
4. shell 角色只认调用方，回包自报 sessionRole 不授权；收盘档案日期/缺档校验。
5. 脱敏归一：键名 leet/复数/缩写归一、自然语言 password is X、空格卡号、
   二进制不转明文字节、数字型敏感标量全出口脱敏、预览页错误统一 redactText、
   预览 api() 业务拒绝抛错与候选页同口径、mood 渲染前剥离。
6. 权限：pending-list 回读路由入只读表（edit-only），回读不再永远 403；
   rolePermission 归一真源角色，自报 owner 不提权。
7. 写闭环：planWrite per-action 必填+类型+嵌套身份夹带拒绝；executeWrite 正向 ack、
   幂等键（body+header）、规范化去重、回读路由权限校验、克隆前非有限校验；
   隔离写主体必填+ack；服务端 inFlight 按 store 共享、store 故障不穿透；
   低熵密钥拒绝。FRESH 冻结。

## 跑通（分开统计）
- 专项测试：418/418（409 + 9 架构永久回归 muse-architecture-convergence.test.mjs；
  旧夹具按新契约更新：holdings add 须 code、paper toggle 须 accountId、
  隔离写须 subject、shell 角色显式传入、弱密钥夹具更换）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、盘中、
  飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 连续两轮独立无新致命/高风险未达成（本轮发现新高风险，归零）。
- 未收敛项：回包信封 schema 与写后置条件契约（回声匹配假阳/永假）、
  executor 会话信任边界与主体归属绑定、跨进程原子占键、权限 Set 原型绕过
  （同 realm）、semantics 其余模块入口 gate、partial 真实回包逐卡、
  6 卡字段契约、RT095、正式入口集成、真机、盘中/飞书/写闭环实调。
- D24、453 逐条清单不在本仓、真实凭据核查、自然盘中、真机、
  正式签收与集成归主工程。

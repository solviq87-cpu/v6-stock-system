# 第十四轮红蓝对抗 batch26 凭据（2026-12-19）

基线：batch25 650/650。分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不申请交付、不签收。
两路红方独立审查（API sol 反例 + 探针实测，不复用蓝方测试）确认新高风险，干净轮次归零仍 0。

## 红 A 清项（高 6、中 3）
- semanticsEntryGate 数组载荷模拟绕过、pipeline 模拟扫描漏字段与订单 blacklisted 不阻断、强拒绝词表补 quarantined/blacklisted/terminated/circuit-open/overloaded/warming、模拟来源 estimate/generator 漏判、redactText 助记词与 CLI 口令形态、脱敏键 serviceRoleKey/supabaseKey 等。
- 中：uiState 否定权限/Map 行、judgeEvidence 对象形否定依据、信封原型污染键。

## 红 B 清项（高 5、中 8）
- route 装箱对象绕守卫全链字符串快照、verifyToken 二次方耗时改 O(1)、apply 改写 session 身份隔离副本、handler spec getter 翻转单次捕获、executor 抛错 502 state:unknown。
- 中：无 readback 预检拒绝、重复敏感头拒绝、atomic-claim 目录占位回收与键类型、abort 派发前复核、回读权限 POST 前预检、稀疏大 accountIds 先查长度、verify 克隆隔离。

## 测试与统计（分开计）
- 专项测试：新增 batch26a 9 条 + batch26b 13 条；全量 `node --test V6_BO/test/muse-*.test.mjs` **672/672 通过**（650+22，fail/cancelled 0），父级复跑确认。
- 实际功能：仍 partial 联调预览口径，不新增功能完成声称。
- 真实业务签收：453/1229，本批新增 0。
- 干净轮次：仍 0，待下一轮红方独立复攻。

## sol API 消耗
红 A：7666 tokens（含 4385 空返回）。红 B：8490 tokens（含 6392 空返回）。本轮合计 16156 tokens。

## 剩余/无法独立验证
真实回包逐卡、正式入口集成、iOS 真机、盘中、飞书实发、写闭环实调、D24、453 逐条清单未验。source replica/mirror/fallback/model 口径待主工程；redactText 大文本耗时、GET/apply 结果大小上限登记。

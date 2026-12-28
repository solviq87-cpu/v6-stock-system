# 第十五轮红蓝对抗 batch27 凭据（2026-12-19）

基线：batch26 672/672，远端 head `1577800`。分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不申请交付、不签收。
两路红方独立审查（API sol 反例 + node 探针实测，不复用蓝方测试）确认新高风险，干净轮次归零仍 0。

## 红 A 清项（高 4 组、中 3 组）
- 状态类键拒绝漏判：verdict/decision/health/availability/access/permission 及任意 *Status/*State 强拒绝值统一判定，rowRejection 同步；歧义词对后缀键仅信封类前缀判拒绝，缺价等业务口径不误杀。
- 嵌套原型污染：validateEnvelope 任意嵌套层（含数组行）扫描 __proto__/constructor.prototype。
- 数组命名属性绕过：items.denied/ok=false/simulated 等命名属性同口径直探。
- 超大/稀疏集合 DoS：长度 >200000 fail-closed，宽对象 probeKeys 去重改 Set。
- 中：CLI 口令脱敏补 gpg/redis-cli/zip/7z/rar/docker login 及通用长选项；uiState 权限否定值域统一；judgeEvidence/pipeline basis Map/Set 与装箱 op 同口径 unknown。

## 红 B 清项（高 4、中 5）
- permissionFor 类型强转放行：method/route 只认原始字符串，数组路由越权读堵住。
- handler URL 控制字符/空格归一化放行：原始串含控制字符或空格 404。
- 大写幂等头被忽略：头名大小写不敏感取值，AUTHORIZATION 变体全扫描认账且冲突拒绝。
- executor 超大回读挂死（5 万行 46.6s）：apply 结果/回读预扫描上限，超限快速落终态、重放不重执行。
- 中：GET 结果大小上限（超限 502 result-too-large 不截断冒充）；strictReadbackMatch/writeVerification 超大集合预扫描 fail-closed；atomic-claim FIFO 占位按损坏回收；backoff sleep 挂死三路竞速；planWrite getter 翻转快照与超大键 reason 截断。

## 测试与统计（分开计）
- 专项测试：新增 batch27a 7 条 + batch27b 9 条；全量 `node --test V6_BO/test/muse-*.test.mjs` **688/688 通过**（672+16，fail/cancelled 0），父级复跑确认。
- 实际功能：仍 partial 联调预览口径，不新增功能完成声称。
- 真实业务签收：453/1229，本批新增 0。
- 干净轮次：仍 0，待下一轮红方独立复攻。

## sol API 消耗
红 A：7860 tokens（含 4389 空返回）。红 B：11196 tokens（含 7061 空返回）。本轮合计 19056 tokens。

## 剩余/无法独立验证
真实回包逐卡、正式入口集成、iOS 真机、盘中、飞书实发、写闭环实调、D24、453 逐条清单未验。source replica/mirror/fallback/model 口径待主工程；redactText 大文本耗时、宽对象多趟扫描登记；大小上限阈值为主工程集成时按真实回包复测调整项。

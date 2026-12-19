# 第十六轮红方独立对抗 batch28a/b 凭据（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不申请交付、不签收。
基线 batch27 专项 688/688。两路红方独立（API sol 反例/修复设计 + node 探针实测，不复用蓝方旧测试），确认新高风险，干净轮次仍 0。
注：并行核心链线同轮 batch28 已先推（head 231510b）；本凭据为红方线 28a/b，编号并存如实标注。

## 红 A（高 4 组、中 6 组）
- stripSensitive 共享 DAG 指数爆炸 DoS（d16 41s）→ 完成态 WeakMap memo。
- semanticsEntryGate 空数组命名属性（denied/ok=false/simulated）绕过 → 先查拒绝再判 empty。
- 状态键字符串 falsey（status:'0'、verdict:'no' 等）漏判 + outcome/conclusion/*Result 后缀缺失 → 统一判定，row 同步，不误杀 pending/missing 业务口径。
- isReal/real/isProduction/actual/genuine/authentic 明确 false 不判模拟 → 三分支同步判模拟。
- 中：coverage 对象包装与 ack 非标量放行；writePostcondition id '01' vs 1 缺席虚假成功与 prefs 循环/BigInt 崩溃；idempotencyScope DAG/深层 DoS 与隐藏键碰撞；uiState BigInt/Symbol/Map/Set 权限形态；多层编码凭据脱敏泄漏；导出常量可污染与 dedupeMoves 版本碰撞。

## 红 B（高 2、中 3）
- 共享引用 DAG 展开爆炸（预扫描去重、strip/stringify 按展开量爆炸，深度12 GET 5s）→ expandedTooLarge 展开计数 + snapshotExpanded 单遍快照，接入 handler GET/outcome、executor apply/回读、executeWrite ack/回读与正文。
- prune 全表验 MAC 二次方 DoS（1500 条单写约 105ms）→ 先便宜判过期、容量单遍计数，replay 0.5ms。
- 中：handler/executor method/url/route 类型强转放行；超大 headers/url 放大（限 512 条/8192，414）；claim tombstone 无界增长 → prune（retention 对齐幂等 TTL，节流调用）。

## 分开统计
- 专项测试：新增 batch28a 10 条 + batch28b 7 条；父级全量复跑 `node --test V6_BO/test/muse-*.test.mjs` **712/712**（含并行核心链 7 条；688+10+7+7，fail/cancelled 0）。
- 实际功能：仍 partial 联调预览口径，不新增完成声称。
- 真实业务签收：453/1229，本轮新增 0。干净轮次仍 0。

## API sol 消耗
红 A 15038 tokens（含空返回 3387）；红 B 27817 tokens（含空返回 16729）；本轮合计 **42855 tokens**。

## 未解决/待裁决
status/state/result:'none'、live/isLive:false、dataQuality 评分口径待主工程；宽对象多趟扫描、redactText 大文本、大小阈值待真实回包复测；idempotencyScope 超限抛受控错误的呈现、stripSensitive memo 共享引用、claim prune fencing 代次重置待主工程确认；真实回包逐卡、正式入口、真机、盘中、飞书实发、写闭环实调未验。

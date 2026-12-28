# W1 64 条中央快接：守卫 coverage/count 口径裁决准备（2026-12-19）

> 范围：#1149 本地源，只做裁决准备建议，未改代码、未推送、未合并、
> 未部署、不签收。64 = W1 中央快接 `muse-p2a-complex52` 45 条 +
> `muse-p3a-write-closeout`/line09 写守卫 19 条（见
> `fayo-390-schedule-20261219.md` W1、`fayo-390-wiring-map-20261219.md`
> W2/W3）；本文只裁其中 P2-A 45 条被共享守卫 coverage/count 整包
> 阻断的口径，19 条的 ack/回读契约不在本文范围。
> 正式签收仍 453/1229，本文新增 0；接线可达 ≠ 业务完成 ≠ 签收。

## 1. 冲突现状（代码证据）

- P2-A 入口 `consumeComplex52` 对**每条字段所在的整条路由回包**先跑
  `payloadRejection(payload) || simulatedMarker(payload)`，命中即该
  字段记 `blocked` 不消费（`V6_BO/public/nova/muse-p2a-complex52.mjs`
  `consumeComplex52` 内逐 spec 判定）。守卫只返回
  `'rejected'/'locked'/'stale'/'error'` 字符串、无路径/键名，故
  `blocked` 无法区分是真拒绝、模拟、还是下述两类口径冲突。
- coverage：`payloadRejection`（`muse-wiring-state.mjs:380` 起）在
  信封层（顶层/包装键 `data/result/meta/outcome/...`，或键集全为信封
  键且含佐证键的信封形节点）把 `coverage/completeness` 低判
  `rejected`：比率 `<1`、百分比 `(1,100)`、字符串 `'80%'`、
  `coverageRatio:'0.5'` 均拒；`=1` 按比率满格、`>=100` 按百分比满格、
  `>100` 判信封矛盾；`coveragePct` 业务指标明确不入此口径。
  关键放大点：`{coverage:0.9}` 单键对象本身即信封形（`coverage`
  同时在信封键集与佐证键集），所以**任意命名业务子树**如
  `/api/diag` 的 `financial:{coverage:0.9}` 也整包拒绝，连带同路由
  FD004/FD005/FD006 一起 `blocked`（测试锁定：
  `V6_BO/test/muse-p2a-complex52.test.mjs`「financial coverage<1
  触发共享拒绝守卫」）。但 FD006 在注册表仅 `object|null`、现有代码
  依据只有 `financial.error`（`objectRow` FD006 分支、`diagView`
  部分失败口径），**`financial.coverage` 是否为真实后端字段，仓内
  无样本依据**，目前只是合成反例。
- count：同一守卫在信封层判 `total/count` 非非负整数、或
  `total/count < 同层集合行数`（集合键
  `items/rows/list/results/holdings/positions/devices/pending/
  alerts/watchlist/members/bars`）为 `rejected`。P2-A 候选行
  FD140/116/173/178/196/225/243 本已自带同口径复核
  （`candidateRow`：`count/totalSignals < rows.length` 记
  `invalid`），但守卫先行整包阻断，使其实际落 `blocked` 而非
  `invalid`，且同路由其他字段连带受阻（测试锁定：wash-trend
  `count:1, items:2 行` → FD243 `blocked`）。
  `count > 行数` 现行不拒（分页/截断的合法形态，如 matches 的
  `totalSignals + hasMore/nextCursor`）；`log` 不在集合键内，故
  push-log 的 `count/shown` 与 `log` 行数不一致走 `pushLogView`
  的 `countMismatch` 保留原值口径，不被守卫整包杀——同一
  「count≠行数」已有两种处置，取决于集合键名，属口径不一致。
- 两套守卫 coverage 口径不一致：`validateEnvelope`
  （`muse-wiring-envelope.mjs:86` 起，含任意嵌套非行节点）对
  `coverage/completeness` 只判越界 `>100`/非标量（对象包装
  `{pct:50}`）为 `invalid`，**不判低覆盖**；低覆盖拒绝只在
  `payloadRejection`。`semanticsEntryGate` 两者都跑。只改一处
  会留下另一路径的旧口径。
- 爆炸半径：`payloadRejection` 在 `V6_BO/public/nova/` 约 120 个
  文件中被引用，是全仓判定真源；低覆盖/计数矛盾的拒绝行为被
  closure batch20/21/22/28a 等红蓝回归锁定（顶层
  `coverage:0.5/50`、`meta.coverage:'80%'`、`outcome.coverage:50`、
  对象包装低覆盖均须拒）。全局放松等于回退这些已修反例。
- 已有窄豁免先例（可复用、勿新造机制）：信封重名豁免表
  `muse-envelope-collision-table.mjs`——「编号 + 顶层精确字段 +
  值域合法」三重限定才剔除该键过 gate、原 payload 不改、值域外/
  嵌套同名/变体键不豁免；wire07 逐项隔离（单项被拒不连带其余）；
  `diagView` 对 `financial.error` 的分区 `partial`（部分失败不
  整包 error）。三者共同点：**隔离到字段/分区、其余照常全量过
  守卫、被豁免字段由业务层严校验并如实降级**，而非放行。

## 2. 建议口径（待主工程裁决，中央攒批落地）

核心原则：先分清三类语义，不再用一个 `blocked` 吞掉全部；
**信封完整性拒绝维持 fail-closed（不完整就关闭、不报正常），
业务部分数据降级到字段、计数矛盾判字段 invalid**；豁免只走
「路由 + 精确路径 + 值域」窄表，禁止 P2-A 层私自豁免
（`fayo-390-reuse-map-20261219.md` 已定）。

| 情形 | 建议判定 | 说明 |
|---|---|---|
| 顶层/包装层（`data/result/meta/outcome` 等）`coverage/completeness/coverageRatio` 低、字符串低覆盖、对象包装 | 维持整包 `rejected/blocked` | 信封自称不完整，部分数据不得冒充完整；原反例全部保留 |
| 命名业务子树内的 coverage（如确有 `financial.coverage`） | 不整包阻断；该字段记 `partial`（新增/复用降级态，`success/responseVerified` 恒 false），证据记录原值与单位未定标记；同路由其他字段照常判定 | 前置：须先有登录真实 `/api/diag` 样本证明该字段存在且单位（比率 0–1 还是百分比 0–100）明确；无样本不预设豁免，维持现状 `blocked` 并登记待样本 |
| 业务子树 coverage 与 `ok:false/error/locked/stale/simulated` 并存 | 维持整包阻断 | 豁免只隔离 coverage 一个键，其余拒绝信号照常全量（同碰撞表「剔除后其余过 gate」） |
| `count/total < 同层行数`（候选路由） | 该候选字段 `invalid`（用 `candidateRow` 已有复核），不再整包 `blocked`、不连带同路由其他可独立核验字段 | 前置：后端逐路由确认 count 语义（FD179/197/226/244 的 count、FD170 totalSignals 是否恒为「匹配总数 ≥ 返回行数」）；若某路由 count 实为「本页展示数/去重后数」，该路由单独登记语义表，不全局改判 |
| `count/total > 行数` | 有分页/截断佐证（`hasMore/nextCursor/total` 等）记正常证据；无佐证记字段级 `partial`/截断未知 issue，不报完整 | 防「总数大、行数少」被误读为全集；与 push-log `countMismatch` 保留原值口径对齐为字段级降级 |
| `count/total/revision` 非非负整数、负数、小数、字符串数字 | 维持 `invalid/rejected`，不豁免 | 类型矛盾无业务合法形态 |
| 变体键（`Coverage/COVERAGE`/全角/零宽）、更深嵌套（`financial.sub.coverage`）、非枚举/Symbol 键 | 不豁免，照常守卫 | 同碰撞表口径，防以改名绕过 |
| push-log `count/shown` vs `log` 行数 | 维持字段级 `countMismatch` 降级，不升级为整包拒绝 | 已有口径，不因本次裁决扩大阻断面 |

配套建议（同批做，否则口径落不了地）：

1. 守卫结构化原因：`payloadRejection` 保持字符串兼容返回的同时，
   新增并行诊断（如 `payloadRejectionDetail` 返回
   `{kind, path, key}`），使 `blocked/invalid/partial` 可区分、
   证据可复核；禁止靠字符串猜测冲突类型。
2. 两套守卫对齐：`validateEnvelope` 与 `payloadRejection` 的
   coverage 判定收敛为单一真源（低覆盖只在一处定义、另一处
   引用），`semanticsEntryGate` 与 P2-A 直调路径同结论。
3. 豁免表登记：coverage 窄豁免进碰撞表同类机制，条目写死
   路由 + 精确路径 + 值域 + 降级态；条目外一律 fail-closed。

## 3. 不建议的方案与风险

- **全局放松守卫**（嵌套 coverage 一律忽略、count<行数不拒）：
  回退 batch20–28a 已锁反例，部分数据可冒充完整、截断/重复行
  被计数矛盾掩盖；约 120 个引用文件同批受影响，红蓝干净轮次
  归零风险最高。否决。
- **P2-A 层私自剔除 coverage/count 后过守卫**（strip-and-forget）：
  剔除即丢失「部分数据」信号，字段会被记 `consumed` 冒充完整，
  与碰撞表「剔除后业务层严校验 + 降级」本质不同；且形成第二套
  判定真源、口径漂移。否决。
- **维持现状直接中央 import**：功能上安全，但真实回包只要带
  部分覆盖或计数语义差异，45 条会在真实数据下成片 `blocked`，
  「离线 consumed 45」与真实可达落差被掩盖到验收阶段才暴露；
  且 `blocked` 无原因，逐卡排查成本高。仅可作裁决前的过渡，
  不可作终态口径。
- **为假想字段预设豁免**：`financial.coverage` 无真实样本，
  先豁免等于为不存在的契约开后门，后续同名业务键自动受益。
  必须样本先行。
- **单位含混**：coverage `1` 究竟是比率满格还是百分比 1%，
  现行守卫按满格；若后端实为百分比，`coverage:1` 会被误判
  完整。样本须同时定单位，证据中保留原值不换算冒充。
- **count 语义未定先改判**：若某路由 count 本是展示/去重数，
  把 `count<行数` 改判 invalid 仍是误杀（只是从 blocked 变
  invalid）；语义表未确认前，计数矛盾字段不得计 consumed，
  也不得据此调 390 分桶。

## 4. 落地前置与验收（中央攒批，主工程签收）

前置证据（缺一不落地）：登录真实回包样本——`/api/diag`
（financial 子键全集与 coverage 单位）、候选五路由
（quant-picks/auction-resonance/intraday-strong/wash-trend/
v6/matches 的 count/totalSignals 语义与分页佐证字段）；
样本只登记键名/类型/语义，不回显敏感值。

验收反例（原反例复跑 + 新增，缺一不算过）：

- 保留：顶层 `coverage:0.5/50/'80%'`、`meta/outcome` 低覆盖、
  `coverage:{pct:50}`、`coverageRatio:'0.5'` 仍整包拒绝；
  模拟/锁定/过期包仍 `blocked`。
- 新增：`financial.coverage` 低（样本证实后）→ FD006 `partial`
  且 FD004/FD005 不受连带；同包叠加 `ok:false/error` 仍整包
  阻断；变体键/深嵌套 coverage 不豁免。
- 新增：`count<items` → 候选字段 `invalid`、同路由兄弟字段
  照常；`count>items` 无分页佐证 → 字段级截断未知降级；
  `count` 负数/小数/字符串仍拒。
- 全量回归 + CI 终态（不只跑 P2-A 专项）；`payloadRejection`
  约 120 个引用面的关联测试同批跑。

## 5. 计数与剩余（如实登记）

- 本裁决只影响 W1 64 条中 P2-A 45 条的真实回包可达性判定，
  不改变 390 分桶、不改变正式签收 453/1229（新增 0）、
  干净轮次仍 0。
- 未验：真实回包逐卡（40 卡 responseVerified 现 0/40）、正式
  入口集成、真机双端、自然盘中、飞书实发、写闭环、全量回归
  与 CI 终态，全部归中央攒批/主工程。
- 待主工程拍板两点：① coverage 业务子树降级态用 `partial`
  新态还是复用既有态（影响 byState 统计口径）；② count 语义表
  由后端逐路由确认后，`count<行数` 的 invalid 是否对全部候选
  路由统一适用。

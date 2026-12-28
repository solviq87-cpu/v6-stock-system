# 116 登记三口径中央确认材料（2026-12-20）

只 #1149 本地源，未推送/未合并/未部署，零新增费用。
销账 0，116 与剩余 **307** 交集 0，剩余 307 不变，
正式签收 453/1229 新增 0。本件只把 14/15/16 三口径
时序与证据链一次备齐供中央最终确认，**不擅改任何
计数/登记**；中央拍板后按文末清单一批同步。

## 三口径一句话

- **登记 14**：对账/bulk89 文档时点快照（01:29/01:32），
  未吸收并行裁决。
- **C01 已裁 15**：中央 view3 裁决 01:22 已定
  C01 14→15，登记文档待同步。
- **代码登记 16**：EV14 15→16 裁决 01:34 后代码
  已登记 16（01:37）；但该裁决所称页面实呈现当时
  实际恒 null，01:40 修复后才有实跑证据（探针件）。
  16 是否成立、证据时点如何登记，待中央最终确认。

## 时序与证据链（北京时间 2026-12-20，文件时点）

| 时点 | 件 | 口径/裁决 | 证据 | 回落条件 |
|---|---|---|---|---|
| 01:17 | `fayo-116-view3-packet-20261220.md` | 完整 14，候选 C01/EV14，C36 差最后一步 | 胶囊状态机、89 条五要素派生 | 候选门不过不候选 |
| 01:21 | `fayo-307-accel-batch-queue-20261220.md` | 完整 14、view3 待裁（队列快照） | 307 对账真源 | — |
| 01:22 | `fayo-central-116-view3-ruling-20261220.md` | **C01 选 A 转完整 14→15**；EV14/C36 暂缓 | 新浪三指数原生时点 15:43:57/15:00:03/15:00:03（12-18）建胶囊、切后台旧时点保留；腾讯同日 16:14:27 交叉差 30 分钟（门限 1 小时） | 每次运行四条件全满足否则回落 last-step：状态机回执逐值相等（手填 preserved 布尔不算）、第二源同日 ≤1 小时、恒 adapter-mapped/countsAsReal=false、形状统一（epoch 附出） |
| 01:22 同件 | EV14 暂缓 | 维持候选 | 中央探针：missingItems 对象数组喂 `extractEV14` 得 missing/null，候选门≠规格判定；页面上下文未验 | 解除①字符串形态+extractEV14 ready；②页面错误上下文生产者或正式入口实呈现 |
| 01:27 | `fayo-central-rolling-adjudication-package-20261220.md` | 确认 14→15、EV14/C36 暂缓 | 引用 view3 裁决 | 同上 |
| 01:29 | `fayo-116-complete-reconcile-20261220.md` | **登记 14**（14/7/58/37，候选 C01/EV14，C36 在外部 4） | 口径链 2→4→8→9→12→14 逐号分区 | 未吸收 01:22 裁决，属登记滞后非裁决冲突 |
| 01:32 | `fayo-116-bulk89-review-20261220.md` | 完整 14 不变，候选 7 含 C01/EV14 | 公开 31/31、七池名册 5582 交叉 | 中央不选 A 维持原分区 |
| 01:34 | `fayo-central-ev14-c36-batch-ruling-20261220.md` | **EV14 转完整 15→16**；C36 仍差最后一步 | ①形状硬化：89 条字符串、extractEV14 ready、HTML 4513 字节；②`buildEv14PageContext`+`renderEv14Html` 接 muse-live 审计区+状态面摘要（**当时只有接线，运行恒 null，见下**） | 每次运行：页面审计/解除包真实条目派生、extractEV14 ready、明细对账平；恒 adapter-mapped/countsAsReal=false，否则回落（复裁包 A 口径：回落 external-blocked） |
| 01:34 | `fayo-integration-next11-20261220.md` | complete 14（文档快照三处） | next11 挂载实跑 | 代码现随登记自动 16，文档待同步 |
| 01:36 | `fayo-116-c01-ev14-central-packet-20261220.md` | 登记 14 / C01 已裁 15 / EV14 待裁 15→16，二选一 A/B | C01 回执门+epoch 硬化；EV14 pageContext 门；自认页面运行证据未验 | 与 01:34 裁决并行未互知：其 B「先补页面实跑再复裁」即探针件已补的证据（离线口径） |
| 01:36 | `fayo-central-116-bulk89-candidates-ruling-20261220.md` | 完整 16 不变，EV14 已裁确认不重复计数 | 中央复跑 bulk89+c38+view3 14/14 | FN005/006/008、C38 维持 B，解除条件另列 |
| 01:37 | `muse-116-complete-reconcile.mjs`（代码） | **登记 16**：16/7/57/36，候选只剩 C36，`completeEqualsPublic14=false` | C01 step 14->15 basis=view3 裁决；EV14 step 15->16 basis=ev14-c36 裁决 | 分区由分类表派生扣原归属，防重复；不一致报 inconsistent |
| 01:40 | `fayo-c36-viewport-alt-path-20261220.md` | 完整 16 不变，C36 差最后一步 | 页面自测生产者落地、静态溢出审计干净（非实测） | 真实双视口数值到账同门复裁 |
| 01:40–01:42 | `fayo-116-ev14-page-probe-20261220.md/.mjs/.json` | 修复恒 null 缺陷后两路实跑 ready，供中央复裁 | 合成 89 页面上下文：89 条字符串、五要素、render 8950 字节/89 行；离线真实审计 116 条全 missing→ctx 非 null、116 行、状态面 `ev14={missing:116,extractorState:'ready'}` | 顶层 simulated/ok=false、条目 simulated 仍拦截；全 ready 返回 null 不造缺项；合成/离线不冒充生产正式入口 |
| 01:43 | `fayo-integration-next14-17-116complete16-20261220.md` | 同步登记 14→16 说明 | 对账+next11+next14+next16 9/9、next17+架构 14/14（当时） | 集成≠销账 |

## 关键时点更正（须中央确认登记方式）

01:34 EV14 裁决条件②「正式页实呈现」在裁决时点
不成立：`buildEv14PageContext` 对整包审计跑
`payloadRejection`，真实审计逐条 `ok=false` 被误判
拒绝信封，审计区恒空串、状态面 ev14 恒 null；
合成 items 不带 `ok=false` 才测得过。01:40 修复
（只查信封顶层 simulated/mock/ok/error+全包模拟
标志）后探针两路实跑才有运行证据。故证据链为：
形状①在 01:34 已实、页面②接线在 01:34 已有、
页面运行证据 01:42 才补齐，且为合成/离线探针+
预览入口 muse-live，非生产正式入口、非浏览器
DOM/真机。中央可选（本件不预判）：

- **A 确认 16**：认探针补齐②运行证据，16 成立，
  证据时点按 01:42 登记更正 01:34 表述。
- **B 回落 15**：②须生产正式入口呈现或浏览器
  DOM 实测才算，EV14 回 external-blocked 候选，
  代码登记随裁决回改 15（15/7/58/36）。
- **C 维持 16 附条件**：16 不动，DOM/真机/正式
  入口列未验另计，每次运行门不过回落。

三选下剩余 307、签收 453/1229 均不变，116 与
307 交集 0；完整数增减不扣剩余、不计签收。

## C36 候选现状（一并登记）

- 唯一候选：代码 `CANDIDATE116_IDS=['C36']`；
  分区在 external-blocked（view-device，57 内），
  **不在 last-step 分区 7 内**；裁决文档称「差
  最后一步」为状态描述，与分区名同词不同义，
  待中央确认是否改称或移区（本件不改）。
- 已落地：theme 落盘回读、density 三档控件落盘
  `fayo.muse.density`（01:34）、页面自测生产者
  `measureViewport`+按侧落盘 `fayo.muse.c36Screens`
  +`__FAYO_C36_SCREENS__` 只读面（01:40），证据
  形状与 view3 候选门兼容，`countsAsComplete`
  恒 false；jsdom 类无布局证据已被门拒绝
  （clientWidth=0 返回 null 不造证据）。
- 未到账：真实浏览器/真机手机+桌面双视口实测
  （scrollWidth<=clientWidth+measuredAt、逐元素
  右缘扫描 offenders 为空）+ theme/density 真实
  页面落盘回读。本机 Chromium 被 Hatch WebGL
  域策略拦启动、未绕过，无其他布局引擎，未下载
  外部引擎。解除收窄为：用户手机+桌面各打开
  正式页一次（各点一次深浅色/密度），回读两侧
  overflow=false 后同门复裁，不重复开发。
- 回落：存储抛错/非法值/应用不一致/任一视口
  溢出/缺视口均 last-step 逐项列缺，不假绿；
  syncClaim 恒 false 不声称云同步。

## 文档同步清单（中央拍板后一批更新，本批不擅改）

现行口径须更新（拍板后改数/改述）：
1. `fayo-116-complete-reconcile-20261220.md` 现分布
   14/7/58/37、候选 C01/EV14 → 按确认口径重写
   分布与候选（16 或 15）。
2. `fayo-integration-next11-20261220.md` complete 14
   三处 → 代码现自动随登记，文档改现行值或标注
   时点快照。
3. `fayo-307-accel-batch-queue-20261220.md`「完整
   14、view3 待裁」→ 改确认口径，A1 队列状态同步。
4. `muse-116-bulk89-review.mjs` 字段 `complete14`/
   `BULK89_COMPLETE14`（next9 消费为
   `bulk89Complete14`）实为公开 14 快照、非现行
   完整数 → 改名或加注快照语义，消费者同步；
   本批未改名防擅动接口。

历史时点保留、加标注不改原值：
5. `fayo-116-view3-packet-20261220.md`、
   `fayo-116-bulk89-review-20261220.md`（候选 7）、
   `fayo-central-rolling-adjudication-package-20261220.md`
   （15 口径）→ 标注已被后续裁决 supersede。
6. `fayo-116-c01-ev14-central-packet-20261220.md`
   「EV14 待裁」→ 标注与 01:34 裁决并行、B 选项
   证据已由探针件补（离线口径）。
7. `fayo-central-ev14-c36-batch-ruling-20261220.md`
   「正式页实呈现」→ 按中央选择 A/B/C 登记时点
   更正（01:34 恒 null、01:42 探针补证），不改
   裁决原文事实。

已一致、无须改：代码登记（16 口径下）、
bulk89 候选裁决、integration-next14-17、C36
替代路径、EV14 探针件；若选 B 回落 15，代码
登记与上述 16 表述一并回改。

## 本批复跑验证（登记一致性）

- 探针脚本复跑 exit 0，输出与登记 JSON 逐字一致；
  合成 89 extractorState=ready，离线真实审计
  ready，registrationInconsistency 如实登记。
- `reconcile116Complete()` 实跑：reconciled，
  16/7/57/36 合计 116 唯一，候选 [C36]，C36 在
  external-blocked 不在 last-step，inconsistencies
  空，remaining 307/delta 0/signoffDelta 0/交集 0。
- 专项合跑 46/47 pass（ev14-probe+view3+complete-
  reconcile+bulk89+c36-closure+c36-selfmeasure+
  closure116+internal-truth-unlock 全过；架构门禁
  1 fail 为并行线 01:45 新模块
  `muse-page-replay10-producer.mjs` 死 import
  payloadRejection，非本批文件、未擅改，登记待
  其线修复）。
- 本批改动文件：仅本材料。无代码改动、无计数
  改动。API 消耗 0（未调用付费 API）。

## 新增验收候选/剩余/关键阻塞

- 新增验收候选：三口径时序证据链供中央最终确认
  14/15/16（A/B/C 三选）；C36 维持唯一候选。
  本批销账 0、转完整 0。
- 剩余 **307** 不变，116 与 307 交集 0。
- 关键阻塞/未验：中央对 EV14 16 的最终确认及
  证据时点登记；生产正式入口呈现、浏览器 DOM/
  真机双视口（EV14 与 C36 共用）、C36 真实页面
  偏好落盘回读、C01 后端快照登录回包与真机切
  后台、盘中、授权明示；架构门禁并行线死
  import 待其线修复后复绿。

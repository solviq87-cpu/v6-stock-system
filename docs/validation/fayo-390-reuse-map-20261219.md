# 390 各桶已有模块与复用映射（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，只盘点、不改代码。
> 390 口径（晚间凭据 `fayo-1229-progress-20261219-evening.md`）：
> P1-A43 + P1-B113 + P2-A52 + P2-B69 + P3-A77 + P3-BC36 = 390；
> 1229 = 已签 453 + 代码完整等集成 362 + 还需开发 390 + 外部阻断 24。
> 其后 P1-A 中等 21 已补提取（派生还需开发 369、代码完整 383，
> 见 `p1a-medium21-20261219.md` / `fayo-batch84-offline-defects-20261219.md`），
> 中央凭据更新前仍以 390 分桶对话；其余各桶新 overlay（叠加层）均未
> 自报转分布。正式签收仍 453/1229，新增 0；未合并、未部署。
>
> 方法：静态 import（导入）图 + 候选页 `muse-candidate.html` 实际调用点 +
> `dispatchIntegrated`（集成 hub）/ `dispatchBatch72` / `runCoreChain`
> 调用链 + 各桶最新验证文档。盘点时并行线仍在新增 overlay 文件
> （如 `muse-p2a52-card-candidate`、`muse-p1b-recon-health-readback`、
> `muse-p3a77-write-loop`、`muse-p3bc36-evidence`、
> `muse-p2b69-contract-wiring` 均为本日新文件、仅测试引用），
> 集成前须按本文方法复跑 import 图，不得把本文计数当冻结真源。
> 口径红线：`import 可达 ≠ 业务调用 ≠ 正式入口集成 ≠ 签收`；
> 候选页可达只证明候选入口链路，正式入口/真实回包/真机/盘中/
> 飞书实发/写闭环均未验。

## 0. 总览：每桶先接什么、卡在哪

| 桶 | 已有主模块（判定真源） | 已接线到哪 | 未接线 overlay | 真正剩余（非代码可自主） |
|---|---|---|---|---|
| P1-A43（派生 22） | `muse-p1a-closeout`（116 分档+31 提取器） | hub `dispatchP1a`、候选页经 hub | `muse-backend-gaps`（清单）、`muse-p1a-m03` 经 wire07 间接 | 复杂 22 后端账本/数据源/真机；63 等真实回包 |
| P1-B113 | `muse-p1b-handler-complete`（简单 56）+ batch71 线 01/02/03/04/05 + `muse-p1b-recon-health-recalc`（9） | 简单 56 经 hub；研究 9 经 hub；batch71 经 batch72 wire01/02/03/05 | `muse-p1b-recon-health-readback`（31 统一派发+回读）、wire04/06 仅再导出 | 中等余项+复杂 50：真实全集样本、后端执行回读、飞书、真机、长稳 |
| P2-A52 | `muse-p2a-fdget158`（158 分类/提取）+ `muse-p2a-complex52`（52 深消费，离线 consumed 45） | fdget158 经 hub `extractField`；complex52 未接 hub/候选页 | `muse-p2a-complex52`、`muse-p2a-card-candidate`、`muse-p2a52-card-candidate` 三层均未接候选页 | 5 needs-backend + 1 missing + 1 ok-null 待后端样本；52 条真实回包 |
| P2-B69 | `muse-p2b-permission-guard`（守卫 65 + 契约 51 + 阻断 18） | hub 权威判定（`authoritative:true`，候选页抑制 render423 并列假通过） | `muse-p2b69-contract-wiring`（身份变体/时钟/nonce 补强，未接 hub） | 18 阻断：T 字母 3、预认证 7、复杂 8（含 RT095）待主工程裁决/承接 |
| P3-A77 | `muse-p3a-write-classify`（89 分类，hub 只回 `classified`）+ `muse-wiring-write`（plan/execute/回读） | 分类经 hub；写执行器未被候选页真实调用 | `muse-p3a-write-closeout`（四档隔离）、`muse-p3a77-write-loop`（幂等/回读环）、wire09 写守卫仅再导出 | 真实写开启、pool35 POST 定性、sensitive23 后台契约、ack 形态 |
| P3-BC36 | `muse-p3bc-closeout`（49 overlay，严格复核） | hub `p3bc-overlay49`、候选页展示未达标原因 | `muse-p3bc36-evidence`（36 证据包层，未接 hub） | 中等 21 待真实证据、STATE7 待故障注入、复杂 8 外部（真机/长周期/签收） |

跨桶基座（直接复用、勿再造）：`muse-wiring-state`（状态/信封拒绝判定
真源，被绝大多数模块 import）、`muse-wiring-envelope`（回包信封+
`semanticsEntryGate`）、`muse-envelope-collision-table`（重名豁免叶子表）、
`muse-wiring-permissions`（权限白名单真源 `permissionFor`）、
`muse-wiring-sensitive`（敏感脱敏真源）、`muse-wiring-registry`/
`muse-wiring-cards`（40 卡/路由注册表）、`muse-core-chain`
（`runCoreChain/deriveCoreInputs`）、`muse-integration-hub`
（`dispatchIntegrated`）。服务端候选（未接生产、注入式）：
`V6_BO/server/muse-server-auth|handler|write`、`muse-atomic-claim`，
与前端桶的接口点见 §7。

## 1. P1-A43（业务视图 116 中剩余；派生 22）

| 模块 | 状态 | 裁决 |
|---|---|---|
| `muse-p1a-closeout` | hub 直调 `dispatchP1a/p1aCoreChain/p1aRemaining`；94 代码完整（提取器 31，含中等 21）/ 22 阻断 | **直接复用**：P1-A 唯一提取+分档真源；新提取只往这里加，勿在 overlay 重写 |
| `muse-p1a-m03` | 经 `muse-batch72-wire07` 间接可达；模块 03 的 34 条映射审计 | 直接复用（审计层）；与 closeout 的 POOL/FN 提取重叠时以 closeout 判定为准，m03 只报映射缺口 |
| `muse-batch71-line07-m03-gaps` | 经 wire07 可达；C03/EV08–EV12 缺口修复 | 需改后复用：EV08 已被 closeout 中等 21 覆盖，集成时核对 C03/EV09–EV12 是否已被 closeout/后端吸收，避免双判定 |
| `muse-batch71-line06-extract` + `muse-batch72-wire06` | wire06 仅被 dispatch 再导出，候选页不调用（C23/FN098/C21 提取） | **需改**：要么接核心链输入（`applyWire06ToCoreInputs`），要么冻结；不得以再导出计接线 |
| `muse-backend-gaps` | 无源码 import（仅测试）；P1-A22+P2-A52 缺口清单机器派生 | 直接复用为**清单工具**（不接业务判定）；其 `P1A_MEDIUM21_IDS` 与 closeout 同名重复定义（见 §8），应改 import closeout 真源 |
| `muse-core-chain` / `muse-flow-market-pool-stock` | 候选页直调；UI05 流程真实归档已验（离线） | 直接复用；P1-A 视图证据的消费端，勿在各桶自建池/选股流程 |

剩余接口协调：复杂 22（C03/EV09/EV10/EV12/C26/C04/C18/C19/R14/R15/
R17/R18/R20/R22/C22/C31/C37/C39/REVIEW09/11/12/13）缺后端分母/
胜率/cohort/封单账本、ETF/政策新闻/运行日志数据源、回测/助手/
明日计划来源与真机——前端无可复用模块能补，接口契约以
`muse-backend-gaps` 清单逐条向主工程要字段，拿到真实回包后只加
提取器进 closeout，不新开模块。

## 2. P1-B113（handler 169 中中等 63 + 复杂 50）

| 模块 | 状态 | 裁决 |
|---|---|---|
| `muse-p1b-handler-complete` | 简单 56 经 hub 全 wired（候选页门禁已修，48 条曾被挡） | **直接复用**；中等/复杂不在此文件冒充，扩条目须逐项语义、勿塞通用判定 |
| `muse-batch71-line01-classify`（classify10）/ `muse-batch71-evidence13` / `muse-batch71-line03`（对账五项）/ `muse-radar-study-guard-batch71`（雷达研究 8） | 分别经 wire01/02/03/05 被 `dispatchBatch72` 逐 id 路由，候选页可达 | 直接复用（判定真源在 batch71 层，wire 层只适配归一、封顶 partial） |
| `muse-batch71-line04-recalc`（研究 21 逐样本复算） | 仅被 wire04 import；wire04 仅再导出、候选页不调用 | **需改**：经 readback overlay 或 hub 接派发（见下），否则 21 条只有离线复算、无业务入口 |
| `muse-p1b-recon-health-recalc`（对账/健康 9） | hub 直调（route `p1b-recon-health-recalc`）；复用 takeover-04 `limitFill`、takeover-05 `strategyHealth` | **直接复用**；`createReconHealthReadHandler(loadRows)` 供 server handler 注入真实导出，缺导出如实 unknown |
| `muse-p1b-recon-health-readback`（新） | 无源码 import（仅测试）；31 条（21+9+STR05）统一 `dispatchReconHealth` + 双读指纹/manifest | **需改后复用（优先）**：它是 line04 未接线与 9 条单读的收口层；接 hub 时须与既有 hub 内 9 条路由去重——hub 只保留一个入口（建议 readback 统一派发、hub 旧 9 条路由改为转发或删除），禁止双路判定同编号 |
| `muse-batch72-wire04`（coreChain/pipeline 健康适配、study21 适配） | dispatch 仅再导出 | 需改：与 readback 的 study21 派发重叠，择一（见 §8）；健康段适配若接核心链，须先定消费端 |
| takeover-01…06（`V6_BO/public/nova/takeover-*.mjs`） | 被 handler-complete/pipeline/semantics 多处 import；`V6_BO/muse-takeover/*.mjs` 为纯 `export *` 转发壳 | 直接复用 nova 本体；转发壳不计模块、勿在壳上加逻辑 |
| `muse-radar-review-paper-risk-core` | 候选页直调 `linkFourDomainCore`（derived 先复核隔离再进核心链）——此前未接线状态已变 | 直接复用（候选入口）；与核心链既有 radar/review/paper/risk 段、wiring-batch14/15 视图重叠，正式集成时定四域复核唯一位置，勿双重降权/置空 |
| `muse-batch82-market-timeliness` | 核心链 + hub 双核（MD01/02/03/11/13/27 与 P1-B 重叠双核取严） | 直接复用；双核取严口径已落地，勿在 P1-B 侧放宽 |

剩余接口协调：中等余项（雷达研究/证据/classify 等）先查 batch71
四线是否已有判定再新增；复杂 50（FN POST 后端执行回读、RT 权限、
飞书实发、真机、长稳）无前端模块可替代，接口点是真实全集样本
导出（普跌日名册/恢复序列/容量成交额/当时名册）+ 分母完整性
指纹，readback 的 manifest 格式即向主工程要数据的契约草案。

## 3. P2-A52（FD-GET 158 中复杂 52）

| 模块 | 状态 | 裁决 |
|---|---|---|
| `muse-p2a-fdget158` | hub 直调 `extractField`；158 分类/简单+中等消费 | **直接复用**：158 编号与分类真源；复杂 52 在此层恒 `needs-backend`，深消费看下层 |
| `muse-p2a-complex52` | 无 hub/候选页 import（仅被 p2a52 overlay 与测试引用）；离线 consumed 45 / ok-null 1 / needs-backend 5 / missing 1 | **需改后复用（优先）**：判定已成、只差接线——接 hub（FD 复杂 id 先走 complex52、其余走 fdget158）或经 p2a52 接卡片，二选一为主入口，另一为视图 |
| `muse-p2a52-card-candidate`（新） | 无源码 import；复用 complex52 行结果聚合 40 卡+候选证据，不重实现契约 | 需改后复用：与上条同批接线；它依赖 `muse-p2a-card-candidate` 的 `auditP2ACardCoverage`，接线时一并裁决下条去留 |
| `muse-p2a-card-candidate` | 无候选页 import；158 逐卡/候选消费（旧行，复杂字段恒 needs-backend） | **重复择优**：逐卡核验已有候选页直调的 `muse-card-tier-verify`+`muse-card-evidence`+`muse-card-evidence-display` 一套；本模块只保留其覆盖审计（`auditP2ACardCoverage`/`p2aSpecsForCard`）供 p2a52 用，`consumeCardP2A/consumeCandidateP2A` 旧消费路径应冻结或删除，勿与 complex52 双轨判定同字段 |
| `muse-card-tier-verify` / `muse-card-wiring-tiers` / `muse-card-evidence` / `muse-card-evidence-display` | 候选页直调（tier-verify、evidence-display）或经其可达 | **直接复用**：40 卡逐卡核验的现行入口；P2-A 字段证据最终应汇入此套展示，勿再开第三套逐卡视图 |
| `muse-batch72-wire08`（FD 九条单位归一/定键/双源） | dispatch 再导出 + 被 complex52 复用 `adaptWire08` | 直接复用（被 complex52 消费即业务复用）；`crossCheckDualSource` 与 `muse-quote-backup` 双源核对重叠，报价双源以 quote-backup 为准、wire08 只管 FD 字段定键 |

剩余接口协调：needs-backend 5（FD005/FD118/FD119/FD091/FD261）
内键契约无代码依据、FD017 待详情回包、FD004 非 null 内键待样本——
向主工程要真实回包样本后只在 complex52 补子键契约；共享守卫
误杀（financial coverage<1、count<行数整包阻断）待主工程裁决
守卫口径，勿在 P2-A 层私自豁免。

## 4. P2-B69（权限契约 134 中中等 61 + 复杂 8）

| 模块 | 状态 | 裁决 |
|---|---|---|
| `muse-p2b-permission-guard` | hub 权威判定：守卫 65 + 契约 51（合法最高 partial）+ 阻断 18；候选页以 `authoritative` 抑制 render423 并列 | **直接复用**：P2-B 唯一判定真源；不扩白名单、不放开 RT095、不把 T 等同 edit 的口径在此层守住 |
| `muse-p2b69-contract-wiring`（新） | 无源码 import（仅测试）；在 guard 之上补身份声明变体、载荷 now 伪造、口令变体键、nonce 重放、继承属性等判定缺口，`createP2b69Dispatcher/dispatchP2b69` | **需改后复用（优先，安全相关）**：它修的是现行 hub 路径的真实绕过面，应接 hub 并替代 hub 内直调 `p2bGuard/p2bContract`（或把补强下沉进 guard 本体后删 overlay）；二者只能留一个判定入口，禁止 hub 与 overlay 双路并存、口径漂移 |
| `muse-wiring-permissions` | 17 处 import；白名单/`permissionFor` 真源 | **直接复用**；P2-B 契约层只核 route+method+字母期望，是否入白名单仍以此为准（`whitelisted:false/pendingBackend:true` 如实标注） |
| `muse-semantics-423`（RT 规格）/ `muse-semantics-mod050810|060302|0912` | 423 规格被多处引用；mod 系列经 wiring-semantics 可达 | 直接复用为规格/语义层；与 P2-B 重叠编号以 guard 权威判定为准（候选页已抑制并列），勿让 render423 与 guard 对同编号给出两套结论 |
| `V6_BO/server/muse-server-auth` + `muse-server-handler` | 隔离候选，未接生产；角色只取服务端会话、自报 role 不参与授权 | 需改后复用：P2-B 前端契约的服务端承接面；预认证 7 条的窄入口（限速/一次性票据/用途绑定）应在此层实现，不借 edit 门控冒充 |

剩余接口协调：阻断 18 非代码问题——T 字母 3（RT094/027/028）
与 A 类 7（RT030/031/034/036/037/038/039）待字母定义、预认证 7
（FN068/069/070/071/073/074/075）待后端承接面、RT095 V/E 冲突
待裁决；裁决前维持 fail-closed，任何 overlay 不得先行放行。
step-up/nonce 重放的权威账本在后端，p2b69 的实例内账本只作
前端防重放，不得冒充后端绑定。

## 5. P3-A77（写链 89 中中等 19 + 复杂 58）

| 模块 | 状态 | 裁决 |
|---|---|---|
| `muse-p3a-write-classify` | hub 直调但只回 `state:'classified'`；含简单 12 干跑用例 | 直接复用（分类真源）；**不得**以 classified 计写闭环 |
| `muse-p3a-write-closeout` | 无源码 import（仅被 p3a77 overlay 与测试引用）；四档 lock4/query15/pool35/sensitive23 隔离证据，`proof:'isolated'` | **需改后复用**：接 hub 时按档路由（lock/query 可执行隔离环、pool 只验响应终态、sensitive 零调用），终态词表与 classify 对齐 |
| `muse-p3a77-write-loop`（新） | 无源码 import；lock4 经真实 `executeWrite` 走 POST→回读→后置、幂等同键重放/异载荷冲突/断链恢复、query 重复一致、pool 契约仓模拟、sensitive 重试零调用 | 需改后复用：与 closeout 是上下层（loop 复用 closeout 的分组/用例），接线只接 loop 入口 `runP3a77WriteLoop` 一处，closeout 作其下层保留，勿两处分别接 hub 重复跑同 77 条 |
| `muse-wiring-write` | 6 处 import；`planWrite/executeWrite/writeVerification` 写规格真源 | **直接复用**；服务端 `muse-server-write` 亦复用 `planWrite`，前端/服务端写规格同源，勿在 P3-A 层另抄必填/枚举 |
| `muse-batch71-line09-write-guard` + `muse-batch72-wire09` | wire09 仅 dispatch 再导出 `createGuardedWriteExecutor`，无调用方；键保留 ≥24h 对齐服务端 TTL、unknown quarantine 禁换键 | **需改**：接写执行链（executeWrite 前置守卫）或明确冻结；中央集成 5 项未做前不得宣称写守卫已生效 |
| `V6_BO/server/muse-server-write` + `muse-atomic-claim` | 隔离候选；幂等 (sub,route,key) 作用域、原子占键/续租 fencing | 需改后复用：真实写开启时的服务端承接面；前端 p3a77 的内存幂等仓只是隔离模拟，正式口径以服务端为准 |

剩余接口协调：pool35 POST 定性/幂等/回读契约、query15 落库定性、
sensitive23 后台认证/配置 revision、lock4 真实身份+归属，均待
主工程/授权；已知碰撞 FD064 ack `state:'approved'` 与回读
`stats.pending` 被信封词表误杀、FD086 ack `revoked:true` 被强负
标志拒绝——须主工程定 ack/回读契约或词表豁免，前端不自行放宽，
干跑 ack 形态不得当真实契约。

## 6. P3-BC36（待验证 28 + 签收门 21 中中等 28 + 复杂 8）

| 模块 | 状态 | 裁决 |
|---|---|---|
| `muse-p3bc-closeout` | hub 直调 `p3bcCheck`（49 overlay）；权威分母取仓内真源（40 卡注册表/12 模块），STATE7+复杂 8 自报永不送审；导出 `P3BC_REMAINING36_IDS/p3bcRemaining()` | **直接复用**：36 条逐项严格复核真源；中等 21 齐备证据可交主工程复核，是否转代码完整由中央裁决 |
| `muse-p3bc36-evidence`（新） | 无源码 import（仅测试）；36 条证据包层：来源证明规格（自报/fixture 永不构成证明）、同 revision 组装、证据哈希跨项唯一、原反例复跑清单、`signoffAllowed` 恒 false | **需改后复用**：接中央汇总/验收复核入口一处即可；与 closeout 的 `assembleP3CEvidence`（只组装 P3-C 21）重叠——36 包应 supersede（取代）21 组装入口或明确分工（21 为子集视图），禁止两套组装对同 revision 给出不同 ready 结论 |
| `muse-flow-market-pool-stock`（UI05） | 候选页直调，真实归档同股同日已验（离线） | 直接复用；UI05 属复杂 8（自报永不送审），流程代码可复用不等于真机/盘中证据成立 |
| `muse-wiring-batch14/15/16`（视图层） | 经 batch13 链可达；含同名导出 `actionGuard/fieldView/getPath/safeText` 再导出链 | 需改：视图复用可以，但同名导出须别名 import（见 §8），正式集成时收敛到 batch13/field-semantics 真源 |

剩余接口协调：REPORT04/11 待主工程权威分母（经
`opts.expectedIndicators/expectedFeatures` 注入）、SITE05 待真实
隔离入口引用、STATE7 待真实故障注入、复杂 8
（ACT11/ACT17/UI05/REPORT08/80.p/REPORT06/REPORT10/OUT06）待
真机/盘中/长周期/权威签收——证据包层只登记来源、不解除阻断，
解除权在主工程核验原件后裁决。

## 7. 接口协调：唯一入口与注入点（给中央集成）

1. **派发唯一真源**：现候选页三路并存——`dispatchIntegrated`
   （hub，先问、P2-B 权威）、`render423/dispatch423`（423 语义，
   P2-B 编号被抑制）、`dispatchBatch72`（batch71 适配，封顶
   partial）。正式入口集成时定优先级并只保留一条判定链：
   建议 hub 为总入口，batch72 五路（wire01/02/03/05/07）与
   423 语义作为 hub 下层路由收编，wire10 信封 prepare 前置保留；
   同编号多路结论不一致时以 hub 权威判定为准并记录冲突，
   不并列展示两套结论。
2. **未接线 overlay 的统一接法**（本日新增五件同 pattern）：
   `p2a-complex52/p2a52`、`p1b-recon-health-readback`、
   `p2b69-contract-wiring`、`p3a-write-closeout/p3a77-write-loop`、
   `p3bc36-evidence` 均为「判定已成、只差入口」。接线原则：
   每桶只接一个入口、旧入口转发或删除、接后跑该桶专项+
   hub 关联回归；接线本身不改变 390 分布与签收计数，
   转「代码完整等集成」由中央/主工程裁决。
3. **注入点而非硬编码**：真实数据一律注入——
   `createReconHealthReadHandler(loadRows)`（P1-B 样本导出）、
   server handler 的 `readHandlers`、P3-BC 的
   `opts.expectedIndicators/expectedFeatures`、写链 transport/
   session 信任权威（`createSessionTrustAuthority`）、P2-B 的
   可信时钟 `opts.now`。overlay 内出现自报分母/自报时钟/
   自报 role 即判未达标，此口径已在各桶落地，集成时勿回退。
4. **服务端承接面**：`server/muse-server-auth|handler|write` +
   `muse-atomic-claim` 为隔离候选，与前端桶的契约点是
   `planWrite` 写规格、`permissionFor` 白名单、信封/状态判定
   真源三处同源；主工程集成时注入真实会话存储与密钥，
   前端桶不另造服务端判定。
5. **冻结/不采用**（勿因 390 清仓误启用）：research 指标 12 组
   （`muse-oscillators/trend-strength/money-flow-index/accumulation/
   cci-williams/ichimoku/parabolic-sar/aroon/vortex/chaikin/
   ultimate-oscillator/keltner`，batch67 冻结、
   `mayUpgradeVerdict:false`，虽被核心链作研究证据段调用）、
   `muse-minute-fund-flow`（东财分钟资金流未授权隔离，与新浪日级
   `muse-fund-flow` 严格分离）、`muse-indicator-governance`
   （纯台账，不接裁决）、`muse-technical` 的本地 MA（正式口径以
   主工程 `/api/analyze` ma 字段为准，本地只作离线交叉核对）。

## 8. 重复清单与择优（全仓核查）

真重复定义（同名 export 在多文件各自定义，非再导出）共 6 组：

| 重复 | 择优 |
|---|---|
| `P1A_MEDIUM21_IDS`：`muse-backend-gaps` ↔ `muse-p1a-closeout` | 以 closeout 为真源，backend-gaps 改 import，删自有定义 |
| `actionGuard`：`muse-wiring-batch14` ↔ `muse-wiring-batch15` | 核对两处口径后保留一处，另一处改再导出 |
| `classifyState`：`muse-wiring-batch1` ↔ `takeover-01` | 同上；状态判定优先收敛到 `muse-wiring-state` 口径 |
| `diagView`：`muse-wiring-batch10` ↔ `muse-wiring-batch13` | 以 batch13（字段语义链）为准，batch10 改再导出（其 `classifyRequestError/safeDisplay` 已是再导出 batch12） |
| `maskSensitive`：`muse-wiring-batch15` ↔ `takeover-06` | 以 `muse-wiring-sensitive` 脱敏真源为准，两处均应转发真源 |
| `miss`（takeover-03/04/05/06 四处）、`rateLimit`（takeover-03/06） | 抽到 takeover 公共或 wiring-state，勿四处各写一份 |

功能重叠（判定双轨，集成时必须择一或定主从）：

1. 三套派发：`dispatch423` ↔ `dispatchBatch72` ↔
   `dispatchIntegrated`（见 §7.1）。
2. P2-A 逐卡：`muse-p2a-card-candidate` 旧消费 ↔
   `muse-card-tier-verify`+`muse-card-evidence(-display)` 现行入口
   ↔ `muse-p2a52-card-candidate` 复杂字段聚合（见 §3）。
3. P1-B 研究派发：hub 内 9 条路由 ↔ readback 31 条统一派发 ↔
   wire04 study21 适配（见 §2）。
4. P2-B 判定：hub 直调 guard/contract ↔ `muse-p2b69-contract-wiring`
   补强层（见 §4，安全优先接补强层）。
5. P3-A 写环：closeout 四档 ↔ p3a77 loop ↔ wire09 写守卫 ↔
   server-write 幂等（见 §5，分层保留、单入口）。
6. P3-BC 组装：`assembleP3CEvidence`（21）↔
   `assembleP3bc36Evidence`（36）（见 §6）。
7. 四域复核：`muse-radar-review-paper-risk-core` ↔ 核心链既有
   radar/review/paper/risk 段 + wiring-batch14/15 视图。
8. 双源核对：wire08 `crossCheckDualSource` ↔ `muse-quote-backup`
   （报价以 quote-backup 为准）。
9. 信封豁免：`muse-batch71-envelope-collision` 已迁叶子表
   `muse-envelope-collision-table`，前者只剩 `gate71` 兼容层，
   新代码直接用叶子表，勿再往兼容层加豁免。
10. 再导出假象：dispatch 再导出 wire04/06/08/09、runtime 再导出
    permissions/envelope/semantics 多项、cards 再导出
    permissions——再导出不计接线，import 时认准定义真源文件，
    避免同名不同源（`permissionFor/WRITE_ROUTES` 等）。

候选页不可达清单（盘点时点，nova 内）：`muse-backend-gaps`、
`muse-indicator-governance`、`muse-minute-fund-flow`、
`muse-p1b-recon-health-readback`、`muse-p2a-card-candidate`、
`muse-p2a-complex52`、`muse-p2a52-card-candidate`、
`muse-p3a-write-closeout`、`muse-p3a77-write-loop`、
`muse-p3bc36-evidence`、`muse-wiring-batch11`（C29 换手证据，
无 import 方——需改：接核心链/卡片证据或冻结，勿留孤儿模块）。
其中前三件为有意隔离/台账，其余为真未接线；并行线新增文件
会改变此清单，集成前复跑。

## 9. 结论

- 可直接复用：各桶判定真源与跨桶基座已齐（closeout、handler56、
  batch71 四线、recon-health9、fdget158、permission-guard、
  write-classify+wiring-write、p3bc-closeout、core-chain、hub、
  state/envelope/permissions/sensitive 真源），正式集成是迁入口、
  不是重写判定。
- 需改后复用：五件新 overlay + wire04/06/09 + line04 +
  wiring-batch11，全部是接线/去重问题，无需新判定逻辑；
  其中 p2b69 补强涉及现行路径绕过面，优先级最高。
- 重复择优：6 组真重复定义 + 10 组功能双轨已逐项定主从，
  原则是每桶一个判定入口、规格/白名单/脱敏/状态四真源不分叉。
- 390 真正剩余的主体已不是前端代码：后端账本与样本导出、
  字母/契约裁决、真实回包逐卡、正式入口、真机、盘中、飞书、
  写开启与正式签收，均归主工程/外部；本文不构成签收
  （453/1229，新增 0），未合并、未部署。

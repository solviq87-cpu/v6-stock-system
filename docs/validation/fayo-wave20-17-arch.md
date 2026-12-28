# Wave20 第17路：架构门禁相关测试只读定位（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`（非 git 工作树），快照
2026-12-19 20:30–20:33（北京时间，并行路仍在落盘，nova 已 189 个
`.mjs`、test 253 个）。只读跑测 + 复刻门禁扫描，只新建本文件：
不改共享代码、不推送、不合并、不部署、不签收。结论先行：
**架构门禁红，2 条断言失败，实际涉及 12 个未接判定真源模块 +
1 处弱 ok；其余 10 个架构相关测试文件全绿。** 12 个模块自有测试
全过（wave7 无同名测试），属并行落盘未跑架构门禁，不是自有功能红。

## 跑测范围与结果（node v24.22.1，逐文件 `node --test`）

| 测试文件 | tests | pass | fail |
| --- | ---: | ---: | ---: |
| muse-architecture-convergence | 13 | 11 | **2** |
| muse-batch83-architecture-wiring | 10 | 10 | 0 |
| muse-batch73-collision-gate | 3 | 3 | 0 |
| muse-wiring-audit1 / audit2 | 5 / 4 | 5 / 4 | 0 |
| muse-five-level-audit | 3 | 3 | 0 |
| muse-indicator-governance | 3 | 3 | 0 |
| muse-live-entry | 5 | 5 | 0 |
| muse-candidate-entry-d2d6 | 4 | 4 | 0 |
| muse-wiring-registry | 4 | 4 | 0 |
| muse-64-adjudication | 6 | 6 | 0 |
| 合计 | 60 | 58 | 2 |

20:32 复跑 convergence 结果不变（13 测 11 过 2 红，cancelled 0）。
未跑全量 253 个测试（攒批口径，本路只定位架构门禁）。

## 失败定位

### 1. 弱 ok（convergence:36，首个命中即停）

`V6_BO/public/nova/muse-task12-p3a-p3bc-isolated.mjs:184`
`contained = verification.ok === false;`

复刻扫描确认全 nova（191 个 `.mjs/.html`）仅此 1 处门禁形弱 ok。
语义核查：`verification` 是内部 `verifyStatePayload` 结果，此写法
方向 fail-closed（ok 缺失/字符串时 contained=false，不误报已遏制），
不是假通过；但违反「判定只走真源」硬门禁。整改：import 真源
`isRejectedOk` 改 `contained = isRejectedOk(verification)`——实测
`{ok:false}`→true（原语义保留）、`{ok:'false'}`→true（补齐）、
`{}`→false（不变）。该模块同时在下面未覆盖清单内，一并解决。

### 2. 未接判定真源（convergence:47，首个命中即停，实际 12 个）

断言只报 `muse-p1a-internal-closure.mjs`；复刻门禁逻辑全量扫描
（豁免 11 个、死 import 0 处）得未覆盖 12 个，均为 2026-12-19
20:21–20:31 北京时间新落盘模块，`payloadRejection/businessRejection/
isRejectedOk` 引用数全为 0：

| 模块 | 自有测试 | 形态 |
| --- | --- | --- |
| muse-p1a-internal-closure | 11/11 | 委托 p1a43-extract，自判闭环终态 |
| muse-p1b-authority-route-contract | 16/16 | 零 import，自建账本/契约 |
| muse-p1b-backend10-isolation | 12/12 | import 脱敏+takeover-03 |
| muse-p1b-ledger-isolation | 10/10 | 零 import，自建账本 |
| muse-p1b-research16-idem-readback | 12/12 | 委托 p1b82-isolation |
| muse-p1b-research38b-radar | 10/10 | 委托 p1b82-isolation |
| muse-p3a50-task11-pool35 | 10/10 | 委托 pool-contract 等，严判 ok 4 处 |
| muse-source-wave7 | 无同名测试 | 纯注册表+evidenceGuard |
| muse-source-wave8 | 5/5 | 注册表+guard |
| muse-source-wave9 | 4/4 | 注册表+parseAshareapiChangedist |
| muse-source-wave10 | 4/4 | 注册表+labelDelayed 等 |
| muse-task12-p3a-p3bc-isolated | 10/10 | 委托 sensitive/state 隔离层，含弱 ok |

探针（拒绝载荷实际行为，非静态猜测）：wave9
`parseAshareapiChangedist({ok:false,…})` 与 `{status:'error',…}`
均 `usable:false/bad-envelope`；wave7/wave8 evidenceGuard 对
`{ok:false}` 均拒绝——自写判定目前 fail-closed，但绕过真源、
与真源口径漂移无人发现。wave10
`labelDelayed(id,{ok:false,price:1})` 返回 `usable:true`（只贴
delayed 标签、不判载荷），若下游把 usable 当可用证据即假通过面，
整改时须明确其入参须先过闸或函数内接真源。

附带低问题：`muse-p1b-authority-route-contract.mjs` 含 4 个字面
NUL 字节（315/317/357/403 行，模板字符串分隔符），JS 可运行但
`file` 判为 data、`grep` 按二进制处理，损害审查/diff；应改
`'\u0000'` 转义。

## 整改口径（供中央/各落盘路，本路不改代码）

1. 12 个模块逐个二选一：真接真源（import 且实际调用，死 import
   门禁已在、零引用即红）或申请豁免并标注理由+约束测试；
   禁止整批加豁免清单了事。纯注册表（wave7/8）可议豁免，但其
   guard 函数判载荷，豁免须带「不得自判 usable/success」约束；
   wave9/10 有 parse/label 判定，建议真接。
2. task12 弱 ok 按上改 `isRejectedOk`，原反例（篡改载荷
   contained=true）复跑。
3. authority-route-contract 字面 NUL 改转义。
4. 流程：新模块落盘前必跑
   `node --test V6_BO/test/muse-architecture-convergence.test.mjs`
   （约 3 秒），本次 12 个模块自有测试全绿唯门禁红，说明各路
   只跑了自有专项；攒批推送前由统一代理复跑本门禁再推。
5. 门禁本身仍有已知假通过面（字符串存在≠调用已由死 import
   门禁补上；server/HTML 内联判定不在扫描面），见
   `fayo-64-arch-gate-20261219.md`，本轮未复验该部分。

## 未验

全量测试、CI、真实回包、正式入口集成、双端真机均未跑/未验；
正式签收新增 0。本报告只证明上述 11 个测试文件在该快照的
红绿状态与 12+1 处定位。

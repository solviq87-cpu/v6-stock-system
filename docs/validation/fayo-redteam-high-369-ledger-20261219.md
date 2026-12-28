# 红队高缺陷 × 369 台账汇总（2026-12-19 晚）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读汇总，
> 只新建本文件；未改代码、未推送、未合并、未部署、不签收、不申请交付。
> 依据（同目录最新凭据，逐文件对账）：`fayo-wave12-369-20261219.md`、
> `fayo-390-progress-wave20-20261219.md`、`fayo-64-ledger-draft-20261219.md`、
> `fayo-64-central-adjudication-20261219.md`（最新，64 转档登记）、
> `fayo-64-p2a45-adjudication-20261219.md`、
> `fayo-64-p3a19-adjudication-20261219.md`、
> `fayo-64-redteam-p2a-20261219.md`、`fayo-64-redteam-p3a-20261219.md`、
> `fayo-64-arch-gate-20261219.md`、`fayo-64-entry-p2a-20261219.md`、
> `fayo-64-guard-coverage-20261219.md`、`fayo-64-ack-collision-20261219.md`、
> `fayo-64-reuse-20261219.md`。
> 口径铁律：`已接可达 ≠ 业务完成 ≠ 代码完整 ≠ 真实回包验收 ≠ 签收`；
> 高缺陷是「证据可信度/放行门槛」计数，**不是条数**，不得与 369 做加减。

## 1. 369 构成：从 81+64+224 到 145+224（总量不变）

369 是「还需继续开发」的派生剩余：冻结 390 剔除已转代码完整的
P1-A 中等 21（390−21=369，wave20 §1）。1229 分布派生口径
453 已签 + 383 代码完整等集成 + **369 还需开发** + 24 外部阻断 = 1229，
正式签收 **453/1229、本轮新增 0**，64 裁决前后分布与签收均不变。

| 列 | wave12 / 裁决前 | 64 中央裁决登记后（现行口径） | 变化 |
|---|---:|---:|---|
| 已接可达（离线/隔离层，partial 封顶） | 81 | **145** | +64 |
| 差入口 / 差 import（模块已成、未接共享层） | 64 | **0** | −64 |
| 不可自主（卡外部样本/后端契约/裁决/真机等） | 224 | **224** | 0 |
| **合计** | **369** | **369** | **0** |

- 裁决前 81 = P1-B9 + P2-B51 + P3-BC21；64 = P2-A45 + P3-A19；
  224 = P1-A22 + P1-B104 + P2-A7 + P2-B18 + P3-A58 + P3-BC15
  （ledger-draft §1，81+64+224=369，224 分桶和亦为 224）。
- 裁决后 145 = 81+45+19，占 369 的 39.3%；不可自主 224 占 60.7%。
  中央登记明确：145 仍 partial 封顶、**不转完整、不签收**
  （central-adjudication「台账转档」）。禁止算法：383+64=447、
  369−64=305、把 145 写成「完成 145」（ledger-draft §2）。
- wave12 背景：12 路新建模块 + 中央修复（5+1 模块接判定真源、
  全仓弱 ok 改 `Object.is`、架构门禁通过），本地全量 muse-* 专项
  1616/1616、fail/cancelled 0；当时口径仍是 81+64+224
  （「中央集成落盘待裁决」），后由 central-adjudication 登记转档为
  145+224。专项全绿只证明离线判定与接线，不解除下文高缺陷。

分桶现行构成（ledger-draft §3 + central-adjudication 转档）：

| 桶 | 派生条数 | 已接可达 | 不可自主 | 仍卡什么 |
|---|---:|---:|---:|---|
| P1-A | 22 | 0 | 22 | 后端账本/数据源/真机（中等 21 已在 383） |
| P1-B | 113 | 9 | 104 | 真实全集样本+分母指纹、历史全样本、后端 POST 回读、飞书实发、长稳 |
| P2-A | 52 | **45** | 7 | 45 仅离线深消费；7 待后端内键契约/非 null 样本；全 52 待真实回包逐卡 |
| P2-B | 69 | 51 | 18 | 后端权限真值/写闭环/step-up 未验；18 待字母/预认证/RT095 裁决 |
| P3-A | 77 | **19** | 58 | 19 隔离闭环；58（pool35+sensitive23）待后端契约、真实写须授权 |
| P3-BC | 36 | 21 | 15 | STATE7 故障注入、复杂 8 真机/盘中/长周期/权威签收 |
| **合计** | **369** | **145** | **224** | 145+224=369 |

不可自主 224 的关键路径仍是 P1-B104 + P3-A58 = 162（占 224 的
72.3%，wave20 §2），前端补不了；下文高缺陷则主要压在已接可达的
145 一侧——即「调得到」的那部分证据目前也不能放行，两侧都未收口。

## 2. 64 裁决进展（P2-A45 + P3-A19）

12 路并行（central-adjudication 首段）：两条裁决、候选入口接线、
64 裁决模块 `muse-64-adjudication.mjs`、红队两路、守卫/ack 核查、
入口核查、台账草案、架构门禁、复用清单。结论分三层，不混报：

### 2.1 P2-A45：可达与 consumed 成立，放行不成立

- 45/45 逐条经 hub `dispatchIntegrated` 可达（42 条
  `p2a52-card-candidate` + quote3 FD182/FD200/FD229 走 `p2a-quote`），
  合成全路由/单路由回包下均 `state=consumed`，恒
  `level=partial / success=false / responseVerified=false /
  acceptance=not-formally-accepted`；空载荷 45/45 `missing`、
  拒绝包 45/45 被判定真源拦 `rejected`（p2a45-adjudication）。
  权限/配置标量 16 条附「后端真值待登录真实回包」issues。
- 候选页入口已接：P2-A52 逐卡展示（40 卡均拼出逐卡段，离线口径；
  entry-p2a）。中央修复入口 **D1**：423 区派发补传 `{now,tradeDay}`，
  旧报价缺 ctx 不再冒充 consumed（central-adjudication）。
- 边界：同桶余 7 条（needs-backend 5 / missing 1 / ok-null 1）不在
  45 内、仍属不可自主；quote3 在 45 之内不另加。守卫
  coverage/count 口径待裁决（guard-coverage：信封低覆盖整包阻断、
  count<行数整包 blocked 而非字段 invalid，建议字段级降级 +
  窄豁免，须真实样本与主工程确认，前端不私自放松）。

### 2.2 P3-A19：隔离闭环成立，真实写/授权证据不成立

- 19 = lock4（FD064/FD065/FD085/FD086，隔离环 lock 干跑 done）+
  query15（只读 `isolated-query-ok`，永不报写 done），逐条经 hub
  `dispatchIntegrated` 可达、候选页有隔离状态行（非 edit/串项/被拒
  显未判定不跑环）；全程零真实 POST（fetch 桩计数 0），恒
  `proof:'isolated' / countsAsReal:false / realPost:false`
  （p3a19-adjudication、central-adjudication）。
- 保留项：FD064/FD065 共用同一路由/ack/回读、FD094/FD095 字段
  相同等——19 条是「逐条派发闭环」，不是 19 份独立字段语义证据；
  FD085 conflict 只走隔离仓直测。lock4 真实身份/归属、query15
  落库定性与真实回包待主工程/授权。
- ack 碰撞 FN100/FD064/FD086 仍在：合法业务值被共享判定误杀，
  窄判定模块 `muse-ack-collision` 已备但无人 import，契约未确认前
  三条一律 `pending-backend-contract`（ack-collision）。注意
  FN100 属 P1-A 侧、FD064/FD086 在 P3-A19 内，碰撞面跨桶，
  不单独计条、不计高缺陷（见 §3 末）。

### 2.3 未验（64 裁决不解除任何一项）

真实回包逐卡、正式入口 muse-live 挂载、真机双端、自然盘中、
飞书实发、真实写闭环；入口 D2–D6 未清（roster 未传、逐卡不接
页面已取回包、改输入不清旧结果、文案/粒度/并行结论易误读，
entry-p2a + central-adjudication）。

## 3. 红队高缺陷清单（64 波，逐条登记）

计数口径：按各红队/核查文件自报严重度逐项登记。64 波共识别
**高 12 项，其中 D1 已由中央修复关闭，现行未清高 11 项**
（P2-A 3 + P3-A 6 + 架构门禁 1 + 入口 D2 1）。入口 D1/D2 与
P2-A 高 2/3 是同一根因（日期/roster 绑定缺失）在入口层的表现，
为避免虚增，表中标明重叠关系；即便按根因去重，未清高仍为
10 个根因（P2-A 3 + P3-A 6 + 架构 1），结论不变：**不通过放行**。

| # | 高缺陷 | 证据（原反例实测） | 状态 |
|---|---|---|---|
| P2A-H1 | 空数组/零行 consumed，聚合出「零候选证据可用」 | 19 条字段在场零行即 consumed；候选 10 字段全空表 → `candidateVerdict=consumed-offline, candidateCount=0, gateUsable=true`；count 谎报大数不拦 | 未清 |
| P2A-H2 | 旧日期无绑定，交易日取自载荷可自洽伪造 | 全路由日期拨旧 1 天 41/45 仍 consumed（仅 FD138+quote3 stale）；雷达/推送/closeSession/K 线旧日期 consumed；`snapshotRetained` 旧快照不阻断；`tradeDay` 取自被判载荷 `marketClock.day` 自证新鲜 | 未清 |
| P2A-H3 | 串股/不存在股 consumed（roster 已提供仍不核，FD160 除外） | 不存在的 `999999` 裸行 → FD178 consumed + gate usable；名称串股（600000 配「平安银行」）consumed；K 线混股不检 | 未清 |
| P3A-H1 | 隔离环无 role 入口门 | `dispatchP3aWriteIsolated` 无 role/session 参数，view 调用照样得 `done/ok:true`；底层自建 edit 会话 | 未清 |
| P3A-H2 | 未知结果后换键/改载荷无强制拦截 | POST 落库后断链，换新键或改载荷重试实测重复 apply（applyCount=2）；「禁止换键」只写在 note | 未清 |
| P3A-H3 | 同步串项/非 edit 守卫可绕 | 数组/嵌套载荷、opts 角色不读、id 类型强转、getter 翻转（TOCTOU）、role 缺失均通过贴标 | 未清 |
| P3A-H4 | 直调子模块未知场景假 ok | hub 白名单外直调 `runLockWriteLoop('FD086','bogus')` → `done, ok:true`；pool/idem/sensitive 同类 | 未清 |
| P3A-H5 | 幂等仓无身份作用域、回读按路由串项 | 同键另一用户直接拿首个 ack 重放；回读只按路由存一份，ack 与回读可来自不同写 | 未清 |
| P3A-H6 | 幂等指纹碰撞 + 未捕获崩溃 | NaN/Infinity≡null、undefined≡缺失等同键异载荷误判重放；BigInt/循环引用抛错不 fail-closed | 未清 |
| ARCH-H1 | 豁免模块自判终态 success:true | `muse-wiring-field-semantics` 不接判定真源，`payloadTerminalState({ok:false})` → `{state:'ok',success:true}` 并向 fieldView 路径传播；架构门禁形式通过但覆盖不足 | 未清 |
| ENTRY-D1 | 423 区派发不传时点上下文，昨日报价假新鲜 | 入口层表现，与 P2A-H2 同根因 | **已关闭**（中央补传 `{now,tradeDay}`） |
| ENTRY-D2 | 逐卡区 tradeDay=null 时同绕过、两区恒不传 roster | `/api/state` 失败时昨日 quote 全 consumed；FD160 错名判 consumed 且不提示「绑定未核」；与 P2A-H2/H3 同根因 | 未清 |

中/低（不计入高清单，仅登记量级）：P2-A 中 3（裸行 consumed、
载荷串项不拦、入参歧义静默二选一）；P3-A 中 7（同证据多编号
okCount=89 不可逐条读、ack 弱绑定、pending 压 rejected、pool/
query 校验漏字段矛盾、并发同 scope 误杀、会话 16.7 分钟过期、
ok 语义混杂）；架构中（三模块 import 真源零调用、p3a 复核函数
不查嵌套拒绝）；入口 D3/D4 中、D5/D6 低。守卫 coverage/count 与
ack 碰撞为「待裁决契约」而非红队高缺陷，单列于 §2，不重复计数。

守住项（不因高缺陷一笔抹杀）：顶层空载荷/伪造自报 consumed
315+90 次派发假成功 0；`success/responseVerified` 恒 false、
签收封顶无一例升级；hub 场景白名单、未知 ack 多数 fail-closed、
同键异载荷 conflict 等成立（redteam-p2a §5、redteam-p3a 对照组）。
缺陷集中在「字段在场但零行/旧日/串股」与「隔离证据的授权与
幂等语义」，不是封顶失效。

与此前红队的关系：wave20 §4 两轮红队不通过（假正常、串股/旧
覆盖、hub 形状不统一、三派发未定唯一真源）是 390 面的前置
裁决；本清单是 64 接入口后对新可达面（P2-A45/P3-A19/架构门禁/
候选入口）的复打结果，P2A-H1/H2/H3 正是「假正常/串股」在
45 条上的具体化，**不与 wave20 两轮重复计数**，但说明前置
问题在新入口上仍可复现、未因接线而消失。

## 4. 高缺陷与 369 的关系（为什么 145 不能转完整）

1. **压在已接可达 145 的核心子集上，且是放行依据级缺陷。**
   P2A-H1/H2/H3 直接使 `consumed-offline / gate.usable` 不得作
   候选证据放行依据（redteam-p2a 裁决、central-adjudication）：
   零候选、旧池、不存在股都能开 gate。受影响面不是个别条：
   零行 consumed 涉 19 条、旧日期拨旧后 41/45 仍 consumed
   （含无日期语义标量，不全计缺陷，但候选池/雷达/推送/K 线等
   业务行无绑定属实）。故 P2-A45 只能记「hub 可达、离线子键
   消费、partial 封顶」。
2. **P3A-H1–H6 使 19 条隔离证据不能升级为授权/幂等/逐条完成
   证据**（redteam-p3a 裁决），且缺陷面超出 19：隔离环覆盖
   simple12+77=89 条（simple12 属 383 一侧）、pool35/sensitive23
   在不可自主 58 内——高缺陷的爆炸半径跨 369 内外，
   **无法按「1 高 = 若干条」折算**，只能作整体放行门槛。
   当前隔离口径下不构成现网写风险，但接正式入口/真实 client
   前 H1（role 门）与 H2（未知 pending 状态机）必须先修。
3. **ARCH-H1 的面在 369 之外亦存在**：field-semantics 传播到
   fieldView/preview 路径，上游是否先过闸未验；它证明架构门禁
   「形式通过」不足以证明判定真源全覆盖，wave12「架构门禁
   通过」不得引作收敛证据。
4. **与不可自主 224 的关系是叠加、不是替代**：224 卡样本/
   契约/真机等外部条件，11 项未清高卡证据可信度；即使外部
   条件明天齐备，145 一侧仍须先整改 + 原反例复跑。反之高缺陷
   全清也只解除放行门槛，369 总量与 453 签收仍须真实回包/
   正式入口/主工程裁决才动。
5. **干净轮次不增加**：本波有新增高风险（redteam-p3a 明示），
   按收敛机制干净轮次归零/不累积；在连续两轮无新增高风险 +
   全量回归通过前，不申请交付、不议转完整。

## 5. 下一步（按 central-adjudication 与红队放行门槛）

1. P2-A 整改：零行单列状态/零行标记且 gate 要求
   `candidateCount>0`、count 对账；业务行绑定 ctx 交易日与
   时点下限、`snapshotRetained` 旧快照同 marketFrozen 阻断、
   tradeDay 改可信时钟来源、无 tradeDay 时 quote 记
   undetermined；roster 全路径核存在与名称绑定、K 线/复盘
   绑定请求代码、裸 code 行降级。入口 D2 同批：tradeDay 为空
   fail-closed、两区传 roster 并提示绑定未核。
2. P3-A 整改：H2 未知 pending 状态机 + H1 入口角色门优先；
   H4 子模块场景白名单、H3 守卫单遍快照/严格类型；H5/H6
   幂等仓作用域与指纹在后端契约定稿前同口径。
3. 架构门禁：field-semantics 接 `payloadRejection` 并移出豁免
   或加「不得自判 success」约束；覆盖扫描升级为「import 且
   实际调用」、扩 server/HTML 内联判定。
4. 全部整改后以各红队文件原反例逐条复跑（空表 gate、旧日期
   自洽、999999 裸行、串名、count 谎报、snapshot 保留；换键/
   改载荷 apply 仍为 1、bogus 场景零调用、数组/嵌套/getter
   载荷 rejected、view 调用零 done），通过项不退化，再议
   `consumed-offline/gate.usable` 放行与转完整。
5. 并行等外部：P1-B 样本导出+分母指纹、P3-A pool/sensitive
   契约、P2-A 7 条内键样本、守卫 coverage/count 与 ack 碰撞
   主工程裁决（224 与契约面，不因红队整改而消失）。

## 6. 三计数（分开，不混）

- 接线层：已接可达 **145/369**、差入口 **0**、不可自主 **224**；
  红队未清高 **11 项**（识别 12、D1 已关闭；按根因去重 10），
  是放行门槛计数，不与条数加减。
- 1229 分布：派生 453 + 383 + 369 + 24，本汇总不转分布。
- 正式签收：**453/1229，新增 0**。真实回包逐卡、正式入口
  muse-live、真机双端、自然盘中、飞书实发、真实写闭环全部
  未验；未合并、未部署、不申请交付。

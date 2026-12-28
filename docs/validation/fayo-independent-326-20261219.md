# 326 转完整攻坚台账凭据（2026-12-19，六组共用文件）

> 本文件由各组追加本组节，互不覆盖。转完整只认真实证据+
> 中央/主工程裁决；开发侧打通底层不自报转完整、不改分布。
> 未合并、未部署、不签收、不申请交付，零新增费用。

## 任务D（第4/6组）：63无提取器 / 29无统一入口 / 176隔离 / 206遮蔽键144双跑 / 103 rolePermission

### 结论先行（如实，转完整 0）

- **本组转完整 0，326 还剩 326**；正式签收 453/1229 新增 0。
  本组打通的是共同底层断点，不是逐编号转档证据：真实后端
  回包/白名单真值/内键/分母/写回读/中央裁决仍未齐。
- 五类数字**重叠不可相加**（机器实测）：63 规格提取器与 326
  交集 **0**（属 P1-A 116 的 simple 组）；103 rolePermission
  与 326 交集 **58**（B2 51 + C4 7，owner=p2b）；206 遮蔽中
  326 内 **53**、其中 dualRunRecommended **32**；176 隔离为
  中央台账接线层（已接 150 + 隔离 176），当前空载荷实跑
  326 分布：missing 144 / rejected 34 / partial 1（REPORT03
  未达标 partial，ok:false）/ incomplete-denominator 30 /
  classified 69 / classified-isolated-contract 48，ok:true **0**。
- 「29 无统一入口」在仓内台账**无对应编号清单**（29 仅见
  P3-BC overlay 在 326 内 29 条、写/敏感路由 29 条两处计数）；
  本组按实测统一入口断点处理并登记，不虚构 29 条清单：
  ①mount 只能供给 backend10，p3a/p1b82/p3bc21/p1a账本7
  执行层无统一入口供数；②p3a69 本地后端只有候选页直调，
  统一派发恒 classified 贴标。两处均已补（见下）。

### 本组改代码（共同底层，一次打通多项）

1. **63 无提取器 → 规格提取器接回 owner**
   （`muse-p1a-closeout.mjs`）：63 条（POOL01–22 +
   FN003–009/C01/C12/FN011/C20/C29/EV02/EV03/FN018/C05/C06/
   C40/EV07/EV13/EV11/FN010/C38/FN016/FN017/R04/R05/
   REVIEW02–05/REVIEW08/C08/C10/FN021/C11/FN050/C21/C23/
   FN098/FN047）此前 hub 恒 `awaiting-real-payload` 无逐条
   判定，逐项规格（required/checks/route/池身份，各条不同）
   只在影子 423 层。现 `dispatchP1a` 按规格真提取真判定：
   路由规格从路由表取本条路由回包（串路由如实 missing 列明
   缺哪条）、池规格经 `poolBoard` 派生本池行、派生字段逐项
   标注 `derivedFields`、分母无真源不派生不填零（缺
   denominator 如实 missing，防 count<=denominator 恒真）。
   `p1aRemaining`：extractorWired 53→**116**（专用 53 +
   规格 63 分列），realPayloadUnverified 仍 116。
2. **统一入口供数**（`muse-live-entry.mjs`）：mount 新增
   `executionSupply`（对象或 `(id)=>对象`），白名单透传
   backend/p1b82Execution/p1b82Req/p1b82Trusted/
   p3bc21Archive/p1aLedger7/idempotencyKey/revision；
   身份 ctx 只认会话 role + 宿主 ctx.accountId，供给自报
   身份覆盖不采；供给异常不冒充已供给。
3. **176 隔离执行层接统一派发**（`muse-integration-hub.mjs`）：
   宿主供给隔离后端单实例+可信 ctx 时，p3a69 在
   `dispatchIntegrated` 内真执行+回读（此前恒 classified）；
   body 剥离 role/id/session/opts 自报字段，空 body 不冒充
   显式请求。结果 proof:isolated/countsAsReal:false/
   realPost:false 不变——隔离执行不计真实写、不转完整。
   无供给仍 classified 贴标如实。
4. **206 遮蔽键全双跑取严**（`muse-live-entry.mjs`）：此前
   仅 144 dualRunRecommended 补跑影子，62 条（p2b32/p3a11/
   recon·handler·market19）影子判定从不运行。现 206 全跑
   （counts=false 不重复计数），影子明确拒绝
   （rejected/invalid/conflict/error）且 owner 为通过/贴标
   态时 countingVerdict 降 rejected；影子 missing 只表缺
   供数、不误杀 owner。dualRunRecommended 标记保留原口径。
5. **103 rolePermission 如实分类**（不改标签冒充）：C329
   绑定 handler=rolePermission 共 103 条，实际派发走逐项
   语义/permissionFor 真源，粗粒度 `rolePermission(role,
   action)` 不是执行路径（p2bp3 线02–04 已审计）。326 内
   58 条 owner=p2b 权限契约判定可达，缺后端白名单真值/
   step-up 绑定，守卫通过≠后端放行；其余 45 条不在 326。
   空载荷 103 条逐条不 executed（专项 D6 实测）。

### 真实历史数据验证（2026-12-18 收盘，非合成冒充）

- FN010 指数：上证 3619.74 / 深证 10722.548 / 创业板
  2338.389（新浪/腾讯双源，见 real-batch-b 凭据）经路由表
  提取 partial；串日指数行 rejected；无关路由表 missing
  列明 `route:/api/reference-indexes`。
- POOL01：poolBoard 收盘档案行派生后仅缺 denominator
  （分母真源未供，不造）；直供分母 5582（12-18 腾讯名册
  全到数）partial，count>denominator 与串池均 rejected。
- 池成员资格未经后端候选真源核验，partial ≠ 转完整。

### 实测

- 新增专项 `muse-326-group-d` 6/6（63 全接/真实历史/池
  分母/统一供数身份/206 全双跑/103 分类）。
- 关联回归：live-entry+p1a-integration+medium21+m09x
  29/29（旧断言 53/awaiting/影子不跑已按新真源更新，非
  放宽）；group-d+live-entry+p1a-integration+p3a69+
  dispatch-truth 37/37；hub-shape/live-formal/semantics
  25/25；p1a 全套+hub-p2b+semantics-423+wiring-runtime+
  batch72 66/66。未跑全量（并行组同目录改动中，待中央
  攒批统一全量+CI）。
- 三计数分开：接线层 150+176 不变（本组不改层级计数）；
  底层打通：63 提取器接 owner、统一供数入口、p3a69 统一
  派发执行、206 全双跑；转完整 **0/326**、签收 453/1229
  新增 0。

### 剩余（如实分类，不推给通用挂编号）

- 63：提取已接，剩真实回包逐条供数（池分母/池资格后端
  真源、lock/holdings/push-log 等路由回包）+ 中央裁决；
  与 326 无交集，不计入 326 转完整。
- 176 隔离：执行层可经统一入口供给真跑（本地隔离），剩
  真实后端写+回读、身份/落库定性、内键真值（C3 7）、
  STATE 生产注入（C6 8）、研究样本全集——真值型缺失不因
  本组释放。
- 206/144：双跑已全覆盖取严，剩影子与 owner 判定分歧的
  逐条裁决口径（中央）与真实回包下复跑。
- 103/58：剩后端白名单真值逐条核对 + step-up 后端绑定；
  edit 未入白名单者不得自扩。
- 29：清单未明，待中央指明对应编号后逐条复核；本组已补
  的统一入口断点见上。
- 未验：登录真实回包逐卡、正式入口实测、真机双端、自然
  盘中、飞书实发、真实写闭环、全量回归与 CI 终态。

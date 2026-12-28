# 红队 P3-A19：串项 / 非 edit / 重放 / 未知结果打隔离环（2026-12-19）

对象：#1149 本地源 P3-A 写链 89 隔离环——`muse-integration-hub.mjs`
（`dispatchIntegrated` 同步贴标、`dispatchP3aWriteIsolated` /
`runP3aWriteSummary` 异步隔离）、`muse-p3a-idem.mjs`（simple12）、
`muse-p3a77-write-loop.mjs`（lock4/query15/pool35/sensitive23 +
隔离幂等仓）、`muse-p3a-write-closeout.mjs`，及隔离环实际走的
`executeWrite`（`muse-wiring-write.mjs`）。
方法：本地内存 mock 探针实测（零真实 POST、零真实账户/通知、
零新增费用、未调用付费 API）；只新建本文件，未改代码、未推送、
未合并、未部署。正式签收仍 453/1229，本线新增 0，干净轮次不因
本文件增加（有新增高风险，见下）。

## 裁决

隔离环作为「隔离证据」大体成立（`proof:'isolated'`、
`countsAsReal:false`、`realPost:false`、同步贴标 `ok:false`、
hub 场景白名单、未知 ack 多数 fail-closed 均守住，见对照组）；
但**不能作为授权证据、跨请求幂等证据或逐条独立完成证据**：
非 edit 入口缺失、未知结果后换键/改载荷无强制拦截、同步串项
守卫可绕、直调未知场景可假 `ok:true`、幂等仓无身份作用域且
回读按路由串项、同证据多编号重复计数。以下高 6 / 中 7，
均为实测复现，不是推测；严重度按「若接正式入口/真实 client
或被当证据消费」评，当前隔离口径下不构成现网写风险。

既有专项基线：p3a hub/idem/77/closeout/classify 合跑
31/31 通过，fail/cancelled 0——下列反例均在既有测试覆盖之外。

## 高

### H1 非 edit 无入口门：view 调用方照样拿到 done/ok 证据

`dispatchP3aWriteIsolated(id, scenario)`（hub:92）签名无
role/session 参数，第三参 `{role:'view'}` 被静默忽略：
`dispatchP3aWriteIsolated('FD163','ok',{role:'view'})`
→ `{state:'done', ok:true, applyCount:1}`。底层
`runP3aIdem`/`runLockWriteLoop`/`runSensitiveRetryLoop` 每次
自建 authority 并自注册 `role:'edit'` 会话（idem:110、
loop:174/328），`runQueryRepeatLoop`（loop:256）无 role 参数
恒以 edit 跑，pool 无角色概念。`view` 只作为 simple/lock 的
「场景名」存在，query/pool/sensitive 传 `view` 反而
`unsupported-scenario`。即任何能调用模块的人都能批量制造
89 条 `ok:true` 证据；`executeWrite` 的 `trusted:false` 注记
在隔离结果里被丢弃。修复：hub 异步入口须收会话/角色并
fail-closed，或结果明确标 `evidenceIssuer:'self-asserted'`；
页面若暴露触发按钮须按真实角色门控。

### H2 未知结果后换键/改载荷无强制拦截，实测重复 apply

`executeWrite` 对 `error-unknown` 只在 `note` 里写「禁止换键」，
无状态机强制。隔离仓实测（POST 落库后断链）：

| 重试方式 | 终态 | applyCount |
|---|---|---:|
| 同载荷省略键（对照） | error-unknown→done，同键 | 1 |
| 同载荷换显式新键 | error-unknown→done，新键 | **2** |
| 改载荷（allow:true→false）省略键 | error-unknown→postcondition-failed，新 scope 新键 | **2** |
| 显式键后省略键（对照） | 同键 | 1 |

改载荷后终态虽非 done，第二次写已落库。保留键表只按
actor+route+body scope 存一份，显式新键直接覆盖旧保留键，
旧键再无从查终态。修复：未知终态须登记 pending-unknown
（actor+route 维度），其解除前同 route 新键/异载荷重试
须拒绝或显式走「已核对终态」流程，不能只靠 note。

### H3 同步串项/非 edit 守卫只看顶层普通对象，可绕

`dispatchIntegrated` 写链守卫（hub:255/257）仅当 payload 为
非数组对象、且顶层 `id`/`role` 已知时才判。实测均返回
`classified`（`ok:false`，故未冒充写成功，但「串项/非 edit
fail-closed」的宣称过宽）：

- 数组载荷 `[{id:'FD999',role:'view'}]`；
- 嵌套 `{result:{id:'FD999'},session:{role:'view'}}`，
  及 `opts:{role:'view'}`（opts 角色完全不读）；
- `id:['FD163']`、`id:{toString:()=>'FD163'}` 经
  `String()` 强转通过（类型未校验）；
- getter 翻转：`id` 第一次读 `FD999`、第二次读 `FD163`
  通过（守卫读两次，TOCTOU）；`role` 同理
  （第一次 `view`、第二次 `edit` 通过）；
- `role` 缺失/`null` 通过（只挡「已知非 edit」）。

修复：payload 先单遍快照（拒访问器/数组），`id` 须字符串
严格相等（归一后），角色须来自会话而非载荷自报，缺失
即拒绝贴标或明确标 `role:'unknown'`。

### H4 直调子模块未知场景假 ok（hub 白名单之外的旁路）

hub 场景白名单守住（`OK`/` replay`/跨档场景均
`unsupported-scenario` 零调用），但导出函数本身不校验：

- `runLockWriteLoop('FD086','bogus')` → `done, ok:true`
  （非 mismatch 即走 ok 分支）；
- `runPoolContractLoop('FD187','bogus')` →
  `response-ok, ok:true, replayCount:1`；
- `runP3aIdem('FD163','bogus')` → 执行 POST+GET、
  `state:'done'`（`ok:false`，但已产生 apply）；
- `runSensitiveRetryLoop('FD264', 0|-1|NaN)` → 零次尝试
  真空通过 `ok:true, state:'pending-backend-contract'`。

修复：各 loop 入口场景/attempts 白名单校验，未知零调用
`unsupported-scenario, ok:false`；导出面与 hub 同口径，
不留第二账本式旁路。

### H5 隔离幂等仓无身份作用域，回读按路由串项

`createIsolatedIdempotentStore`（loop:44）`post(route,body,key)`
无 actor/session/account 维度：同键同载荷的「另一用户」
直接拿到首个 ack 的 `replayed:true`（watch/receiver/lock
正文不含账户字段，无从区分）。回读 `readbackByRoute`
只按路由存一份（loop:66）：A 落库→B 同回读路由落库后，
重放 A 拿 ack A，但 `get` 返回 B 的回读——ack 与回读
来自不同写。`verifyLockReadback` 对 FD064 的 ack 拿去验
FD065 直接通过（两条 route/body/ack 形态全同）。
修复：仓键须含 actor+route， 回读须按 key/目标绑定存取；
后端幂等契约若照此模拟落地即串户，须在契约里明写作用域。

### H6 幂等指纹弱于键 scope，碰撞 + 未捕获崩溃

`payloadFingerprint`（loop:34）的 canon 与
`idempotencyScope` 的类型标签 canon 不一致，实测碰撞
（同键异载荷应 conflict 却判重放）：`qty:NaN`≡`null`、
`Infinity`≡`null`、`undefined`≡缺失、`-0`≡`0`、
嵌套任意层 `idempotencyKey` 不同≡相同、`Date`≡`{}`、
`Map`≡`{}`（`'1'` vs `1` 正确区分）。且
`{qty:1n}` 抛 `TypeError`、循环引用抛
`RangeError: Maximum call stack size exceeded`，
`store.post` 未捕获——直调即崩，不 fail-closed。
修复：指纹复用 envelope 类型 canon + 节点/深度预算，
异常转 `invalid` 终态。

## 中

### M1 同证据多编号 + 场景标签改写，okCount=89 不可逐条读

FD064/FD065 隔离证据除 id 外全同；FD094/FD095 同
route/resp/field；pool 每路由 9 条共用同一 snapshot 只换
field；query 多条共用同一 resp。`runP3aWriteSummary`
`okCount:89`（done16/query15/待契约58 分报是对的），
但 ok 计数是「同一 mock 被数多次」，不能当 89 份独立
证据。另场景标签被改写：query 传 `ok` 返回
`scenario:'repeat'`，sensitive 传 `ok` 返回
`scenario:'retry-gate'` 且实际跑 3 次——证据与请求
场景对不上账。修复：汇总附证据去重数（route+body+resp
指纹），结果保留请求场景与实际场景双字段。

### M2 ack 弱绑定：裸 ok 即 done

watch 路由实测 ack `{ok:true}`、`{ok:'true'}`、
`{ok:true,state:''}`，只要回读匹配即 `done, ok:true`；
ack 不要求回显幂等键/目标/code。回读为数组
`[{code:'600000',enabled:true}]` 也被包装接受 done。
lock/simple 的独立 binding 复核能补一部分，但
`executeWrite` 本身的 done 不绑 ack 身份，串 ack
（别的写的 ack + 本回读）无法发现。修复：ack 须回显
key 或目标标识并核对，`ok` 须布尔真值。

### M3 pending 被压成 rejected 且无未知提示

ack `{ok:true,state:'pending'}` → `rejected, ok:false`，
无 `note`（键被静默保留，同载荷重试实测同键恢复 done）。
`pending` 语义是「可能已受理」，压 rejected 会诱导
改参/换键，与 H2 叠加即重复落库路径。对照：
`approved`/未知词→`error-unknown` 带 note（守住，
含已知 FD064 碰撞）；`in-progress` 透传；
`readback-xyz` 这类自造 `readback-*` 状态原样透传
（`ok:false`，但终态词表可被服务端任意扩展）。
修复：pending 类归 `in-progress/error-unknown` 口径
带同键提示；`readback-*` 只透传已知枚举。

### M4 pool/query 校验漏字段级矛盾

`validatePoolPayload`（closeout:182）实测 `response-ok,
ok:true`：删 `ok` 字段、加 `state:'mystery'`、加
`id:'FD999',role:'view'`、FD191（quote 字段条）
`quote:null`、重复 code 写成 `' 600000 '` 或数字
`600000` 与 `'600000'` 并存。query FD059 回包
`stats.pending:99` 与 list 1 行矛盾仍
`isolated-query-ok`（跨字段核对只有 FD062 等少数条）。
修复：pool 须 `ok===true` 且 state 在已知词表、quote
条须有价或明确降级、code 归一后查重；query 同路由
条目共享跨字段核对。

### M5 并发同 scope 误杀且不分编号

同 actor+route+body 并发、即使显式键不同：
一 `done` 一 `duplicate-in-flight`，POST 只发 1 次。
FD064/FD065、watch 四条、receiver 四条等同正文编号
在 `executeWrite` 层无编号维度，天然同 scope——
既是串项（H5）也是可用性误杀，`duplicate-in-flight`
结果不带幂等键，调用方无从同键查终态。修复：
inFlight 键含显式键或返回保留键供轮询。

### M6 模块级会话 16.7 分钟过期，证据随页面存活衰减

closeout:61 / classify:164 在模块加载时注册
`expiresAt:Date.now()+1e6` 的会话。时钟推进 33 分钟
实测：`runLockDryRun('FD086')` 与
`runP3aDryRun('FD163')` 变 `unauthorized, calls:0`，
`runSensitiveGate('FD264')` 的 `ok` 由 true 翻 false
（execState 变 unauthorized 而非 invalid）。方向是
fail-closed（好），但长存活页面里同一隔离环前后结论
不一致，且 sensitive 的 ok 语义被会话过期污染。
修复：每次运行现注册会话（与 idem/loop 一致）。

### M7 `ok` 语义混杂，单字段消费必误读

`view` 场景 `ok:true`（表守卫证据成立）、sensitive/
pool `ok:true`（表门禁/契约证据）、汇总 `okCount:89`
含待契约 58、同步贴标 `ok:false`。只读 `ok` 的消费
方会把「被拒绝/待契约」读成成功。修复：结果加
`okMeaning` 枚举或拆 `guardOk/evidenceOk/writeOk`，
汇总禁止只报 okCount。

## 对照组（守住，不重复报缺陷）

- 同步守卫：兄弟编号 `id:'FD164'`、全角、零宽字符、
  数字 id 均 `rejected`；`role:'EDIT'/' edit'/['edit']/
  view/unknown/0/false` 均 `rejected`。
- 异步派发：数组/对象/全角/零宽 id 均 `undecided`；
  场景大小写/空格/跨档均 `unsupported-scenario` 零调用。
- 重放：同键异载荷、异路由同键均 `conflict`；非法键
  `invalid` 零 apply；ack 返回值深拷贝，篡改不污染
  重放 ack；hub 内 replay/unknown-retry/readback-retry/
  超时迟到落库同键重试均 apply=1（但每次 hub 调用
  新建仓，跨调用重放不去重——只能证明单次运行内幂等）。
- 未知结果：传输抛错（Error/字符串）、ack null/数组/
  state 数组/数字、未知 state 词均 `ok:false` 且带键；
  回读异 code `postcondition-failed`；query 传输抛错
  `error-unknown`；pool `ok:false` 判 invalid。
- 汇总分报 done16/query15/pending58、
  `formalSignoff:'453/1229'`、`signoffDelta:0` 如实。

## 修复优先级建议（供主工程/中央集成裁决，本线不改代码）

1. H2 未知 pending 状态机 + H1 入口角色门（接真实
   client/正式入口前必须）。
2. H4 子模块场景白名单 + H3 同步守卫快照/严格类型
   （证据口径统一）。
3. H5/H6 幂等仓作用域与指纹（后端契约落地前定稿，
   前端模拟与契约同口径）。
4. M1–M7 证据标注与校验补强；修复后须以本文件原
   反例逐条复跑（换键/改载荷 apply 仍为 1、bogus
   场景零调用、数组/嵌套/getter 载荷 rejected、
   view 调用零 done），不接受只加测试数量。

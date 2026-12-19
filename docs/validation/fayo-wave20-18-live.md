# Wave20 第18路：live-entry 正式入口注入面安全核查（只读）

日期：2026-12-19。范围：`V6_BO/public/nova/muse-live-entry.mjs`、候选页挂载面
`V6_BO/public/nova/muse-candidate.html`、`V6_BO/test/muse-live-entry.test.mjs`。
只读核查 + 本机合成探针；未改共享代码、未推送、未接正式入口、未发真实请求。
本地源非 git 仓库，无 head 可报。现有专项测试 5/5 通过（合成回包，不计签收）。

## 结论（先说人话）

**注入面当前不能作为「真实回包」的信任边界进正式入口。** 它防住了载荷自报
role 提权、注入后改原对象（TOCTOU）、快照回显这几件事；但任何同页脚本
（第三方脚本、被注入脚本、控制台）都能无凭证注入/覆盖/清除，并把任意伪造
数据标成「宿主注入真实回包」且自报来源/交易日/时刻；同时公开的
`resolvePayload`/`dispatchLive` 返回值把整包注入回包原样交回，敏感字段
不脱敏。`acceptance=not-formally-accepted`、`signoffDelta=0` 恒定是真
缓解——伪造不能直接变签收；但展示判定（countingVerdict/displayState）
可被伪造载荷带偏，截图/联调证据可被冒充。模块本身不发请求、不执行
真实写，未发现经此面直达服务端写/账户的路径；风险定位为**证据真实性
与敏感回包泄漏**，不是服务端权限绕过。

## 高

### H1 全局无凭证注入 + 来源/日期/时刻全自报，「真实」标签可伪造
- 候选页 `muse-candidate.html:392` 把整个 mount 挂到
  `window.__FAYO_LIVE_ENTRY__`（可写全局，mount 本身冻结也挡不住替换
  全局引用）；`injectRealPayloads/clearRealPayloads/resolvePayload/
  dispatchLive` 全公开（`muse-live-entry.mjs:327-333`），无宿主凭证、
  无一次性 nonce、无调用方校验。
- `meta.source/tradeDay/at` 纯自报（`muse-live-entry.mjs:122-125`），
  探针实证：注入 `{'/api/state':{ok:true}}` +
  `source='官方真实回包<script>…'`、当日 tradeDay、`at=0` 被接受，
  `sourceLabel` 显示「宿主注入真实回包…（来源 官方真实回包…）」且
  `stale=false`。即手动伪造与宿主真注入在标签上不可区分——手动粘贴
  有「非真实回包」标注，注入面反而给伪造数据发了「真实」标签。
- 同理 `dispatchLive(id,{fetchedByRoute})` 任意调用方可把自备表标成
  「页面已取回包」（探针实证），fetched 来源同样无取数证明。
- 影响：联调/验收截图、逐项判定展示可被同页任意脚本带偏；覆盖/清除
  可制造「回包消失/换包」假象。正式入口若有任何第三方脚本，此面即
  证据污染入口。

### H2 公开返回值整包回显注入回包，敏感字段不脱敏
- `realPayloadSnapshot` 确实只报路由名（测试有 canary），但
  `resolvePayload()` 返回 `payload: injected.table` 全量
  （`muse-live-entry.mjs:199`），`dispatchLive` 的
  `payloadSource: resolved` 同样带全量（`:322`）。探针实证：
  注入含 `token:'SECRET-CANARY-123'` 后，
  `JSON.stringify(resolvePayload())` 与
  `JSON.stringify(dispatchLive(...).payloadSource)` 均含 canary。
- 注入时不剥离敏感键：探针注入 `apiKey/cookie/nested.password`
  原样留存并可经上条读出。宿主若把含会话/账户字段的真实回包注入，
  同页任意脚本一调 `resolvePayload()` 即整包拿走——比快照面宽得多，
  与文件头「快照只报路由名…不回显回包值」的防泄漏口径不一致
  （只防了快照，没防 resolve/dispatch）。
- `ownerResult/supplementary[].result` 亦原样返回派发结果，派发器若
  回显载荷字段，同属泄漏面（本次未逐派发器深挖，列待核）。

## 中

### M1 无体积/深度/节点上限，注入可长时间卡死页面（DoS）
- 仅限路由数 ≤64（`:65`），单回包大小、字符串长度、嵌套深度、
  节点总数均不限。探针：64 路由 × 1MB 字符串注入在约 90 秒内未
  返回（克隆+冻结+`payloadRejection` 全量扫描），手动终止。
  20 万层嵌套被克隆/冻结异常整路拒绝（fail-closed，好），但拒绝前
  已付出深递归成本。手动粘贴 JSON 同样无长度上限（`:185`）。
- 正式入口上同页脚本或误操作大回包即可冻结标签页；无超时/分片。

### M2 `meta.at` 越界使 resolve/dispatch 抛错（可用性）
- `at` 只查 `Number.isFinite`（`:125`）；探针 `at=1e20` 注入被接受，
  之后 `resolvePayload()` 与 `dispatchLive()` 均抛
  `RangeError: Invalid time value`（`:203` `toISOString()`）。
  一次坏注入毒化后续全部判定，直到清除/刷新。`at=0`/未来时刻亦
  原样展示，注入时刻可伪造（与 H1 同源）。

### M3 路由名与 source 无字符集校验，标签含原始 HTML/双向字符
- 路由键只查 `/api/` 前缀（`:70`）：探针
  `/api/<img src=x onerror=alert(1)>…`（565 字符）、
  `/api/state?x=1#y`、`/api/%2e%2e/admin`、`/api//evil` 全部接受，
  `sourceLabel` 含原始 `<img …>`。候选页渲染处用 `esc()` 转义
  （`muse-candidate.html:388,1094,1104`），当前页未实证 XSS；
  但正式入口宿主若把 `sourceLabel/routes/rejectedRoutes` 以
  innerHTML 拼入即存储型 XSS。source 仅截 80 字符，不滤控制符/
  Unicode 双向覆盖符，可做视觉欺骗（如伪装来源名）。

### M4 清除不彻底：市场查询失败/跨日回前台不清注入，无 TTL、无身份绑定
- 清除点：刷新（`muse-candidate.html:1048`）、401 `clearAll`
  （`:464`）、身份/交易日变化（`:503`）——这三处在。
- 但 `loadMarket` 失败分支（`:526-535`）清了 `sessionRole/tradeDay`
  却**不清注入**；非 401 失败（如 500/超时/业务拒绝）后旧注入仍在，
  且 `getCtx().tradeDay=null` 只标 stale 降级、仍参与判定。
- 跨日回前台（`:1038-1046`）只清派生区、不清注入（靠 stale 降级）。
- 模块层无过期时间、无会话指纹绑定，清除完全靠宿主自觉调
  `clearRealPayloads`；正式入口宿主漏调一处即串身份/串日。
  失败的注入调用保留旧注入（探针实证），部分合法注入整表覆盖旧表
  且 `accepted=true`（rejectedRoutes 仅列示）——宿主若不查
  rejectedRoutes，会误以为全表已注入。

### M5 tradeDay 只验前缀格式，不验日历合法性、不与回包内日期交叉核对
- `day10`（`:42-43`）只截前 10 字符：探针 `2026-99-99` 被接受为
  tradeDay，`<当日>Tgarbage` 后缀垃圾也判 `stale=false`。
  候选页自身的 day10 已做日历合法性校验，live-entry 未跟齐。
- stale 只比 meta 自报日 vs ctx 日，不看回包内部日期字段：旧回包
  配当日 meta 即冒充当日（与 H1 叠加，宿主误标也无人拦）。

## 低 / 观察

- L1 拒绝信封判定查原对象、存储查克隆副本（`:74-78`）：嵌套 getter
  探针下信封判定 fail-closed（accessor 命中拒绝），未实证绕过；
  但口径上应改查克隆副本，消除「查 A 存 B」的结构性缝隙。
- L2 `__proto__` 探针未污染原型（structuredClone 后为自有键），
  路由键须 `/api/` 前缀亦挡住顶层原型键；此项当前安全，下游派发器
  若做深合并需另核。
- L3 注入通知 `onPayloadsChanged` 只带路由名，回调异常被吞
  （`:106-108`），无泄漏；但清除通知带 reason 字符串，宿主拼
  innerHTML 时同 M3 注意转义。

## 已确认的正面防线（勿回退）

- role 只认宿主会话 provider，单载荷自报 role 被覆盖，纯路由表不
  注入 role（`:255-262` 附近，测试覆盖 view 自报 edit 不提权）。
- 注入深克隆+深冻结，注入后改原对象不影响判定（TOCTOU，测试覆盖）。
- 未知编号零派发 fail-closed；拒绝信封降级不报正常；补充证据
  counts=false 不升级；手动非法 JSON 不静默落回注入。
- `acceptance` 恒 `not-formally-accepted`、`signoffDelta` 恒 0；
  模块不发请求、不写存储、不执行真实写。

## 整改建议（按序，正式入口挂载前）

1. **去全局或加凭证**：正式入口不要把 mount 挂 `window`；宿主经
   闭包/模块引用注入。若必须全局，注入须带宿主一次性凭证且用后
   即焚，并把标签改「外部注入载荷（来源自报，未验证）」，真实性
   只认页面自身 fetch 取数链。fetchedByRoute 同理只许页面内部调用。
2. **返回值脱敏**：`resolvePayload/dispatchLive` 对外版不带
   `payload` 全量（只带 sourceKind/路由名/stale），内部判定用私有
   通道；注入时按敏感键清单剥离或拒绝含 token/cookie/password/
   apiKey 等键的回包。
3. **限额**：总字节、单字符串、深度、节点数上限（如总 ≤2MB、
   深度 ≤32），超限整表拒绝；手动 JSON 同限。
4. **meta 校验**：`at` 限合理区间（不早于当日零点、不晚于现在+
   容差）且内部生成而非自报；tradeDay 做日历合法性校验并与回包
   内日期字段交叉核对，不一致标 stale；source/路由名白名单字符集
   + 长度上限，滤控制符/双向符。
5. **生命周期**：注入绑会话指纹 + TTL（如 10 分钟），身份/交易日
   变化、市场查询失败、跨日回前台、401 一律清；部分拒绝时
   `accepted` 应为 false 或显式 `partial=true` 供宿主拦截。
6. **补测试**：canary 扩到 resolve/dispatch 返回值；伪造 meta 标签
   不得称真实；`at` 越界不抛错；超大/超深载荷限时拒绝；市场失败
   清注入；路由名/source 注入字符拒绝。

## 未验

- 正式入口（muse-live）本地源不存在，未验真实宿主如何调用注入面、
  是否转义 sourceLabel、是否查 rejectedRoutes。
- 派发器 ownerResult 是否回显敏感载荷字段未逐个深挖。
- 真实回包、真机双端、盘中、飞书、真实写均未验；本报告不计签收、
  不升级任何完成状态。

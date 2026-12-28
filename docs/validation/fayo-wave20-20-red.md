# 第20路红队：hub / 入口假正常反例（只读挑刺）

- 范围：`V6_BO/public/nova/muse-integration-hub.mjs`、`muse-live-entry.mjs`、`muse-hub-shape.mjs`、`muse-dispatch-truth.mjs`、`muse-candidate.html`（候选入口消费面）。
- 方法：只读源码 + Node 内存探针实测反例（未改共享文件、未推送、未发请求、未执行真实写）。探针脚本在 `/tmp`，不入仓。
- 快照警告：探针期间其他路正在并发改 hub/truth（union 692→731、空载荷分布新增 `classified-isolated-contract:38`），以下数字为 2026-12-19T12:32Z 前后实测快照，复跑前须以当时源码为准。快照 md5：hub `179a38ee…`、live-entry `4a3e022c…`、hub-shape `7b1a3db5…`、candidate `a68a8edf…`、dispatch-truth `911c3cbb…`。
- 裁决：**不通过（假正常面未收口）**。空载荷本身没有直接报 `ok:true`（这点守住了），但入口/hub 的消费形状仍有多条把「未判定/拒绝/隔离/自报」读成正常的路径，且专为防假绿写的 hub-shape 层根本没接进任何消费方。正式签收新增 0，`acceptance` 恒 `not-formally-accepted` 的标注不能替代判定形状本身 fail-closed。

## 高

### H1. hub-shape 防假绿层零消费方——写了没接，等于没防
`grep -rn muse-hub-shape V6_BO/` 唯一命中是其自身测试 `V6_BO/test/muse-hub-shape.test.mjs`。候选入口、live-entry、hub 均不 import `normalizeHubResult/dispatchHubShape/summarizeHubShapes/isHubGreen`。该层注释自述要防的「空载荷 classified 被按非失败计数、ok 缺失默认正常、空数组 every() 真空全绿」，在真实消费链上仍全部敞开（见 H2/H3）。这是典型的「模块写了没人调用」形式完成。

### H2. `dispatchLive` 只要编号有 owner 就恒 `ok:true`，与判定无关
live-entry 返回体硬编码 `ok: true`（`muse-live-entry.mjs` dispatchLive 末尾），`countingVerdict` 为 rejected/missing/unknown/classified 时亦然。实测（空载荷）：
- `80.i` counting=`missing`，`ok=true`
- `15.a` counting=`rejected`（ownerResult 连 `ok` 字段都没有），`ok=true`
- `18.a` counting=`unknown`，`ok=true`
- `FD163`（P3-A）counting=`rejected`，`ok=true`
任何按通用约定读 `result.ok` 的宿主/汇总/健康检查都会把整批未判定读成全绿。候选页自身读的是 `displayState`，但 API 形状本身就是假正常陷阱；且未知编号返回 `ok:false`，更强化「ok=true 即通过」的误读。

### H3. hub 分支返回形状仍不统一：空载荷 411 条无 `ok`、31 条无 `state`
对 truth 名册全部编号空载荷直调 `dispatchIntegrated` 实测分布：`missing 354 / classified 89 / rejected 79 / awaiting-real-payload 63 / undecided 49 / classified-isolated-contract 38 / incomplete-denominator 31 / unknown 28`（合计 731，与当时 union 一致）。其中：
- 411 条结果没有 `ok` 字段（`!Object.is(r.ok,false)` 或 `r.ok !== false` 式汇总即假绿）；
- 31 条（09.a/09.o 等 recon-health）没有 `state`、只有 `status=incomplete-denominator`（只读 `state` 的消费方得到 `undefined`，默认分支极易落「正常」）；
- `classified 89 + classified-isolated-contract 38 = 127` 条是「仅贴标/隔离契约」语义，状态词本身不带否定，若汇总按「非 rejected/missing 即覆盖/通过」计数即 127 条假绿；
- `awaiting-real-payload`、`classified-isolated-contract` 是 hub-shape 的 `UNDECIDED_STATES` 未收录的新状态词（靠 unknown-state 兜底才没绿，属侥幸而非契约）。
hub 层没有统一信封（ok/state/verdict 三件套），把 fail-closed 全押在每个消费方自觉上。

### H4. 注入「真实回包」来源纯自报，且入口把注入面挂到 window 全局
候选页 `window.__FAYO_LIVE_ENTRY__ = liveEntry`，页面文案亦明示该注入面。`injectRealPayloads` 不校验调用方身份、不校验回包与真实接口的任何绑定：实测注入手编 `{'/api/state':{ok:true,sessionRole:'edit',fake:1}}` + `source:'我编的'`，返回 `accepted:true`，`realPayloadSnapshot()` 报 `hasPayloads:true`，`resolvePayload` 标签为「宿主注入真实回包 …（来源 我编的）」。即任何能执行页面脚本的人/扩展/被注入脚本都可把编造数据洗成「真实回包」进入判定，且标签仍称真实。`meta.at` 可为未来时间（实测 +1e12ms 显示 2058 年仍 `stale:false`），`meta.tradeDay` 只过正则不过日历校验（`2026-02-30` 与 ctx 同值即 `stale:false`；候选页自己的 day10 是校验日历日的，live-entry 的 day10 没有）。来源可信度为零时不得使用「真实回包」措辞，至少须标 self-asserted 并降级计数。

### H5. stale / 拒绝信封 / 补充证据拒绝只改展示字符串，不改计数判定
`countingVerdict` 仅在单载荷拒绝信封时降为 rejected；以下情形计数判定原样保留、仅 `displayState` 拼后缀，`ok` 仍 true：
- 注入回包 stale（交易日不一致/未标注）；
- 路由表含拒绝信封路由（实测注入 `{'/api/state':{ok:false}}` + 旧交易日：counting 仍为 owner 判定，display 才带降级后缀）；
- 补充证据被拒（`supplementaryRejected=true` 时 counting 不变）。
按 `countingVerdict` 做机器汇总的一方完全看不到降级——「计数判定」名不副实，降级只存在于给人看的字符串里。另：`SUPPLEMENTARY_REJECT` 状态集不含 `unknown/incomplete*/classified/awaiting-*/needs-backend/missing-readback`，补充证据落这些状态时连展示降级都不触发（空载荷实测补充证据只有 missing，未触发此洞，但状态词表无契约锁定，新增状态默认放行）。

### H6. hub-shape 自身可被伪造行/元数据证据刷绿（接上之前先修）
即使将来接线，现实现仍有实测绕过：
- `summarizeHubShapes` 对「形状像已归一」的行（有 `verdict`+`green`+`shapeIssues` 键）直接信任、不复核：伪造 `{id:'X1',verdict:'ok',green:true,shapeIssues:[]}` → `allGreen:true, ok:true`；`green:false`、`shapeIssues:['id-mismatch']`、无 id 行同样全绿；`expectedIds` 非数组（如字符串）被静默忽略后全绿。
- `normalizeHubResult` 证据判定把元数据当证据：`{id,state:'ok',wired:true,countsAsReal:true}`（META_KEYS 大小写不一致，`countsAsReal` 未命中小写化比对）、`checkedAt`、`value:0` 均判 green；`ok` 字段缺失不阻断绿（仅记 shapeIssue）。
- 降级字段只认严格类型：`missing:'price'`、`issues:'stale'`、`conflicts:'dup'`（字符串而非数组）、`success:'false'`、`level:'Partial'`、`proof:'Isolated'` 全部被忽略后判 green。
- id 串项只查字符串：`id:123` 或 id 缺失 + `expectedId:'X1'` 仍 green（期望 id 被直接填入结果）。
该层定位是「判定收敛」，但输入信任模型未声明：它既不验证证据真实性、又对畸形降级字段 fail-open，接线后会给假绿盖一层「已归一」的章。

## 中

### M1. fetched / manual 载荷无新鲜度判定，跨日旧回包不降级
`resolvePayload` 对 fetched/manual 恒 `stale:false`。候选页 `checkCtx()` 明明算了 `fetchedCrossDay`，但 live-entry 只取 `now/tradeDay/roster`，`fetchedCrossDay/rosterConflicts/totalStocks` 全被丢弃；`run423Check` 仅对 p2a 路由附 ctxNote 跨日提示，非 p2a 编号用昨日 fetched 回包判定无任何 stale 标注。实测 fetched `{'/api/state':{day:'2020-01-01'}}` → `stale:false`，标签「页面已取回包」无日期。手动粘贴旧 JSON 同理（虽标非真实回包，但新鲜度维度缺失）。

### M2. 路由表校验静默丢弃坏路由，部分表冒充整表
`validateRouteTable` 把非 `/api/` 键、非对象值、克隆失败路由静默剔除：fetched 实测混入 `junk` 键与 `/api/x:'str'` 后标签只报「页面已取回包 /api/state」，不提被丢弃项；注入返回虽带 `rejectedRoutes`，候选页 `onPayloadsChanged` 只展示成功路由。`accepted:true` 只要求至少一条路由存活——注入 1 条好 + N 条坏（含拒绝信封）与全好在入口展示上无区别。

### M3. INTEGRATION_WIRED 计数不可加总、含硬编码与子集重复，易被读成覆盖数
实测该对象 49 个键、朴素求和 1926，远超 union 731 / 1229 台账：同一批条目以 total/子集/分档多键重复出现（如 p3bc 49 与 p3bcEvidence49、p2a 158 与 complex52/candidate10/quote3、p3aWrite 89 与 lock/query/pool/sensitive 分档），且 `p1a43:43`、`p1bLedgerReconReadback:1` 为硬编码字面量而非名册长度。对象无 `note`/去重口径字段（truth summary 有，hub 没有），任何仪表盘式消费都会虚报覆盖。

### M4. 影子成员 62 条不双跑且无降级标注
truth 实测 `shadowed 206` 中 `dualRunRecommended 144`，余 62 条（如 recon-health 影子 batch72、P3-A 影子 dispatch423）owner 判定即终判，影子判定从不运行；候选页仅对 shadowed 含 dispatch423 时补一句说明，batch72 影子（如 11.a）无任何提示。owner 通过而影子本会拒绝的情形在结构上不可见——这正是双跑机制要防的，但覆盖口径（为何这 62 条可免）只在 truth 注释里，无逐条证据。

### M5. 候选入口步骤/胶囊绿态与数据完整性脱钩
- `pillMode` 仅因 `client.js` import 成功即绿（`pill ok`），未做任何接口/鉴权探活；
- `loadMarket` 只要 `/api/state` 不抛错即 `setStep(1,'done')` 绿边，指数缺失、sessionRole/tradeDay 为 null 时亦然（正文有如实文字，但步骤条是第一眼信号）；
- `loadPools` 无论 ready 多少（0/22 亦然）恒 `setStep(2,'done')`。
步骤条「done 绿边」表达的是「请求跑完」而非「数据可用」，与页面其它处严格的缺失标注口径不一致。

### M6. 异常面：注入 meta getter 直接抛错穿透入口
`injectRealPayloads(table,{get source(){throw …}})` 实测抛错未捕获（meta 字段裸读）；`getCtx/getSessionRole` 有 try 兜底而 inject 没有。宿主注入面抛错若被宿主 catch 后忽略，会留下「以为注入了、实际没有」的旧状态继续判定。hub 直调面同理：未知/对象 id 返回无 `ok` 的 undecided（形状问题并入 H3），getter 载荷在 P2-B 分支被守卫拒绝（这点是好的），但其余分支无统一抛错收敛，靠 live-entry 的 dispatchByTruth catch 兜底。

## 守住的（复跑确认，非表扬性结论）
- 空载荷全名册无一条 `ok:true`；未知编号/`__proto__`/`constructor` fail-closed undecided 不误路由。
- 单载荷拒绝信封（`{ok:false}`）能把 countingVerdict 降为 rejected；手动载荷自报 `role:'edit'` 被会话 role 覆盖，view/未知/畸形 role（`EDIT`/`edit `/对象/数字）对 P3-A 均拒绝。
- 注入深克隆冻结、快照不回显回包值、401/刷新/身份变化清注入（候选页侧）逻辑存在。
- hub-shape 对裸绿 `{id,state:'ok',wired:true}`、空清单汇总、未知状态能 fail-closed（但见 H1/H6：没接线且可伪造）。
- acceptance/signoffDelta 在各层恒封顶，未发现自签。

## 整改方向（仅建议，本路未改任何共享文件）
1. hub 出口统一信封：每条结果必含 `ok:boolean / state / verdict / wired / acceptance`，classified/awaiting/incomplete 等非通过态 `ok:false`；live-entry `ok` 改为由 countingVerdict 推导（或改名 `dispatched`），禁止恒 true。
2. hub-shape 要么真正接进 live-entry/候选页唯一消费链并修 H6（汇总复核每一行、证据白名单、降级字段畸形即 undecided、id 非字符串即串项），要么删除以免「已有防线」的错觉；新状态词须登记进状态契约表，汇总对未登记状态 fail-closed。
3. 注入面：去掉 window 全局或加宿主令牌校验；来源标注改 self-asserted、tradeDay 日历校验、at 不得为未来；stale/拒绝信封/补充拒绝必须降 countingVerdict 本身而非仅 displayState。
4. fetched/manual 带取数日并参与 stale 判定；live-entry 透传 fetchedCrossDay/rosterConflicts；路由表被丢弃项必须在标签与计数中显式列示。
5. INTEGRATION_WIRED 加去重口径与不可加总标注、去掉硬编码计数；62 条免双跑影子逐条登记理由或纳入双跑；步骤条 done 绿边与数据完整性绑定（缺失/0 ready 用 warn 态）。

## 计数口径（分开统计，不混）
- 本路实测反例命中：高 6 组（H1–H6）、中 6 组（M1–M6），均为内存探针/源码证据，非真实回包、非盘中、非真机验证。
- 正式签收新增：0；1229 分布未因本报告变化；未合并、未部署、未推送。
- 未验：真实回包逐卡、正式入口集成、iOS 真机、盘中、飞书实发、写闭环——本路均未触及，不作结论。

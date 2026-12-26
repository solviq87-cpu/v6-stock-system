# 17号红队增量审查（2026-12-19 晚）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 方法：独立内存探针（/tmp，不入仓）+ 源码 grep + 相关永久回归复跑；
> 不复用蓝方结论、不改共享代码、未推送/合并/部署、零真实写/通知。
> 裁决：**不通过**。转完整仍 **0/326，剩余 326**；正式签收
> 453/1229 新增 0。干净轮次仍 0。

## 已关闭（原反例复跑确认）

- 旧 H2：`dispatchLive` 空载荷 80.i/15.a/18.a/FD163 现
  `ok:false`，ok 随 countingVerdict 推导；未知/`__proto__`
  undecided fail-closed。
- 旧 H1 部分：`normalizeHubResult` 已被 `muse-live-entry`
  真调用（shape 随 dispatchLive 返回）；但
  `summarizeHubShapes` 生产零消费方（仅自身测试），见 R2。
- 旧 H4 部分：注入标签已改「外部载荷…尚未验证…自报来源」；
  非法日 `2026-02-30` 不再冒充交易日（tradeDay=null、
  stale=true）；拒绝信封路由显式登记并降级展示。
- C6 空载荷：聚合 `ok:false`、converted 0、
  productionTruthMissing 8/8，isolated-ok 不冒充生产真值。
- sensitive15Gate 深层 token：拒绝且不回显敏感值，
  identityVerified=false。

## 高

### R1. normalizeHubResult 元数据/模拟/过期/嵌套拒绝可刷绿（已接正式入口）
`{id:'X1',state:'ok',wired:true,countsAsReal:true}` →
`ok:true/green:true`（countsAsReal 被当非元数据证据，
META 比对大小写不一致）。同理 `simulated:true`、
`stale:true`、`meta:{ok:false}` 均 green。ok 缺失仅记
shapeIssue 不阻断。该层已进 live-entry，owner 结果只要带
上述任一键即可盖绿章。整改：证据白名单、countsAsReal/
simulated/stale/嵌套拒绝一律降级、ok 缺失不得 green；
永久回归须含此四反例。

### R2. summarizeHubShapes 伪造行全绿且生产零消费
伪造 `{id:'X1',verdict:'ok',green:true,shapeIssues:[]}` →
allGreen/ok true；`green:false`+`shapeIssues:['id-mismatch']`、
无 id 行、expectedIds 传字符串，同样全绿。重复/额外 id
已能降 partial（守住）。整改：汇总逐行复核（不信任
verdict/green 自报）、expectedIds 非数组 fail-closed；
接中央汇总前必须先修，否则不得宣称已有汇总防线。

### R3. 架构门禁当前红：新蒸馏模块未接判定真源
复跑 hub-shape+live-entry+architecture+role-gate-wave17+
producer-c6+extractor63 共 46 例：45 pass / **1 fail**——
`muse-distill13-screening.mjs 未接判定真源`。与
remaining7 记录的同类根因复发（新模块落盘未跑架构门禁）。
攒批推送前必须清零，不得删测试/加豁免。distill13/14/15
目前除自身外无生产消费方登记，属独立模块待接线，
不得计业务完成。

## 中

### R4. 注入面仍自报 + window 全局 + getter 穿透
手编回包 `source:'我编的'` 仍 accepted、hasPayloads=true
（标签已如实降级措辞，但计数面仍接受）；未来 at 未拒绝
（注入时刻被改写为当前时刻，属可接受但须登记）；
`muse-live.html`/`muse-candidate.html` 仍挂
`window.__FAYO_LIVE_ENTRY__`；meta getter 抛错仍穿透
`injectRealPayloads` 未捕获。整改：宿主令牌或去全局、
getter fail-closed 返回 rejected 不抛。

### R5. sensitive15Gate / C6 producer 生产零调用
grep 证实 `sensitive15Gate`、`produceC6Item/
produceC6StateUi05Evidence` 除定义与测试外无 hub/入口
调用方。凭据已如实登记待中央集成，红队确认：不得以
专项通过冒充正式入口已接；中央接线后须复跑深层敏感/
串项反例走正式链。

### R6. INTEGRATION_WIRED 不可加总（旧 M3 未关）
现 54 键朴素求和 2177，远超 union/1229；含硬编码
p1a43:43、p1bLedgerReconReadback:1。无去重口径字段。
任何仪表盘消费即虚报覆盖。整改：加 note/去重口径、
硬编码改名册长度。

## 计数口径
- 本轮新确认：高 3 组（R1–R3）、中 3 组（R4–R6）；
  旧 H2/H4 部分关闭如上。
- 未验：真实后端回包、自然盘中、真机、飞书实发、
  真实写闭环。本报告不替代最终验收。

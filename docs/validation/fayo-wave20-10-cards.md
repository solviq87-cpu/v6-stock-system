# 绯曜 #1149 · 20路第10路：40卡 card-evidence / gap / tier 入口展示缺口（只读核查）

- 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查
  `muse-card-evidence*.mjs`、`muse-card-gap.mjs`、
  `muse-card-wiring-tiers.mjs`、`muse-card-tier-verify.mjs`
  及其在入口页的展示接线。
- 本路只写本文件；未改共享代码、未推送、未合并、未部署、不签收。
- 证据边界：以下均为本地离线实跑（空载荷 / view 角色为主）与
  源码引用核查；真实回包逐卡 `responseVerified=0/40`，
  正式签收新增 0。绑定 / note 字段名 / 离线样本均不冒充真实回包验收。

## 结论先行

模块层已齐、入口层只接一半：

1. **唯一真正展示入口是候选页** `V6_BO/public/nova/muse-candidate.html`
   的 FD 逐卡校验区（单卡 + 40卡总览）。正式入口隔离层
   `muse-live-entry.mjs`、预览页 `muse-wiring-preview.html`
   均未接 card-evidence / gap / tier 任一展示。
2. **gap 判定层整体孤儿**：`muse-card-gap.mjs` 的逐卡 verdict /
   severity / primaryOwner / nextAction / 派单队列无任何非测试消费者，
   入口看不到「缺口归谁、下一步做什么」。
3. **宿主注入真实回包喂不到逐卡校验**：423 派发走
   `liveEntry.dispatchLive/resolvePayload`（手动 > 注入 > 已取），
   40卡却走自有 `resolveCardPayload`（手动 > 页面已取），
   `window.__FAYO_LIVE_ENTRY__.injectRealPayloads` 对 40卡无效。
4. 40卡总览是手写循环复刻批量汇总，未用现成的
   `evidenceDisplayAll / verifyAllCardsWithTier / judgeAllCardGaps`，
   且不显示 tier 列、gap verdict、owner、priority，汇总漏计
   skipped / extra / payloadNotCounted / semanticUnknown。

## 实跑基线（离线，空载荷 view）

| 口径 | 结果 |
|---|---|
| 证据三档 | 契约 22 / note 12 / 无证据 6（C20/C21/C26/C34/C35/C36，含本地卡 C36） |
| 契约绑定 | 唯一 268；逐卡合计 297；共享路由重复 29（须分开报） |
| 路由 | 唯一 105；有契约字段 32；无契约字段 73 |
| note 字段 | 31（空载荷未见 31/31） |
| 语义 | 已知 253 / 未知 15（唯一绑定口径）；敏感字段 5（只记名） |
| tier 分级 | simple 5（C01/C03/C05/C12/C18）/ medium 17 / complex 17 / local 1（C36） |
| gap verdict | contract-full-routes 5 / contract-partial-routes 17 / note-only 12 / no-evidence 5 / local-no-route 1（合计 40，对账通过） |
| gap severity | blocking 17 / major 17 / awaiting-response 5 / local 1 |
| gap ownerQueue | main-engine-contract 34 / login-real-response 5（C01/C03/C05/C12/C18）/ owner-confirm 1（C36） |
| 空载荷核验 verdict | missing 22 / blocked-no-contract 17 / local-only 1；wiring-complete-offline 0 |
| 空载荷缺字段 | 缺契约字段实例 297（22 卡）；invalid 0；rejected 0 |
| pending 非只读路由 | 37（`classifyAllCards().pendingNonReadonlyRoutes`） |
| responseVerified | 0/40；formallyAcceptedNew 0 |

注：证据口径「无证据 6」与 gap 口径「no-evidence 5 + local 1」
差在 C36（本地无路由卡）。两套口径本身都自洽，但入口文案只报
「无证据6卡」（candidate:154），不解释 C36 是本地卡，
与 gap 层的纠正口径（`muse-card-gap.mjs` 头注）对不上，
读者会误以为 C36 也待主工程补契约。

## 入口接线现状（谁接了、谁没接）

### 已接：候选页 FD 逐卡校验区

- 导入：`verifyCardWithTier, summarizeTierVerify`
  （candidate:197）、`evidenceDisplay, formatEvidenceDisplay`
  （candidate:198）。
- 单卡（`btnCard`，candidate:1220）：tier 摘要
  （`summarizeTierVerify(verifyCardWithTier(...))`，:1238）+
  证据缺口逐项列名（`formatEvidenceDisplay(evidenceDisplay(...))`，
  :1241），无证据卡早返回分支同样追加。只记字段名不记值，
  改输入清旧结果、代际防串卡，这部分口径是对的。
- 40卡总览（`btnCardAll`，candidate:1274）：逐卡
  `evidenceDisplay`（:1302），表列含证据 verdict 与缺口列名
  （`formatEvidenceDisplay(ev,{limit:4})`，:1317），表头汇总
  缺字段卡/项、异常、拒绝、note 未见、含无契约路由卡数。
- 专项测试对账存在：
  `V6_BO/test/muse-candidate-overview-evidence.test.mjs`
  以同载荷同角色逐卡 `evidenceDisplay` 为真源对账总览汇总。

### 未接：正式入口隔离层与预览页

- `muse-live-entry.mjs` 只导入 dispatch-truth / dispatch423 /
  batch72-dispatch / payloadRejection（:22-32），
  `createLiveEntryMount` 只暴露 inject/clear/snapshot/
  resolvePayload/dispatchLive 与真源自洽；**没有** 40卡
  evidence/gap/tier 的判定或展示出口。宿主即使注入真实回包，
  也只能喂 423 编号派发，喂不到逐卡证据展示（见缺口 G3）。
- `muse-wiring-preview.html` 只导入 `muse-wiring-cards.mjs`
  的 bindable/execute/extract/pending（:44），
  card-evidence/gap/tier/display 零引用；预览页的
  evidenceBoard 是另一套板面，不含 40卡证据缺口。

### 孤儿导出（非测试零消费者，grep 全 `V6_BO/public` 核实）

| 导出 | 定义 | 非测试消费者 |
|---|---|---|
| `judgeCardGap / judgeAllCardGaps / gapDispatchQueue / cardGapSummary / GAP_VERDICTS` | muse-card-gap.mjs:14,80,107,157,170 | 无（仅 muse-card-gap.test.mjs） |
| `evidenceDisplayAll` | muse-card-evidence-display.mjs:120 | 无（候选页手写循环复刻） |
| `verifyAllCardsWithTier` | muse-card-tier-verify.mjs:128 | 无 |
| `nearCompleteCards / executeTieredCard` | muse-card-wiring-tiers.mjs:79,95 | 无（仅专项测试） |
| `auditOfflineSample` | muse-card-evidence.mjs:87 | 无（仅测试） |
| `classifyAllCards` | muse-card-wiring-tiers.mjs:60 | 仅被孤儿 `verifyAllCardsWithTier` 引用 |
| `auditCard / auditAllCards` | muse-card-evidence.mjs:20,54 | 仅模块内部（tiers/tier-verify/display/gap/batch72-wire06），入口不直显 |

即：批量与派单能力都已写好并有专项测试，但入口展示绕开它们
手写汇总，口径漂移只能靠 overview 对账测试兜底，
gap 的 owner/nextAction 则完全没进任何页面。

## 入口展示缺口清单（按影响排序）

### G1（高）gap 判定不可见：只见 missing/blocked，不见归谁与下一步

候选页单卡与总览显示的 verdict 只有 tier-verify 口径
（missing / blocked-no-contract / local-only / partial-wiring 等），
gap 层的五档 verdict、severity、primaryOwner、nextAction、
ownerQueue（主工程契约 34 / 登录真实回包 5 / 本机确认 1）、
派单队列顺序一律不展示。核验者能看到「缺什么字段」，
看不到「这张卡卡在哪一档、先派给谁」；汇报/派单要另跑脚本
调 `judgeAllCardGaps()` 才能拿到，与页面数字无对账绑定。

### G2（高）正式入口无 40卡展示出口

`muse-live-entry.mjs` 是「正式入口隔离挂载」定版层，
但没有 card 维度的判定/展示函数；正式入口宿主接入时
40卡证据/gap/tier 仍只能靠候选页 FD 区，
与「正式入口逐卡真实回包核对」目标之间缺一层出口契约
（至少应暴露只读的逐卡/批量 evidence+gap+tier 汇总，
且继续恒 `responseVerified=false`、不签收）。

### G3（高）注入真实回包不进逐卡校验，来源标注弱于 423

- 423：`liveEntry.dispatchLive`（candidate:1084）经
  `resolvePayload` 实现手动 > 宿主注入 > 页面已取，
  注入 stale / 拒绝信封路由逐条降级标注，手动明确标
  「非真实回包」。
- 40卡：`resolveCardPayload`（candidate:1200）只有
  手动粘贴 > `fetchedPayloadByRoute()`（candidate:284，
  仅 `/api/state` + 池路由 + `/api/v6/matches`）。
  后果：①宿主 `injectRealPayloads` 注入的真实回包对单卡/总览
  完全无效；②页面已取回包结构性只覆盖少数路由，
  多数卡必然 missing，缺口数字混入「页面没取这条路由」
  与「后端没给字段」两种成因，页面未区分；
  ③手动来源只标「手动粘贴回包（覆盖页面已取回包）」，
  未标「非真实回包」；④无注入 tradeDay stale 降级标注
  （仅有取数自然日跨日提示）。

### G4（中）40卡总览：同载荷复用全卡 + 汇总漏计 + 无 tier/gap 列

- 总览把同一份 `resolved.payload` 喂给全部 40 卡
  （candidate:1302），而批量真源 `evidenceDisplayAll`
  收的是 `payloadByCard`。同载荷复用使每卡都产生大量
  `extraRoutes`（实测：3 条路由的载荷喂 40 卡，
  extra 实例 115、skipped 实例 96、payloadNotCounted 3），
  缺口列被「卡外路由载荷忽略…」噪声占满（limit:4 截断后
  真缺字段反而可能被挤出首屏列名）。
- 表头汇总（candidate:1321-1331）只计 missing 卡/项、
  invalid、rejected、noteAbsent、含无契约路由卡数；
  不计 skipped、extra、payloadNotCounted、semanticUnknown，
  也不给 tier 分布与 gap verdict 分布，与
  `evidenceDisplayAll/judgeAllCardGaps` 的汇总口径不一致。
- 表格无 tier 列、无 gap verdict/owner/priority 列；
  区文案（candidate:154）声称「已接 card tiers 分级」，
  但总览逐卡看不到层级，只有单卡摘要里有。

### G5（中）角色与上下文降级：未知角色按 view、ctx 只传 role

- 单卡/总览均传 `{role: sessionRole ?? 'view'}`
  （candidate:1239,1242,1303），未登录/身份未知时按查看者算；
  同页无证据卡判定却用 `sessionRole ?? 'unknown'`（:1250），
  live-entry 的 `getSessionRole` 也回 `'unknown'`（:382）。
  实测 skipped 实例：view 96 / edit 41 / unknown 126，
  按 view 展示会少报 30 个 skipped 路由实例，
  且不标注「角色未知、按 view 估算」。
- tier/evidence 只收到 `{role}`，候选页已算好的
  `checkCtx()`（now/tradeDay/roster，candidate:317）
  只喂了 P2-A52，没喂 `verifyCardWithTier/evidenceDisplay`；
  字段语义校验的 tradeDay/now 上下文（field-semantics
  对 snapshotDay/day 与时点字段的 stale/future 判定）
  因此走默认，旧快照字段在证据展示里可能不标 stale。
  plan 探针 code/keyword 也恒为默认 `600000/x`，
  与页面当前个股无关（skipped-param 口径固定，页面未说明）。

### G6（中）展示模型有字段、格式化不显示

`formatEvidenceDisplay`（muse-card-evidence-display.mjs:78）
不渲染模型里已有的：

- `semanticUnknown`（:65）：C06 有 11 个字段含义未收录，
  单卡/总览文本均不提（gap 层有 semantic-unknown 缺口，
  但 gap 不进页面，见 G1）；全系统语义未知 15 个唯一字段
  在入口完全不可见。
- `payloadNotCountedRoutes`（:63）：skipped 路由贴了载荷
  不计完成，只在单卡 tier 摘要里以计数出现，
  证据缺口文本与总览均不列名。
- `fieldSummary` 的 ok/total：全见时只说「契约字段 N 项
  离线全见」，部分见时只有缺失计数，无 ok/total 对照
  （tier 摘要有，证据文本没有，两段拼读才能凑齐）。
- 敏感字段计数（audit 的 sensitiveFieldCount=5）
  不进 display 模型，入口无法提示「本卡含敏感字段、
  只记名」；C14 的 ticket/otpToken 只以 note 未见列名出现。

### G7（低）口径与文案漂移、模型小不一致

- `muse-card-evidence.mjs:2` 头注仍是旧口径
  「268契约字段(23卡) + note证据29字段(11卡)」，
  实跑为 22 卡 / note 12 卡 31 字段；:69 注释
  「22+12+6=40」与 gap 的 5+1 拆分并存，易误读。
- `evidenceDisplay('c01'/' C01 ')` 返回 unknown-card：
  display 层未做 trim/大写归一（auditCard 直查），
  而 judge/classify/verify 都归一。候选页输入已
  `trim().toUpperCase()` 故页面不受影响，但作为
  批量/宿主出口契约不一致（`evidenceDisplayAll`
  内部用标准卡号，不受影响）。
- C36 的 display 模型 `gaps` 仍含 audit 原文
  「无字段证据，待主工程补契约」「真实回包逐卡未验」，
  与 gap 层 local 纠正口径矛盾；`formatEvidenceDisplay`
  本地分支不渲染 gaps 故页面无碍，但模型消费者
  （含未来正式入口）会读到错误归属。
- 候选页单卡 bound 文案「11卡绑契约/6卡留0，覆盖 n/17」
  （candidate:1259）是 batch4 子集口径，与同段
  tier/evidence 的 22/12/6 全卡口径并列无解释，
  读者易把 11/17 与 22/40 混读。

## 已做对、不应回退的口径

- `responseVerified` 全链恒 false、封顶 partial、
  wiring-complete-offline 明示非真实回包验收；
  复杂卡载荷再全也 blocked-no-contract，本地卡贴载荷不计，
  skipped 路由载荷只登记不计完成，卡外路由列 extra 忽略。
- 拒绝载荷经判定真源 `payloadRejection` 复核，
  拒绝字段单列不计证据；敏感/note 字段只记名不记值，
  展示文本经 `esc()` 转义。
- 改输入清旧结果 + 代际防串卡/串身份；总览逐卡让出主线程
  并报进度；汇总明示「逐卡实例、共享路由重复计数」。
- gap 层本身对账严密（verdict 单选合计 40、证据三档对账、
  C36 本地纠正、派单顺序确定可复跑），缺的只是入口消费。

## 建议接线顺序（供主线派单，本路未实施）

1. 候选页单卡/总览直接消费 `judgeCardGap/judgeAllCardGaps`：
   总览加 tier、gap verdict、severity、primaryOwner 列，
   表头加 ownerQueue 与 verdict 分布；单卡追加 nextAction。
   汇总改调 `evidenceDisplayAll`（或保留手写但与真源逐项对账，
   补计 skipped/extra/payloadNotCounted/semanticUnknown）。
2. 40卡载荷解析与 423 统一走 `liveEntry.resolvePayload`：
   注入真实回包可达逐卡校验，手动标非真实、注入 stale 降级；
   页面已取回包须标注覆盖路由范围，区分「未取路由」与
   「回包缺字段」。
3. `muse-live-entry.mjs` 增只读出口（如 cardEvidenceSummary），
   供正式入口宿主展示 40卡 evidence/gap/tier 汇总，
   恒不签收；预览页是否同步由主工程定。
4. 角色未知 fail-closed：传 `'unknown'` 并在页面标注，
   或明确标注「按 view 估算」；`checkCtx()` 的
   now/tradeDay 一并传给 verify/evidence。
5. `formatEvidenceDisplay` 补 semanticUnknown、
   payloadNotCounted 列名、ok/total；display 模型补
   sensitiveFieldCount；修 C36 gaps 归属与卡号归一；
   更新 evidence 头注与候选页 11/17 文案解释。

## 验证记录

- 离线实跑：`auditAllCards / judgeAllCardGaps / cardGapSummary /
  gapDispatchQueue / classifyAllCards / nearCompleteCards /
  verifyAllCardsWithTier({}) / evidenceDisplayAll({})`
  及逐卡表、同载荷复用 extra/skipped 计数、三角色 skipped 对照、
  小写/空白卡号、C36/C06 格式化样本（数字见上）。
- 专项测试：
  `node --test muse-card-evidence / muse-card-gap /
  muse-card-wiring-tiers / muse-card-tier-verify /
  muse-card-evidence-display / muse-candidate-overview-evidence`
  共 20/20 通过（本地源 `V6_BO/test/`）。
- 未验：正式入口登录真实回包逐卡、真机双端、盘中、飞书实发、
  写闭环；本路未做浏览器实操，页面结论来自源码与离线实跑。

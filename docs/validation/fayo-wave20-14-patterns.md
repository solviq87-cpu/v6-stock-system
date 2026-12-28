# wave20 第14路：patterns6 / fourteen / rules36 证据入口只读核查

- 日期：2026-12-19（Asia/Shanghai）
- 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查 + 只读探针/专项测试；未改共享代码、未推送。本文件为本路唯一写入。
- 对象：`muse-patterns6.mjs`(181行)、`muse-fourteen-recheck.mjs`(146行)、`muse-wiring-batch10.mjs` 的 `fourteenView`/`strategy36View`，及入口 `muse-candidate.html`、`muse-wiring-preview.html`、`muse-core-chain.mjs`、`muse-flow-market-pool-stock.mjs`、`muse-pipeline.mjs`、`muse-wiring-shell.mjs:evidenceBoard`、`muse-wiring-module04.mjs`。
- 结论先行：**三组证据都已接进候选页（本地源无正式入口 `muse-live.html`，正式入口集成未验），但判定层只有 fourteen 能真正判 hit/miss，且其独立复算的逐项 unknown 可被绕过进 pipeline 判 hit（探针实证，见缺陷1）；patterns6 因全仓无生产方传入阈值 spec、matches 命中又无时点数值，恒 unknown；rules36 按研究口径恒不判 hit、仅 not_matched 可判 miss。** 三组均不计正式签收增量。

## 1. 证据入口地图（谁取数、谁判定、谁展示）

| 组 | 取数入口（候选页） | 判定/复算 | 进 pipeline | 展示 |
|---|---|---|---|---|
| patterns6 | `/api/kline` 日线（candidate:680）+ `/api/v6/matches`（candidate:554,756） | `computePatterns6` 日线复算结构指标（core-chain:1071、flow:127）；`patterns6Evidence(result,specs)` 无 spec 恒 `value=null` | core-chain:1074 以无 spec 证据补齐六形态 id；matches 命中原因（无 time/value）同组并入（core-chain:198-204）→ `evidenceGroup(patterns,6)`（pipeline:521） | 候选页判断依据区只显 matches 命中+`evidenceBoard` 覆盖（candidate:756-770），不显复算指标；flow 摘要显 `metricsReady/6` |
| fourteen | `/api/analyze`（candidate:680，与 kline 并行） | `recheckFourteen` 独立复算（core-chain:172、flow:146）+ `fourteenView`（batch10:144） | derive 用 **view.items** 组 `fourteen-${i}` 证据（core-chain:175-187），recheck 仅结构性 issues 整组拦截 | `fourteenEvidenceView`（module04:543，身份核查严于 core 路径）逐项表（candidate:693） |
| rules36 | `GET /api/research/strategy36?symbol=&date=`，edit 角色才发（candidate:881 flow / :945 core，均点击时新鲜取、日期快照防重标） | `strategy36View`（batch10:213）复算 checks pass；core:214-228 仅 not_matched+全可判+确有未过+id 唯一判 miss，其余 `value=null` | `evidenceGroup(rules36,36)`（pipeline:523）；research_candidate/matched 全过也不判 hit | flow 摘要分列研究候选/未命中/未判定/停用；preview 用 `strategy36View+ruleEvidenceView` 逐条 checks（preview:268-269） |

共同门（pipeline `evidenceGroup`，pipeline:57-78）：证据须带本股 code、id 唯一、时点在决策前 24h 内且不晚于 now、非模拟、basis 非否定文本；不足期望条数补 unknown、超数（excess）整组 combined=unknown。`VERDICT_POLICY` 要求 fourteen+rules36 全 hit、形态至少 1 hit——按现口径 rules36 永不 hit、patterns 永不 hit，candidate 裁决结构性不可达（研究口径使然，非 bug，但须明示：核心链 verdict 恒 incomplete/blocked 一侧）。

页面直引情况：candidate/preview/live-entry/integration-hub 均不直引 `muse-patterns6`/`muse-fourteen-recheck`，经 core-chain/flow 间接接通；preview 直引 `strategy36View/fourteenView`。`patterns6Native/fourteenRecheckNative` 另经 core-chain:1174,1177 进 pipeline market 段作研究证据形状校验（pipeline:384 起），不改证据组计数。

## 2. patterns6

- 复算面完整：六形态（N字反转/倍量过左峰/均线粘合/箱体突破/老鸭头/强势趋势，batch1:28）结构指标、样本不足逐形态 `metrics=null` 不填零、串股/未来根/跳变>50%/amount 单位错位判 invalid、expectedDate 不符判 stale 且 `patterns6Evidence` 对非 ok 返回 []。kind=calculated、adjust=none 未复权随证据暴露。
- **判定恒 unknown（入口缺 spec）**：`patternSpecs` 全仓仅 flow:56,132 有入参位，候选页 flow 调用（candidate:885-890）不传、core-chain:1074 调用不传 specs；无任何生产方下发 metric/op/threshold。故六形态证据 value 恒 null，flow `judged` 恒 0、judgement 恒「未判定（无主工程形态阈值）」——与设计口径一致（阈值归主工程策略层），但「形态证据已接通」只能指指标层，不能指命中判定层。
- matches 命中原因无 time/value/op/threshold（derive 只留 code/id/basis），进 `evidenceGroup` 必被时点门剔除补 unknown；探针：1 条 N字命中 → patterns counts `{hit:0,miss:0,unknown:6}`。即 matches 命中对 pipeline 判定零贡献，仅展示。
- 探针：derive 不校验 pattern 名是否属 PATTERNS6，自创形态名（如「自创形态」）照样组 `pattern-自创形态` 证据，超 6 条时 pipeline excess 整组 unknown；且 matches 占用的 id 会挡住同 id 的 patterns6Evidence 补齐（core-chain:1073-1074 have 集）——将来 spec 下发后，matches 命中的形态反而拿不到可判证据，属接线陷阱。
- 时点口径：`patterns6Evidence` time=末根日期 15:00+08，盘中（now<15:00）证据时点在未来，pipeline 时点门剔除；即便将来有 spec，盘中也恒 unknown、收盘后才可判。日级口径自洽，但与「盘中形态证据」预期不符，须主工程确认。
- 条件性失效：derive 组 bars 时 volume 缺失置 null（core-chain bars 映射），而 `computePatterns6` 要求 volume 有限数，整组判 invalid；/api/kline 行若不带 volume，形态复算在候选页恒失效（腾讯日线兜底带 volume 不受影响）。真实回包是否带 volume 未验（见未验项）。

## 3. fourteen

- 双路口径不一致：flow 传 `date=day` 且 status 须 ok 才 ready（flow:146-158，严）；core derive 不传 date（core-chain:172，注释称防周末误杀）、只拦 recheck 的结构性 issues（非 `item-` 前缀），逐项 unknown（at 缺失/lookahead/ok 冲突/字符串数值等）不拦，证据取自 fourteenView 而非 recheck。展示路 `fourteenEvidenceView` 身份核查又严于 core 路（顶层/review/条目任一异股整包 identity_mismatch）。
- **缺陷1（高，探针实证）：recheck 逐项 unknown 被绕过判 hit。** 构造 14 条 at 均为 tradeDate+1（lookahead）：recheck `partial judged 0/14`，derive 仍产 14 条证据且 wired 文案写「view过报已拦截」，次日 now 进 pipeline 得 fourteen counts `{hit:14,unknown:0}` combined=hit。即复算判 0 可判的证据组在裁决层全 hit，wired 文案与实际拦截不符。同类：at 缺失但 `evaluatedAt` 在场时 view 以 evaluatedAt 补时点判 ready、recheck 判 unknown，derive 照常进链；val 未满足但 ok=true 自报冲突时 recheck 降 unknown，derive 仍以 val 进链判 miss（方向相反但同样绕过复算结论）。修法方向（待统一攒批，本路未改）：derive 逐项以 recheck.recomputed 为准组证据，或 recheck 非 ok 时整组不接/逐项降 unknown。
- 身份缺口（中，探针实证）：顶层 `payload.code` 异股、review.code 本股时 recheck/view 均判 ok/ready 进链（两者都只认 `review.code ?? payload.code`）；展示路已拦、core 路未拦，两路结论可矛盾。review.code 与顶层全缺失时亦可进链（靠 analyzeCode 调用方断言）。
- 日期新鲜度靠 pipeline 24h 时点门兜底：tradeDate 陈旧且 at 同步陈旧时证据被剔除补 unknown（安全）；但 at 近期而 tradeDate 陈旧（lookahead 形态）即缺陷1，不被兜底。
- ok:false 全 miss 被 payloadRejection 误杀为 error/invalid（既有登记，合法 miss 放行须主工程裁决冻结守卫）；探针复现：单项 ok=false 冲突时 view 直接 error、derive 整组不接——与 ok=true 冲突可进链形成不对称。

## 4. rules36

- 研究口径执行到位：research_candidate/matched/insufficient/disabled/未知状态一律 value=null 不判 hit；miss 三条件（not_matched+checks 全可判+passCount<checks.length）+id 唯一，探针与既有文档 `fayo-rules36-research-caliber-20261219.md` 一致。counts 分列不合并命中率。edit 角色门、换股换日清空、日期快照防旧回包重标均在候选页落实。
- **身份/目录核查弱于展示路（中，探针实证）**：`strategy36View` 仅在 result.code/tradeDate 在场且不符时 identity_mismatch；result.code 缺失、catalog 为空、catalog id 与 evaluations 全对不上、evaluations 仅 10 条，view 均判 ready 并进 derive（core 靠调用方 strategy36Code 断言，候选页以「payload 非空即本股」赋值）。pipeline 侧以条数补 unknown/excess 兜底 combined 不误判 hit，但 wired/摘要会报「36规则已接」类口径。展示路 `ruleEvidenceView`（module04:426）缺身份即 identity_mismatch，core/flow 未复用该严口径。
- **flow ready 口径过宽（中，探针实证）**：`rulesReady = state==='ready' && total>=36`（flow:165-166），不查 id 唯一、catalog 一致、result.code 在场。探针：37 条含重复 id 且无 result.code、catalog=0、36 条全 matched，三例 flow rules36 步均 `ready`，并可支撑 kline-basis ready；matched 旧状态在 flow 摘要四计数中无处显示（total 含、分类不含），用户看不到。core 路对 dup37 以 excess 判 combined unknown，两路 ready 含义不一致。
- asOf 缺失/非毫秒时 derive 证据 time=null，pipeline 全组剔除补 unknown（安全），但 view 仍 ready、wired 仍报研究候选计数，展示与判定脱节，排查时易误读为已接通可判。
- checks 契约未定版（field 清单/op 全集/unit/精度/asOf 与 15 秒决策时效关系、disabled 分母、matched 迁移）沿用既有清单待主工程拍板，本路不重复展开。

## 5. evidenceBoard 串源（中，探针实证）

`evidenceBoard`（shell:505）的 `conditions`(十四) 与 `rules`(36) 共用同一 `strategyState`（源自 `/api/research/strategy36` 路由在场与否），十四条件状态实际借 36 规则路由判定，与 `/api/analyze` 无关。探针：只给 strategy36 回包 → conditions 与 rules 同报「数据正常」；只给 matches → conditions 报「数据缺失」。preview:188-193 直接渲染该 label，用户看到的「十四条件：…」是错源状态。候选页只用 `eb.patterns` 不受影响。修法方向：conditions 改接 analyze 路由或显式标「未接」。

## 6. 测试证据（只读运行）

`node --test test/muse-patterns6.test.mjs test/muse-fourteen-recheck.test.mjs test/muse-flow-market-pool-stock.test.mjs test/muse-wiring-batch10.test.mjs`：**22/22 pass**。但现有用例未覆盖缺陷1（recheck partial 逐项 unknown 进 pipeline）、flow rules36 dup/catalog0/matched ready、evidenceBoard conditions 串源——模块级绿不证明入口判定闭环。上述探针均为只读 node 导入构造回包，未写文件、未联网。

## 7. 缺口汇总（按严重度）

1. fourteen recheck 逐项 unknown 绕过进 pipeline 判 hit，wired「已拦截」文案不实（缺陷1）。
2. patterns6 判定层无 spec 入口、matches 命中零判定贡献，形态 hit 结构性不可达；自创形态名不校验、matches 占 id 挡未来 spec 证据；15:00 时点盘中恒未来。
3. rules36 core/flow 身份与目录核查弱于展示路；flow ready 不查唯一/catalog/code，matched 不显数。
4. evidenceBoard 十四条件状态借 strategy36 路由（preview 错源展示）。
5. fourteen 顶层异股 core 路不拦、与展示路矛盾；ok:false 合法 miss 误杀待主工程裁决。

## 8. 未验项（如实登记）

- 真实回包逐项：/api/analyze fourteenReview、/api/research/strategy36 catalog+evaluations、/api/kline 是否带 volume、/api/v6/matches 形态行形状，均未以正式入口登录实取核对。
- 正式入口 `muse-live.html` 不在本地源，三组在正式入口的集成/双端真机/自然盘中未验。
- 形态正式阈值 spec、36 规则正式命中口径、十四 ok 守卫裁决归主工程；本路未改任何共享文件、未推送、未合并，正式签收增量为 0，干净轮次不变。

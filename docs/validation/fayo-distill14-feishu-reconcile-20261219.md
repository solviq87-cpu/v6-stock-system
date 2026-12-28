# 14号再下一波：飞书五类卡真实证据回包逐卡对账（2026-12-19）

范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，待统一攒批
推送，未合并、未部署、未签收、零新增费用。**只构建+对账，不发真实
通知**（五卡恒 `delivery.state='not_sent'`，无回执不显已送达）。

## 真实值来源（12-18 收盘，已归档凭据，未新取数）

- `fayo-real-batch-A-20261219.md`、`fayo-326-real-batch-20261219b.md`：
  新浪/腾讯双源交叉指数（上证 3619.74 +0.10%、深证成指 10722.548
  -0.84%、创业板指 2338.389 -1.19%）、东财 push2ex 涨停 50/炸板
  17/跌停 12、新浪行业板块 49（造纸 +1.61%、酒店旅游 +1.45%、
  酿酒 +1.39%）、600000 收 10.41/日K量 49,476,486 股/MA20 10.4185
  （自算 computed）、新浪 MoneyFlow 日级主力净额 +25,520,048 元
  （厂商分档、无盘中时点，证据只给日期不臆造时点）。
- adapter-mapped 外部行情证据，不冒充后端回包；外部池成员资格未经
  后端候选真源核验。

## 探针发现并修复的缺陷（`muse-distill14-feishu-cards.mjs`）

1. 历史收盘数据喂卡时卡面只显「数据时间 2026-12-18」，无「非盘中
   实时」标注，易被误读为当前状态 → 新增 `dataFreshness`：数据日期
   早于生成日期标 `historical-close`，卡面明示「历史收盘，非盘中
   实时」；同日不误标；不可解析=未判定。
2. `state='built'` 时缺段未判定无机读清单（如复盘卡 built 但催化段
   未判定），易冒充整卡完整 → 新增 `undecidedSections` +
   `segmentCompleteness`（decided/total），built 只表载荷可构建。

## 实际落地

- `V6_BO/public/nova/muse-distill14-feishu-reconcile.mjs`：
  `REAL_EVIDENCE_1218` 证据束（逐条 source+asOf）、五类卡入参
  （后端真值未供字段故意缺席）、`RECONCILE_EXPECT_1218` 逐卡期望表、
  `reconcileFeishuCards1218()` 逐卡校验 9 项（not_sent/历史标注/
  missing 对表/未判定段对表/证据全有效/真实值原样在卡/无假送达/
  无买卖指令/唯一主按钮）。接判定真源 `payloadRejection`。
- 对账中抓到并修正一处口径：持仓卡主按钮在卡片按钮区不在
  markdown，改分开核 `primaryAction`，不放宽校验。

## 逐卡对账结果（真实值喂卡，缺段未判定）

| 卡 | 状态 | 必填缺失（未判定） | 未判定段 | 段完整 | 证据 |
|---|---|---|---|---|---|
| 策略通知 | undetermined | strategyStatus（后端策略真值未供） | 结论、催化 | 5/7 | 5/5 |
| 选股通知 | undetermined | resultStatus、resultCount（涨停池50≠后端选股结果） | 结论、关键价位、催化 | 4/7 | 3/3 |
| 市场风险 | undetermined | riskLevel（无正式阈值裁决，不自创等级） | 结论、关键价位、催化 | 4/7 | 4/4 |
| 持仓风险 | undetermined | riskLevel、affectedCount、summary（持仓真值未供） | 结论、关键价位、催化 | 4/7 | 2/2 |
| 每日复盘 | built | 无 | 催化（公告/新闻证据未供） | 6/7 | 9/9 |

汇总：built 1 / undetermined 4 / rejected 0，未判定段合计 12，
9 项校验五卡全过。真实值原样在卡（3619.74、涨停50/炸板17/跌停12、
造纸+1.61%、10.41/10.4185 等逐卡核对）；缺数显未判定不填零
（选股结果数/风险等级/受影响持仓）；无买卖指令，持仓卡主按钮仅
「查看持仓风险」。

## 验证

- 新增 `V6_BO/test/muse-distill14-feishu-reconcile.test.mjs` 3/3；
  与飞书卡+策略计算合跑 **12/12 pass**；架构门禁
  `muse-architecture-convergence` **13/13 pass**。

## 对应原编号（代表，逐号中央绑定）

R21、REPORT04、EV07、FLOW07/FLOW08、C25、SYS14/SYS23。

## 如实口径与未验

- 326 转完整 0，还剩 326 项，签收 453/1229 新增 0，不虚报。
  本批只证明五类卡载荷在真实历史证据下构建与缺段判定正确，
  不等于通知业务闭环完成。
- 未验：hub/正式入口中央注册（待 19/20 号集成）、后端真实回包
  喂卡（策略状态/候选真源/风险等级/持仓四类真值）、催化证据源、
  飞书真实通道发送与回执（待本人配置）、盘中实时卡、真机渲染。

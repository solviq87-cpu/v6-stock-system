# 第三十轮凭据：日线技术指标自行计算接核心链（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。主力资金口径（batch39）保留未动。

## 本轮业务推进

bars 此前只作原始证据，MA/偏离/量比/连涨零计算，形态与十四无
均线证据。新增 `muse-technical.mjs`（API sol 骨架，判定真源修正：
异股行整组 invalid 不静默过滤、payloadRejection/simulatedMarker、
400 行上限、相邻跳变>50% 整组 invalid、量比=末量/前5日均量不含
当日）：MA5/10/20/60、MA20 偏离%、20 日高低、量比5、连涨天数，
样本不足 null 不填零，kind=calculated 与原生/厂商计算严格区分，
未复权 adjust=none 随证据暴露不冒充前复权。末根≠行情日判 stale
（stale 合法状态先以 ok 过判定真源再改状态，同第二十四轮教训），
未来日线 invalid。核心链 ok/stale 双路径 wired，pipeline
technicalNative 证据（calculated+来源+本股+末根日=targetDay+
指标域校验），不升级裁决；候选页经 runCoreChain 自动展示。

真实隔离实测（周六）：新浪日线接口取 600000 真实 120 根
（2026-06-26 至 2026-12-18，末根收 10.41 与双源收盘一致）计算
MA5 10.36/MA10 10.35/MA20 10.42/MA60 10.03、偏离 -0.08%、
20 日高 10.86/低 10.03、量比5 0.81、连涨 0；expectedDate=
12-19 正确判 stale。腾讯 qt 本机仍超时如实记录，未切正式源。

## 增量红方（API sol，仅攻新增）

6 项：负价/零量分母/日期归一均已被严格校验挡住（量比 prev5>0
才算否则 null）；周末 false stale 为 expectedDate 语义设计（调用方
传行情日）；除权跳变>50% 整组 invalid 为防投毒口径如实登记。
成立 1 处：pipeline 仅形状校验可伪造指标值，已加指标域校验
（MA/高低>0、偏离>-100、量比>=0、高>=低、连涨整数<=样本数）
+永久回归。本轮引入问题 2 处（stale 被判定真源误报 invalid、
量比测试期望算错）均当轮修复，未扩散冻结面。

## 闭环与剩余

- 核心链已接输入组 22：双源行情、五档盘口、分时、原生指标、
  主力资金、板块异动、大盘指数、日线(腾讯未复权)、财务关键
  指标、技术指标(自行计算)、22池、十四、形态(未判)、
  rules36(研究口径)、双账、雷达、通知、复盘、申报账户、
  自动学习、风控阈值。
- 仍缺：order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  签收 453/1229 新增 0；已知未修登记 12 项，重大新增 0。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（技术指标
  盘中末根更新）、飞书、写闭环、6卡契约、RT095、453清单、D24、
  全量回归与签收归主工程。

## 可复用清单

- 直接复用：muse-technical.mjs、muse-fundamentals.mjs、
  muse-daily-bars.mjs、muse-index-quote.mjs、muse-fund-flow.mjs、
  muse-sector-board.mjs、muse-quote-backup.mjs、
  muse-minute-series.mjs。
- 修改后复用：muse-core-chain.mjs、muse-pipeline.mjs 技术证据段、
  候选页核心链区。

## 分开统计

- 专项 763/763（fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 22 组接通。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 1834 + 红方 855 = 2689 tokens。

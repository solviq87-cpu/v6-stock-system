# batch46 ATR/布林/高低距离 日线自行计算接核心链（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。MoneyFlow 日级口径保留未动，
不冒充盘中实时；日级/分钟级/实时分层不变。

## 本轮业务推进
此前波动与支撑压力零证据。新增 `muse-volatility.mjs`（API sol 骨架
修正：抛错改状态、stale 如实、ATR 首根无前收不入种子）：
ATR14（Wilder，种子首 14 个 TR，需 15 根）、布林 20（总体标准差，
%B/带宽，恒定价带宽 0 且 %B null 不造 0.5）、20/60 日高低与距离%。
kind=calculated、adjust=none 未复权随证据暴露，样本不足 null 不填零，
不设策略阈值、不升级裁决。核心链 ok/stale 双路径 wired，pipeline
volatilityNative 证据（轨序/中点/带宽自洽、距离符号、ATR 与 atrPct
零一致、%B 与带宽零一致校验），dataTiers 日级分层。

真实隔离实测（周六）：腾讯日线 600000 真实 120 根至 2026-12-18
（末根收 10.41），ATR14 0.239（2.30%）、布林中轨 10.4185/
上轨 10.758/下轨 10.079、%B 0.49、带宽 6.52%、距 20 日高
-4.14%、距 60 日高 -4.41%/距 60 日低 +16.84%；
expectedDate=12-19 正确判 stale，裁决仍 blocked。

## 增量红方（API sol，仅攻新增）
5 项：NaN/Inf 注入、重复键、类型强转、自洽伪造、重放/窗口错配。
NaN 与类型强转已被 pipeline fin() 挡住；成立并修复 1 处：%B 与
带宽、ATR 与 atrPct 一致性未校验，已加+永久回归。自洽伪造为证据层
固有边界（同 technical/oscillators，pipeline 不重算），正式集成时
由主工程决定是否服务端重算，登记不循环。本轮引入问题 1 处
（pipeline 括号）测试发现修复，未扩散冻结面。

## 闭环/剩余/缺陷/可复用
- 核心链已接输入组 24：双源行情、五档盘口、分时、原生指标、
  主力资金（日级）、板块异动、大盘指数、日线、财务、技术指标、
  动量指标、波动指标、22池、十四、形态（未判）、rules36（研究
  口径）、双账、雷达、通知、复盘、申报账户、自动学习、风控
  阈值、时效分层。
- 仍缺 order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  已知未修登记 12 项，重大新增 0。
- 直接复用：muse-volatility.mjs、muse-oscillators.mjs、
  muse-technical.mjs、muse-data-tiers.mjs、muse-fund-flow.mjs、
  muse-quote-backup.mjs、muse-minute-series.mjs、muse-daily-bars.mjs、
  muse-index-quote.mjs、muse-sector-board.mjs、muse-fundamentals.mjs。
  修改后复用：muse-core-chain.mjs、muse-pipeline.mjs 证据段。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
  涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 分开统计
- 专项 769/769（766+3，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 24 组。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 1694 + 红方空返回 1324 +
  红方 456 = 3474 tokens。

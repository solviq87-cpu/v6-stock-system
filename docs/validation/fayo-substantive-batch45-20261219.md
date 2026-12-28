# batch45 RSI/MACD/KDJ 日线自行计算接核心链（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。MoneyFlow 日级口径保留未动。

## 本轮业务推进
此前只有 MA/偏离/量比，动量指标零证据。新增 `muse-oscillators.mjs`：
RSI14（Wilder）、MACD 12/26/9、KDJ 9/3/3，kind=calculated、
adjust=none 未复权随证据暴露，样本不足 null 不填零，不设策略阈值、
不升级裁决。核心链 ok/stale 双路径 wired，pipeline
oscillatorsNative 证据（值域+MACD/J 自洽校验），dataTiers 日级分层。

真实隔离实测（周六）：新浪日线 600000 真实 120 根至 2026-12-18
（末根收 10.41），RSI14 52.79、MACD DIF 0.038/DEA 0.056/柱 -0.035、
K 64.0/D 57.4/J 77.3；expectedDate=12-19 正确判 stale。
腾讯日线本机超时如实记录，未切正式源。

## 增量红方（API sol，仅攻新增）
6 项：值域内伪造、KDJ 不自洽、MACD 平移、NaN/Inf、bars 篡改、
口径差异。成立并修复 1 处：pipeline 未校验 J=3K-2D，已加+永久回归。
值域内伪造为证据层固有边界（同 technical，pipeline 不重算），
正式集成时由主工程决定是否服务端重算，登记不循环。
本轮引入问题 1 处（pipeline 括号）测试发现修复，未扩散冻结面。

## 闭环/剩余/缺陷/可复用
- 核心链已接输入组 23：双源行情、五档盘口、分时、原生指标、
  主力资金（日级）、板块异动、大盘指数、日线、财务、技术指标、
  动量指标、22池、十四、形态（未判）、rules36（研究口径）、双账、
  雷达、通知、复盘、申报账户、自动学习、风控阈值、时效分层。
- 仍缺 order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  已知未修登记 12 项，重大新增 0。
- 直接复用：muse-oscillators.mjs、muse-technical.mjs、
  muse-data-tiers.mjs、muse-fund-flow.mjs、muse-quote-backup.mjs、
  muse-minute-series.mjs、muse-daily-bars.mjs、muse-index-quote.mjs、
  muse-sector-board.mjs、muse-fundamentals.mjs。
  修改后复用：muse-core-chain.mjs、muse-pipeline.mjs 证据段。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
  涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 分开统计
- 专项 766/766（763+3，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 23 组。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架空返回 1020 + 短调用 489 +
  红方 352 = 1861 tokens。

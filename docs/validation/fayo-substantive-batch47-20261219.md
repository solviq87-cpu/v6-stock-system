# batch47 收益/回撤/上涨日占比 日线自行计算接核心链（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。MoneyFlow 日级研究口径保留，
不冒充盘中实时；日级/分钟级/实时分层不变。

## 本轮业务推进

此前收益与回撤零证据。新增 `muse-returns.mjs`（API sol 骨架要点：
retN 需 N+1 根、maxDrawdown60<=currentDrawdown60）：5/10/20/60 日
收益、60 日最大回撤与当前回撤（收盘峰值口径）、20 日上涨日占比。
kind=calculated、adjust=none 未复权随证据暴露，样本不足 null 不填零，
不设策略阈值、不升级裁决。核心链 ok/stale 双路径 wired，pipeline
returnsNative 证据（回撤<=0、current>=max、上涨占比 5% 步进、收益
>-100 自洽校验），dataTiers 日级分层，候选页经 runCoreChain 展示。

真实隔离实测（周六）：腾讯日线 600000 真实 120 根至 2026-12-18
（末根收 10.41），5日+0.29%/10日0.00%/20日-4.23%/60日+14.90%、
60日最大回撤-6.35%/当前回撤-4.23%/20日上涨日占比50%；
expectedDate=12-19 正确判 stale，裁决仍 blocked。

## 增量红方（API sol，仅攻新增）

5 项：窗口收益乱填、回撤随意编、上涨比例非 5% 步进、全零占位、
重放串数据。成立并修复 1 处：pipeline 未校验上涨占比 5% 步进，
已加+永久回归。值域内伪造为证据层固有边界（同 technical/
oscillators/volatility，pipeline 不重算），正式集成时由主工程决定
是否服务端重算，登记不循环；串股/异日已由 code+date 校验挡住。
本轮引入问题 1 处即上涨步进，已当轮修复，未扩散冻结面。

## 闭环/剩余/缺陷/可复用

- 核心链已接输入组 25：双源行情、五档盘口、分时、原生指标、
  主力资金（日级）、板块异动、大盘指数、日线、财务、技术指标、
  动量指标、波动指标、收益回撤、22池、十四、形态（未判）、
  rules36（研究口径）、双账、雷达、通知、复盘、申报账户、
  自动学习、风控阈值、时效分层。
- 仍缺 order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  已知未修登记 12 项，重大新增 0。
- 直接复用：muse-returns.mjs、muse-volatility.mjs、
  muse-oscillators.mjs、muse-technical.mjs、muse-data-tiers.mjs、
  muse-fund-flow.mjs、muse-quote-backup.mjs、muse-minute-series.mjs、
  muse-daily-bars.mjs、muse-index-quote.mjs、muse-sector-board.mjs、
  muse-fundamentals.mjs。修改后复用：muse-core-chain.mjs、
  muse-pipeline.mjs 证据段。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
  涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 分开统计

- 专项 772/772（769+3，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 25 组。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架空返回 667 + 短调用 161 +
  红方 573 = 1401 tokens。

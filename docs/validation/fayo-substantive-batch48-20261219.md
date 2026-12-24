# batch48 价格位置 日线自行计算接核心链（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。MoneyFlow 日级研究口径保留，
不冒充盘中实时；日级/分钟级/实时分层不变。

## 本轮业务推进

此前价格位置零证据。新增 `muse-price-position.mjs`（API sol 骨架要点：
窗口不足 null、区间高低相等 pos=null、并列高低收盘取最近一次）：
20/60 日价格位置、距 60 日高/低百分比、60 日最高/最低收盘距今天数。
kind=calculated、adjust=none 未复权随证据暴露，样本不足 null 不填零，
不设策略阈值、不升级裁决。核心链 ok/stale 双路径 wired，pipeline
pricePositionNative 证据（pos 0-100、distHigh<=0、distLow>=0、天数
0-59 整数、dist 与 days 同有同无、bars<60 时 60 日字段须全 null），
dataTiers 日级分层，候选页经 runCoreChain 展示。

真实隔离实测（周六）：腾讯日线 600000 真实 120 根至 2026-12-18，
20 日位置 45.8%、60 日位置 75.8%、距 60 日高 -4.41%、
距 60 日低 +16.84%、最高收盘 20 天前、最低收盘 56 天前；
expectedDate=12-19 正确判 stale，裁决仍 blocked。

## 增量红方（API sol，仅攻新增）

5 项：伪报 bars=59 绕 60 日联动、NaN/空串混淆缺失、+0/-0 绕符号、
days 字符串骗整数、复权/窗口混用。成立并修复 1 处：bars<60 仍可带
60 日字段，已加联动校验+永久回归；其余已被 fin/整数/符号校验挡住。
值域内伪造为证据层固有边界，正式集成时由主工程决定是否服务端重算，
登记不循环。本轮引入问题另 1 处：ok 路径接线初版误入 stale 块，
全量专项发现后修复，未扩散冻结面。

## 闭环/剩余/缺陷/可复用

- 核心链已接输入组 26：双源行情、五档盘口、分时、原生指标、
  主力资金（日级）、板块异动、大盘指数、日线、财务、技术指标、
  动量指标、波动指标、收益回撤、价格位置、22池、十四、形态（未判）、
  rules36（研究口径）、双账、雷达、通知、复盘、申报账户、
  自动学习、风控阈值、时效分层。
- 仍缺 order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  已知未修登记 12 项，重大新增 0。
- 直接复用：muse-price-position.mjs、muse-returns.mjs、
  muse-volatility.mjs、muse-oscillators.mjs、muse-technical.mjs、
  muse-data-tiers.mjs、muse-fund-flow.mjs、muse-quote-backup.mjs、
  muse-minute-series.mjs、muse-daily-bars.mjs、muse-index-quote.mjs、
  muse-sector-board.mjs、muse-fundamentals.mjs。修改后复用：
  muse-core-chain.mjs、muse-pipeline.mjs 证据段。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
  涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 分开统计

- 专项 775/775（772+3，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 26 组。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 288 + 红方 453 = 741 tokens。

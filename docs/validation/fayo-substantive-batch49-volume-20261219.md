# batch49 量价结构日线自行计算接核心链（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。MoneyFlow 日级研究口径保留，
不冒充盘中实时；日级/分钟级/实时分层不变。

## 本轮业务推进

此前涨跌量结构零证据。新增 `muse-volume-structure.mjs`
（API sol 要点：分母为 0 返回 null、样本不足不计算不填零）：
近 5 日均量/此前 15 日均量比（需 20 根）、近 20 日涨/跌/平
成交量占比与天数（按收盘对前收分类，需 21 根，首日无前收
不分类；总量为 0 占比全 null 天数仍如实）。kind=calculated、
adjust=none 未复权随证据暴露，不设策略阈值、不升级裁决。
核心链 ok/stale 双路径 wired，pipeline volumeStructureNative
证据（占比同有同无且和=100、天数和=20、ratio=均量商、
样本门联动、零天数对应占比须 0），dataTiers 日级分层，
候选页经 runCoreChain 展示。

根因修复：batch46-48 的 volatility/returns/pricePosition
未登记 muse-data-tiers FORCED 日级，实际落入 undated 无时点；
本轮与 volumeStructure/gapStructure 一并登记 daily，
自报 realtime 不能升级（永久回归覆盖）。

真实隔离实测（周六）：腾讯日线本次 missing 如实记录；
新浪日线 600000 真实 120 根至 2026-12-18（末根收 10.41），
近5/此前15均量比 0.82、20 日上涨量占比 44.0%/下跌 50.6%/
平盘 5.4%、涨跌平天数 10/9/1；expectedDate=12-19 正确判
stale，裁决仍 blocked。

## 增量红方（API sol，仅攻新增）

首呼空返回、短呼未给有效攻击面，如实记录不冒充红方通过。
自构造探针成立并修复 1 处：占比齐全但天数全 null 可绕过
pipeline 自洽，已加 bars>=21 天数必填、bars>=20 均量必填、
零天数占比须 0 联动校验+永久回归。值域内伪造为证据层
固有边界（同 technical 等，pipeline 不重算），正式集成时
由主工程决定是否服务端重算，登记不循环。

## 闭环/剩余/缺陷/可复用

- 核心链已接输入组 27（本轮量价结构；并行跳空线叠加后
  共享文件含 gapStructure，统一推送防拆分覆盖）：双源行情、
  五档盘口、分时、原生指标、主力资金（日级）、板块异动、
  大盘指数、日线、财务、技术指标、动量指标、波动指标、
  收益回撤、价格位置、量价结构、22池、十四、形态（未判）、
  rules36（研究口径）、双账、雷达、通知、复盘、申报账户、
  自动学习、风控阈值、时效分层。
- 仍缺 order、peakEquity（并行线派生模块待集成）、形态时点
  数值、rules36 正式口径、账户 verified。1229 分布
  full37/partial715/missing477 未变；已知未修登记 12 项，
  重大新增 0；本轮引入 1 处已修复。
- 直接复用：muse-volume-structure.mjs、muse-price-position.mjs、
  muse-returns.mjs、muse-volatility.mjs、muse-oscillators.mjs、
  muse-technical.mjs、muse-data-tiers.mjs、muse-fund-flow.mjs、
  muse-quote-backup.mjs、muse-minute-series.mjs、
  muse-daily-bars.mjs、muse-index-quote.mjs、muse-sector-board.mjs、
  muse-fundamentals.mjs。修改后复用：muse-core-chain.mjs、
  muse-pipeline.mjs 证据段。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
  涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 分开统计

- 本批专项 3/3；与 gap/data-tiers 关联 8/8；此前关联
  core-chain+data-tiers+本批 61/61。全量专项在十线并行
  改共享文件期间跑出 batch23a 一处断言（empty vs error，
  并行池线改动，非本批文件），不冒充全量全绿，
  待并行收口后统一复跑。
- 实际功能 partial，核心链 27 组。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架空返回 708+113 +
  红方空返回 976+117 = 1,914 tokens。

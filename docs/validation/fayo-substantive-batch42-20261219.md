# 第二十九轮凭据：个股财务关键指标接核心链（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。主力资金口径（batch39）保留未动。

## 本轮业务推进

核心链此前零基本面证据。新增 `muse-fundamentals.mjs`（API sol
骨架，判定真源修正）：新浪 quotes.sina.cn CompanyFinanceService
getFinanceReport2022 source=gjzb num=1 最新报告，白名单 11 指标
（EPS/每股净资产/ROE/资产负债率/毛利率/营收/归母净利/扣非净利/
经营现金流/营收增速/净利增速，元与 % 口径，item_tongbi 为同比
比率小数），重复组异值整组 invalid、缺失 null 不填零、核心四项
必填、NPGRT/TAGRT 与对应 tongbi×100 复算防字段错位、EPS 与
归母净利符号一致。厂商计算口径 kind=vendor-calculated（同主力
资金）；EPS 同比与净利增速可因股本变化不一致，不作交叉判定。
发布日晚于行情日整组 invalid 防未来财报；新鲜度三判（发布距
行情日>200 天、报告期距行情日>300 天、发布距报告期>200 天）
判 stale。免费公开接口无官方授权承诺，主工程集成前须确认条款。

核心链注入 fundamentalsFetchImpl，ok 进 pipeline 基本面证据
（发布日不晚于目标日才认），stale 行情同暴露，裁决仍 blocked；
候选页已注入。市场宽度路线本轮隔离实测放弃：新浪全市场快照
每页上限 100 行、5582 只需 56 页且实测中途超时，不适合核心链；
腾讯 qt.gtimg.cn 本机连接超时；东财沿用此前放弃口径。

真实隔离实测（周六）：600000 三季报 periodEnd 2026-09-30、
publish 2026-10-31 未审计，EPS 1.17 元/ROE 5.2%/营收
1381.33 亿元同比+4.43%/归母净利 405.72 亿元同比+4.52%，
复算双 true；000001 同期 EPS 1.94/ROE 8.07%；sh999999
data null 判 missing；asOf 早于发布日判 invalid。

## 增量红方（API sol，仅攻新增）

成立并修复 4 处+永久回归：旧报告期近期发布冒充新鲜（新鲜度
三判）、增速有值但同比缺失绕过复算（整组 invalid）、模拟标记
未拒（simulatedMarker 校验）、EPS/净利异号（字段错位判定）。
回包无证券代码、厂商整体伪造无法本地证明，如实登记为数据源
信任边界（同主力资金/日线口径），不参与无限循环；审计状态
随 wired 暴露（未审计明示），不冒充正式审计财报。

## 闭环与剩余

- 核心链已接输入组 21：双源行情、五档盘口、分时、原生指标、
  主力资金、板块异动、大盘指数、日线(腾讯未复权)、财务关键
  指标(新浪 gjzb)、22池、十四、形态(未判)、rules36(研究口径)、
  双账、雷达、通知、复盘、申报账户、自动学习、风控阈值。
- 仍缺：order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  签收 453/1229 新增 0；已知未修登记 12 项，重大新增 0。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中、飞书、
  写闭环、6卡契约、RT095、453清单、D24、全量回归与签收
  归主工程。

## 可复用清单

- 直接复用：muse-fundamentals.mjs、muse-daily-bars.mjs、
  muse-index-quote.mjs、muse-fund-flow.mjs、muse-sector-board.mjs、
  muse-quote-backup.mjs、muse-minute-series.mjs。
- 修改后复用：muse-core-chain.mjs、muse-pipeline.mjs 财务证据段、
  候选页核心链区。

## 分开统计

- 专项 757/757（754+3，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 21 组接通。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 3727（空返回）+3564 + 红方 2542
  = 9833 tokens。

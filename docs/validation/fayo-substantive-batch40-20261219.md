# 第二十七轮凭据：大盘指数环境接核心链（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线。主力资金口径（batch39）保留未动。

## 本轮业务推进

大盘指数此前零真实来源（C02 市场脉冲只有语义判定）。新增
`muse-index-quote.mjs`（API sol 骨架，判定真源修正）：新浪
hq.sinajs.cn/list=sh000001,sz399001,sz399006 三指数原生，
33 字段（上证尾随逗号 34 兼容），名称/key 核对、数值严格正则、
高低关系、中间占位字段数值、日期时刻严格、三指数同日才 ok，
expectedDate 不符 stale 如实暴露；changePct 现价/昨收复算
标注 calculated，原始字段保留。GBK 解码、64KB 上限。
免费公开接口无官方授权承诺，主工程集成前须确认使用条款。

核心链注入 indexFetchImpl 才取数；同日 ok 进 wired 与 pipeline
`indexNative` 市场环境证据（异日/异源/形状不符隔离记 reason），
stale 路径同旧日期暴露供核对，裁决仍 blocked，不升级信号。
候选页已注入。

真实隔离实测（周六）：2026-12-18 上证 3619.74（+0.10%，
15:43:57）、深成 10722.55（-0.84%）、创业板 2338.39（-1.19%），
expectedDate=12-19 正确判 stale，未冒充当日。

## 增量红方（API sol，仅攻新增）

6 项：科学计数 Infinity、尾随垃圾、非法日期归一、高低外开/现价、
负量额均已被严格校验挡住，补永久回归；同日未来时刻证据不升级
裁决已验证。本轮引入问题 1 处（测试夹具 UTF-8 中文名与 GBK
解码错位），改 GBK 字节夹具修复，未扩散冻结面。

## 闭环与剩余

- 核心链已接输入组 19：双源行情、五档盘口、分时、原生指标、
  主力资金、板块异动、大盘指数、22池、日线、十四、形态(未判)、
  rules36(研究口径)、双账、雷达、通知、复盘、申报账户、
  自动学习、风控阈值。
- 仍缺：order、peakEquity、形态时点数值、rules36 正式口径、
  账户 verified。1229 分布 full37/partial715/missing477 未变；
  签收 453/1229 新增 0；已知未修登记 12 项，重大新增 0。
- 外部单独：正式入口/真实回包逐卡、真机、自然盘中（指数盘中
  更新速度与 15 秒时效）、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 可复用清单

- 直接复用：muse-index-quote.mjs、muse-fund-flow.mjs、
  muse-sector-board.mjs、muse-quote-backup.mjs、muse-minute-series.mjs。
- 修改后复用：muse-core-chain.mjs、muse-pipeline.mjs indexNative 段、
  候选页核心链区。

## 分开统计

- 专项 751/751（747+4，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 19 组接通。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 3225+1596（两次空返回）+3903
  + 红方 658 = 9382 tokens。

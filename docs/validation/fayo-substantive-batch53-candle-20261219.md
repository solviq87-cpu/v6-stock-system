# batch53 K线实体影线结构 + 非法日期根因修复（2026-12-19 周六离线）

集成基线：PR #1149 head `9a93109`（batch52 CI coverage 限流
核查凭据），十线集成 batch51 已稳定，专项 807/807。本批串行
攒批单次推送，防并行推送耗尽 installation API 配额再触发
commit-status-coverage 限流失败；不关闭检查、不降覆盖标准。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-candle-structure.mjs`（API sol 骨架要点：20 日
  占比汇总归一化 sum实体/sum振幅，零振幅日不进分母单记天数，
  sum振幅=0 占比 null 不造数）：实体/上影/下影占比、收盘位置
  （汇总口径）、阳阴平计数、末根方向/实体占比/带符号实体/
  收盘位置。kind=calculated、未复权 adjust=none 随证据暴露，
  不设策略阈值、不升级裁决；核心链 ok/stale 双路径 wired，
  pipeline candleStructureNative 证据自洽校验，dataTiers 强制
  日级（自报 realtime 不能升级）。MoneyFlow 日级口径未动，
  不冒充盘中实时主力资金。
- 根因修复：非法月份日期（如 2026-13-45）使 13 个日线/分层
  模块 dateOk 对 Invalid Date 调 toISOString 抛 RangeError
  （探针实测），统一收紧月份/日正则后判 invalid 不抛：
  technical/oscillators/volatility/returns/price-position/
  volume-structure/gap-structure/patterns6/radar-offline/
  daily-bars/data-tiers/paper-equity/index-quote。新模块同口径。

## 真实隔离实测（周六）
腾讯日线 600000 真实 120 根至 2026-12-18（stale 如实）：
实体占比 37.22%、上影 16.30%、下影 46.48%、收盘位置
62.58%、阳10/阴9/平1、末根阴实体 42.86%（带符号 -42.86%）、
末根收盘位置 23.81%。expectedDate=12-19 正确判 stale，
裁决仍 blocked，不冒充信号。

## 增量红方（API sol，仅攻新增面）
5 项：负占比/NaN/计数边际和/方向零值等，逐项值域与有限数
校验已挡；成立并修复交叉一致性 2 处（平线数须>=零振幅天数、
阳+阴须<=有振幅天数）+永久回归。本轮引入 1 处（末根方向
伪造不可检）已加带符号实体字段闭环。值域内整体伪造为证据层
固有边界，登记不循环。

## 分开统计
- 专项测试：810/810（807+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 K 线结构组；仍缺 order、形态正式
  阈值 spec、rules36 正式口径、账户 verified。1229 分布
  full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 682（空返回）+484 + 红方 738 =
  1,904 tokens

## 可复用清单
直接复用 `muse-candle-structure.mjs` 及此前各解析/计算模块；
修改后复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据段。
外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中主力/
涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。

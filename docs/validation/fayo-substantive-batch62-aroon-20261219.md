# batch62 日线 Aroon25（2026-12-19 周六离线）

集成基线：PR #1149 batch61 Parabolic SAR，专项 831/831。十路
并行本地开发不变，本批由统一代理串行攒批单次推送，减少
重复 GitHub API 请求；不关闭检查、不降覆盖标准、不绕 CI
门禁。限流优化方案已交主工程审核，未擅自改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-aroon.mjs`（API sol 骨架：AroonUp=[(25-距25
  周期最高价周期数)/25]*100，AroonDown 同理取最低价，
  Oscillator=Up-Down）：窗口含当根共 26 根回看 25，最高/
  最低并列取最近一次，故 Up/Down 为 4 的倍数 0-100；样本
  不足 26 根全 null 不用短窗冒充。恒定价高低同在当根
  Up=Down=100、Oscillator=0 如实暴露不造方向。kind=
  calculated、未复权 adjust=none 随证据暴露；不设策略
  阈值、不升级裁决；核心链 ok/stale 双路径 wired，pipeline
  aroonNative 证据自洽校验（样本门 26、Up=100-4*距新高
  根数、Down=100-4*距新低根数、Osc=Up-Down、距离整数
  0-25、窗高>=窗低），dataTiers 强制日级（自报 realtime
  不能升级）。MoneyFlow 日级厂商计算口径不变，不冒充盘中
  实时。

## 真实隔离实测（周六）
腾讯日线 600000 真实 120 根至 2026-12-18：AroonUp 12
（窗高 10.89 在 22 根前）、AroonDown 48（窗低 10.03 在
13 根前）、Oscillator -36。expectedDate=12-19 正确判
stale，裁决仍 blocked，不冒充信号。

## 增量红方（API sol，仅攻新增面）
红方提出越窗距离、双距 0 伪造、重复/乱序凑样本、窗高低
任填五类：越窗距离（-1/30）已被 pipeline 距离整数 0-25
值域挡住，重复/乱序已被 compute 层日期严格递增挡住；
双距 0 与窗高低任填属 pipeline 无 bars 无法复算的证据层
固有边界，登记不循环。本轮引入问题 0，未扩散冻结面。

## 分开统计
- 专项测试：834/834（831+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 Aroon 组；仍缺 order、形态正式
  阈值 spec、rules36 正式口径、账户 verified。1229
  分布 full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 881（空返回）+156 + 红方 546 =
  1,583 tokens

## 可复用清单
直接复用 `muse-aroon.mjs` 及此前各解析/计算模块；修改后
复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据段。
外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中
主力/涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。

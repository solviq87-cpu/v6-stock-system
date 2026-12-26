# batch64 日线 Chaikin Oscillator（2026-12-19 周六离线）

集成基线：PR #1149 batch63 Vortex，专项 837/837。十路
并行本地开发不变，本批由统一代理串行攒批单次推送，减少
重复 GitHub API 请求；不关闭检查、不降覆盖标准、不绕 CI
门禁。限流优化方案已交主工程审核，未擅自改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-chaikin.mjs`（API sol 骨架：MFM=(2C-H-L)/(H-L)、
  MFV=MFM*V、ADL 累积、CO=EMA3(ADL)-EMA10(ADL)、
  H=L 或 V=0 时 MFV=0）：EMA 以 SMA 为种子，样本门 20 根，
  不足全 null 不用短窗冒充；ADL 自窗口首根累积、绝对值
  依赖窗口起点，随证据暴露 bars 供复核，CO 为差值不受
  起点常数影响。kind=calculated、未复权 adjust=none；量
  单位随日线源（腾讯手/新浪股，CO 量级随之不同，已在
  卡片文案明示，不换算冒充）；不设策略阈值、不升级裁决；
  核心链 ok/stale 双路径 wired，pipeline chaikinNative
  证据自洽校验（样本门 20、全有全无、CO=EMA3-EMA10、
  lastMfm∈[-1,1]、zeroRangeDays20 为 0..20 整数），
  dataTiers 强制日级（自报 realtime 不能升级）。明确标注
  非盘中主力资金，MoneyFlow 日级厂商计算口径不变。

## 真实隔离实测（周六）
腾讯日线本次 missing 如实记录；新浪日线 600000 真实 120
根至 2026-12-18（末根收 10.41，量 49,476,486 股）：
CO 51,123,212、ADL 1,977,855,497、末 MFM -0.524、
近20日零振幅 0 天。expectedDate=12-19 正确判 stale，
裁决仍 blocked，不冒充信号。

## 增量红方（API sol，仅攻新增面）
提出 EMA 种子/预热窗口操纵、原始 OHLCV 整体伪造、时区/
错位交易日/复权混用三类：模块层已挡重复日期、非法日期、
异股、跳变>50%、模拟标记；pipeline 层样本门/差值/MFM
值域/伪 source 伪造均已隔离并有永久回归。值域内整体
伪造属 pipeline 无 bars 无法复算的证据层固有边界，
登记不循环。本轮引入问题 0，未扩散冻结面。

## 分开统计
- 专项测试：840/840（837+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 Chaikin 组；仍缺 order、形态正式
  阈值 spec、rules36 正式口径、账户 verified。1229
  分布 full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 381 + 红方 375 = 756 tokens

## 可复用清单
直接复用 `muse-chaikin.mjs` 及此前各解析/计算模块；修改后
复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据段。
外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中
主力/涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。

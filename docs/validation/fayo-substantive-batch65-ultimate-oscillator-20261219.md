# batch65 日线 Ultimate Oscillator（2026-12-19 周六离线）

集成基线：PR #1149 batch64 Chaikin，专项 840/840。十路
并行本地开发不变，本批由统一代理串行攒批单次推送，减少
重复 GitHub API 请求；不关闭检查、不降覆盖标准、不绕 CI
门禁。限流优化方案已交主工程审核，未擅自改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-ultimate-oscillator.mjs`（API sol 骨架：
  BP=C-min(L,前收)、TR=max(H,前收)-min(L,前收)、
  avgN=ΣBP/ΣTR（N=7/14/28）、UO=100*(4avg7+2avg14+avg28)/7、
  至少 29 根）：本线修正骨架一处——任一周期 ΣTR=0（恒定价）
  时 avg 与 UO 全 null，不取 0 冒充极弱。样本门 29 根，
  不足全 null 不用短窗冒充；kind=calculated、未复权
  adjust=none；不设策略阈值、不升级裁决；核心链 ok/stale
  双路径 wired，pipeline ultimateOscillatorNative 证据
  自洽校验（样本门 29、avg∈[0,1]、UO∈[0,100] 且差值
  自洽、lastBp∈[0,lastTr]、恒定价全 null），dataTiers
  强制日级（自报 realtime 不能升级）。MoneyFlow 日级
  厂商计算口径不变，不冒充盘中实时主力资金。

## 真实隔离实测（周六）
腾讯日线本次 missing 如实记录；新浪日线 600000 真实 120
根至 2026-12-18（末根收 10.41）：UO 60.52、avg7 0.564、
avg14 0.665、avg28 0.651、末 BP 0.05/TR 0.21。
expectedDate=12-19 正确判 stale，裁决仍 blocked，
不冒充信号。

## 增量红方（API sol，仅攻新增面）
提出 NaN/Inf 类型绕过、乱序重复 K 线绕样本门、只验末项
篡改历史 BP/TR 三类：模块层已挡重复/乱序日期、非法日期、
异股、跳变>50%、模拟标记；pipeline 层样本门/值域/差值/
伪 source 伪造均已隔离并有永久回归。值域内整体伪造属
pipeline 无 bars 无法复算的证据层固有边界，登记不循环。
本轮引入问题 0，未扩散冻结面。

## 分开统计
- 专项测试：843/843（840+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 Ultimate Oscillator 组；仍缺
  order、形态正式阈值 spec、rules36 正式口径、账户
  verified。1229 分布 full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 253 + 红方 379 = 632 tokens

## 可复用清单
直接复用 `muse-ultimate-oscillator.mjs` 及此前各解析/计算
模块；修改后复用 `muse-core-chain.mjs`、`muse-pipeline.mjs`
证据段。外部单独：正式入口/真实回包逐卡、真机、自然盘中
（盘中主力/涨速/板块授权源验证）、飞书、写闭环、6卡契约、
RT095、453清单、D24、全量回归与签收归主工程。

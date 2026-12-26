# batch63 日线 Vortex VI14（2026-12-19 周六离线）

集成基线：PR #1149 batch62 Aroon，专项 834/834。十路
并行本地开发不变，本批由统一代理串行攒批单次推送，减少
重复 GitHub API 请求；不关闭检查、不降覆盖标准、不绕 CI
门禁。限流优化方案已交主工程审核，未擅自改共享工作流。

## 本批业务推进（守卫冻结、增量对抗）
- 新增 `muse-vortex.mjs`（API sol 骨架：VM+=|H_t-L_{t-1}|、
  VM-=|L_t-H_{t-1}|、TR=max(H-L,|H-C_{t-1}|,|L-C_{t-1}|)、
  VI±=Σ14VM±/Σ14TR）：每期需前一根，样本门 15 根，不足
  全 null 不用短窗冒充；ΣTR=0（恒定价）时 VI 全 null 不
  填零冒充方向（sol 骨架置 0 已按本线口径修正）。kind=
  calculated、未复权 adjust=none 随证据暴露；不设策略
  阈值、不升级裁决；核心链 ok/stale 双路径 wired，pipeline
  vortexNative 证据自洽校验（样本门 15、sumTr>=0、sumTr=0
  时 VI 全 null、VI>=0、差=VI+-VI-），dataTiers 强制日级
  （自报 realtime 不能升级）。MoneyFlow 日级厂商计算口径
  不变，不冒充盘中实时。

## 真实隔离实测（周六）
腾讯日线本次 missing 如实记录；新浪日线 600000 真实 120
根至 2026-12-18（末根收 10.41）：VI+14 1.073、VI-14
0.988、差 +0.085、ΣTR14 3.28。expectedDate=12-19 正确
判 stale，裁决仍 blocked，不冒充信号。

## 增量红方（API sol，仅攻新增面）
首呼空返回照计，复呼提出差值不自洽、样本不足、ΣTR=0
却有有限 VI 三类伪造：均已被 pipeline 自洽校验与样本门
挡住并有永久回归覆盖（bars=14、spread 篡改、sumTr=0
篡改、负 VI、负 sumTr、单侧 null、异股、伪 source）。
值域内整体伪造属 pipeline 无 bars 无法复算的证据层固有
边界，登记不循环。本轮引入问题 0，未扩散冻结面。

## 分开统计
- 专项测试：837/837（834+3，fail/cancelled 0，全量复跑）
- 业务闭环：核心链新增 Vortex 组；仍缺 order、形态正式
  阈值 spec、rules36 正式口径、账户 verified。1229
  分布 full37/partial715/missing477 未变
- 真实业务签收：453/1229，新增 0；干净轮次仍 0
- 已知未修登记 12 项，重大新增 0
- API sol 消耗：骨架 433 + 红方 598（空返回）+ 534 =
  1,565 tokens

## 可复用清单
直接复用 `muse-vortex.mjs` 及此前各解析/计算模块；修改后
复用 `muse-core-chain.mjs`、`muse-pipeline.mjs` 证据段。
外部单独：正式入口/真实回包逐卡、真机、自然盘中（盘中
主力/涨速/板块授权源验证）、飞书、写闭环、6卡契约、RT095、
453清单、D24、全量回归与签收归主工程。

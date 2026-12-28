# 并行线F 六形态离线判定证据（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、
未部署、不签收。守卫面冻结未改；本线只新增独立模块+测试+凭据，
不碰并行线共享的 core-chain/pipeline，避免冲突。MoneyFlow 日级
研究口径保留，不冒充盘中实时；本模块纯日级。

## 本轮业务推进

此前形态仅接 `/api/v6/matches` 命中原因（无时点数值未判）。
新增 `muse-patterns6.mjs`（API sol 骨架要点：N字涨幅/回撤/再攻、
量比与越峰、均线离散、箱高/突破/箱位、鸭颈鸭头鸭嘴、趋势
斜率/效率；首版骨架答非六形态已弃用）：从日线 bars 复算六形态
结构指标——N字反转（legUpPct/retraceRatio/reattackPct/峰谷距今）、
倍量过左峰（左峰价日/overPeakPct/volVsPeak/volVsAvg20）、
均线粘合（MA5/10/20/60/spreadPct/离散5日变化）、箱体突破
（箱高低/箱高%/breakoutPct/boxPosPct）、老鸭头（鸭颈/鸭头/鸭嘴/
距MA10/20/量比）、强势趋势（排列事实/MA20斜率/ret20/效率）。
kind=calculated、adjust=none 未复权随证据暴露，样本不足逐形态
metrics=null 不填零（N字/倍量/箱体须20-21根，老鸭头25根，
均线粘合/强势趋势65根）。

判定口径：不设策略阈值。`patterns6Evidence(result,specs)` 的
metric/op/threshold 由主工程策略层传入才经 judgeEvidence 判定；
无 spec、未知指标、非法 op、非数值阈值一律 value=null 判
unknown。time 取末根日期 15:00+08，陈旧证据由 pipeline
evidenceGroup 24h 门如实剔除。集成点（主工程/后续轮次）：
core-chain 以 bars 调 computePatterns6，specs 由策略层下发后
patterns6Evidence 喂 pipeline patterns 组，替代/补充 matches
命中原因；本线为避并行冲突未改共享文件，如实登记。

真实隔离实测（周六）：腾讯日线本机取数 missing 如实记录；新浪
日线 600000 真实 120 根至 2026-12-18（末根收 10.41 与双源
一致）：N字 legUp +22.22%/retrace 0.434/reattack -4.41%（峰
22天前），倍量左峰 10.89@2026-11-18/overPeak -4.41%/
volVsPeak 0.755，粘合 spread 3.81%/5日收窄 -1.98pp，箱体
10.03-10.88/breakout -4.32%/箱位 44.7%，老鸭头颈 +0.15%/
头 -0.68%，趋势排列 false/ret20 -4.23%/效率 0.231；
expectedDate=12-19 正确判 stale，不进信号。无 spec 时六项
证据全 unknown，未冒充形态命中。

## 增量红方（API sol，仅攻新增）

5 项：串股混入、未来数据泄漏、样本不足补零、零量造倍量、
伪造 spec。核实：串股/未来/样本不足/零量已被 bars 校验与
逐形态 null 挡住（永久回归覆盖）；伪造 spec 成立并修复——
指标白名单+op 白名单+阈值数值校验，畸形 spec 判 unknown。
本轮引入问题即此 1 处，已修复+回归，未扩散冻结面。值域内
伪造指标为证据层固有边界，正式集成由主工程决定服务端重算，
登记不循环。

## 闭环/剩余/缺陷/可复用

- 形态时点数值缺口部分收口：六形态结构指标可离线复算，
  正式命中口径（spec 阈值）仍归主工程策略层，未自创。
- 1229 分布 full37/partial715/missing477 未变；已知未修
  登记 12 项，重大新增 0。
- 直接复用：muse-patterns6.mjs（computePatterns6/
  patterns6Evidence）。修改后复用：core-chain 接线段
  （待并行线收口后统一接）。
- 外部单独：形态正式阈值口径、正式入口/真实回包逐卡、
  真机、自然盘中、飞书、写闭环、6卡契约、RT095、
  453清单、D24、全量回归与签收归主工程。

## 分开统计

- 专项：新增 patterns6 3/3；全量复跑见推送汇报。
- 实际功能 partial。签收 453/1229 新增 0。干净轮次仍 0。
- API sol：骨架 884（空返回）+506（答非所问弃用）+1363
  + 红方 526 = 3279 tokens。

# 多周期K线业务接线 20261219

范围：5/15/30/60 分钟 + 日/周/月七档 K 线的压力/支撑/突破/
站稳/回踩承接/假突破/冲高回落，接到六形态/十四条件/36 规则/
22 池/Radar。新增独立模块
`V6_BO/public/nova/muse-kline-business.mjs` + 测试
`V6_BO/test/muse-kline-business.test.mjs`（6 例），未改共享
core-chain/pipeline（并行线防冲突，中央集成时调用 attach 函数），
未合并、未部署、不签收，`acceptance='not-formally-accepted'`。

## 复用与补缺

- 复用 `muse-multitimeframe-kline.mjs`：新浪 scale
  5/15/30/60/240/1200/7200 七档取数解析、摆动点压力/支撑、
  突破/站稳/回踩/假突破/冲高回落/量比 20/趋势结构计算，
  不重写指标、不自创策略阈值。
- 补 wave20-09 登记缺口：
  1. 预取 `byScale` 弱校验 → `validateKlineBars` 逐根验
     code/scale/source=`sina-kline`/kind/adjust/OHLC/barEnd
     单调，任一造假整档隔离（不挑可用项洗白），其余档照常；
     未知周期（如 1 分钟）忽略并记 issue，不猜测扩充。
  2. 卡片缺失档静默消失、布尔 null 冒充「否」→
     `klineBusinessCardRows` 七档恒占行，缺失/样本不足/无效
     显「未判定+原因」，null 布尔显未判定；行内补站稳/回踩
     承接/趋势/距压力支撑 %/放量/复权未核实/末根交叉校验/
     未完成标记。
  3. consumers 只宣称 → 五个消费方各有真实 attach：
     `attachToPatterns6`（六形态 6 名顺序同形才挂）、
     `attachToFourteen`（total=14 且三态计数齐）、
     `attachToRules36`（评估行 ≤36 且代码一致）、
     `attachToPools22`（恰 22 池 id 唯一，挂载前后计数比对）、
     `attachToRadar`（events 数组同形）。形状不符拒绝挂载、
     原对象原样返回，不半挂不洗白；挂载不改原对象（克隆后挂）。

## 硬口径（测试覆盖）

- 复权：`adjust='sina-unverified'` 随证据与卡片暴露，不与
  未复权/现价混算；不喂给标 `adjust='none'` 的六形态复算
  冒充未复权输入，只挂辅助。末根与报价交叉校验
  `crossChecked` 三态上卡（已校验/未对齐/未校验）。
- 单位：`volumeShares`（股）/`volumeHands`（手=股/100）
  双单位一致才收，单位错位（把手当股）整档拒绝。
- 完成状态：`forming` 未完成 K 线剔除计数、卡片标注
  「末根未完成（不进判定）」，不进确认/回测信号。
- 防未来：只用 `barEnd<=signalAt` 已完成 K 线，未来根剔除
  计数且不连坐整档；挂载时逐档 `asOf<=signalAt` 复核，
  未来 asOf 伪造整组拒绝。
- 同族 1 票：七档同属 `kline-structure`，`structureVotes<=1`；
  挂到五个消费方 `evidenceVotesAdded=0/votesAdded=0`，
  不改六形态/十四/36 计数、不造入池（`membershipChanged`
  实测比对为 false）、不造 Radar 事件、不升级裁决
  （`canUpgradeVerdict/canCreatePoolMembership/
  canCreateRadarEvent` 恒 false，伪造为 true 或票数 7 拒绝）。
- 伪造防线：异股、消费方无代码、负压力位/负量比等指标域
  造假、汇总档位造假、okScales 与逐档状态不一致均拒绝。

## 验证（离线夹具，非真实回包）

- 新增专项 6/6；关联组（multitimeframe-kline/core、
  patterns6、fourteen-recheck、pool22、radar-offline）共
  33/33；core-chain/pipeline 关联批 85/85。本地源非 git
  仓库快照，全量与 CI 以统一代理攒批推送 #1149 后为准。
- 夹具为同形价格路径（突破后回踩），周/月档日期间距为
  夹具简化，不冒充真实回包。

## 未验（如实登记）

- 盘中真实七档回包（尤其 15 分钟/周/月末根 day 口径：
  若新浪周 K 标周五、月 K 标月末未来日期，parse 现整档
  invalid，须实测后决定是否 forming 化）、除权样本复权
  核对、限频实测。
- 中央集成：core-chain/pipeline 尚未调用本模块 attach 与
  七档卡片行，正式入口 `muse-live.html` 渲染与真机双端
  未验；缓存计划 `planKlineFetch` 接线仍待中央处理。
- 正式阈值（量比/上影等描述性计算）、正式签收归主工程；
  本批不计完成/签收新增。

# P1-B113 对账/策略健康后端语义可自主项：研究 9 条逐行复算（2026-12-19）

范围：390 中 P1-B113（中等 63+复杂 50）里对账/策略健康底座的研究类
可自主部分。研究 21 条已由 batch71-line04 逐样本复算；本批补其余 9 条
此前只有聚合自报校验的条目。未推送、未合并、未部署、不签收、零新增费用。

## 完成（算法/接线层，9 条）

新增 `V6_BO/public/nova/muse-p1b-recon-health-recalc.mjs`
`recalcReconHealth9(id,{rows,claimed,ctx})`，复用既有
`strategyHealth`（takeover-05，healthy 口径未改）、`limitFill`
（takeover-04）、信封判定真源；口径与 line04 一致：逐行
sampleId/source/firstKnownAt/decisionAt、未来函数/重复冲突/串日串类/
资格外混入/价格与声称收益不符 rejected，无效行
incomplete-denominator 不缩分母，统计类 <30 insufficient-samples，
声称聚合逐键比对（计数精确、率容差 0.011、未知键列 uncompared）。

- 对账研究 7：11.a 普跌日（下跌/恐慌/板块扩散/选中超额逐行复算，
  ctx.tradeDate+panicThresholdPct 必填不自定阈值）、11.b 策略暴露
  （逐策略暴露合计≤100%、被过滤占仓矛盾、过滤价值对照）、13.a
  千股涨停（limitFill 复算买不进、自报 fillable 矛盾拒绝、
  isThousandLimitUp 如实计算不冒充）、30.d/30.f/30.g 恢复顺序
  （板块/核心股/策略信号身份字段区分串类，未恢复不入顺序、
  恢复日矛盾拒绝）、40.a 容量（参与率金额复算、ctx 容量门槛必填、
  分桶可执行率、limitFill 勾稽）。
- 策略健康 2：STR04 市场分层（逐行分 regime 复算 n/期望/胜率/
  strategyHealth 健康/回撤，加权期望勾稽，分层样本不足显式列名）、
  STR09 幸存者偏差（当时名册 asOfDay、上市/退市日时点校验、
  退市/停牌被排除出研究拒绝；字段名 rosterStatus、停牌值
  trading-halt，避开信封 status/suspended/halted 碰撞，同 EV14 改名口径）。
- 接线：`muse-integration-hub.mjs` dispatchIntegrated 新增
  route `p1b-recon-health-recalc`（大小写归一，空载荷
  incomplete-denominator 不落回聚合自报），INTEGRATION_WIRED
  增 p1bReconHealth9=9。后台只读接口适配
  `createReconHealthReadHandler(loadRows)` 供 server handler
  readHandlers 注入，样本行须集成方真实导出注入，缺导出如实 unknown。

## 验证

- 新增 `V6_BO/test/muse-p1b-recon-health-recalc.test.mjs` 11 组全过；
  关联专项（batch68/line03/line04/p1b-dispatch/batch83/hub-p2b）
  合跑 64/64 过。测试为合成行，只验算术与拒绝逻辑。
- 实施中修掉真实缺陷：40.a 分桶变量遮蔽 ReferenceError（原反例即
  正常输入）、STR09 信封字段/值碰撞三处。

## 剩余（如实，不升级层级）

- 9 条仍 partial：真实全集样本导出（普跌日全名册、恢复序列、容量
  成交额、当时名册）未接，分母完整性指纹未给，正式入口未集成；
  复算通过只证明给定行自洽。390/P1-B113 计数不变，正式签收
  453/1229 新增 0。
- P1-B113 其余：中等 54（雷达研究/证据/classify 等非本批底座）+
  复杂 50（FN POST 后端执行回读、RT 权限、飞书实发、真机、长稳）
  仍待真实回包/后端/外部。阈值（恐慌/容量/样本门槛/healthy 胜率）
  均调用方传入或沿既有，未擅定正式值。

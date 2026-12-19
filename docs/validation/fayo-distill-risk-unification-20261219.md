# 04再下一波：重叠裁决1 风控统一执行（2026-12-19）

口径：只 #1149 本地源，未推送、未合并、未部署、零新增费用。
326 转完整 0、还剩 326 项，签收 453/1229 新增 0，不虚报。
依据：`fayo-distill-overlap-adjudication-20261219.md` 裁决1。

## 执行结果

15 号版 `preTradeRiskCheck` 为唯一事前风控门；core 独有三项以
可选第 4 参 `ctx` 并入（`V6_BO/public/nova/muse-distill15-backtest-risk.mjs`）：

1. **快照新鲜门**：`ctx.snapshot` 经 core `validateSnapshot`
   （含 `ctx.nowMs/maxAgeMs`）校验；stale/未来/拒绝 →
   `rejected:quote-not-fresh:<state>`，缺失/畸形 →
   `undetermined:quote-snapshot-missing`。不传 ctx 维持历史回放
   口径不强制新鲜门；正式/盘中入口必须传。
2. **停牌/涨跌停锁定**：`ctx.suspended/limitLocked` 拒绝；
   另支持方向性 `limitUp`（买）/`limitDown`（卖）。标记非布尔
   或 ctx 畸形 → 未判定不放行。
3. **冻结扣减**：`buyFrozen/sellFrozen` 可在 ctx 或 account
   声明，有效现金=现金−buyFrozen、有效可卖=可卖−sellFrozen，
   碎股清仓按有效可卖计；双声明冲突、负值/非整数、冻结超
   账户 → 未判定，不任选、不填零。

`simulatePaperOrderLoop` 新增透传 `inp.riskCtx`（availableCash/
sellableQty 已是可用口径，不重复扣冻结；未注入不冒充盘中已验）。

## core.preTradeCheck 标 legacy 禁正式入口

`V6_BO/public/nova/muse-distill-core.mjs`：`@deprecated` 注释 +
导出 `PRE_TRADE_CHECK_LEGACY`（legacy:true、
formalEntryAllowed:false、countsAsReal:false、replacement 指向
15 号版）；返回值恒带同标记。有效检查逻辑保留不删；未知 side/
畸形委托补 `order-incomplete` 拦截，原零检查
`{allowed:true,checks:[]}` 假放行反例已关闭。删除待中央确认无
生产消费后（删除前全仓搜消费者）。

正式入口核查：`muse-live.html`/`muse-live-entry.mjs` 对
`preTradeCheck/preTradeRiskCheck` 零引用；hub
`DISTILL_WIRING.formalEntryWired` 仍 false。正式入口接线时只能
接 15 号版并传 snapshot/停牌涨跌停/冻结证据，见 legacy 标记
必须拒绝 core 版。

## 验证

- 新增永久回归 `V6_BO/test/muse-distill-risk-unification.test.mjs`
  4 项（新鲜门、停牌涨跌停、冻结扣减、legacy 标记+假放行关闭）。
- 合跑 unification + distill-core + distill15 风控/闭环/回放
  **23/23 pass**；hub 注册 + architecture-convergence **15/15
  pass**（判定真源/死 import 门禁未破坏；15 号版新 import
  core.validateSnapshot，core 不反向 import 15，无循环）。
- 执行中途 hub 测试曾因并行线 `muse-flow-market-pool-stock.mjs`
  语法错误失败，非本批文件，该文件恢复后复跑全绿。

## 未验/待中央

正式入口接线 15 号版风控（传真实 snapshot/冻结证据）、盘中
真实停牌涨跌停状态注入、真实账户冻结量回包、core legacy 导出
最终删除，均待中央串行/真实环境，不冒充已接通。

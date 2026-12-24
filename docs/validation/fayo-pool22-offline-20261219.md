# 并行线E 22池离线逻辑核对（2026-12-19 周六）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，仅修 `poolBoard`（muse-wiring-shell.mjs）池派生逻辑。
MoneyFlow 日级口径未动。

## 核对范围

POOL_DEFS 恰 22 池、id/pool 名唯一，与 POOLS22 名单一致。
逐类离线探针：route 池（quant/auction/intraday/matches/wash/preseal/
shortline）、state 池、ranked/focused、limits、收盘档案、编辑池权限、
日期矛盾/期望日、模拟/拒绝行过滤（既有口径未动）。

## 探针确认并修复的缺陷（原反例复跑通过）

1. route/收盘/state 池回包仅 `candidates` 数组时，extractRows 不认
   该键（原仅 shortline 特判），quant/matches 等误报 empty 真实空池、
   行数据丢失。修复：全部池认 candidates，rows 空时回退 candidates，
   经 rowsFrom 同口径过滤拒绝/模拟行。candidates 空数组才是真空。
2. state 池 raw 为 `{count:3}`、字符串等无行数组结构时误报 empty。
   修复：仅识别到空行数组才 empty，无行数组判 missing 不计 0；
   ranked 的 dashboard.pool 回退同口径。
3. limits 池 ztReviewPoolMeta.tradeDate 旧于 expectDay 仍 ready，
   旧涨停图谱冒充当日。修复：日期不一致判 stale、无池日期且
   期望日已知判 missing，均不计 0。
4. ranked/focused/state 类池不返回 tradeDate，核心链 poolTradeDate
   恒 null。修复：返回 stateDay 作展示字段（行日期仍只认行自身，
   不继承判入池，口径不变）。

## 登记未修（不循环）

- 同池重复 code 行不去重，count 按行计；matches 等多信号行可能
  合法重复，去重口径待主工程确认。
- relay-next 与 relay-second 行重叠为原设计（连板全集含二进三）。
- 真实回包逐池形状、盘中时效须正式入口/自然交易时段验证。

## 分开统计

- 新增永久回归 `muse-pool22-offline.test.mjs` 5 条；
  关联 shell/batch8/batch9 共 19/19 通过。
- 实际功能 partial；真实签收 453/1229 新增 0；干净轮次仍 0。
- API sol 646 tokens（修复要点核对）。
- 可复用：poolBoard 修复直接复用；测试文件直接复用。

# 第十九轮凭据：rules36/双账/雷达接真实接口 + 增量对抗（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
新机制：守卫面冻结未改，仅增量对抗新增接线，优先业务功能。

## 本轮业务推进

核心链此前已接行情+22池+日线+十四+形态。本轮 deriveCoreInputs 扩展，
候选页核心链按钮点击时新鲜取数（编辑路由查看角色不发请求，单路失败
如实缺失不遮蔽其余，代次守卫防连点/ABA 串股）：

- rules36：GET /api/research/strategy36?symbol&date（tradeDay）经
  strategy36View 复算。research_candidate 是研究候选非正式命中，
  全过也 value=null 判 unknown，绝不转 hit；仅 not_matched 且 checks
  复算确有未过项可判 miss；insufficient/disabled/状态与 checks 矛盾/
  重复 id 均 unknown。时点只认 asOf datetime/毫秒 epoch。
- 双账：GET /api/paper + /api/paper/ledger，paperView ready（同账户
  同日同 revision/fingerprint 对账一致）才纳入，双 ready 取账日最新；
  ledgerA/B 两侧独立提取不互补，持仓自带 accountId 串户整组不接；
  account 不造 verified，pipeline 如实判 unverified 不可交易。
- 雷达：点击时新鲜 GET /api/state 的 opportunityRadar.items，仅本股
  带时点事件纳入（秒级 epoch 不猜单位、日期 only 不判）；无本股事件
  radar=null 不冒充 radar ok，pipeline 按 15 秒时效判 fresh/stale。

真实回包须正式入口登录后取，本轮以真实形状夹具验证组装与判定，
不冒充真实回包验收；新浪行情隔离实测口径同前轮（周六 stale 阻断）。

## 增量红方（API sol，仅攻新增接线）

成立并修复+回归：rules36 重复 id 判 miss、雷达秒级 epoch 单位猜测、
持仓 accountId 覆盖串户、双 ready 旧 pool 遮蔽新 pre、核心链连点
ABA 竞态、雷达用旧 state。驳回：rules36 永不 hit 为研究口径设计；
双账跨账户拼接 premise 不成立（paperView ready 已核同账户同日同版
且持仓两边一致）；account 无 verified 正是如实降级。

## 剩余缺陷（实际数量）

- 已知未修登记项与第 16-18 轮相同（低 4、Proxy 描述符、意图 TTL、
  regate-settle TOCTOU、gen held-unknown、redactText 性能、宽对象
  多趟扫描、大小上限阈值、source 口径待拍板），本轮新增 0。
- 业务未完成：partial 715 / missing 477（full 37）未变；核心链已接
  行情+池+日线+十四可判+形态(未判)+rules36(研究口径)+双账+雷达，
  通知/复盘/持仓账户 verified/订单/series 仍未接，missingInputs 即清单。
- 本轮是否引入新问题：引入 6 处（见红方成立项）均本轮发现修复+回归；
  未改冻结守卫模块。

## 分开统计

- 专项测试：721/721（716+5，fail/cancelled 0，全量复跑）。
- 实际功能：核心链输入推进到 rules36/双账/雷达接通（研究/未核验
  口径如实降级）；仍 partial，不新增完成声称。
- 真实业务签收：453/1229，本轮新增 0。干净轮次仍 0（增量红方
  发现新问题并修复；守卫面冻结不重复审查）。
- API sol 消耗：2851（空返回）+3794+1438=8083 tokens。

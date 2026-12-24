# 第十七轮凭据：增量对抗 + 核心链接真实回包（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
新机制：守卫面冻结，仅增量对抗新增核心链与未解决问题，优先业务功能。

## 本轮业务推进

候选页已取的真实回包此前未进核心链（按钮只传代码/角色/时点）。
本轮新增 `deriveCoreInputs`（API sol 产出骨架）：poolBoard 派生的
22 池（/api/state + 池路由真实回包）仅 ready/empty 纳入 pools；
/api/kline 日线 bars 仅代码一致时纳入。候选页记录 lastKlineCode/
lastKlinePeriod，失败/身份不一致/输入变化清空。runCoreChain 把
bars 传 pipeline，summary 显示「已接」清单。patterns/fourteen/
rules36 的 op 契约未确认，不臆造 hit，仍列缺失。

隔离实测：新浪 600000 真实回包 2026-12-18 15:34:58 收盘 10.41，
周六正确判 stale/blocked，未冒充信号。

## 增量红方（API sol，仅攻新增代码）

高 2 中 1：
1. 同代码旧 K 线异步回写——候选页已有 gen 代次守卫（stale() 在
   回写前拦截），构造不可复现，登记不改。
2. 周/月聚合线冒充日线——成立。修复：derive 要求
   klinePeriod==='day'，日期严格 YYYY-MM-DD；新增回归测试。
3. 无日期池行继承池日期误判当日入池——成立。修复：行 date 只认
   自身日期，池日期降为 poolTradeDate 展示字段，不判入池。

## 未解决问题增量修复（全量专项实测发现）

全量专项首跑 711/712：batch24b「嵌套 getter 翻转」失败。根因：
expandedTooLarge 预扫描在深克隆前先读 getter，消耗首次 true，
校验对象与 apply 对象分叉（第 16 轮引入的预扫描与旧回归冲突，
此前 691 口径未覆盖此条，如实登记）。修复：snapshotJsonBody
单遍展开计数+克隆，每属性只读一次，超限/不可序列化拒绝语义不变。
复跑全量 712/712。

## 剩余缺陷（实际数量）

- 已知未修登记项：与第 16 轮相同（低 4、Proxy 描述符、意图 TTL、
  regate-settle TOCTOU、gen held-unknown、redactText 性能、宽对象
  多趟扫描、大小上限阈值、source 口径待拍板），本轮新增 0、关闭
  上述红方高 1 中 1 与 batch24b 回归 1。
- 业务未完成：partial 715 / missing 477（full 37）未变；核心链
  已接 pools+bars，patterns/fourteen/rules36/双账/雷达/通知/复盘
  仍未接真实接口，missingInputs 即清单。
- 本轮是否引入新问题：引入 2 处（周线冒充、池日期继承）均被
  本轮增量红方发现并修复+回归；其余未改冻结模块（server-write
  仅修未解决回归）。

## 分开统计

- 专项测试：712/712（node --test V6_BO/test/*.test.mjs，
  fail/cancelled 0；核心链 7/7）。
- 实际功能：核心链输入从「仅行情」推进到「行情+真实池+日线」；
  仍 partial，不新增完成声称。
- 真实业务签收：453/1229，本轮新增 0。干净轮次仍 0（本轮发现
  新高风险并修复；下轮继续增量对抗）。
- API sol 消耗：2774（空返回）+500+2390+3846=9510 tokens。

# 40卡组 MD18 111只缺口上市/停牌归因+真实缺失补采（2026-12-19，剩余310批）

本地源只 #1149，未推送/未合并/未部署，零新增费用。
新增 `V6_BO/public/nova/muse-md18-gap-attribution.mjs` +
`V6_BO/test/muse-md18-gap-attribution.test.mjs`（4项），
实跑明细 `fayo-md18-gap-attribution-20261219.json`。

## 公开源核查（2026-12-19 实测）
- 东财 push2/push2his：502/连接失败（本机风控先例），上市日
  f189 与日线均不可达，不采用。
- 腾讯 fqkline：WAF 501，不采用。
- 百度股市通：403 风控，不采用。
- 同花顺公开日线 `d.10jqka.com.cn/v6/line/hs_{code}/01/`
  `last.js`（start=首根日/total，含北交所 920 号段）+
  `2026.js`（逐日 OHLCV+成交额，量=股）：可达，采用为第二源。
  授权未明示，`countsAsReal=false` 不冒充正式授权。
- 同花顺 total 为数字字符串被判定真源计数键误杀，归一数值
  后再过真源（非数字仍拒）；sh601091 新浪解析因 IPO 次日
  涨幅 >50% 守卫 invalid，改日期集取数归因（首根
  2026-09-17 与同花顺 start 一致）。

## 归因口径（逐缺口日双源交叉）
- pre-listing：缺口日 < 同花顺 start（首根日）= 上市前。
- real-missing：新浪缺、同花顺有 bar = 真实缺失，补采落库。
- suspension：已上市且双源同缺 = 停牌（单源缺失不冒充）。
- undecided：第二源取数失败不猜（本批重试后 0 只）。

## 实跑结果（111只全归因，窗口 2026-09-04→12-18 共70日）
- 缺口总 1220 日（=审计首根前915+内部278+尾部27 对账平）：
  - 上市前 890 日 / 35 只；
  - 停牌 330 日 / 76 只（含尾部停牌 5 只、窗口首停牌 5 只）；
  - 真实缺失 0 日 / 0 只；未判定 0。
- 双源重叠日 6488，收盘不一致 366（复权口径差异登记，
  不混算；归因只用日期集不受影响）。
- 真实缺失为 0，无 bar 需补采落库（store 状态
  no-backfill-bars 如实登记）；补采落库+重建回读路径由
  专项测试钉死（历史库 appendBars→重建 query 回读一致），
  后续出现真实缺失同路径落库。

## 口径
- countsAsReal=false、signoffDelta=0、转完整 0，剩余 310
  不变，待中央按终裁解除条件复裁（归因+补采已齐，
  授权口径另计）。
- 验证：gap-attribution+shard-audit+calendar-c03+
  architecture-convergence 合跑 29/29 pass。

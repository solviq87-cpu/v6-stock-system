# 13号再下一波：筛选漏斗真实快照注入验证（2026-12-19）

## 任务与口径
腾讯 2026-12-18 真实批量行喂筛选漏斗，核对入选恒 `signal:false`。
成果只在 #1149 本地源，未推送、未合并、未部署，零新增费用。
326 转完整 0、还剩 326，签收新增 0，不虚报。

## 注入前发现的两个真断点（已修）
1. `muse-source-supply.mjs` `quoteBatch` 此前批量行只保留
   code/price/时点/来源，腾讯原生 pe/pb/量比/换手/涨跌幅/成交额/
   市值全被剥掉——真实行喂漏斗时因子全缺、只能未判定。
   已改为保留原生筛选字段（缺失如实 null 不填零，proxy 仍标
   proxy 不冒充主力）；新浪补缺行同步保留其可用字段。
2. `muse-distill13-supply-scan.mjs` 快照版本戳此前只含
   code/price/时点/来源，筛选字段变而价不变时版本不变，
   物化缓存会误命中旧漏斗结果。版本戳已纳入全部标量字段。

## 真实探针（2026-12-19 周六晚，腾讯批量，1 请求）
- 请求 61 只（沪/深/科创/北交所混合），61/61 到齐，missing []，
  行日期全为 2026-12-18，来源全 tencent，最新时点 16:15:00+08。
- 字段完整率：price/changePct/pe/pb/volumeRatio/turnoverPct/
  amountWan/totalMcapYi 均 61/61 有值。
- 历史回放口径（now=12-18 盘后、全市场 10 分钟档，不冒充当前
  新鲜）：快照 fresh 60/61，北交所 920002 时点 15:31 距回放时点
  超 10 分钟如实列 stale 未判定、不进漏斗；版本戳
  `a330d539096c6bc2`，覆盖率 1。
- 验证专用 profile（成交额下限硬过滤 + 量比/涨跌幅因子，
  机械验证口径、非正式策略阈值）：universe 60、hardPassed 60、
  ranked 60、入选 Top10（万华化学 63.10、XD贵州茅 60.35、
  中国石油 60.00 等），入选行日期/来源逐行核对为
  2026-12-18/tencent，分数有限且降序。
- `signal:false` 各层核对：runSupplyScan 结果、funnel、
  consensusByFamily 每条、createRunLedgerEntry 账本均为 false。
  入选只是观察池候选，不是买入信号。
- 当前时点口径（周六晚）：同一批行全 stale、fresh 0、
  state undetermined、funnel null——旧价不冒充新鲜、不跑漏斗。

## 永久回归
新增 `V6_BO/test/muse-distill13-real-snapshot.test.mjs`（4 项，
录制 12-18 真实 12 行、不联网）：历史回放漏斗计数对账与
signal:false 各层、当前时点全 stale 不跑漏斗、版本戳含筛选
字段、quoteBatch 保留原生字段。
合跑 distill13 三文件 + source-supply + market-scheduling
49/49 pass；architecture-convergence 13/13 pass。

## 未验（如实）
- 自然盘中全市场轮次漏斗真实命中（须下一交易日）；
- 正式入口/hub 消费 snapshot/scan 与入选结果（待中央集成）；
- 正式策略 profile 注入（阈值归六形态/十四/36/22池，
  本层不自创）；行业桶真实行业字段注入（腾讯批量行无行业）。
- 对应原编号（代表，逐号验收另计）：POOL14/MD13 扫描筛选、
  MD11/SYS42/C26 供数契约、MD30/SYS38 缓存失效。

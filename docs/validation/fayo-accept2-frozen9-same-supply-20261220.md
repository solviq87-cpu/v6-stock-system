# 加速批-批量验收2/6：accept13/consumed冻结9同供fetchedByRoute批量复跑（2026-12-20）

- 范围：只 #1149 本地源，未推送/未合并/未部署，不介入 #1148，零新增费用；不重复开发。
- 剩余口径：中央台账 §15 后 **307**（§16 确认），本批销账 **0**，剩余 **307 不变**，签收 453/1229 新增 0。
- 冻结9：FD140、FD141、FD161、FD116、FD178、FD196、FD225、FD243、FD173
  （consumed16 终裁不销 10 号中 FD025 已于台账 §13 销账，余 9）。

## 同供复跑（一次真实取数，双路径同表）

- 交易日 2026-12-18；真实取数组装同一路由表 11 路由
  （/api/analyze、/api/auction-resonance、/api/fast-stock-moves/watch、
  /api/intraday-strong、/api/kline、/api/quant-picks、/api/search、
  /api/shortline、/api/state、/api/v6/matches、/api/wash-trend），
  adapter-mapped（新浪/腾讯/东财免费源），非后端回包。
- 名册新浪 hs_a 5582/5582 完整（主板3193/创业1412/科创617/北交360），
  扫描 5582/5582；注入 accepted、拒绝路由 0。
- 路径A（计数）：`injectRealPayloads(table)` 后 `dispatchLive(id)`；
  路径B（页面已取）：新 mount `dispatchLive(id,{fetchedByRoute:table})`；
  同一 table 对象、同 ctx（view、tradeDay=2026-12-18、roster）。
- 空供数反例：`fetchedByRoute:{}`。

## 结果（9/9 一致，无一可销）

| 编号 | 路径A判定 | 路径B判定 | ok | 空供 | accept13分档 | 具体缺口（解除条件） |
|---|---|---|---|---|---|---|
| FD140 | consumed | consumed | false | missing | page-flow-blocked-external | dashboard.rows 候选行系样本股 adapter 映射，差 /api/state 后端真回包整行子键核对 |
| FD141 | consumed | consumed | false | missing | page-flow-blocked-external | opportunityRadar 信号 type/severity 系 adapter 自创，差后端信号原始行样本 |
| FD161 | consumed | consumed | false | missing | page-flow-blocked-external | condition 省略 consumed，adapter 省略≠后端明确省略，差后端供条件或明确省略真回包 |
| FD116 | consumed | consumed | false | missing | page-flow-blocked-external | shortline candidates 系涨停池映射，差 /api/shortline 后端候选真值 |
| FD178 | consumed | consumed | false | missing | page-flow-blocked-external | quant-picks items 系全部样本股，差后端量化选股成员资格真回包 |
| FD196 | consumed | consumed | false | missing | page-flow-blocked-external | auction items 系样本前8，差竞价共振后端候选真回包 |
| FD225 | consumed | consumed | false | missing | page-flow-blocked-external | intraday-strong 系涨幅前8近似，差后端强势股成员真回包 |
| FD243 | consumed | consumed | false | missing | page-flow-blocked-external | wash-trend 系炸板池映射，差洗盘趋势后端候选真回包 |
| FD173 | consumed | consumed | false | missing | page-flow-blocked-external | matches items 系涨停+炸板池，分母5582闭合≠后端信号扫描闭合，差 /api/v6/matches 回包 items/totalSignals/tradeDate 同日对账 |

- 双路径不一致 **0/9**：此前 accept13 无供登记的 FD140 consumed vs missing、
  FD141 ok-empty vs missing 系双路径供数不对称；同供后 FD140/FD141 均
  consumed 一致，classifyAccept13 不再因不一致降 undetermined，
  但 ok 恒 false、分档 blocked-external，**candidate-now=0**。
- consumed 只证形状+覆盖深消费，不证后端选股/信号/条件语义真值；
  按 P2-A 原始标准与 consumed16 终裁，9 号继续候选冻结，批量销账 0。
  后端真回包到达后同链复跑逐号复裁，不重复开发。
- 307 全量 `dispatchLiveSummary(fetchedByRoute=同表)` 本轮因并行负载
  超时终止、未取得结果，不冒充已跑；accept13 既有 309 登记
  candidate-now=0 口径不变（已销 FD025/C31 不重复计）。
- 未验：后端真回包、登录回包逐卡、自然盘中、真机、飞书实发、授权。

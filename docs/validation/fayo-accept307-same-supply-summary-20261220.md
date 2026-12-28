# 加速批-批量验收：307 全量 dispatchLiveSummary 同供汇总补跑（2026-12-20）

- 范围：只 #1149 本地源，未推送/未合并/未部署，不介入 #1148，
  零新增费用；不重复开发。本批补 accept2 登记的未取得项：
  「307 全量 `dispatchLiveSummary(fetchedByRoute=同表)` 因并行
  负载超时终止、未取得结果」。
- 剩余口径：中央台账 §15/§16 **307**。编号真源为台账 §3
  326 逐编号表（16 组解析校验 326 唯一），减已销账 19 号
  （FD138/FD160/FD182/FD200/FD229/FD024、backend10 十号
  R01/R02/R03/R10/R11/R13/R16/R19/R23/SYS50、MD18、FD025、
  C31），得 307 唯一。已销 19 号不重复计。
- 本批销账 **0**，剩余 **307 不变**，签收 453/1229 新增 0。

## 同供实跑（一次真实取数）

- 交易日 2026-12-18，取数 2026-12-20 01:36 CST。真实取数
  组装同一路由表 11 路由（/api/analyze、/api/auction-resonance、
  /api/fast-stock-moves/watch、/api/intraday-strong、/api/kline、
  /api/quant-picks、/api/search、/api/shortline、/api/state、
  /api/v6/matches、/api/wash-trend），adapter-mapped
  （新浪/腾讯/东财免费源），非后端回包、授权未明示另计。
- 名册新浪 hs_a 5582/5582 完整（主板3193/创业1412/科创617/
  北交360），扫描 5582/5582（腾讯榜单本轮超时，扫描改名册
  派生并如实标注 `sina-hs_a-roster adapter-computed`）。
- `injectRealPayloads(table)` accepted、拒绝路由 0；随后
  `dispatchLiveSummary(307 ids, {fetchedByRoute: 同一 table,
  expectedTotal: 307})`，ctx 为 view、tradeDay=2026-12-18、
  roster。供数约 31 秒、汇总约 97 秒（并行负载下墙钟，
  性能观察如实登记，本批不改派发层）。

## 汇总结果（批量验收判定）

| 项 | 值 |
|---|---|
| total | 307（与 expectedTotal=307 相符） |
| counts.ok / partial | **0 / 0** |
| counts.undecided / rejected | 269 / 38（四类和 307 ✓） |
| verdict / reason | rejected（未全绿：ok 0/307） |
| allGreen / ok | false / false |
| signoffDelta / acceptance | 0 / not-formally-accepted |
| missingIds / duplicateIds | [] / [] |
| live.ok=true | 0/307 |
| envelopeRejectedRoutes 行数 | 0 |

countingVerdict 逐类（和=307）：missing 134、classified 58、
classified-isolated-contract 38、rejected 38、
incomplete-denominator 30、consumed 9。
shape verdict：undecided 271、rejected 26、partial 10
（partial 10 = 冻结9 + REPORT03，live.ok 全 false，汇总按
`live-entry-not-ok` 降 undecided，shape 局部绿不掩盖正式
入口未通过）。

- consumed 9 号恰为冻结9（FD140/FD141/FD161/FD116/FD173/
  FD178/FD196/FD225/FD243），ok 全 false，与 accept2 同供
  双路径结论一致：adapter 行形状 consumed 不证后端选股/
  信号/条件语义真值，candidate-now=0，继续候选冻结，
  差后端真回包整行/成员资格核对（FD173 差 /api/v6/matches
  同日对账）。307 内无第 10 个 consumed，无新候选可送裁。
- 逐组（剩余/live.ok/counting 主要构成）：A18 18/0
  （rejected13+missing5）；B1 9/0（incomplete-denominator9）；
  B2 51/0（missing51）；B3 3/0（rejected2+missing1）；
  B4 38/0（missing29+consumed9，已销7）；B5 19/0
  （classified12+rejected7）；C1 16/0（missing16，已销 C31）；
  C2a 37/0（incomplete21+rejected8+missing8，已销 MD18）；
  C2b 0（backend10 全销）；C2c 16/0（isolated13+rejected3）；
  C2d 28/0（isolated25+missing3）；C3 7/0（missing7）；
  C4 7/0（missing7）；C5a 35/0（classified35）；
  C5b 15/0（classified11+rejected4）；C6 8/0
  （missing7+rejected1，含 UI05 rejected）。
- 结论：同供全量汇总下 307 无一 live.ok、无新 consumed/
  partial 候选，批量验收销账 0 不是供数不对称所致；
  剩余缺口为后端/登录语义真值、治理定版、样本全集等
  既有解除条件，条件到账同链复跑逐号复裁，不重复开发。
- 明细 JSON：`fayo-accept307-same-supply-summary-20261220.json`
  （逐号 ok/counting/shape/route、逐组、冻结9、时点）。
- 未验：后端真回包、登录回包逐卡、自然盘中、真机、
  飞书实发、授权。

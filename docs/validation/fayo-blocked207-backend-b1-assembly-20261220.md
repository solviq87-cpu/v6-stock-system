# blocked207 下一批组装：kit-backend-sample-b1（20号）2026-12-20

剩余307 = ready100 + blocked207（8根15批）。选批理由：后端样本38
第1批20号本地规格全备齐（next11组11号 route/path 真源
`muse-backend-next11-sample-pack`；consumed组9号 route/field 真源
`muse-03-scan51-adjudication` + need键真源 `muse-q5-28-sample-pack`）；
研究样本36尚无逐号合法源清单，本地备齐度低于本批。

模块 `V6_BO/public/nova/muse-blocked207-backend-b1-assembly.mjs`：
逐号采集包（route/field/needKeys/样本形状/采集字段）+ 证据槽
（本地补 route/provider/kind/checks骨架，外部槽 null 不代填）+
解除条件7条。样本形状校验与 kit 证据校验双齐才
`candidate-for-central-ruling`；模拟/拒绝/串路由整包拒。
`countsAsReal=false、signoffDelta=0`，不自报销账。

| 编号 | 组 | 采集路由 | 字段 | need键 |
|---|---|---|---|---|
| FD006 | next11 | /api/diag | financial | financial |
| FD140 | consumed9 | /api/state | dashboard.rows[] | rows |
| FD141 | consumed9 | /api/state | opportunityRadar.items[] | rows |
| FD149 | next11 | /api/state | closeSession | closeSession |
| FD150 | next11 | /api/state | closeSession.cards | closeSession.cards |
| FD161 | consumed9 | /api/fast-stock-moves/watch | items[].condition | condition |
| FD116 | consumed9 | /api/shortline | candidates[] | candidates |
| FD173 | consumed9 | /api/v6/matches | items[] | items/totalSignals/tradeDate/denominator |
| FD178 | consumed9 | /api/quant-picks | items[] | items |
| FD196 | consumed9 | /api/auction-resonance | items[] | items |
| FD225 | consumed9 | /api/intraday-strong | items[] | items |
| FD243 | consumed9 | /api/wash-trend | items[] | items |
| FD092 | next11 | /api/research/evidence-workbench | result.templates[] | result.templates[] |
| FD096 | next11 | /api/research/deep/capital-policy | result | result |
| FD126 | next11 | /api/opportunity-radar/receiver | result.receiver.focus | result.receiver.focus |
| FD013 | next11 | /api/push-log | log[] | log[] |
| FD157 | next11 | /api/decision-center/pick-review | result.rows[].price | result.rows[].price |
| FD158 | next11 | /api/decision-center/pick-review | result.rows[].windows[] | result.rows[].windows[] |
| FD262 | next11 | /api/config | cfgSet | cfgSet |
| FD263 | next11 | /api/config | cfgRange | cfgRange |

## 状态（真值未到，不冒充）

- 真正完整：0；候选：0；20号全冻结，差最后一步统一为
  后端真回包样本（逐号 ask 见模块）+ 整行子键/语义/新鲜度
  三项核对 + payloadHash/archiveRef/counterExample 齐备后
  送中央逐号裁决。
- 外部限制：真回包须宿主/后端供数，本线无凭据不索取、
  不登录、不推送不合并未部署、零新增费用。
- 测试：`muse-blocked207-backend-b1-assembly.test.mjs` 5/5
  （选批规格20/20、空供数全冻结、样本齐证据缺冻结、
  双齐才候选、模拟/串路由/批外号拒）。
- 关联既有失败（非本批改动）：`muse-blocked208-collection-kit.test`
  3项因 kit 已改 remaining307 口径而测试仍断言 remaining308，
  待该线同步，本批未触碰防冲突。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。

# 11 闭环：consumed15 + FD173 逐号组装裁决（batch-d，2026-12-19）

> 绑定编号不换：FD138/140/141/160/161/116/178/182/196/200/
> 225/229/243/024/025 + FD173。本地源 #1149，未推送、未合并、
> 未部署、不签收，零新增费用。新建
> `V6_BO/public/nova/muse-real-batch-d.mjs` +
> `V6_BO/test/muse-real-batch-d.test.mjs`，不改他人文件。

## FD173 科创/北交分母补齐（真实实扫）

- 新浪 `hs_a` 全A名册逐页实扫（100/页、56 页、sort=symbol）：
  源 count **5582**，去重实扫 **5582/5582 对账完整**。
  分段：主板 3193 + 创业板 1412 + **科创板 617** +
  **北交所 360** = 5582。腾讯 aStock 4605 恰 = 主板+创业板，
  差额 977 = 科创 617 + 北交 360，逐项对账闭合（注：新浪
  kcb 节点 count 618 与名册科创段 617 差 1，如实登记，
  以 hs_a 名册行集为准）。
- 池行全在名册内且名称/价格全一致：涨停 50/50、炸板 17/17
  （含科创 688210，batch-c 时在扫描范围外）、跌停 12/12。
  焦点股 600000 名册价与新浪报价一致（不一致整批停供数硬门）。
- matches coverage 供为全市场分母：`totalScanned=5582 /
  totalStocks=5582 / completeForScope=true /
  liveCertified=false`，scope 明示「sina hs_a 全A名册报价
  扫描（含科创板/北交所）adapter-mapped，非后端信号扫描」；
  items 仍东财涨停+炸板池 adapter-mapped。名册不完整或池行
  在名册外时不供、保持 undetermined（纯函数门+回归锁定）。
- 结果：**FD173 undetermined → consumed**（正式入口
  `createLiveEntryMount→injectRealPayloads→dispatchLive`，
  fetchedAt 2026-12-19T15:03:32Z，交易日 2026-12-18 收盘）。

## 逐号证据包（16/16 ready-for-central-adjudication）

每号证据包由 `buildEvidencePackages` 组装：规格（route/path/
type/permission）+ 入口派发判定 + 真实来源时点 + 空供数
反例 + 边界标注（adapter-mapped 历史收盘、非后端回包、非
盘中实时、responseVerified=false、不签收）。

| 编号 | route / path | 入口判定 | 空供数反例 | 裁决状态 |
|---|---|---|---|---|
| FD138 | /api/state dashboard.indices[] | consumed | missing | ready |
| FD140 | /api/state dashboard.rows[] | consumed | missing | ready |
| FD141 | /api/state opportunityRadar.items[] | consumed | missing | ready |
| FD160 | /api/fast-stock-moves/watch items[].name | consumed | missing | ready |
| FD161 | /api/fast-stock-moves/watch items[].condition | consumed | missing | ready |
| FD116 | /api/shortline candidates[] | consumed | missing | ready |
| FD178 | /api/quant-picks items[] | consumed | missing | ready |
| FD182 | /api/quant-picks items[].currentCardObservation.quote | consumed | missing | ready |
| FD196 | /api/auction-resonance items[] | consumed | missing | ready |
| FD200 | /api/auction-resonance items[].currentCardObservation.quote | consumed | missing | ready |
| FD225 | /api/intraday-strong items[] | consumed | missing | ready |
| FD229 | /api/intraday-strong items[].currentCardObservation.quote | consumed | missing | ready |
| FD243 | /api/wash-trend items[] | consumed | missing | ready |
| FD024 | /api/kline rows[].volume | consumed | missing | ready |
| FD025 | /api/kline rows[].amount | consumed | missing | ready |
| FD173 | /api/v6/matches items[] | consumed（本批新转） | missing | ready |

16 号 `ok` 恒 false（签收封顶不变），issues 全空。

## 真正完整 / 差最后一步 / 326 剩余（如实）

- **真正完整（已计转完整）：0**。本批不自报转完整——按五
  条件⑤，转完整须中央/主工程裁决登记后才计 326 减少。
- **差最后一步：16 号**（上表全列），具体只差**中央裁决
  登记**一步；开发/供数/接线/实际执行/证据验证/反例已
  逐号闭环。中央登记后 326 应 326→310（本组贡献 −16），
  登记前如实报剩余 **326**，不提前扣减。
- 外部条件单独记录（不阻塞本组裁决、另计验收）：登录真实
  后端回包逐卡 responseVerified、自然盘中新鲜度/池一致性、
  真机双端、飞书实发、正式签收 453/1229 新增 0。
  FD173 coverage 语义（adapter 名册扫描 scope）请中央裁决
  时一并确认；若中央不认 adapter scope，FD173 退回
  undetermined、其余 15 号不受影响。

## 实测

- 离线回归 batch-d 4/4 + batch-c 4/4 合跑 8/8（名册解析/
  分段对账/coverage 门/证据包口径，合成夹具不冒充真实）。
- 真实 batch-d 全链实跑 exit 0：名册 5582/5582、池交叉
  79/79、16 号 consumed、空供数 16 号全 missing 无假
  consumed。未跑全量（中央攒批门禁），未推送。

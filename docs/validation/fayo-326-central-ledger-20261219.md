# 326 中央台账：逐编号当前接线层级（2026-12-19，中央集成路8）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，快照截至
> batch87 收口凭据（远端 head `ed3412f`，本地源无 .git，未独立核远端）。
> 本文件只做台账：**未改代码、未推送、未合并、未部署、不签收、
> 不申请交付，零新增费用，API 消耗 0。**
> 编号真源：`fayo-wave20-16-ledger.md` 的 A/B/C 分组清单
> （源自 `fayo-369-reclassify-20261219.md`）；接线真源：当前代码
> `muse-dispatch-truth.mjs` / `muse-integration-hub.mjs` 注册表。

## 结论先行（不虚报转完整）

- **326 = 原已接可达组 145 + 原内部可自解组 181**，真正外部 **43**
  另计（145 + 181 + 43 = 369）。机器对账：326 唯一、145∩181=0、
  326∩43=0、43 唯一（见 §1）。
- 按**当前**代码逐编号重分接线层级（口径见 §1）：
  **已接可达 150 + 隔离层 176 + 未接 0 = 326**。
  其中原 145 组内：已接可达 126、隔离层 19、未接 0
  （B5 P3-A19 本就是隔离写链，今如实标隔离层，不再借「145 已接」
  组名冒充入口已接）；原 181 组内：已接可达 24、隔离层 157、
  未接 0（181 多数已建成隔离契约/样本层，但**隔离层 ≠
  转完整**）。
- **本台账转完整 0，326 还剩 326**；可自主转完整仍 **0/326**
  （A18 只是提请中央复核候选）。正式签收 **453/1229，新增 0**；
  1229 分布不变（453 已签 + 383 代码完整等集成 + 369 还需开发
  + 24 外部阻断）。接线层级变化不等于分布变化。
- 「已接可达」只到候选页层：`muse-candidate.html` →
  `createLiveEntryMount/dispatchLive`（live-entry）→
  `dispatchByTruth`（dispatch-truth）。正式入口 `muse-live.html`
  本地源**不存在**、未挂载；登录真实回包逐卡、真机双端、自然
  盘中、飞书实发、真实写闭环、全量回归与 CI 终态均未验。

## 1. 机器对账与分层口径（可复跑）

方法（脚本解析 + 实跑，非手抄）：①从 wave20-16 台账按分组标题
解析编号清单并校验每组条数；②逐编号调用
`dispatchTruthFor(id)` 取 owner/route，再以空载荷 `{}` 调用
`dispatchByTruth(id,{},{})` 记录 state/wired/proof/countsAsReal
（空载荷只证可达与 fail-closed，不证业务正确、不证真实回包；
326 条空载荷 `ok:true` 为 0 条）；③查 hub 隔离注册表
`p3a58For/p3bc15For/p1b82For/producerFor` 与
`P1B_BACKEND10_IDS`。dispatch-truth 并集 731 条，
owner 分布 integrated 682 /
batch72 49 /
dispatch423 0（423 为基础语义层，
primary=0 非可删除）。

| 层级 | 机器判据（按序，先命中先定） | 不等于 |
|---|---|---|
| 隔离层 | route 为 `p3a-write-isolated`/`p1b82-isolation`，或结果 `proof:'isolated'`/`countsAsReal:false`，或登记于 p3a58/p3bc15/p1b82 隔离注册表、backend10 隔离模块、producer `isolated-contract` | 不等于未开发；也不等于可转完整——隔离执行/契约贴标不计真实 |
| 已接可达 | 有 dispatch-truth owner（integrated/batch72）且无上述隔离标记，候选页经 live-entry 单链可达判定层 | 不等于正式入口已接、真实回包已验或标题语义完整 |
| 未接 | 无 owner 且无任何隔离注册表登记 | — |

注：batch72 结果无 `wired` 字段，按 owner 适配层已返回判定
（missing/rejected 等）计可达/隔离，不因字段缺失误判未接；
C2b backend10 十条无派发 owner、hub/候选页零引用（仅自身模块
与测试引用），入口确未接，但隔离后台模块已建成，故按上表归
隔离层——这也是「未接 0」的来源，不是把未接藏进已接：326 条
每条至少有隔离契约/模块登记，无一条是纯空白。影子成员
（shadowed）与 dualRun 建议只标注、不重复计数。

## 2. 分组汇总（145 + 181）

| 组 | 条数 | 已接可达 | 隔离层 | 未接 | 主要 route |
|---|---:|---:|---:|---:|---|
| A18-P3BC A档 P3-BC 提请复核候选 | 18 | 18 | 0 | 0 | integrated/p3bc-overlay49 |
| B1-P1B9 B1 P1-B 对账/策略健康 | 9 | 9 | 0 | 0 | integrated/p1b-recon-health-readback |
| B2-P2B51 B2 P2-B 权限契约 | 51 | 51 | 0 | 0 | integrated/p2b |
| B3-P3BC3 B3 P3-BC 权威输入余3 | 3 | 3 | 0 | 0 | integrated/p3bc-overlay49 |
| B4-P2A45 B4 P2-A 字段深消费 | 45 | 45 | 0 | 0 | integrated/p2a-fdget158 |
| B5-P3A19 B5 P3-A 写链隔离闭环 | 19 | 0 | 19 | 0 | integrated/p3a-write-isolated |
| C1-P1A17 C1 P1-A 账本/算法/写链契约 | 17 | 17 | 0 | 0 | integrated/p1a-dispatch |
| C2a-research38 C2a P1-B 研究复算38 | 38 | 0 | 38 | 0 | integrated/p1b-recon-health-readback、batch72/wire05、batch72/wire02、integrated/batch82-market、batch72/wire03、integrated/p1b82-isolation |
| C2b-backend10 C2b P1-B 后台集成/入口10 | 10 | 0 | 10 | 0 | 无owner |
| C2c-researchHandler16 C2c P1-B research handler16 | 16 | 0 | 16 | 0 | integrated/p1b82-isolation、batch72/wire02、batch72/wire01 |
| C2d-ledgerRoute28 C2d P1-B 账本写链+路由28 | 28 | 0 | 28 | 0 | integrated/p1b82-isolation、batch72/wire03 |
| C3-P2A7 C3 P2-A 内键契约7 | 7 | 0 | 7 | 0 | integrated/p2a-fdget158 |
| C4-P2B7 C4 P2-B 预认证7 | 7 | 7 | 0 | 0 | integrated/p2b |
| C5a-pool35 C5a P3-A 四池POST35 | 35 | 0 | 35 | 0 | integrated/p3a-write-isolated |
| C5b-sensitive15 C5b P3-A sensitive15 | 15 | 0 | 15 | 0 | integrated/p3a-write-isolated |
| C6-P3BC8 C6 P3-BC STATE7+UI05 | 8 | 0 | 8 | 0 | integrated/p3bc-overlay49 |
| **合计** | **326** | **150** | **176** | **0** | 原145组 126/19/0；原181组 24/157/0 |

分组要点（如实，不扩大）：A18+B3 的 p3bc-overlay 是证据
overlay 判定可达，REPORT04/11 权威分母、SITE05 隔离入口引用
仍缺，A18 未经中央裁决不得转完整；B1/C2a 共用 recon-health
回读判定，真实全集行/分母指纹/阈值正式值仍缺；B2/C4 同为
p2b 权限契约判定可达，C4 的 server 预认证承接面
（`server/muse-server-preauth.mjs`）仅测试引用、未接 server
入口，真实验证码通道另计外部验收；B4/C3 同为 fdget158 字段
消费，C3 producer 为 isolated-contract 故标隔离层，内键真值
与生产后端冲突时整组移 E3 重算；C1 p1a 提取判定可达且
producer 为 derived，账本供数仍待 stillNeeds 所列输入，提取
可达不等于账本已供数；C2a/C2c/C2d 全部登记 p1b82 隔离契约
（研究样本 ingest / 后台契约贴标，同步派发不执行写），即使
个别编号 owner 在 recon-health/batch72 也不升已接；C5/C6
隔离描述符（p3a58/p3bc15）随 owner 结果贴标，pool35 与生产
四池语义冲突、STATE 要求生产注入时移外部重算。

## 3. 逐编号台账（326）

空载荷 state 为 `dispatchByTruth(id,{},{})` 实跑结果
（missing/rejected/classified 等均非通过）；「隔离/备注」为
注册表标记。原组别保留 wave20-16 的 A/B/C 划分，与当前层级
分开看。

### A18-P3BC A档 P3-BC 提请复核候选（18：已接 18 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| ACT01 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT02 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT03 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT06 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT07 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT08 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT09 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT10 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT12 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| ACT13 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| UI07 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| REPORT01 | 已接可达 | integrated/p3bc-overlay49 | missing | — |
| REPORT02 | 已接可达 | integrated/p3bc-overlay49 | missing | — |
| REPORT03 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| REPORT07 | 已接可达 | integrated/p3bc-overlay49 | missing | — |
| REPORT12 | 已接可达 | integrated/p3bc-overlay49 | missing | — |
| 80.i | 已接可达 | integrated/p3bc-overlay49 | missing | — |
| OUT01 | 已接可达 | integrated/p3bc-overlay49 | missing | — |

### B1-P1B9 B1 P1-B 对账/策略健康（9：已接 9 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| 11.a | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| 11.b | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| 13.a | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| 30.d | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| 30.f | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| 30.g | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| 40.a | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| STR04 | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |
| STR09 | 已接可达 | integrated/p1b-recon-health-readback | incomplete-denominator | — |

### B2-P2B51 B2 P2-B 权限契约（51：已接 51 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| RT073 | 已接可达 | integrated/p2b | missing | — |
| RT016 | 已接可达 | integrated/p2b | missing | — |
| RT003 | 已接可达 | integrated/p2b | missing | — |
| RT019 | 已接可达 | integrated/p2b | missing | — |
| RT049 | 已接可达 | integrated/p2b | missing | — |
| RT105 | 已接可达 | integrated/p2b | missing | — |
| RT088 | 已接可达 | integrated/p2b | missing | — |
| RT072 | 已接可达 | integrated/p2b | missing | — |
| RT081 | 已接可达 | integrated/p2b | missing | — |
| RT082 | 已接可达 | integrated/p2b | missing | — |
| RT017 | 已接可达 | integrated/p2b | missing | — |
| RT018 | 已接可达 | integrated/p2b | missing | — |
| RT078 | 已接可达 | integrated/p2b | missing | — |
| RT079 | 已接可达 | integrated/p2b | missing | — |
| RT091 | 已接可达 | integrated/p2b | missing | — |
| RT092 | 已接可达 | integrated/p2b | missing | — |
| RT005 | 已接可达 | integrated/p2b | missing | — |
| RT009 | 已接可达 | integrated/p2b | missing | — |
| RT029 | 已接可达 | integrated/p2b | missing | — |
| RT032 | 已接可达 | integrated/p2b | missing | — |
| RT033 | 已接可达 | integrated/p2b | missing | — |
| RT035 | 已接可达 | integrated/p2b | missing | — |
| RT053 | 已接可达 | integrated/p2b | missing | — |
| RT054 | 已接可达 | integrated/p2b | missing | — |
| RT055 | 已接可达 | integrated/p2b | missing | — |
| RT056 | 已接可达 | integrated/p2b | missing | — |
| RT097 | 已接可达 | integrated/p2b | missing | — |
| RT098 | 已接可达 | integrated/p2b | missing | — |
| RT102 | 已接可达 | integrated/p2b | missing | — |
| RT077 | 已接可达 | integrated/p2b | rejected | — |
| RT103 | 已接可达 | integrated/p2b | rejected | — |
| FN051 | 已接可达 | integrated/p2b | rejected | — |
| FN052 | 已接可达 | integrated/p2b | rejected | — |
| FN054 | 已接可达 | integrated/p2b | rejected | — |
| FN056 | 已接可达 | integrated/p2b | rejected | — |
| FN057 | 已接可达 | integrated/p2b | rejected | — |
| FN058 | 已接可达 | integrated/p2b | rejected | — |
| FN059 | 已接可达 | integrated/p2b | rejected | — |
| FN060 | 已接可达 | integrated/p2b | rejected | — |
| FN061 | 已接可达 | integrated/p2b | rejected | — |
| FN062 | 已接可达 | integrated/p2b | rejected | — |
| FN064 | 已接可达 | integrated/p2b | rejected | — |
| C14 | 已接可达 | integrated/p2b | rejected | — |
| C34 | 已接可达 | integrated/p2b | rejected | — |
| C35 | 已接可达 | integrated/p2b | rejected | — |
| SYS11 | 已接可达 | integrated/p2b | missing | — |
| SYS25 | 已接可达 | integrated/p2b | missing | — |
| SYS26 | 已接可达 | integrated/p2b | missing | — |
| SYS27 | 已接可达 | integrated/p2b | missing | — |
| REPORT09 | 已接可达 | integrated/p2b | missing | — |
| STATE07 | 已接可达 | integrated/p2b | missing | — |

### B3-P3BC3 B3 P3-BC 权威输入余3（3：已接 3 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| REPORT04 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| REPORT11 | 已接可达 | integrated/p3bc-overlay49 | missing | dualRun建议 |
| SITE05 | 已接可达 | integrated/p3bc-overlay49 | missing | — |

### B4-P2A45 B4 P2-A 字段深消费（45：已接 45 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FD006 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD138 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD140 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD141 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD149 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD150 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD160 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD161 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD116 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD173 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD178 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD182 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD196 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD200 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD225 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD229 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD243 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD024 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD025 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD092 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD096 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD126 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD101 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD105 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD013 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD157 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD158 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD048 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD049 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD050 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD051 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD052 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD053 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD077 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD078 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD079 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD080 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD081 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD082 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD083 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD084 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD259 | 已接可达 | integrated/p2a-fdget158 | missing | producer:safe-projection |
| FD260 | 已接可达 | integrated/p2a-fdget158 | missing | producer:derived |
| FD262 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |
| FD263 | 已接可达 | integrated/p2a-fdget158 | missing | producer:shape-normalizer |

### B5-P3A19 B5 P3-A 写链隔离闭环（19：已接 0 / 隔离 19 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FD064 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD065 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD085 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD086 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN055 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD059 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD060 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD061 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD062 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD063 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN086 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN087 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD093 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD094 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FD095 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN093 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN108 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN101 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |
| FN105 | 隔离层 | integrated/p3a-write-isolated | classified | proof:isolated |

### C1-P1A17 C1 P1-A 账本/算法/写链契约（17：已接 17 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| C03 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| EV09 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| EV10 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| C04 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| R14 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| R15 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| R18 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| C22 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| C31 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| C37 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| C39 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| REVIEW09 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| REVIEW11 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| REVIEW13 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| R20 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| REVIEW12 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |
| C26 | 已接可达 | integrated/p1a-dispatch | missing | producer:derived；dualRun建议 |

### C2a-research38 C2a P1-B 研究复算38（38：已接 0 / 隔离 38 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| 09.a | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 09.o | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 09.p | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 09.r | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 41.c | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 41.d | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 42.b | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 44.a | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 45.a | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 45.b | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 48.c | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 48.e | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 49.b | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 49.e | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 49.g | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 51.a | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 51.b | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 51.c | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 51.d | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 53.e | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| 16.a | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 16.b | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 20.a | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 21.a | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 21.b | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 22.b | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 25.a | 隔离层 | batch72/wire05 | rejected | p1b82:research38/isolated |
| 17.a | 隔离层 | batch72/wire02 | missing | p1b82:research38/isolated |
| 27.a | 隔离层 | batch72/wire02 | missing | p1b82:research38/isolated |
| 28.a | 隔离层 | batch72/wire02 | missing | p1b82:research38/isolated |
| 31.a | 隔离层 | batch72/wire02 | missing | p1b82:research38/isolated |
| 31.b | 隔离层 | batch72/wire02 | missing | p1b82:research38/isolated |
| 32.j | 隔离层 | batch72/wire02 | missing | p1b82:research38/isolated |
| STR05 | 隔离层 | integrated/p1b-recon-health-readback | incomplete-denominator | p1b82:research38/isolated |
| MD17 | 隔离层 | integrated/batch82-market | missing | p1b82:research38/isolated |
| MD18 | 隔离层 | integrated/batch82-market | missing | p1b82:research38/isolated |
| 14.b | 隔离层 | batch72/wire03 | missing | p1b82:research38/isolated |
| 12.a | 隔离层 | integrated/p1b82-isolation | rejected | p1b82:research38/isolated |

### C2b-backend10 C2b P1-B 后台集成/入口10（10：已接 0 / 隔离 10 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| R01 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R02 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R03 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R10 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R11 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R13 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R16 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R19 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| R23 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |
| SYS50 | 隔离层 | — | undecided | backend10隔离模块(无派发owner) |

### C2c-researchHandler16 C2c P1-B research handler16（16：已接 0 / 隔离 16 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FN095 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN096 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN099 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN103 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN104 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN106 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN109 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN111 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN113 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN116 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN117 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN090 | 隔离层 | batch72/wire02 | rejected | p1b82:research/isolated |
| FN115 | 隔离层 | batch72/wire02 | rejected | p1b82:research/isolated |
| FN110 | 隔离层 | batch72/wire01 | missing | p1b82:research/isolated |
| FN114 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |
| FN107 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:research/isolated；proof:isolated |

### C2d-ledgerRoute28 C2d P1-B 账本写链+路由28（28：已接 0 / 隔离 28 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FN022 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN023 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN024 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN025 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN026 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN027 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN028 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN029 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN030 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN031 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN032 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:holdings/isolated；proof:isolated |
| FN035 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:paper/isolated；proof:isolated |
| FN036 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:paper/isolated；proof:isolated |
| FN037 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:paper/isolated；proof:isolated |
| FN038 | 隔离层 | batch72/wire03 | missing | p1b82:paper/isolated |
| FN039 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:paper/isolated；proof:isolated |
| FN040 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:authority/isolated；proof:isolated |
| FN042 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:authority/isolated；proof:isolated |
| FN043 | 隔离层 | batch72/wire03 | missing | p1b82:authority/isolated |
| FN044 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:authority/isolated；proof:isolated |
| FN045 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:authority/isolated；proof:isolated |
| FN046 | 隔离层 | batch72/wire03 | missing | p1b82:authority/isolated |
| FN097 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:authority/isolated；proof:isolated |
| RT041 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:route/isolated；proof:isolated |
| RT042 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:route/isolated；proof:isolated |
| RT011 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:route/isolated；proof:isolated |
| RT065 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:route/isolated；proof:isolated |
| RT071 | 隔离层 | integrated/p1b82-isolation | classified-isolated-contract | p1b82:route/isolated；proof:isolated |

### C3-P2A7 C3 P2-A 内键契约7（7：已接 0 / 隔离 7 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FD005 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |
| FD118 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |
| FD119 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |
| FD091 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |
| FD261 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |
| FD017 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |
| FD004 | 隔离层 | integrated/p2a-fdget158 | missing | producer:isolated-contract |

### C4-P2B7 C4 P2-B 预认证7（7：已接 7 / 隔离 0 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FN068 | 已接可达 | integrated/p2b | rejected | — |
| FN069 | 已接可达 | integrated/p2b | rejected | — |
| FN070 | 已接可达 | integrated/p2b | rejected | — |
| FN071 | 已接可达 | integrated/p2b | rejected | — |
| FN073 | 已接可达 | integrated/p2b | rejected | — |
| FN074 | 已接可达 | integrated/p2b | rejected | — |
| FN075 | 已接可达 | integrated/p2b | rejected | — |

### C5a-pool35 C5a P3-A 四池POST35（35：已接 0 / 隔离 35 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FD187 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD188 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD189 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD190 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD191 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD192 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD193 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD194 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD195 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD205 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD206 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD207 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD208 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD209 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD210 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD211 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD212 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD213 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD234 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD235 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD236 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD237 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD238 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD239 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD240 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD241 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD242 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD251 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD252 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD253 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD254 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD255 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD256 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD257 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |
| FD258 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:pool35/isolated；proof:isolated |

### C5b-sensitive15 C5b P3-A sensitive15（15：已接 0 / 隔离 15 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| FN078 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FN082 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FN083 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FN077 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD054 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD055 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD056 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD058 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD088 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD089 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD264 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD265 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD266 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD267 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |
| FD268 | 隔离层 | integrated/p3a-write-isolated | classified | p3a58:sensitive15/isolated；proof:isolated |

### C6-P3BC8 C6 P3-BC STATE7+UI05（8：已接 0 / 隔离 8 / 未接 0）

| 编号 | 当前层级 | owner/route | 空载荷 state | 隔离/备注 |
|---|---|---|---|---|
| STATE01 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| STATE02 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| STATE03 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| STATE04 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| STATE05 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| STATE06 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| STATE08 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:state7/isolated |
| UI05 | 隔离层 | integrated/p3bc-overlay49 | missing | p3bc15:ui05/isolated；dualRun建议 |

## 4. 真正外部 43（不在 326 内，只发需求/等条件）

外部 ≠ 未接：下表 36 条已有派发 owner 做判定贴标/
fail-closed，7 条无 owner；贴标可达不解除外部阻断，
不得移入 326 凑进度。E1 10 + E2 11 + E3 14 + E4 8 = 43，
与 326 交集 0。

| 类 | 编号 | owner/route | 空载荷 state | 主阻断 |
|---|---|---|---|---|
| E1 | R22 | integrated/p1a-dispatch | missing | 真机/自然时间 |
| E1 | 15.b | — | undecided | 真机/自然时间 |
| E1 | SYS31 | — | undecided | 真机/自然时间 |
| E1 | ACT14 | — | undecided | 真机/自然时间 |
| E1 | ACT15 | — | undecided | 真机/自然时间 |
| E1 | ACT11 | integrated/p3bc-overlay49 | missing | 真机/自然时间 |
| E1 | ACT17 | integrated/p3bc-overlay49 | missing | 真机/自然时间 |
| E1 | REPORT08 | integrated/p3bc-overlay49 | missing | 真机/自然时间 |
| E1 | REPORT06 | integrated/p3bc-overlay49 | missing | 真机/自然时间 |
| E1 | REPORT10 | integrated/p3bc-overlay49 | missing | 真机/自然时间 |
| E2 | R21 | — | undecided | 真实通道/身份 |
| E2 | C15 | — | undecided | 真实通道/身份 |
| E2 | UI06 | — | undecided | 真实通道/身份 |
| E2 | FD074 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD075 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD076 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD067 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD068 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD069 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD070 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E2 | FD073 | integrated/p3a-write-isolated | classified | 真实通道/身份 |
| E3 | R17 | integrated/p1a-dispatch | missing | 治理裁决 |
| E3 | RT094 | integrated/p2b | missing | 治理裁决 |
| E3 | RT027 | integrated/p2b | missing | 治理裁决 |
| E3 | RT028 | integrated/p2b | missing | 治理裁决 |
| E3 | RT095 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT030 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT031 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT034 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT036 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT037 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT038 | integrated/p2b | rejected | 治理裁决 |
| E3 | RT039 | integrated/p2b | rejected | 治理裁决 |
| E3 | 80.p | integrated/p3bc-overlay49 | missing | 治理裁决 |
| E3 | OUT06 | integrated/p3bc-overlay49 | missing | 治理裁决 |
| E4 | EV12 | integrated/p1a-dispatch | missing | 外部数据不可自产 |
| E4 | C18 | integrated/p1a-dispatch | missing | 外部数据不可自产 |
| E4 | C19 | integrated/p1a-dispatch | missing | 外部数据不可自产 |
| E4 | 04.a | batch72/wire01 | missing | 外部数据不可自产 |
| E4 | 04.b | batch72/wire01 | missing | 外部数据不可自产 |
| E4 | SYS04 | batch72/wire01 | missing | 外部数据不可自产 |
| E4 | 23.a | batch72/wire05 | rejected | 外部数据不可自产 |
| E4 | 49.d | integrated/p1b-recon-health-readback | incomplete-denominator | 外部数据不可自产 |

## 5. 还差什么（326 一条不转完整的理由）

通用五条件逐编号缺一不转（390 台账）：标题语义逐项实现/接线
可达（编号映射/注册表/通用判定不算）、缺失/拒绝/冲突如实
呈现、原反例复跑留永久回归、证据边界标注、中央/主工程裁决
登记。另计不解除：正式入口 muse-live 挂载、三派发唯一真源
收口（shadowed/dualRun 仍在，见逐表备注）、登录真实回包逐卡
（responseVerified 0/40）、真机双端、自然盘中、飞书实发、
真实写授权后实调、全量回归 + CI 终态、正式签收。敏感降档
规则不变：C3 内键冲突、C5 pool 语义冲突、C2 研究合法样本源
核实失败、C6 要求生产注入、C4 要求真实通道才算开发完成——
证实即整条/整组移外部并重算 326。

## 6. 三计数（分开，不混）

- 接线层（本文件）：已接可达 150 + 隔离层 176 + 未接 0
  = 326；原责任划分 145 + 181 不变，外部 43 另计。
- 1229 分布：453 + 383 + 369（=326+43）+ 24 = 1229，
  本文件不转分布、不转完整（新增转完整 0）。
- 正式签收：**453/1229，新增 0**。未合并、未部署、
  不申请交付；本文件未推送，待中央攒批。

## 7. 中央裁决登记（2026-12-19 独立终裁修正，取代23:06登记）

consumed16两份中央裁决冲突（销账16 vs 销账0+FD173驳回）经独立
终裁（`fayo-central-consumed16-final-ruling-20261219.md`，按五条件
+P2-A原始标准逐号裁决）：

- **正式销账6号**：FD138、FD160、FD182、FD200、FD229、FD024
  （字段语义为市场事实，免费源交叉核抽样复算一致，满足P2-A
  「可由免费源交叉核者须抽样实测复算一致」；登录回包逐卡/
  盘中/真机/签收另计不解除，签收453/1229新增0）。
- **不销账10号（候选冻结）**：FD140、FD141、FD161、FD116、
  FD178、FD196、FD225、FD243、FD173、FD025——后端选股/信号/
  条件/带额语义真值缺失，adapter行形状consumed不算语义实现，
  差后端真回包样本（FD173维持undetermined，分母成果保留）。

**326 剩余：326 − 6 = 320 项。**（原310登记作废。）

EV14/EV08不在326内，不得扣减326；空表假绿已修复，未销账。

## §8 MD18 复裁销账（2026-12-19）
backend10十号销账后剩余310（见 fayo-central-backend10-final-ruling-20261219.md）。
MD18：111只缺口1220日双源归因闭合（上市前890+停牌330，真实缺失0），
满足上次终裁解除条件，正式销账1号。**剩余：310 − 1 = 309 项。**
凭据 fayo-central-md18-re-ruling-20261219.md；授权/签收另计，新增0。

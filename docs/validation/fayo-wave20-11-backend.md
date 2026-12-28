# 20 路第 11 路：backend-producers / gaps / contract 接线只读核查（2026-12-19）

#1149 本地源 `~/workspace/fayo-frontend-wiring-src`（非 git 工作树）。
只读核查，只写本文件；未改共享、未推送、未合并、未部署、不签收。

对象：`V6_BO/public/nova/muse-backend-producers.mjs`（1276 行）、
`muse-backend-gaps.mjs`（102 行）、`muse-backend-contract.mjs`（244 行）
及三份同名 test（393/43/105 行）。

## 结论

三模块内部对账自洽、专项全绿；但运行时接线只有一条窄链进正式候选入口，
gaps/contract 本质是离线规格生成器、无运行时消费者——这是其自述定位，
不等于后端已接通。FN100 已知缺陷探针现已转绿，旧文档口径过期。

## 依赖与接线（实测 grep）

- 依赖方向无环：gaps → p1a-closeout / semantics-423 / p2a-fdget158 /
  wiring-state(isRejectedOk)；contract → gaps + semantics-423；
  producers → contract(backendContractList) + wiring-state(payloadRejection)。
- 运行时消费者仅 producers 的一部分：
  `muse-candidate.html` → `muse-integration-hub` →
  `muse-p2a52-card-candidate`(consumeComplex52) → `muse-p2a-complex52`
  → producers.`readP2aField`/`P2A7_IDS`。即只有 P2-A7 深消费双读进入口链。
- `p1aProducers/dedupCodes/ratePct/nextTradingDay` 仅被
  `muse-p1a-ledger7` 引用，而 ledger7 在 public/ 下无任何 import 者
  （仅 test）；`muse-64-adjudication` 同样无 import 者。
  故 P1-A 17 内部生产者、74 条 PRODUCER_REGISTRY、纯派生/归一/投影函数
  目前未接正式入口，只被 test 与离线模块消费。
- gaps（backendGapInventory/Summary、knownWiringDefects）与 contract
  （backendContractList/validateContractList/renderContractMarkdown/
  contractForId）在三模块之外无运行时消费者；contract 仅被 producers
  用于覆盖对账。属规格/清单生成定位，页面不展示、入口不调用。

## 机器复核结果（node 实跑）

- 专项：`node --test` 三份 test = 23/23 pass，fail 0、cancelled 0
  （未跑全量，中央攒批统一跑）。
- gaps：medium21Wired 21/21，空载荷 21 条全 `missing`（无一假 ready）；
  有路由 11 条、无路由 10 条（EV08/C02/C17/REVIEW06/REVIEW07/C24/C30/
  C32/EV06/REVIEW10）；p1aComplex 22、p2aComplex 52（52 条路由全非空）；
  p1aRemaining total 116 = codeComplete 94 + complex 22、extractionRemaining 0。
- contract：fieldContracts 20（52 条按路由归并）、missingRoute 22、
  gapIdsCovered 74 且 unique 74、sensitiveFields 19、awaitingEvidence 21
  （其中无路由 10）；`validateContractList` ok=true、problems=[]；
  `contractForId('FN100')` = awaiting-real-payload，未知 id 回 null；
  renderContractMarkdown 866 行可生成。
- producers：producerCoverage total/registered 74、unregistered/extra 均空，
  byAutonomy = derived 27 / shape-normalizer 22 / safe-projection 13 /
  isolated-contract 7 / external-guard 5；registry 74 id 与 contract
  缺口 74 id 双向差集均为空（不重不漏）。
- sampleContractCoverage：P1-A 22（内部 17 + 外部 5：EV12/C18/C19/R17/R22）
  + P2-A7 = 29，isolated=true、countsAsReal=false。
- 三处 formallyAcceptedNew 恒 0，acceptance 均 not-formally-accepted。

## 对抗样本（实跑）

- `lockStatus({password:'x'})` / `configProjection({token:'abc'})`：
  均 undetermined、value null、明文被拒（missing 标注禁止进入生产者）。
- `ratePct(5,0)` = null（分母为零不报 0%）；
  `holdingsMarket([{marketValue:10},{}])` = undetermined 不部分求和冒充总额。
- `readP2aField('FD004',{})` 与旧空对象形态均 state=missing、
  countsAsReal=false，不冒充已接通。

## 发现的问题（未修，归各文件所有线/中央）

1. **FN100 缺陷已修复但文档口径过期**：探针实测 currentState=conflict
   = expectedAfterFix、envelopeRejected=false、knownDefectsOpen=0；
   但 gaps 文件头注释与 `docs/validation/fayo-backend-gaps-20261219.md`
   仍写「被误杀为 error、未修」。knownWiringDefects 探针保留可作回归，
   注释/旧文档应由所有线更新，避免后续路误报缺陷仍开。
2. **gaps 桶数为硬编码晚间凭据**：bucketsBefore（P1-A43/P1-B113/P2-A52/
   P2-B69/P3-A77/P3-BC36=390）写死在 backendGapInventory，派生 369；
   后续波次若中央凭据已更新，此模块不会自动跟随，引用者须以中央台账为准，
   不得把 369 当正式分布（模块 note 已自述此点）。
3. **入口接线缺口**：除 P2-A7 双读外，producers 其余生产者与
   gaps/contract 清单均未进 hub/候选入口；「生产者就绪/契约已生成」
   不得计作业务接通。ledger7 无消费者，P1-A 账本 7 条链在入口侧断开。
4. **小瑕疵**：contract 与 producers 均在文件末尾 `import payloadRejection`
   并各导出一份 envelopeRejection（ESM 提升合法，但与文件头 import 风格
   不一致、判定真源有两份同名导出，架构门禁扫描需注意别漏一处）；
   contract 的 needsSubkeys/unitStatus 靠正则启发式推断类型字符串，
   后端样本到位后应以样本逐字段复核，不能以推断代替契约真值。

## 剩余（前端补不了）

- P1-A 复杂 22 路由未指派（contract 标 awaiting-assignment，未臆造）；
  P2-A 52 字段子键/单位/权限真值待后端脱敏真回包样本；
  P2-A7 内键契约若与生产真值冲突整组移 E3（producers 自述）。
- medium21 与全部 74 条：真实回包逐卡、正式入口挂载取数、盘中、
  真机双端、飞书实发、写闭环均未验。

## 三计数（分开）

- 专项：backend 三件套 23/23 通过（本路实跑）。
- 代码完整等集成 / 还需开发：本路只读核查，不调整中央分布；
  gaps 派生 369 仅供参考（见问题 2）。
- 正式签收：453/1229，本路新增 0。

# 第36批（拟）：原54.a/80.i有限登记，09.f降级不签（361→363）

登记基线为已合dev `145e1ff9157ae1a0f5f176d13cabba9828c9084c`（#1098合并后）叠加第35批登记（43/80、361/452，余91）。本批拟只登记原54.a「用成功/失败/漏选/正确拒绝形成假设」、80.i「形成四类样本研究」→43/80、363/452，余89；整54、整80均不闭合。原452字句与361个既验条件对象不改。

## 54.a 证据（合成fixture，只签形成草案）

- 实现（已在dev）：`V6_BO/src/core/review-case-contract.js` `classifyReviewCases`（阈值须调用方声明，缺失即unknown；`LEARNING_ELIGIBLE_TYPES=[success,failure,missed,correct-rejection]`）→`buildHypothesisDrafts`（逐草案复验分类、绑freezeHash/target/refutation/budget，恒`pending-owner-ruling`，`autoPromotion=false`，采纳须QS/C裁定）。
- 本地实跑（登记基线代码，合成确定性fixture）：四类各1案例（successPct=0/missedPct=5调用方声明）→四类各成1草案，状态全`pending-owner-ruling`；ordinary-non-hit/unknown负例2条全拒、0草案。`V6_BO/tests/review-case-contract.test.js`实跑18/18。
- 边界：与54.b已签合成证据同标准，只签「用四类（合成）案例形成假设草案」的方法/合同；不签真实四类成熟样本已形成假设、QS/C采纳、自动晋级、学习效果或整54。真实四类共同成熟样本仍0、分母unknown，明列不冒充。

## 80.i 证据（形成汇编，真实分母缺口明列）

- 汇编原消费者（已在dev，不新平行引擎）：`classifyReviewCases`→`V6_BO/src/core/evolution-research-statistics.js` `projectCaseFeatureEvidence`（逐案例复验、重复组排除、未核排除计数、reconciled对账）。
- 本地实跑：合成fixture供入6（四类各1+ordinary-non-hit1+unknown1）→已核5、未核排除1、reconciled=true，四类研究投影形成；空输入status=`unknown`。`V6_BO/tests/dtl-nextbatch3-consumers.test.js`实跑5/5。
- 真实分母缺口明列：合格四类共同成熟样本仍0（原54 dataStatus）；四原生体系各2500 unknown/0 closed（80.f已签报告）；冻结全分母未声明，完整性unknown。
- 边界：与80.a/f/g/h「形成」类同标准，只签形成四类样本研究汇编；不签四类真实样本已成立、统计优势、过滤价值因果或整80。

## 09.f 裁定：降级不签（保持未验收）

原09.f「核查涨跌停结构」。现有证据仅2026-12-01单日partial派生回执（`docs/evidence-acquisition/market-replay.json`：涨停64/跌停16/炸板率36.63%/扩散度57.81%，explicitMissing含adv/dec/amount等10项）。不签理由：

1. 原27596B包正文未定位（仅SHA-256 `f7d4a0e9…ac42c`），聚合值无法独立复算，涨跌停判定口径（ST/新股/板块涨幅）与供应商统计池分母均未定义，breakRate/diffusion口径未明。
2. 未取得再分发许可（acquisition.md明示），许可未认证；原消费者`projectRecentMarketCoverage`在无licenseScope声明时该日投影为`unknown`（reason=`source-licence-scope-or-known-at-invalid`），即便声明pending范围其`sourceLicenceCertified=false`且自带限制「验收待真实同窗原件与独立复核」——签认须绕过原门禁语义。
3. 与09.g不同：09.g签的是五股实际成交量值经analysis消费且有raw绑定可核；09.f是不可复算的供应商聚合派生值，单日partial不构成「涨跌停结构」核查，12-11盘中涨停池36条为盘中元数据、不可与收盘结构拼接。
4. 解除条件不变：DAT/C供同窗原件（逐股limitState/统计池分母/判定口径/许可范围/firstKnownAt）后沿原消费者核查再裁定。

零新增费用、OpenAI零运行依赖、不改正式策略/权重/阈值、生产归主Codex。

# 第35批：原44.d/44.e/44.f/44.g区分方法登记（44.a仍阻塞）

登记基线为已合dev `145e1ff9157ae1a0f5f176d13cabba9828c9084c`（#1098合并后），登记前43/80、357/452。本批只登记原44.d「区分异常漏扫」、44.e「区分信号滞后」、44.f「区分策略适用范围」、44.g「区分真实设计缺陷」四个原条件→43/80、361/452，余91；整44不闭合（44.a「分析明显上涨股票未选原因」仍未验收）。原452字句与357个既验条件对象不改。

## 证据

- 实现：`V6_BO/src/core/review-case-contract.js`（已在dev）。`MISSED_REASONS`含`missed-scan/late-signal/out-of-scope/design-defect`四类（及normal-exclusion/missing-data/unknown）；`missedReason(row)`按行上已有证据字段区分：`scanStatus!=finished`→missed-scan；`lateSignal`或`signalLagMs>lateSignalThresholdMs`→late-signal；`outOfScope/applicability=out-of-scope`→out-of-scope；`designDefect`须附`designDefectEvidence`才标design-defect，无证据自报不标（防反推）；无证据一律unknown。
- 测试：`V6_BO/tests/review-case-contract.test.js`在登记基线实跑18/18通过，含四类missedReason正例断言与design-defect无证据负例；与44.b/44.c已签同类合成fixture区分方法同标准。
- 边界（proofLimit）：合成确定性fixture区分方法，只签四类原因的区分能力；不认证真实明显上涨未选股的归因、真实漏选样本全链、收益或整44。44.a仍阻塞：缺C原扫描/归档的真实明显上涨未选股同期全链{scanReceipt,decisionId,freezeHash,role,exclusionKind,scanStatus,signalAt}+成熟标签与QS判因口径。

## 同批裁定（不登记）

09.f/32.h/54.a/80.d/80.e/80.i/80.j逐条按原条件裁定本批均不可签，缺失输入与责任方见Issue #168本批评论；不预签、不降标准。零新增费用、OpenAI零运行依赖、不改正式策略/权重/阈值、生产归主Codex。

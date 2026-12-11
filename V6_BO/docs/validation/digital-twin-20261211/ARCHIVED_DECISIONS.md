# 原封存决策解释投影（原80条29/31/41/52）

这是2026-11-30同一档案当次判断的中文解释复用，不是新的历史市场实验。未调用策略回放、workspaceView或重算市场。

| 原条件分组 | 行数 | pass | fail | unknown | coverageOnly行 |
|---|---:|---:|---:|---:|---:|
| fourteen | 14 | 1 | 4 | 9 | 0 |
| bazi | 4 | 3 | 0 | 1 | 4 |
| gpt | 15 | 0 | 0 | 15 | 0 |
| python | 1 | 0 | 0 | 1 | 0 |
| research36 | 100 | 13 | 24 | 63 | 0 |

合计134行：17 pass、28 fail、89 unknown。这是相关、嵌套条件的原状态，不能当134独立样本或共振票数；17 pass不是选股成功，28 fail不是信号失败。research36是100个子条件，不是100个独立策略。

四正式family verdict均为unknown。八字原nativeVerdict为“回避”，但4行均coverageOnly，不能据此升级正式判定。原decisionAssessment为insufficient-evidence/defer，原blockers仍原文保存在JSON；本次不把unknown认证为合法零入选、漏扫或正确拒绝。

| 原条件例子 | 原状态 | reason原文 |
|---|---|---|
| fourteen:1 | unknown | 缺有效流通市值数据 |
| fourteen:2 | pass | 现价 10.23元 |
| fourteen:3 | fail | 三者都不满足 |
| bazi:trend | unknown | 均线交织，方向未明；20日线走平或向上（稳步抬升）；站上60日线；近10日曾下探20日线附近 |
| gpt:market-context | unknown | 缺少同一时点六项市场评分，不采用默认中性值 |
| ma_trend:ma5Over10 | fail | null（原档无reason，不推断原因） |

所有reason按原文、system/status/coverageOnly分组保存在JSON的exactReasonGroups，null不补写；originalConditionRows保留134行。上表只解释原档写了什么，不推断缺数根因，也不对当前系统作结论。

四类样本（选中后好/差、漏选后突出、排除后差）均not-evaluable，sampleCount=null。缺历史完整候选/选择/排除分母，以及绑定原身份的独立成熟标签与基准；本投影可用独立成熟效果样本0，不是0失败或0正确拒绝。

老封存协议版本frozen-paper-evaluation-v1，期限[1,5,20,60]；原80第52要求[1,3,5,10,20]。仅期限数字交集为1/5/20，不能据此迁移样本或认定同口径；旧60保留，3/10不补造。后续沿原pick-producer-freeze的冻结/自然成熟、daily-pick-review.readPickReviewResearch返回producerStrategyEvaluation及pick-review-horizons五期限入口接续。参见[原永久接续说明](../../../../docs/validation/fayo-intelligence-quality-20261130/producer-evaluation-20261211/README.md)。本次未调用这些入口。

原runId `67bcb3e42d79e372e96e42b6cd6b143f9bc868e74d06de529baff2e65757a3ed`；原codeVersion.commit=null，fingerprint `8b362cd7a722cba10824d4101525cbf3e4d277237d82674924777c6caf0a899f`，不能冒称已知Git提交。原family版本逐项见JSON。原decision asOf=1796043950783、recordedAt=1796043950980；日线knownAt=1796043917596，其他来源receivedAt逐项原样保留。历史日期不能被回填为首次已知时间。

原压缩SHA `5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8`；解压SHA `2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67`。来源原标记observed-unverified；本地复用原公开研究档案，不认证全部供应商原文、全市覆盖或持续/商业许可。

复现：在仓库根运行 `python3 V6_BO/tests/helpers/deny-network-connect.py python3 V6_BO/docs/validation/digital-twin-20261211/archived-decisions.py`。仅Python标准库与既有kernel禁网包装，无随机种子适用、无新参数拟合、无新采集。实际退出、环境和脚本/源/产物SHA见archived-decisions-run-receipt.json；30字段数据合同随结果提供QS/D，正式API/UI仍归原责任线。

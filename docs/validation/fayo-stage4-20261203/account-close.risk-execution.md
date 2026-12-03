# G06/G07 原能力复用与接线续接

本批仍按第四阶段原120项分母。基线 `36a09edbf54b1dc9e2c930c8b0239caa05856c8c`；不是重建模拟器、账本、组合求解器或数据服务。

## G06：同口径原档案的风险估计质量

原保存 `research-covariance-shrinkage.js` 无非测试消费者。其 `m2/d2` 收缩强度与样本量无关，不能作为经过认证的Ledoit–Wolf最优强度；`choleskyPSD`实际检验正定性，不能用失败宣称合法奇异半正定矩阵无效。因此不把该弱helper强接生产，也不以新依赖替换原组合引擎。

成熟实际producer为 `deep-decision-research.derivePortfolioArchiveEvidence`：从原短线/研究档案、同交易日日历、当时可知的公司行为形成最多12证券、20–60个共同不重叠成熟窗口。原 `deep-research-workspace.runDeepResearch` 已将其 `archiveEvidence` 带入私有深度工作台，`deep-research-http` 在读前和慢任务返回后分别复核原编辑者身份；没有新增公共入口。

本批在该函数内复用原 `samples/symbols/horizonDays/knownAt/source` 调新 `portfolio-covariance-diagnostics.fromAlignedArchiveWindows`，仅在原结果追加 `covarianceDiagnostics`，保留原相关性、样本数、预期收益未知、组合权重及门禁。新增功能：

- 同一完整共同样本的稳定中心矩协方差；缺值、窗口乱序/缺口/重叠、尚未成熟、来源时间矛盾、复权口径不符及超预算一律未知，不从当前价格补历史。
- 零基准下行半协方差，注明分母及单位，不假装年化。
- 固定0/0.25/0.5/1向平均方差单位阵收缩并列比较，不估计或宣称最优LW强度，不选择最漂亮结果。
- 尺度归一的有界对称矩阵分解；PSD、正定、数值秩和条件数分开。零/完全共线矩阵可合法PSD，极小正尺度不因绝对阈值误判无效。

参考复核沿用仓库已固定PyPortfolioOpt `a6638d2e06dae6f444fd022cfd4b3c528902a85b`，`pypfopt/risk_models.py::CovarianceShrinkage.shrunk_covariance`，源文件SHA-256 `fba14f75f40023e3a7c4f8273073f3e6cc0c6c5c9fc3b7fc917c06c69e10544a`；MIT LICENSE SHA-256 `0e401d63a7b31bde363ca577a2537af1c345fccbf532edc55cb589f568b2a883`。只独立适配固定凸组合数学，未安装Python/NumPy/sklearn/PyPortfolioOpt，许可证保留于本域同前缀LICENSE文本。

独立算术样本以交替±1%/±2%收益计算精确方差 `.002/19`，校核交叉矩、固定0.5强度及零基准下行矩；加缺值/未来/缺口/超预算反例。原derivePortfolio实际档案测试确认新诊断与原correlation的来源、样本、已知时间、周期一致，原组合仍因缺预期收益不调整。原空转 `assert(...||true)` 改为真实“覆盖不足不得发布cov”断言，没有降低原门禁。

G06代码检查点 `a9ffb2e86d12a7c45f786773a6aead7e3268052f` 已推送并远端回读，原档案producer及私有deep HTTP相邻7文件79/79，0失败/取消/跳过/TODO，原始回执`account-close.g06-targeted.tap.gz`。当前仅对原数据做描述性诊断，不认证预测增益、风险最优权重或真实可成交性。最终组合SHA、私有页面展示和自然交易资料仍待总管统一验证。

成本小测（明确合成、仅helper资源预算）：12资产×60窗口，30次，当前Node22.16环境P50约2.19ms、P95约5.53ms，RSS从45,957,120到61,190,144字节，含V8预热/GC，不能据此推断长期泄漏或整机提速；前端新增字节/依赖均0。回退可去除新diagnostic字段及适配调用，不改变原相关性、组合、账户或历史数据。

## G07：原观察与执行链核查检查点

原 `research-observation-reconciliation.js` 仅测试调用，不能表达“未提交/未成交资料不足”，且没有原planId、回执/费用/净收益来源核验，不强制晋级该弱helper。成熟原链包括：

- `daily-pick-review.freezeBoard`保存首次冻结的真实价格/quoteAt/receivedAt、decisionId、freezeHash及目标；不是事后从成交价推发现价。
- `paper-execution-checklist`以planId和原订单账本eventId核对意图/已成交，缺真实申报回执保持未知。
- `manual-decision-loop`保留实际手工填单、入档时点、逐字段对账与费用更正；`pick-execution-evidence`仅按精确participation signalId/decisionId关联，已对账手工净收益与原模拟entry-only分栏。
- 原 `GET /api/decision-center/pick-review`在工作器前和返回后复核原编辑角色，并`private,no-store`；`account-summary`仅拿删去rows的摘要。没有把用户手工资金/持仓放到公共或viewer页的授权。

本批已于原`pick-execution-evidence.executionEvidence`追加`observationExecution`，纯适配位于`observation-execution-projection.js`，消费同一真实pick、唯一checklist/原eventId、精确signalId匹配的manual计划及原已核settledReturn，不增加文件读取或权限。通过原dailyReview私有归档及原HTTP读回，不是独立未消费helper。

- `discovery`只取原首次冻结价/quoteAt/receivedAt/观察时点与freezeHash，`researchTarget`单独引用原冻结计划范围。
- `intent`只取原待执行条件记录；没有交易所申报回执，`submission`始终null，HTTP200不算申报。
- `paperFill`需唯一原plan/event/报告hash和可用时点，原报告没有费用和报价时点字段就保留null；不借发现报价补成交报价，不把手工实际成交贴为模拟账本。
- `manualFills`保留原录入执行/入档时点、填单ID及明确费用，最多500条，缺源或超预算不拼凑部分记录。
- `manualSettlement`必须原当前精确对账、同plan/reconciliation/sourceFingerprint，且与原整数分buyCents/netPnlCents及费用和一致；费用更正使原对账失效后立即回null。`paperLedgerNetReturnPct`、次日涨幅和观察MFE没有对应来源时分别null，不用手工净收益补模拟收益。
- 查询clock仅验证可见性，不作为新事实写进持久投影，保留相同数据/不同查询时刻的回执幂等。首轮原dailyReview回归实际发现volatile查询时间破坏幂等，已在同批修复并保留专用不变量；未降低原断言。

真实HTTP夹具执行原manual冻结→买100股@10.22费用5→卖100股@11费用6→精确对账→freezeBoard/dailyReview→原受保护pick-review，读出原发现10.22、目标11、手工净盈亏67和费用11；申报、模拟填单及模拟账本净收益仍null。权限负例通过原观看密码、原待审批、编辑批准及轮询得到真实view token，确认`/api/state.sessionRole=view`且无新私密字段；该view与未登录均不能读取私密pick-review。HTTP研究读回前后原manual journal一致，未发送实际消息或交易。

G07六个实际文件定向51/51，0失败/取消/跳过/TODO：新纯投影/真实HTTP、原manual导入、daily-pick-review、manual HTTP与paper执行日报。原始回执`account-close.g07-targeted.tap.gz`。没有新增依赖或前端字节；最终组合SHA全量、私有页面展示、真实市场资料与设备仍由总管统一验收。回退仅移除新增typed投影，不删除原冻结名单、手工/模拟成交、对账、更正或历史回执。

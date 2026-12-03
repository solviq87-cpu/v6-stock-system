# 第四阶段制度影子与原消费者核查

工作线仍为第四阶段原120项，不另加任务分母。此批承接B01/B03/B04/B05/B06/B08，并登记B02/G05/G07原消费者；未核三所全部历史制度、真实证券状态或实际盘后渠道，不作正式准入认证。

基线`078015051c0105ad9c8c81b669d1b1c1c07a04b9`。源证据沿用冻结`rules-2026.json`的SSE2026规则DOCX、SSE暂缓附件DOCX和SZSE规则PDF：SHA-256分别`fc922c433438b2636cb631eab25cca405209712acbb6aaded768c45456ff8888`、`f4a0d0976a01e3e95f82460170900993824b70d91183e42d09e13ba10a9958c5`、`9b66f8b0db70f84a25ef1ccb4ee2351001724e408117552d75f6d8993483c586`。未复制第三方程序、未装依赖、无新增外部请求。

| ID | 实现及实际消费者 | 本批真实结论/证据 | 剩余边界 |
| --- | --- | --- | --- |
| B01 | 新`research-trading-rule-evidence.accountRuleExplanation`→原`paper-application-service.reconcile`→原POST`/api/research/order-account`，action=reconcile | 登记市场、条款、实施日、官方字节hash、首次观察和截至审阅日期。用原clock产生asOf/checkedAt；在首次观察之前只作后验参考，不充当当时已知。 | 仅指定沪深2026条款有原件；北交直接原件/后续通知、完整旧制度仍未认证。 |
| B03 | 原`research-price-cage.priceCage`；其算术仍是离线影子，原reconcile只列证据而不按股票计算 | 独立失败：STAR参考5分时原买上界5分，按SSE6.1/6.8及3.3.17应6分；主板卖参考5分原返回unknown，绝对下界应1分。现复用原整数分roundToTickCents最小位移/floor，旧正确主板max/min及STAR无10tick替代均保留。 | 原automatic quote没有经核实市场/盘口，不能按代码猜并接正式许可；盘口时间独立核验未完成。 |
| B04 | 原`research-order-session-rules.orderActionBoundary/sessionPhase`；原reconcile登记分市场官方条款 | 原09:25–09:30 submit:true混淆券商暂存与交易所接受，沪深3.3.1明确不接受；09:60原映射10:00。已保留失败反例并修。额外市场/日期/停牌参数存在时必须满足核验范围，未知/BSE/停牌特殊阶段保持unknown。 | 仅影子解释，未改变原application.submit/cancel行为、账户权限或真实回报确认。分钟窗口右端不含，不能当作交易所逐秒受理保证。 |
| B05 | 原session模块新增`afterHoursRule`离线研究；原reconcile暴露盘后规则来源说明 | 按沪3.7/深3.6分开申报窗口与15:05–15:30撮合；收盘仍停牌不能肯定可参与；缺通道/收盘状态为unknown。盘后价格为官方收盘价，盘后量必须独立，不得倒填普通收盘。沪暂缓附件仅列大宗3.6具体条款，不是普通盘后3.7全节暂缓。 | 没有逐证券实际收盘状态/合法渠道证据，未接实际成交或盘后采集；BSE3.7后续启用未完整认证，绝不改为正式允许。 |
| B06 | 复用原`listingStageStatus`，原完整交易日历/国庆缺页反例 | 核查已有IPO前五实际交易日、上市日/日历交易所/首次观察校验。保留缺可信输入unknown，不另造日历或上市日来源。 | 当前automatic quote未提供真实上市日期/重新上市/退市整理身份，无生产消费者；只列资料不足，不标实际股票已认证无涨跌幅限制。 |
| B08 | 新11条证据注册表→原reconcile→原权威工作台的只读回执；前端由产品工作线负责 | 每条分市场来源URL/原字节hash/条款/日期/范围/现有consumer。明确影子、历史知识未知、超审阅日期及实际通道未知；不从网页变化自动变更规则。真实HTTP验证asOf来自原clock，回执不写原文件，观看/未认证角色拒绝。 | 制度证据读回不等于策略/订单的审批或全市场制度覆盖；最终组合及双端继续由总管/产品线核验。 |
| B02（复用） | 原`advanced-account-risk.selectAdvancedRiskQuotes`→`a-share-price-limit.roundToTickCents`，原风险HTTP | 已有真实消费者，保留原限幅规则和derived-unverified语义；本批B03直接复用其整数分数学，不替换原limitFor或ST排除。 | 全制度认证仍与四连板、ST及15秒原门禁分开。 |
| G05（复用） | 原`corporate-settlements.applySettlement`→application.settle→原HTTP及账户权益导入；另有原研究回测消费者 | 上一账户批真实HTTP已按实际生效日扣配股款、增加原批次、同日可卖、版本/权益幂等及冲突拒绝。原离线`corporateActionRights`仅为三段时点说明，不强行再造一套结算。 | 无完整原公告/登记/派发历史时，不追认权益链完整，不把示例输入当官方事实。 |
| G07（复用/部分） | 原`paper-decision-plan.paperExecutionScore`→GET`/api/paper/execution-score`保留原planId、实际entry/sell事件、remaining及observedPath；原账本/ledger接口独立保留净现金和realizedPnl | 已有观察覆盖与实际成交记录分离；上一账户HTTP夹具精确核对每笔costBasis/realizedPnl，不用MFE/次日涨幅代账本收益。 | 原`buildObservationExecutionRecord`尚无真实消费者，不能因同类能力存在直接标此函数已接线；发现价/次日成熟结果完整身份统一仍需最终跨线验证，不宣称本条完整签收。 |

## 接口合同与证据状态

原reconcile只加`ruleExplanation`：`version:1,asOf,checkedAt,scope:'exchange-rule-shadow-reference',researchOnly:true,ruleApprovalGranted:false,canTrade:false,canNotify:false,originalExecutionGatesUnchanged:true,evidence,availability,note`。`evidence`每项含`ruleId/exchange/sourceUrl/sourceSha256/observedAt/clauses/scope/effectiveFrom/reviewedThrough/status/originalConsumers`。URL和hash对应原官方文件字节，不是源码SHA、当前快照或市场身份。状态含义：

- `bounded-official-text-inspected`：指定日期范围内已读冻结原件，不能扩大为逐证券可交易认证。
- `source-observed-after-asof`：本次clock早于首次观察，仅可后验说明，不能倒填当时已知。
- `outside-reviewed-date-range`：不在2026-07-06至2026-12-03的有界审阅范围，不猜未来/旧版适用性。
- `invalid-observation-clock`：clock/asOf不一致，不生成肯定的证据状态。

没有新增接口、后台、调度器、收费或私有配置。priceCage/listingStage/afterHours的availability当前保持原输入未认证，不制造精确盘口或上市状态。UI由产品唯一负责人接折叠制度说明，本分支不改主前端。

## 定向及回滚

新原边界反例修复前3/3失败；修复后8文件33/33，0失败/取消/跳过/TODO，含原B02/原风险HTTP、B03/B06、B04/G05、规则登记及真实账户HTTP。修复两个原错误测试期望有官方反证，未删除或降低断言。原始TAP见`account-close.rules-before.tap.gz`和`account-close.rules-after.tap.gz`。

本批算术与影子登记不改变原正式submit/fill/cancel、费用、15秒、四连板或权限门禁，无权威数据迁移。回退可移除新影子说明/盘后候选，保留其他有效智能体成果与原账户记录；不应重新启用已证伪的09:25交易所受理或非法时间解释。后续须准确组合SHA全量、双端折叠说明及真实交易日/设备条件独立登记。

# 数字孪生交给Muse：安全收口与永久接续

本文件属于原DTL80项/452条件的交接，不新增专项、不删除原条件。用户最新授权只允许Codex完成#1066必要门禁、安全收口和交接；此后本线程停止新增开发。Muse接续原专项；合并/正式接线/生产发布仍由C/主Codex按原权限处理，不因交接获得生产权限。

## 真实进度与最终身份

- 已合并基线：#1065，dev `c487348723f7cab9267e7cfbf6df0ca894ce48ea`，42/80（52.5%）、349/452（77.21%）。
- #1066候选：42/80、356/452（78.76%），整项余38、细项余96。本文件准备时尚未合并；合并后才能将356写作正式，最终head、完整门禁、实际merge及tree只认[#1066](https://github.com/solviq87-cpu/v6-stock-system/pull/1066)和[#168交接回执](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。
- 本PR仅新增原条件80.f、80.h、10.b、18.b、23.b、44.b、44.c的有限方法证据；不将它们升级为真实全市场优势。原全部452要求、已有条件对象、全部旧audit及失败保留。
- 剩余整项：04、09、10、11、12、13、14、15、16、17、18、19、20、21、22、23、25、26、27、28、30、31、32、36、40、41、42、44、45、47、48、49、50、51、53、54、62、80。
- [96原句及逐项owner/入口/解除条件](MUSE_REMAINING_96_20261213.md)；[机器可读版](MUSE_REMAINING_96_20261213.json)。原111历史价值审查按96求交A2/B61/C0/D11/E22，旧111及其D14原件不改；这不是96全属外部阻塞的结论。

## 已有成果直接继承，禁止重复计算

1. 原版本继承包括#1029/#1031、#1063/#1064/#1065和原全部有效研究。完整原编号状态见[主验收投影](ACCEPTANCE_80.md)、[按批证据](NUMBERED_ACCEPTANCE_20261212.md)、[长期运行与边界](VALUE_CLOSEOUT_20261212.md)。这些是各自已证范围，不因CI绿色泛认全部实战成熟。
2. [原32批生存能力报告及80.f/h证据](capability-acceptance-numbered-batch32-20261213/README.md)：14个来源、90个JSONPointer原值直接引用，无重算；没有统计优势赢家。四体系各2500unknown不当0收益，28.a仍未验。80.h人工风险暴露/失败索引不叫真实市场亏损。
3. [原33批五项方法继承](capability-acceptance-numbered-batch33-20261213/README.md)：10.b不是10.a全市场，18.b人工风险等级/独立组不是18.a真实极端反转，23.b记录能力不是23.a政策因果，44.b/c策略级条件失败/输入缺失不是44.a实际漏选赢家；同一fixture可被别的策略选中。
4. [四股真实日线研究原结果](value-resume-20261213/READOUT.md)、[新窗口水下/回升/前量观察](chronic-underwater-20261213/READOUT.md)、[完整机器结果](chronic-underwater-20261213/readout.json)：600050/600276/600519/601012各500根，共2000根，2024-11-21至2026-12-11。新研究只执行一次：2.261392319秒、37296比较0差异，9844旧标签复用、156超窗null、0新标签/HTTP。13组×H1/3/5/10/20及12月每股9根切片完整保留。H5水下回升且低前20均量，四股均值依次−0.1614195689%、−0.1358756168%、+0.2904691899%、−0.7773809361%；600519中位数−0.0115231218%、57涨57跌。不可只挑正均值。
5. 上述是收件后未复权报价观察：来源最终性、PIT、公司行为、用途许可、完整交易日历仍未知或pending。水下不是经济亏损，H不是认证交易日或可成交净收益；不是全市场慢跌/赚钱效应，也没有正式连续推荐身份，14.a/b保持未验。主结果原`independentVerified:false`是主阶段待独验状态，独验另件后来通过，禁止改写原件“修好”。
6. [实际消费者与原必要QA](chronic-underwater-20261213/consumer-qa-closeout.json)：原生合同4/4、UX10/10、390/1440明暗四view，16记录/480字段，唯一证券仍5。12张原生连续图已团队分段查看。单文件3161921B、148原source、原扫描/权限/worker/几何校验保留，16.3399秒通过。一次启动校验因自建缓存link被误认源码改动而拒绝，Node/build未启动；私有guard仅按精确link身份修正后通过，失败原件保留。不得重跑科学研究来补QA。

## 源码、消费者及实际复用方法

所有相对源码路径从仓库根开始；此处DTL是本文件所在目录，不是第二套研究系统。完整逐项方法与原函数名见96项JSON的`sourceReferences`和每行`existingConsumers`。

| 能力 | 复用入口 | 接续方法及限制 |
|---|---|---|
| 历史名册/时点输入 | `V6_BO/src/core/historical-universe.js`、`historical-validation.js` | historicalUniverseCoverage/assertAdmissibleHistoricalEvidence/runValidatedBacktest；先合法逐日名册、状态、同源报价、首知修订版本，不能拿今天名册补历史 |
| 原生策略/六形态 | `native-strategy-daily-runner.js`、`independent-strategy-attribution.js`、`strategy-evidence-replay.js`（均在core） | 只调用原runner；先补原覆盖记录hook，不新增策略ID/重跑第二次策略；[覆盖缺口](native-strategy-coverage-gap-20261213.md) |
| 市场适配/共振/版本 | `observed-market-regime.js`、`market-regime.js`、`strategy-ensemble-research.js`、`evolution-research-statistics.js`、`research-stats-validity.js` | 同输入/版本/基准/成熟/成本口径，时间顺序及独立验证；覆盖数不代因果/样本外/统计优势 |
| 自动积累/补跑 | 本目录`archive-monitor.cjs`、core的`factor-daily-research-cycle.js` | createArchiveMonitor/runDailyCycle/runProspectiveShadowResearch，原manifest显式opt-in，输入身份去重、成熟后增量，旧f55进程已退出不可盲启 |
| 自动复盘/失败案例 | core的`daily-pick-review.js`、`pick-review-diagnostics.js`、`pick-producer-freeze.js` | freezeBoard/dailyReview/buildReviewCaseIndex；冻结正式信号身份与首知，五期限成熟才评价；四类合格共同cohort当前0 |
| 虚拟组合/交易规则/容量 | core的`a-share-price-limit.js`、`V6_BO/src/strategy/historical-session.js`、本目录`capacity-study.cjs`、`cap-size-consumer-20261212/consumer.cjs` | 只隔离原模拟入口；T+1/板块/ST历史日期/费用/滑点/停牌/涨跌停排队/流动性必须适用，无法成交不能计理想收益 |
| 反事实/消融/数据价值 | 本目录`native-subcondition-ablation.cjs`、core的`factor-shadow-evolution.js` | 复用冻结变体与原值；固定其它输入、正负/失败都保留，变体不自动替换生产因子；原因子替换与六风险独验失败必须保留 |
| 学习/知识复用 | core的`research-problem-intake.js`、`research-knowledge-index.js`、`intelligence-evolution.js` | registerResearchProblem/readResearchProblems/saveKnowledge，已有回流/成熟/去重/撤回；自动产假设不等自动改正式策略 |
| 历史相似/事件 | core的`market-linkage-history.js`、`research-workspace.js`、`news-evidence-journal.js` | enrichMarketLinkageHistory/workspaceView/exportResearch/queryAt；47.b/c实体/查询/成熟标签合同由C/QS接线 |
| 用户中文展示 | `V6_BO/public/nova/published-research-data.mjs`及原`published-research-view.mjs` | `#/lab/evolution`现有16条原30字段，读readPublishedResearch原合同；四股body/independent/源时点/摘要可下载验证。无新UI/API/缓存/调度；后端K线/时间线/导出/所有正式页面不冒已全部接好 |

第31批三份消费者旧字节已按原SHA压缩快照保存；校验器同时严格核旧audit及当前消费者SHA，不改旧audit、不跳过历史绑定、不重跑旧研究。

代码及原工具/计划/README已随PR保留；本次仅追加交接/资产索引/既有QA投影，不新增研究功能。未部署，不触发正式信号、真实飞书、真实交易或账户写入。

## Muse下一步与真正阻塞

先读最新dev、根及V6_BO的AGENTS、DEPLOYMENT、HANDOFF和#168，核#1066实际状态/最终SHA，运行一次原`npm run context:resume`作本地有界盘点（不代表联网或生产验证）。导入已有证据后选有真实增量价值的原编号，不从零建模块、不重跑冻结2000根/旧单股/已绿QA；有新合格输入才按原计划冻结新输入身份和独立验证。

- A类2：36.h板块/ST历史生效日规则回退归C/A；62.f已运行普通通知任务不能被重大风险抢占归C/A。不在DTL操作正式通知，交原owner，不能降安全门禁。
- 04、09：合法逐日证券/特殊状态、全市场广度/指数/资金/事件同窗和原时点缺口。五股日线不等近期A股全市场；源权限pending不能换别的pending源绕过。分钟不足只挂15/16/17/18等需日内顺序的条件，不能阻止具备输入的日线研究。
- 31/51：C原调用和归档两个hook丢策略覆盖信息，须保留身份/版本/status/invoked/completed/missing/error，旧not-recorded不是0；GPT子策略五类不能借族级结果冒全策略。真实PIT输入仍独立缺口。
- 47.b/c：C/QS补市场/板块entity/query/成熟标签合同；54.a：未来有真实单体系合格cohort时由C原helper显式成员子集，默认公平四体系不变。当前合格cohort0，放宽体系数不能修复首知/成本/成熟缺陷，不造旁路。
- 14.a/b的有限路径研究已做，完整市场赚钱效应/正式重复信号/公司行为尚缺。53.e verifiedDecay:false还缺因子—环境—成本—成交证据联结，不能全说只是等日历。
- [research36当前合同](research36-current-coverage-20261213/README.md)只准备未运行：72h分析合同、竞价15s及历史首知不合格，不能将12月收件回填2024年、放宽maxAge或伪造corporateAction认证。
- D类建议延期/停止重复劳动的原条件：22.b、26.a、30.h、49.a、49.f、49.h、80.d、80.e、80.i、80.j、80.p。原句未删、未验不变。四状态/状态转换/恢复候选/固定输入数据增量仍无相应完整真实输出；80.d/e/i/j/p不能拿工程目录/因子单项/0合格cohort冒齐。未来真有价值且输入具备才做，不为凑完成率重复实验。

## 资源预算与长期运行

沿[已有预算](resource-budget-20261212/RESOURCE_BUDGET.md)，复用现有树/数据/缓存，不安装新服务、不加费用。当前云磁盘紧张，交接时约297MiB可用（瞬时观测，不是预留额度）；禁止删除唯一源码、原始历史或失败证据，也不要盲目新clone/全市场重复回测。

| 范围 | 实际/上限与未证范围 |
|---|---|
| 本次四股研究 | 每子CPU5s/wall15s、Node oldspace128MiB、Python AS256MiB/file8MiB、nice10/单CPU/core0；实际整组2.2614s，Node maxRSS130048KiB。oldspace不是总RSS/宿主峰值/SLA |
| 复制出版 | 每serialize Node128MiB/3s、8次，仅复制非统计；整组CPU15s/wall45s/file8MiB，nice10单CPU；实际0.8670s |
| 必要消费者QA | Node oldspace512MiB、每阶段CPU60s/wall180s、unit/UX文件12MiB、browser128MiB、nice10单CPU/core0；原生browser47.8907s、静态16.3399s，后者wait4 maxRSS464896KiB不是同时进程树/宿主峰值 |
| 原积累watch | 原5证券、单tick至多5、间隔至少300000ms、nice10、Node oldspace256MiB；原f55已退出，不视在线。整watch硬超时、生产同窗QoS未证，未经核原合同不自动启 |
| 原研究存储 | 最多2000事件/单条2MiB/总128MiB；knowledge500、withdraw500、diag256，原背压/去重/恢复/归档机制复用，禁止第二套日志库 |

研究独立低优先级，正式行情/选股/风险/通知/复盘优先。本线程未操作生产。已证隔离源码/合约和模拟不等真实生产停DTL同窗压力证明；生产独立运行实证仍归C/A，不能因为研究待成熟阻断无关上线，也不能绕36.h/62.f等生产安全门禁。仅WorkBuddy/专用网关确认，长期Windows/WSL主机、Cloud停止/会员到期后持久卷和常驻资源未证，不承诺永久免费托管。运行CLI无需OpenAI API，正式系统/DTL永久无API运行依赖。

## 保存、失败与不适合正式应用的结果

- Git保全部有效源码、计划、公开派生、中文结论、原审计/失败摘要；PR不强推、不删分支。私有原包/完整科学trace/独验/计划审批/日志/截图/源码bundle已分批存入用户个人归档，入口只私下提供，不在Git/#168发布私人引用/原始包。Muse需用户提供相应私有包访问，缺原包不能自行重造“同一实验”。
- 暂停检查点源码`a9563ed4`已保存两增量：1847384B/SHA256 `3f2b4a7d7934227244063313945254fb0950d3728c6bc83eff40d511ab2efb7e`；7867265B/`f42875dbdbcda158d3df7c70337db527cd75b2d716094da59e0a5dcb4bb0e089`。第一包含唯一六提交源码bundle、完整四股科学原件与早版CI；第二含原生12图/QA。源数据/旧标签沿#1063原链，#1065两包及所有旧归档保留，不重复打包。
- 本地逐件SHA往返、Git前置闭包、服务保存大小/摘要和归档页读回已核；未宣称服务端解包、跨机冷恢复、永久空间保证。新增静态失败/成功及最终门禁另补增量，实际保存与最终merge回执见#168；未收到回执不能冒已完成。
- 原178差异、1差异及更早39差异/QA失败一律保留；不能删反例后称全算法一致。不得把未复权尾部/人工费用/模拟故障/fixture、反事实、未知覆盖或正均值输出接成正式买卖、风险认证或真实战绩。canTrain/canTrade/canNotify/晋级和生产权限均保持false。
- 浅色旧流程卡文字对比度问题交D；统计合同/独立验证给QS；成熟只读方法/中文数据接口交“完成全系统体检与闭环修复”原C线程统一融合/UI卡片/正式发布与独立验收。交接不新增第二条正式发布线。

## 可直接给Muse的接续文字

> 接续solviq87-cpu/v6-stock-system的原DTL80项/452条件。先读最新dev的AGENTS、HANDOFF、本MUSE_HANDOFF及Issue168最终回执，核#1066实际merge身份。继承全部有效证据与失败，按MUSE_REMAINING_96逐原编号推进有价值且具备条件的工作；缺数只挂对应条件并复用原自动积累/成熟补跑。不要重跑已完成的冻结样本/QA，不另建研究系统或台账，不修改正式策略/权重/阈值/权限，不操作生产或实发，零新增费用、OpenAI API零运行依赖。成熟成果交C统一接线/门禁/发布；私有原包须由用户提供授权归档，不虚构恢复或收益。

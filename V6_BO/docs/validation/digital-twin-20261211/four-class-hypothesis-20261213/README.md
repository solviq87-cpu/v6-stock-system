# 原54.a：四类冻结证据到待验证假设的薄消费者（静态准备）

基线dev `7145bbafadb4ecb8d35899acec753697696bb5ad`。原consumer提交仅新增本目录，不改原C core、策略、权限、workspace/knowledge合同或生产；后续原archive-monitor显式opt-in薄接线已完成唯一4组stub控制，见[HOOK.md](HOOK.md)及[HOOK_READOUT.md](HOOK_READOUT.md)。旧分支/原件保留，复用已有工作树，没有新full checkout。首组已由root准确批准执行，5项通过、第6项控制字段路径错误后停止，原失败永久保留；本次仅修该测试路径，**修正组已另行批准并完成10/10，见[READOUT.md](READOUT.md)**。没有模型、真实市场计算或服务操作，不签54.a。

## 补的是哪个实际缺口

原 `workspaceStatisticalRows → commonCohorts → strategyCompetition.outcomeReview` 已有相同版本/时点/成本/环境下的通过正后效、通过负后效、拒绝正后效、拒绝负后效四类统计。原 `registerResearchProblem` 只接成熟预测误差和未来forecast，不能伪装成四类选股问题；原 `saveKnowledge` 的source白名单也不接受本候选diagnostic。原 `dailyReview → buildReviewCaseIndex` 已消费知识反例，但正窗口不进入案例列表，不能用它代替完整四类样本。

新增 `makeHypothesisOperations({workspaceRoot,journalRoot,settings})` 只读原严格journal，复用原analysis读取兼容分类、统计投影和共同样本门禁。它保留原pass/fail、原入场/出场与后效原件引用，不接受外部自报`options.rows`、状态标签、净收益或四类计数。每个system/group形成固定双侧研究问题：**通过与拒绝的正纸面后效比例是否有差异，并能否在后续同合同新窗口保持？** 这是待验证候选，不是认定有效学习。

每个候选保存四类成员的原run/inputHash、signalAt/firstRecordedAt、entry/exit/outcomeRunId/outcomeKnownAt，及provider、scope、版本、成本、horizon、环境。原unknown、缺成员、未成熟、不可执行/冲突沿原函数排除并保原因；平结果另列。非空合格集合中的0是观察零，缺类支持明确列出，空样本是needs-data而非四类都为0的结论。四类名称仅研究类比：拒绝正后效不认证实际漏选错误，拒绝负后效不认证原拒绝理由正确。

## 持久与读回边界

- 单次调用，默认无timer/watch。身份绑定consumer字节、原sourceObservation版本、原analysis前缀、配置及原validCalendar/目标horizon推出的已跨15:10成熟边界。跨边界会重评一次，不按每天now造相同结果；新原件也产生新身份。相同身份保原asOf/recordedAt并经原append重新确认文件/目录fsync，不延长或倒填历史时钟。
- 当前原workspaceStatisticalRows/scorecards只消费analysis。非analysis的K撤回、screen或diagnostic不被本消费者另行解释为行情撤回，也不因无关事件触发重算；原修订/冲突通过新analysis与显式bar状态消费。未来若原统计合同改变，sourceObservation变更会拒旧实例并要求重新审查，不宣称识别尚无合同的撤回。
- 写入独立私有候选journal的原diagnostic种类，沿原account guard/requestId/不可变SHA链。原2000事件、单2MiB、总128MiB不改；derive前按原记录引用、系统成员上界与provider/环境/四版本向量估计完整输出上界，不截断样本。若无足够保存余量则0统计投影背压；实际结果写前及原writer锁内再次核字节，超限backpressure/durable=false，不删历史。专用目录不能和原输入目录重叠，不能写程序树。
- `once/view/status`是新薄调用与只读读回；view只重验原件前缀和版本，不重算统计。sourceCurrent不成立时旧候选仍保历史，不宣称当前适用。
- 原workspaceView的timeline按symbol投影，新候选是跨证券diagnostic，**没有接入该timeline或正式配置root/UI**。原storageReview.records.rows能列其diagnostic元数据，workspaceView.diagnostics的通用fallback还能带完整诊断payload；exportResearch不含diagnostics。完整内容也可经本薄view或原严格事件读取。源码读回能力不等正式root接线或中文用户展示。
- 不写analysis、forecast、K，不进入原训练/决策/正式权重。所有候选保留canTrain/autoPromotion/productionApproved=false及来源/效果/独立性未认证。若C/QS将来要用原K或evolution展示，应在其原类型合同加窄适配，不绕过来源、适用范围、撤回、有效期及权限门禁。

## 修正后的唯一控制组：10个新边界/纯单位控制（实际结果见READOUT）

1. 空原件以原diagnostic保存needs-data。
2. 同身份确认耐久复用，不新增事件或刷新原证据时点。
3. 新Node进程只读view同hash，不运行统计。
4. 原journal保存明确synthetic/test输入，消费者保标记并隔离，不生成四类候选。
5. 后来的人工原件不回填早期空前缀，早期读回复用原hash。
6. 原storageReview有diagnostic元数据、原timeline无新投影，K/problems均不登记。
7. 原saveKnowledge明确拒本来源；输入/输出重叠和无效horizon拒绝。
8. 仅损坏本组新建人工源journal，确认拒绝且不新增候选，保存损坏前原字节和实际失败。
9. 明确mock的门禁后纯映射单位：四类各1、原引用关联及缺引用拒绝；mock的synthetic标记保留，不写成原journal记录、不运行原scorecard或冒真实read→cohort正向。没有替换函数/rows注入makeOperations入口。
10. 明确synthetic源不变，跨原声明成熟边界改变身份一次、再过一天仍复用；源仍被隔离，不冒合格后效。

这些是新消费者的负面/等待/读取边界和一个mock纯单位，**不是四类真实样本、成功候选正向或模型研究**。不清除synthetic标记来凑正向；合格真实联合样本进入完整四类候选、保存和重启这条正向路径仍需单独有据验证。已有119/1071、12/6/12/2、26a及旧市场/消融全部不重跑。预算上界目前只有实现/静态审查，不能冒实际填满2000事件/2MiB/128MiB压力实测。

计划固定run-id/O_EXCL新0700目录、0600文件，原seccomp拒connect/sendto/sendmsg/sendmmsg/io_uring_setup及真实ENETUNREACH负控，不降级。CPU5秒/单核/nice10、Node128MiB、整组15秒、core0、每文件2MiB。Node堆及wait4不冒总RSS/生产SLA。计划、实际源码/工具、Node及输入前后核验；实际require.cache必须在冻结源中，否则有效非零。原stdout/stderr/receipt和失败保留，不自动重试。

`plan.json`只冻结这组准备，不是执行批准。必须由root和独审按准确SHA另行批准最多一组后，才可能显式调用study.py。此处不提供可盲跑的旧PID、生产或采集指令；费用/API/模型依赖为0。

## 首轮真实失败保留

原冻结提交 `3be034683473eaa44c3f81c9ae5610fe56156d10`、原计划SHA `e8b9991d1a903894a7525ea65dd0c835fcee8448101cad638be6d03a9ace6e2b` 已实际执行一次。业务/有效退出1，无timeout，源未变，1.3953648990136571秒。前5项通过，第6项因控制读取 `view.storageReview.rows` 而TypeError，后4项未执行。原合同实际是 `view.storageReview.records.rows`，不是consumer故障。本次只改这个路径，原断言不变，consumer/study及原门禁不变；不用resume框架掩盖失败。

原receipt SHA `3cf362d58c92e7a1a11f17b9521f91025fe97168d324aa0ec0cf336629d2071e`、原result SHA `71429f1faa8d0ae2786656f4938e4bcbbd7cd20041a234e309bb285517d571cd`。旧Git源码、计划及owner保留原stdout/stderr/receipt/result不改；新计划使用不同固定run-id及输出目录，须重新准确批准后才可能完整运行必要10控制，不能复用旧批准。

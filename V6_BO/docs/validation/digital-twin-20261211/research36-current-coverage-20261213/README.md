# 原31.b：研究36末端覆盖候选静态阻塞记录

**本候选不启动、不扩大、不签31.b。** 这是原31的owner/合同接续，不是原80暂停或取消。认领沿[#168/7667460183](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7667460183)。当前只保存两份静态文档；Node、原函数、研究、标签计算、测试、采集、结果生成、业务存储均0。没有创建任何代码、stub、driver或launcher，没有数据库、缓存、UI或发布卡；JSON只是静态owner交接材料，**cannot execute，不是可执行manifest或批准**。

## 原入口可以做什么，为什么本批不做

原 `research36-observation.compileObservation → research36.evaluateResearch36` 可以在真实当前asOf读取已收到日线，输出36项原id/version/configHash/status/checks/missing；原目录版本为 `research36-20261113-v1-data1`。原compiler明确current-analysis-only，技术证据观察期为末bar交易日15:00、可得/记录时点保持原收件；原技术规则72小时及竞价等15秒时效不变。不能把处理asOf倒填12/12，也不能把旧bar期末/firstKnown改成当前；日线close不是当前quote。

所以完整旧500日前缀在当前asOf会大多时效不足；若倒回旧形成日又有原实际可得时点在未来。四股末端当前36覆盖虽可形成有限当前描述，仍是C/QS既有当前业务研究入口，不自动成为原31.b的历史独立验证；DTL再为它造存储或四卡，没有已确认的独立增量价值。资金/财务/竞价等缺项必须保unknown，不用默认值/合成snapshot强通过；不调用research36回测，不进入撮合、正式PIT或费用绕行。

## 存储和reader边界

原 `stock-observation-store`保存原stock观察，不保存这个独立编译结果；同版观察可能直接复用旧记录，不能为本批伪造一次now的新收件。原 `readStockObservationResearch`源码会调用 `buildObservationResearch`，其中包含compile36及其他历史分析；这不是本线已证明的“读取本组同次编译结果”合同。**不由此静态推断现网每次浪费CPU，或上层没有任何缓存**；原worker/调用层可能已有缓存，asOf时效变化也可能需要合法重评。须C核原上层cache/接口和同次结果存档/只读合同；不能假定只按observationHash永远复用而隐藏时效变化。

原 `scripts/research36.js evaluate`也是重新评价入口，不能拿第二次调用当第一次同次读回。本线不调用build整链、不保存新观察、不写新cache/store、不做pubreader接线。既有API/工作台保持原owner，不改C core。

## 固定材料与保留的未知

`blocked-plan.json`绑定576cdf固定源码的17个选定引用（path/bytes/SHA/Gitblob），不是实测require.cache或完整执行闭包。另绑定四股原500根回执、provider raw hash、原12/12取得时间及93bb旧结果指纹；只核metadata与末端原null身份，不执行公式。原9844可观察价变和156超窗null不重算；末端H1/3/5/10/20全部原null，不冒自然成熟或新样本。没有选择一份新原观察snapshot来强行启用本组。

SSE原限定研究日历2024-11-01至2026-12-31可作为已证范围引用，2026仍是继承配置而非独立来源认证；未来未覆盖会话pending。Tencent原source状态observed-unverified、private-research用途本身permission-pending，不能升级许可/供应商认证；不承诺策略优势、成交收益、历史当时决策或31.b全部覆盖。

## 解除条件及责任

**主要阻塞是原31.b历史验证与current-only/72h及真实首次可知时钟不能伪造兼得。同次结果consumer未发现仅为补充接口接续，绝不叠成31.b的新验收标准。原31.b完整范围不变；四个末端当前研究属于C/QS已有能力，不为了数量重复。**

1. 如目标是旧500日期的有效历史数学分类，须**C/QS原语义和输入合同owner**先给明确的archive-mathematics入口/必要门禁，而不是DTL自行放宽当前72h/15秒或洗时钟。源PIT缺数仍单独保留，不因为工程接口存在而解除。
2. 补充由**C原观察/研究存储和consumer owner**核已有上层cache、接口与同次结果持久读取合同，保处理asOf、原source/firstKnown、规则时效及版本身份；DTL不另造缓存。
3. 原预算仅留未来重新审查参考：唯一组15秒/每进程CPU5秒/Node128MiB old-space/单核nice10/core0/单文件2MiB、原kernel deny及ENETUNREACH探针、源输入前后指纹、O_EXCL、0重试。当前无运行批准，owner合同改变后必须重新冻结/独审，不能复用本阻塞稿当批准。

原四family unknown、旧36单次封存/fixtures、四股五形态/六风险及全部失败保持；本文件不重写它们，也不新增80条件。root继续674f完整门禁、归档/正常合并及其他可独立事项；后续由root沿原台账交原owner。

# 原补跑增加两项实算消费

基线 `01c751d92d07ecd24df6952f76bc98ca8a08f40a`。原目录仍为 17 键，现有 4 个键同时注册实际消费与撤回，剩 13 个未注册。`dtl-rerun-schedule` 已从代码注册表生成感知、准备和缺口，无需修改入口。原 10.a、30.b 已签范围继续有效，30.e/f/g 暂无新增验收。未启用生产定时器、未调用生产、未改正式阈值和权重。

| 原键 | 实际接线 | 仍缺的生产输入 |
|---|---|---|
| `index-breadth-same-window`（10.a） | 0600 私有收盘原件经原有界读取；核字节 SHA、数据源、指数 ID、广度范围、日期和取得时点，再核原件逐日指数、涨跌家数与元回执一致。`indexReturnUnit` 明示 `ratio` 或 `percent` 后与原 `indexChangePct` 对照，交 `projectIndexBreadthDivergence` 实算。缺值不补零，权重护盘仍限描述。 | DAT/QS/C 需提供原私有复合收盘原件及匹配的回执绑定，明示原指数、范围和指数收益单位。已验同窗研究不用重跑。 |
| `recovery-dimension-series`（30.b/e/f/g） | 复用原私有 reader 的广度、成交量、核心股、策略信号测量和原 `projectRecoveryOrder`。逐维校数值、单位、范围、来源和实际时钟；真实原件中原声明的低谷日、阈值和原算法结果须获得对应序列指纹。原有据未恢复单列，可返回有效结果，缺数据不冒有据未恢复。 | DAT/C 各维和 QS 提供四维原始数值、原口径、同日时钟和相应阈值/低谷。原目录对整体键的就绪条件未变，缺维仍在就绪报告逐维列出，日研究既有各维输出不受影响。 |

感知和准备从代码固定的四键读实际文件哈希。消费对同一私有原件复核实际字节，封存结果在原 `dtl-rerun-result` 记录观察日数、实算结果计数、原件及计算指纹，完整投影由原回调返回。两键的计数分别为背离观察日和恢复维数。普通回调自报摘要不能进入原件证明。结算复核读取身份后才推进状态，换件和缺原件保持失败记录。退回未就绪时，原 journal 封存撤回，不删除原件和此前结果。默认日研究读取返回原结构，实际核对用的测量行只由固定代码显式请求。

从旧读回清单重新核对 12 个已保存的单日收盘原件，12/12 字节数及 SHA-256 一致，原结构均没有 `calendar`、`snapshots` 或 `qs` 复合字段。此次未用它们拼出新的复合输入或重跑历史行情实验。实际调度回调、结果封存与撤回以隔离控制实测，合格生产复合原件的实跑为 0。

剩余 13 键为 `source-scope-receipt`、`producer-exclusion-receipt`、`auction-minute-method-receipt`、`event-original-receipt`、`recovery-contract-receipt`、`daily-eligibility-receipt`、`trading-rule-contract-receipt`、`liquidity-original-receipt`、`frozen-cohort-maturity`、`long-window-regime-accumulation`、`intraday-minute-clock`、`style-membership-pit`、`ablation-independent-sample`。“已注册”仅说明代码中已有实际回调。“已知数据”与“验收通过”沿原台账处理。

修前目标文件 14 通过、5 失败，无跳过。修后原补跑消费者、原第40批注册表、原就绪、恢复候选及调度模板/journal 五文件 54/54 通过，无跳过。修前和修后原始日志保存在 `/workspace/recovery-evidence/next-rerun-01c751d9-before.tap` 和 `next-rerun-after.tap`。本提交未改验收台账或历史审计。原精准验收校验因 `factor-daily-research-cycle.js` 当前源码身份不同在旧审计绑定处拒绝，主线需保留原审计及旧源码指纹并续接新源码身份。

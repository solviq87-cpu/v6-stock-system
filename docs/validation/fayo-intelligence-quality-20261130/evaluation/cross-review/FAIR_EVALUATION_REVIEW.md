# 第二轮独立交叉检查：候选与生命周期

检查者：`fair_evaluation`。只读审查其他代理文件，所有修复由归属代理完成；本检查者只写仓库外反例和日志。

## 发现、修复与复验

| 事项 | 修前具体反例 | 修后复验 |
|---|---|---|
| 市场风险异常值导致旧策略放宽 | `market.riskScore=101`，原基线按旧诊断 clamp 为 100，risk_off / breakout 最终 34 分 / 不通过；新版将严格观测未知回填 50 参与计算，变 neutral / 89 分 / 通过 | 观测字段仍为 null；兼容诊断与旧权重保留，34 分 / 不通过 |
| 无时点上下文误入最高研究核查档 | market/sector 仅来源，无原始时间，conditions.waiting 明示缺时点，reviewPriority 仍 observed-watch | 改 evidence-review，等待条件与优先级一致 |
| 写入筛选详情时擦除反面质量声明 | reference.retracted=true（亦测试 sourceConflict/simulated）在白名单复制中丢掉，context recorded，真实 daily 消费生成 priority 1 | 原旗标保留，context partial，daily priority 0；同输入无旗标正控制 priority 1，排除其他门禁遮蔽 |
| 单行详情容量可被原 expiry 绕过 | 12000 位 ISO 小数秒可被 Date.parse 接受，expiresAt 未规范化或裁剪，context 12705 bytes，超过 6144 预算 | 复用严格时间解析，非法表示变未知并披露缺口，context 1588 bytes |
| 多个到期条件 | expiresAt 较晚、validUntil 已过 | root 修订后采用较早有效界限，priority 0 / expired 1 |

第 1—3 个反例首次保存为 `../logs/fair-evaluation-before.tap.gz`，0/3；增补期限/容量及正对照的中间结果在 上级 `EVIDENCE_INDEX.json` 中的中间失败轮次哈希摘要。最终独立脚本与原候选、历史解释、市场/板块联动、watch/followup、旧闭环及新增筛选详情测试共 **103/103**，失败/跳过/取消 0，日志 `../logs/fair-evaluation-after.tap.gz`。

最终命令（在 `V6_BO`）：

```sh
node --test --test-concurrency=2 --test-reporter=tap ../docs/validation/fayo-intelligence-quality-20261130/evaluation/cross-review/fair-evaluation-cross-check.test.cjs tests/fayo-intelligence-candidate-quality.test.js tests/candidate-rationale.test.js tests/market-regime-missing.test.js tests/market-sector-pattern-linkage.test.js tests/market-sector-resilience.test.js tests/weak-market-sector-preference.test.js tests/historical-research-explanation.test.js tests/screening-research-context.test.js tests/research-lifecycle-cutoff.test.js tests/stock-research-followups.test.js tests/stock-research-watchlist.test.js tests/stock-research-closed-loop.test.js
```

另以确切基线 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` 核对六个合法市场输入各取 0/50/100 的 729 个组合，原 regime、进攻/防守诊断分、策略家族倍率和原 inputs 均无差异。可复现脚本 `valid-market-compatibility.cjs`，结构化结果 `valid-market-compatibility.json`。这项证明合法数值输入的旧规则兼容，不是模型效果、来源认证或投资收益证据。

## 审查范围及限制

检查了 `market-regime`、`candidate-rationale`、`scan-with-rationale`、`research-explanation-projection`、`strategy-report`、两个 market-sector 联动模块、`research-context-evidence`、`stock-research-followups`、`stock-research-watchlist`、`screening-research-context`、`research-workspace-decision` 的差异与实际消费者。

本轮确认原策略/权限未因上述修改放宽；原同股歧义排除、错误/不可参与/未成熟分母、历史 cutoff 过滤、不可变链全量校验及限额保留。仅逐次投影过期状态，不改写历史回执。不以规则类别数当独立支持；新增相关性字段仍明确 independentConfirmations=null。

完整工程精确提交回归、真实源长期接入、在线消息送达、自然成熟效果、现场容量/执行和最终合并由总管及既定职责继续验证。没有以 103 个测试或 729 组合宣称经济改善。

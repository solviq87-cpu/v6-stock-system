# 评价专项可复现证据

此目录保存本轮评价逻辑、原消费者及独立交叉检查证据。基线提交为 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`。

**自然交易日积累的独立成熟真实样本为 0。选股经济改善、实际投资价值和概率校准均未认证。测试数量、合成收益与输入兼容组合不能替代这些证据。**

## 先读哪些文件

- [EVALUATION_HANDOFF.md](EVALUATION_HANDOFF.md)：修改归属、协议、消费者、原任务关联、验证及待验范围。
- [same-conditions-comparison.json](same-conditions-comparison.json)：11 个固定同条件合成逻辑场景，保存基线与当前实现、相同输入指纹、窗口、费用和结果。
- [EVIDENCE_INDEX.json](EVIDENCE_INDEX.json)：源文件、压缩日志和交付文件的 SHA-256，失败前/修复后轮次及最终复验结果。
- [cross-review/LIVE_CANDIDATE_ENDPOINT_REVIEW.md](cross-review/LIVE_CANDIDATE_ENDPOINT_REVIEW.md)：两个原研究端点在 await 前冻结候选，保持原鉴权、途中撤权和只读边界的实际 VM 调用证据。
- [cross-review/FAIR_EVALUATION_REVIEW.md](cross-review/FAIR_EVALUATION_REVIEW.md)：候选及生命周期独立交叉检查发现、修复与复验。

## 成本与评价模式

默认费用沿用软件原研究假设：买卖手续费各 8 bps、买卖滑点各 10 bps、卖出税项 5 bps。它们是本软件的纸面比较假设，不是对实际市场费率或个人券商收费的确认；未认证最低佣金、市场冲击、排队成交或真实容量。

| 模式 | 含义 | 可证明的范围 |
|---|---|---|
| `preregistered-primary` | 原 analysis 中的协议在下一入场开盘前登记，使用原冻结费用、期限、日历与基准身份 | 本地登记顺序和原合同一致；不自动认证外部预注册、独立留出或策略收益 |
| `legacy-descriptive` | 原档案没有事前评价协议 | 历史描述，不能在读取时补成事前记录 |
| `sensitivity` | 调用时显式覆盖费用参数 | 成本压力/敏感性分析；不能替换主成功口径，即使显式数值恰好相同 |
| `late-registration` | 原登记晚于规定入场边界 | 保留迟到记录，不能按理想早先成交计算 |
| `invalid-protocol` | 原档案显式声明协议，但空值、损坏或不匹配 | 阻断评价，不退回较有利的旧默认口径 |

固定期限分别为 1、5、20、60 个交易日，不挑选事后最好窗口。尚未到原闭合证据截止的样本为 `pending`；缺资料与无法参与保留独立状态。旧档案、主评价、敏感性视图、不同成本及基准范围不混作同一赢家。

原“个股成本后结果减基准毛收益”列继续保留；新同成本超额单列，要求同窗口、相同百分比费用，且新主评价的基准身份必须事前固定。该列不认证指数可交易性。

## 从仓库根目录重跑

需要 Node.js、Git，以及本地可读取的上述基线 Git 对象。脚本不自动联网补历史，不启动外部 API、模型训练、交易或消息发送。

```sh
node docs/validation/fayo-intelligence-quality-20261130/evaluation/comparison-evidence.cjs
```

该脚本重写本目录的 `same-conditions-comparison.json`。11 个场景断言全部成立才返回成功；任何一方修改共同冻结输入也会失败。使用的是当前工作树的实现与确切 Git 基线 analytics，共同支持函数和合成输入保持一致，不将候选策略变动混作投资收益比较。

```sh
node --test --test-concurrency=1 --test-reporter=tap docs/validation/fayo-intelligence-quality-20261130/evaluation/cross-review/live-candidate-endpoint-freeze.test.cjs V6_BO/tests/live-candidate-coverage.test.js V6_BO/tests/live-candidate-bridge.test.js
```

此命令执行实际 server 路由片段、实际研究模块及回复适配器，仅注入行情等待和本地会话状态；预期 16 个测试通过。它不认证生产会话签发、真实供应商或线上送达。

其他已纳入的独立检查：

```sh
node --test --test-reporter=tap docs/validation/fayo-intelligence-quality-20261130/evaluation/cross-review/fair-evaluation-cross-check.test.cjs
node docs/validation/fayo-intelligence-quality-20261130/evaluation/cross-review/valid-market-compatibility.cjs
```

全部脚本可选使用 `FAYO_REPO_ROOT` 指定完整仓库根目录；未设置时按脚本所在仓库推导，不依赖执行目录。例如：

```sh
FAYO_REPO_ROOT=/absolute/path/to/repository node docs/validation/fayo-intelligence-quality-20261130/evaluation/comparison-evidence.cjs
```

## 日志与证据限制

必要原始失败前和最终修复后日志保存于 `logs/*.gz`，压缩使用固定 mtime，可按索引同时核对压缩及解压后的 SHA-256。重复中间轮次、临时夹具调试仅保存哈希摘要。没有把初始失败隐藏为通过，也没有将缺少新增字段的需求测试全部称作历史逻辑缺陷。

交付中的 263 项评价/消费者回归、38 项反向独立复核、103 项候选/生命周期交叉检查及 16 项端点检查有覆盖交集，不能相加成不重复测试总数。729 个合法市场分数组合只证明原分类/权重的相容性；11 个比较场景只证明因果窗口、分母、质量及成本处理。

本目录不是全仓精确提交验收或部署证明。合并、集成后的完整检查、真实运行和自然到期效果由既定职责继续完成；没有成熟证据时继续保留未知。

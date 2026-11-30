# 候选证据声明续接复核（2026-11-30）

本次沿用原 `work/fayo-intelligence-quality-20261130` 未提交成果。原候选专项 13 个冻结文件在接手时全部与 `candidate/source-freeze-manifest.json` 一致；没有覆盖原修前/修后日志或原 31 例比较。

## 独立复现的缺口

`research-context-evidence.contextVisible` 原先只拒绝部分布尔旗标和三种 `evidenceStatus`，遗漏原档案已经识别的 `status` 撤回声明、`revoked`、`expired`、字符串布尔声明、夹具/质量及未闭合等拒绝条件。`contextReference` 与 `candidateRationale` 的投影又丢失这些声明。

通过实际 `evaluateLinkage → candidateRationale → screeningRecord` 消费路径验证：例如市场原输入带 `status: 'retracted'`，修前仍有两份市场/板块支持，研究核查通道为 `observed-watch`，保存引用只剩 `observed-unverified`。这是一处来源拒绝信息丢失，不是实盘收益或交易许可问题。

## 最小修复

- `V6_BO/src/strategy/research-context-evidence.js`：采用与原研究档案相同的拒绝声明口径；市场、板块与指数抗跌路径共用该检查。引用保留原负面状态、旗标、质量、撤回时点以及八类来源/可知/接收时钟。
- `V6_BO/src/strategy/candidate-rationale.js`：复用同一个引用投影，避免再次丢失负面声明或 `sourceTimestamp`、`firstKnownAt`、`receivedAt`、`retrievedAt`。
- `V6_BO/tests/research-linkage-declarations.test.js`：新增真实消费者链的合成边界回归。无网络采集、外部消息或账户操作。

合法正控制仍保留两份不同上下文的观察、原 `observed-watch` 通道及原 70 分。没有改变排序算法、策略分值、原风控或权限。引用内容更多时仍经过原筛选档案的 6 KiB 单条/768 KiB 总预算，没有提高容量门槛。

## 验证

| 范围 | 结果 | 证据 |
|---|---:|---|
| 同一新增专项修前 | 1/7 通过、6 失败 | `before.tap` |
| 修后专项 | 7/7 通过 | `after.tap` |
| 原候选及原筛选/日常结论相邻回归 | 161/161 通过 | `related.tap` |

专项中的 19 种声明分别通过市场、板块和指数路径检查；它们是合成功能边界，不是 57 个独立市场样本。七个测试还覆盖负 `status` 与正 `evidenceStatus` 冲突、晚到接收时间保留、原八类时钟保留及直接解释输入。测试数量不能证明策略效果提高。

在仓库根目录可重跑新增专项：

```sh
TZ=Asia/Shanghai node --test --test-reporter=tap V6_BO/tests/research-linkage-declarations.test.js
```

`manifest.json` 保存本次变更文件和日志的 SHA256。旧候选源码冻结清单是上一轮历史快照；本次改变两个运行文件后不能将旧全量回归移用为本次版本结论。新完整回归、提交/PR和浏览器/正式环境验收由根执行者统一记录。

没有新增成熟自然样本、收益改善证明、供应商授权或正式现场回执。

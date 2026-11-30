# 候选声明补修：非作者独立复核

日期：2026-11-30。复核者为本轮执行证据时钟检查代理，并非候选声明修复作者。

## 范围与结论

只读审查 `research-context-evidence`、`candidate-rationale` 新增声明传递及原市场板块联动、指数抗跌、筛选归档消费者。独立检查通过实际 `evaluateLinkage → candidateRationale → screeningRecord`，没有改动运行源码、原测试或正在运行的全量回归版本。

补充 11 项内存检查：1 项合法正控制、9 种不合格声明/时点输入、1 项引用深拷贝检查。**11/11 通过**。九个负例均保留 `evidence-review` / `partial`，支持数从 2 降至 1，原对象未被修改；合法正控制仍为 `observed-watch` / `recorded`。未发现阻断问题。

这些检查是隔离合成功能反例，不是自然交易样本，不产生消息、账户操作或收益改善结论。没有扩大到新的测试范围。

## 复现

在仓库根目录执行：

```sh
node docs/validation/fayo-intelligence-quality-20261130/continuation/cross-review/candidate-independent/replay.cjs
```

`results.json` 保存实际复现输出。`manifest.json` 列出复现脚本、结果、说明及审查源文件的 SHA256。复现脚本将首次正确通过的内存检查原逻辑改为相对于仓库解析模块路径，检查内容和输出结构不变；同样的 11 项再次执行成功，没有修改源码。

## 首次独立夹具错误保留

首次临时内存驱动忘记给 `item` 设置 `blockedBySafety:false`。原实现要求显式允许，所以实际通道是更严格的 `blocked`；驱动预期 `evidence-review` 而失败。观察到的错误为：

```text
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
+ actual - expected
+ 'blocked'
- 'evidence-review'
```

该失败是独立夹具遗漏，不能算候选源码缺陷或修前反例。补齐合法夹具、加入合法正控制之后完成 11/11 检查。没有修改或放宽原风险守卫，也没有把这次夹具失败计入修复收益。

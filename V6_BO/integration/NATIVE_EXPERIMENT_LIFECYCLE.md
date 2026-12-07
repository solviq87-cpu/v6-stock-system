# D06 原实验暂停与显式恢复

本增量复用 `src/core/native-strategy-experiment.js`、原 `research-workspace-store` 私有追加日志及原 `unified-strategy-project` 同步回放器。未建立第二个实验账户、调度器或正式策略写入入口。

## 操作

已有私有实验配置增加可选 `action`，只接受 `run`、`pause`、`resume`，缺省保持原 `run` 行为。

```json
{
  "root": "/absolute/private/research",
  "experimentId": "fixed_trial",
  "seed": 19,
  "portfolioConfig": { "initialCash": 1000000 },
  "action": "pause"
}
```

使用原入口：

```sh
node scripts/unified-strategy-project.js history.json --experiment-config private-experiment.json
```

`pause` 在任何原生评估和账户回放之前，保存不可变登记及暂停回执，返回 `paused-before-replay`，完整报告为 `null`。资金、成本、种子、研究时钟、历史行情、外部证据与源码观察均已冻结。

将同一私有配置中的 `action` 改为 `resume`，保留所有其他输入，再运行同一命令。系统核对冻结身份，先保存引用原暂停记录的恢复回执，再调用原同步回放器。最终报告仍由原四套隔离研究账户产生；完成回执引用本次恢复回执。

读取仍使用原只读入口；配置里的 `action` 不会触发执行：

```sh
node scripts/unified-strategy-project.js --read-experiment --experiment-config private-experiment.json
```

## 状态与原证据

| 原日志可见状态 | 原入口行为 | 只读状态 |
| --- | --- | --- |
| 登记、暂停 | `run` / `pause` 只返回原暂停状态；必须显式 `resume` 才执行 | `paused-before-replay` |
| 登记、暂停、恢复、完成 | 后续 `run` / `resume` 返回原报告，不重复回放 | `archived-result-not-recomputed` |
| 登记、暂停、恢复，无结果 | 保留中断证据，拒绝自动或显式重复执行 | `resumed-no-terminal-evidence` |
| 已失败 | 原失败回执保留，拒绝重试或覆盖 | `failed-stop-and-review` |
| 只有旧登记，无暂停和结果 | 保留原有中断保护，不能用新暂停操作抹掉未知执行状态 | `registered-no-terminal-evidence` |
| 暂停、恢复、结果身份或顺序冲突 | 拒绝执行、复用及完整报告展示 | `conflicting-lifecycle-evidence` |

暂停与恢复共用原同 ID 跨进程锁和日志提交锁。不同参数、种子、源码或历史数据不能复用该实验 ID。历史查询只识别查询截点之前可见的回执；尚未到达的恢复或完成记录不进入摘要。Nova 原历史实验摘要识别新状态，不把恢复回执当作成功或收益证据。

## 明确范围

暂停边界是 `before-original-synchronous-replay`。本增量支持已冻结实验在回放前暂停、随后显式执行同一实验；不声称可抢占正在运行的同步函数，也不把进程崩溃后的半次计算伪装为断点续算。已经恢复但缺少完整结果时，仍须保留记录并复核；新试验使用新 ID。

原生四策略回放没有随机抽样，种子保持登记元数据；本增量不改变 `model-experiment` 的模型随机性，也不将该种子伪称为 Python 训练参数。组合权重、成本、回撤、相关与压力证据继续由各原有模块提供；本次生命周期测试本身不能证明所有 D06 组合研究条件或真实收益已经验收。

实验结果始终为研究用途：`canTrade`、`canNotify`、`productionWeightsChanged`、`rankingAuthorized`、`autoPromotion`、`verifiedLive` 均为 `false`。没有正式策略、真实账户或个人模拟账户写入。

## 自动验收

```sh
node --test tests/native-strategy-experiment-lifecycle.test.js tests/native-strategy-experiment.test.js tests/native-strategy-experiment-view.test.js tests/native-experiment-summary.test.js
```

新增覆盖暂停零执行、显式恢复与独立不中断回放报告完全一致、输入/成本/资金/种子/时钟变更拒绝、真实子进程恢复后退出、失败保留、冲突回执拒绝、历史截点、原 CLI 连续操作及摘要显示。

回退只撤本次源码和测试增量，不删除原日志或任何暂停、恢复、失败、完成回执。旧版本读到新类型会将其列为未知协议，不能据此自动重放。

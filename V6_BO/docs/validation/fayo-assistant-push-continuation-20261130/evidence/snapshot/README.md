# 原来源接入与最终消费者复核

工作区：`/workspace/scratch/fe6b8063ab0c/fayo-push`。Git 基线 `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab`；本工作区继承的未提交改动保持不变。本专项未暂存、提交、部署或实际外发。

## 改动范围

- `V6_BO/src/server/assistant-snapshot-sources.js`：已有盘面、学习结束事件、模拟账户风险归档的纯读取投影，以及封存来源身份、版本、摘要的逐项复核。
- `V6_BO/src/research/dabanke-review.js`：增加同步只读 `originalRecord(day, mode)`；盘中读取原采集器内存事件，收盘每次读取当前原文件，保留其他消费者的 `peek` 缓存语义。
- `V6_BO/server.js`：仅 `investmentAssistantSnapshot` 与 `reviewInvestmentAssistantEvent`。前者从原 reader 取资料；后者在原 policy 已批准之后，按原 reader 再次核对最终正文采用的来源。
- `V6_BO/src/server/risk-workbench-runtime.js`：增加只读 `originalObservations`，使用原 lifecycle reader、原主实例权限、有效账本及 accountEpoch；读取期间权限和账本变化即拒绝。
- `V6_BO/src/core/investment-assistant-center.js`：原盘面分布按客观计数展示，模拟账户风险明确标识账户；来源封存只随最终实际保留的正文条目进入 scheduled report。
- `V6_BO/tests/assistant-snapshot-sources.test.js`：24 项原 snapshot、center、scheduled report、原风险归档、真实盘面 reader、真实 runtime 与原队列的隔离用例。

## 已接通的原始资料

| 资料 | 原入口 | 保留的事实与时点 | 不据此赋予的权限 |
|---|---|---|---|
| 盘面分布 | `dabankeReview.originalRecord` | 原交易日、原报价时间、实际取得时间、来源、版本、涨跌平及覆盖范围；盘中原内存事件与收盘当前持久原档分别读取 | 不生成市场情绪判断，不授权发送或交易 |
| 学习任务 | `learningOperation` | 终态、真实 startedAt/finishedAt、完成当时登记结果及本轮新增 | 不以 GET 重新计数，不视为成熟样本/胜率/策略批准 |
| 模拟账户风险 | 原 risk lifecycle `read` | accountEpoch、原风险事件/版本、原 sourceAt、归档 lastSeenAt、原风险事实 | 不把人工持仓标记当券商接入，不运行新估值/研究/tick，不改变独立风险门禁 |

未知、损坏、未来时间、同源口径冲突和无原始时间的记录仍留空。旧资料保留原日期。人工持仓仅继续用作用户已有订阅范围，不能凭编辑时钟产生风险事实。

## 修前、修后证据

1. `before.tap`：初始 9 项来源消费者反例，3 通过、6 失败；对应修前源码保存在三个 `.before` 文件。修前 snapshot 的市场、学习、持仓风险未接入。
2. `after-first.tap`：首次实现的两处失败来自隔离盘面 fixture 错把 11:34 当作原盘中记录有效时间；修正 fixture 为真实允许的 11:29，未放宽原时段校验。`after-second.tap` 为 9/9。
3. `related-first.tap`：扩展到 14 项来源场景及已有消费者后，109/109。
4. `related-second.tap`、`source-third.tap`：最终出队反例新增时的测试接线偏差分别为缺少真实 wrapper 订阅授权，以及误把队列已有持久 `sending` 状态断言为 `queued`。只修正隔离测试 wrapper/预期，保留原 runtime 与原队列状态语义。
5. `recheck-before.tap`：保持新的真实来源接入，仅替换回修前 `reviewInvestmentAssistantEvent`，3 个最终消费者反例均失败：原记录替换后仍进入隔离 sender、学习事件替换后仍进入隔离 sender、伪造重复封存未拒绝。该日志中的 sender 是本测试内数组回调，无网络或实际外发。
6. `related-final.tap`：8 个关联文件，116/116，失败/取消/跳过均为 0。
7. `source-final.tap`：加入修前 reviewer 重放选择器后，最新来源专项 21/21，失败/取消/跳过均为 0。
8. `static-check.txt`：5 个改动 JavaScript 文件的 `node --check` 与定向 `git diff --check` 均退出 0。

第一轮关联命令（工作目录 `V6_BO`）：

```sh
TZ=Asia/Shanghai node --test --test-reporter=tap tests/assistant-snapshot-sources.test.js tests/investment-assistant-center.test.js tests/investment-assistant-report-preferences.test.js tests/investment-assistant-news-recheck.test.js tests/assistant-candidate-merge.test.js tests/assistant-weekly-runtime-integration.test.js tests/risk-workbench-runtime-notifications.test.js tests/risk-workbench-runtime-isolation.test.js
```

## 独立复核后的两项修正（当前冻结版本）

第一轮全量由主任务执行完毕后，针对独立审阅已复现的两个边界作最小修正。没有把第一轮绿色回归当作这两个边界已经通过。

1. **真实收盘原档重读。** 原 `peek` 会先返回 `days` 内的展示缓存，收盘文件被删除或替换后仍可能返回旧对象。现新增同模块内 `originalRecord(day, mode)`，使用原路径、原文件大小/格式/时点校验；盘中只返回原采集器内存事件，收盘每次只读当前文件，失败不回缓存。`peek`、原采集/持久化、持久化失败时的原展示行为均保留。实际 snapshot 和最终 reviewer 均改用新只读入口。
2. **同源同时间多风险逐项覆盖。** 两个独立账户风险可具有相同 source/sourceAt/receivedAt/tradeDate，最终正文仍需要各自的 receipt。检查从“存在一份匹配”改为按多重集合逐份消费匹配，数量和每份来源均必须完整；不能删掉第二份 receipt 来逃避第二条风险的变化。市场两条事实共享同一个来源对象，最终原 Set 仍只有一条对应引用，不产生重复凭据要求。

证据与当前结果：

- `readback-before.tap`：真实原 reader 与真实账户/lifecycle 的 3 项新增验证，1 过、2 败。盘中合法原内存事件正例原本通过；暖缓存下删除收盘文件、同源同时间风险漏一份 receipt 的两个反例原本失败。
- `readback-related.tap`：当前 10 个关联文件 **133/133 通过**，失败/取消/跳过均为 0；包含当前来源专项全部 24 项，以及原 `dabanke-review` 和 `market-workspace-refresh` 回归。
- 真实暖缓存用例分别覆盖原收盘文件删除、同 revision 内容替换、revision 替换、未来时点；同时检查下一次 snapshot 采用当前原档或保持未知、原 `peek` 仍保留其原缓存、读取不采集和不调用 onChange。
- 真实盘中用例从原 `refresh` 的隔离请求进入原采集器，后续 snapshot、初审和队列出队没有额外请求或新文件，原报价/取得时间不变。
- 真实账户/lifecycle 用例验证完整两份来源可批准到隔离队列、漏一份立即拒绝、第二条原风险变化后旧队列撤销。
- `readback-static-check.txt`：当前 6 个 JavaScript 文件语法检查与定向 diff 检查。
- `frozen-manifest.json`：当前源码/测试及所拥有 server 函数的摘要；第一轮冻结摘要另存 `frozen-manifest-first-pass.json`。`owned-context-review.diff` 包含本专项最终完整变更。

当前可复制关联命令（工作目录 `V6_BO`）：

```sh
TZ=Asia/Shanghai node --test --test-reporter=tap tests/assistant-snapshot-sources.test.js tests/dabanke-review.test.js tests/market-workspace-refresh.test.js tests/investment-assistant-center.test.js tests/investment-assistant-report-preferences.test.js tests/investment-assistant-news-recheck.test.js tests/assistant-candidate-merge.test.js tests/assistant-weekly-runtime-integration.test.js tests/risk-workbench-runtime-notifications.test.js tests/risk-workbench-runtime-isolation.test.js
```

这两项修正的待测/未做范围：第二轮全量、静态总门禁和隔离启动由主任务统一执行；未接网络重采集，未写生产档案，未发送真实通知，未改第一份规则合同及审批适配器，未部署。仓库外独立验收脚本和其实际结果由复核代理交付主任务。

## 最终发送边界

正文条目通过分类、订阅范围和字数预算后，才收集对应来源封存。剔除的来源不保留隐含依赖。原 policy 初审与每次原队列出队复核均重新读取采用的原记录；版本变化、同版内容变化、缺记录、未来时间、学习事件更换或账户 epoch 更换会撤销。删除必要封存或来源 marker 也不能绕过复核。

来源封存是资料一致性校验，不是业务审批。真实原 policy 缺最终摘要审批时仍不能发送；`authorizesDelivery`、`canTrade` 不因此改为真。测试中唯一允许路径使用显式隔离 policy 与原队列的本地回调，只验证消费者复核和既有 `queued → sending → gateway-accepted/revoked` 语义；`receiverConfirmed` 始终为 false。

不在本专项内宣称完成：第一份规则合同、最终正文用途审批、原定时策略批准、真实设备回执、生产部署和持续行情认证。全量回归及上线状态由主任务统一记录。

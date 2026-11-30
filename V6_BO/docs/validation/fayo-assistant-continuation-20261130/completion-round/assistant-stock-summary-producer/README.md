# P14/P15：空结果摘要补齐原助理偏好与私密提醒检查

## 最终补丁

[stock-summary-producer.patch](stock-summary-producer.patch) 是相对于已冻结 P08 `77fd61ec52375993d17c75e5cbc447457276101de6f0165b243d3cf02b5bc40c` 的纯增量，不重复第 33 项或 P08 已交付差异。基线 server 为 `1a5b91493fb6ad6d7bb3c57db84e9640211da65565ac5dd0da55451201be86e3`。

最终补丁 SHA-256：`83bbfdac7f1eacf19c7aa4b98113d4b60fa6fbde9ce562560129fd2ab4774f82`。已在 root 当前工作树只读 `git apply --check` 通过；本代理只编辑独立 `outcome-consumer-worktree`，未向 root 直接写源码、提交或发布。

只含三个文件：

- `V6_BO/server.js`：两个 options fallback、9:20 preview 的空分支，以及经 root 额外授权的原 `pushAll` 检查顺序。
- 新增 `V6_BO/src/server/assistant-stock-summary-producer.js`。
- 新增 `V6_BO/tests/assistant-stock-summary-producer.test.js`。

P13/P17/P28、原 first-specialty rules、已有非空行的报价/新闻审核均未修改。

## 已证实的三处缺口

| 原入口 | 原 fallback | 新实际接线 |
|---|---|---|
| `nextPlanNewsOptions` | `picked + relay` 为空直接 `{private:true}` | 原 `nextplan` 全局空结果摘要经 stock-summary 偏好与快照 guard |
| `auctionSendOptions` | 消息没有匹配的原 `strong/ztInfers` 行直接 `{private:true}` | 原 auction 摘要经同一窄 guard；没有制造推荐行 |
| 原 9:20 preview | `reviewedRows(au.strong)` 为空直接 `{private:true}` | 该空分支直接接 guard，不强行改成推荐消息 |

修前三个入口在保存 `enabled:false` 后，均实际通过原 builder/options、`pushAll`、原 private queue，调用了隔离的 raw `feishuProbeSend`。这是真实发送链分支复现，测试没有接真实 Feishu。

## 现在的行为与边界

三个原调用点显式选择 `next-plan-empty`、`auction-summary`、`auction-preview-empty`；不按正文标题猜用途。guard 复用原 `assistantSubscription` 的 stock / summary 语义，消费已保存总开关、stock 类别与订阅模式。自动竞价和 preview 中实际出现原 `globalLeader/sectors` 来源资料时，还消费 sector 类别；手动历史证据不足说明不把未呈现的板块来源强加为消息范围。

这些全局空结果摘要没有完整的个人/行业范围，不能因消息里出现某个持仓代码就成为“只看持仓”结果。`custom` 和未保存 assistant 配置的旧用户正对照保留；其余不能由原范围证明的模式拒绝。没有把空结果升级成机会，没有新增 level、rule approval、P0 或 TTL。

options 构造时即绑定当时已保存配置状态，防止“构造 options -> 删除设置 -> pushAll”重新当作旧用户放行。初次检查与每次出队都复查当前配置及原 `np/auction` 快照指纹；原快照被替换或内容改变则拒绝。指纹只用于进程内绑定，没有新账本或来源可信性证明。原主实例/manual 资格、私密 channel、quiet、额度、news/quote 与 transport 仍由原发送路径管理。

**`auction.globalLeader` 保持“来源记载、非个股推荐”。** 没有为它补 quoteAt、price 或 recommendationRows；原观察资料不会获得虚构的 15 秒报价到期。真实反例证明同一来源记录排队 3 分钟后仍按原观察语义发送；有原推荐行的分支继续用原报价/新闻门禁。

原 preview 的 9:20:30–9:25 窗口、10 秒原 timer、busy/day 锁和 unknown 结果占位保持。没有新 timer、重试后台或日锁释放。源中原正文与选股排序保持，未借本修复改写内容或去掉证据。

## 后续发现并修复的编辑者 SSE 残留

首版仅用 `opts.beforeSend` 已挡住 private transport，但原 `pushAll` 先发编辑者 SSE，再做该检查。实际 probe 显示三个 saved-off 分支均为 `privateTransportCalls:0 / privateSseEvents:1`，见 [sse-before.json](sse-before.json)。不能用首版 20 项通过宣称全部通知边界已经关闭。

在 root 授权后，将原 `publicQuoteOptions`、`_newsReviewBeforeSend`、`_newsBeforeSend` 定义原样前移到 quiet gate 之后、`queuePushedStockObservations` 与 SSE 之前，并对私密消息先执行原 guard。初次拒绝现在不会先生成编辑者提醒或 push-attempt 捕获；原占位退回机制照常处理。原私密入队检查、每次队列尝试检查继续保留；原副本 terminal true/SSE 分支未修改。

相同 probe 修后全部为 `privateTransportCalls:0 / privateSseEvents:0`，见 [sse-after.json](sse-after.json)。没有改用途分类、凭据通道、批准机制或安全通知类别。

## 修前、修后与关联验证

| 阶段 | 精确结果 | 日志 |
|---|---:|---|
| 三处 fallback 的初始实际发送链反例 | 6/20，14 败 | [before.tap](before.tap) |
| 首版偏好/快照 guard | 20/20 | [after-first.tap](after-first.tap) |
| 首版关联 sender/news/stock/transport | 138/138 | [related-first.tap](related-first.tap) |
| 原 signal-condition producer 独立关联 | 13/13 | [source-related.tap](source-related.tap) |
| 加入 3 个实际 SSE/意图捕获反例，顺序修复前 | 20/23，3 败 | [sse-before.tap](sse-before.tap) |
| 当前 23 项专项 | **23/23** | [sse-after.tap](sse-after.tap) |
| 最终 producer/sender/news/private queue/原条件组合 | **154/154** | [related-final.tap](related-final.tap) |
| 不重叠原 capability、自有 F49.3 风险、OTP delivery/status | **23/23** | [private-authority-related.tap](private-authority-related.tap) |

最终两组失败、取消、跳过均 0。初始 6 个通过正对照、首版 20 与最终 23/154 重叠，不相加为新功能数。原失败全部保留。首版不含 SSE 修复的补丁保存在 [stock-summary-pre-sse.patch](stock-summary-pre-sse.patch)，只作过程记录，不能当最终候选应用。

新用例复用已有 recommendation-delivery 的实际 sender/queue harness，加载实际 builder、options、preview timer、真实 `pushAll` 与 private queue；raw transport 被隔离，未联网。包括关闭/类别/范围、构造后删除、排队中撤回、快照替换、custom/legacy、globalLeader 观察、有行原审核、未知回执和初次 SSE veto。

最终两组命令，工作目录为独立工作区 `V6_BO`：

```bash
node --test --test-reporter=tap tests/assistant-stock-summary-producer.test.js tests/recommendation-delivery.test.js tests/news-final-recommendation-gate.test.js tests/assistant-stock-producer.test.js tests/feishu-server-transport.test.js tests/signal-condition-producers.test.js
node --test --test-reporter=tap tests/assistant-send-authority.test.js tests/fayo-f493-risk-notice-authority.test.js tests/otp-delivery-behavior.test.js tests/otp-delivery-status.test.js
```

`node --check server.js`、新 helper 语法及 `git diff --check` 通过。精确源/日志/补丁摘要见 [validation.json](validation.json)。没有运行全量或浏览器；当前 root 组合与正式 CI 由 root 单独验证。

## 原任务映射与回退

本轮是原 **18 个性化设置** 在 P14/P15 三个 fallback 上的必要接线，并保留 **15 原定时推送、19 私密通道、28 失败/unknown 处理** 的原边界。不是所有 99 清单项已迁移，不是第一份 catalog/H01/TTL/稳定消息身份已交付，也不等于全部 36 项或真实手机接收完成。

回退仅代码；本补丁无持久化迁移或新账本。退回将恢复三处 saved-off 消息绕过及私密 guard 拒绝前先发 SSE 的行为，因此在用户已关闭订阅时应保留兼容限制或停该通知。不得删除配置、原报告或原私有卷模拟 legacy 兼容。前述 strict outcome、archive/index 绑定与私有数据卷约束继续有效。

未访问凭据、生产私有数据或真实网关，未实际外发、提交或部署。源已冻结，root 接手统一集成。

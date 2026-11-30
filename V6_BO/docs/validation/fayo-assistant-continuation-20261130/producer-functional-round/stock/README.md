# 共用结构化股票 producer 偏好复查

本轮父 HEAD：`28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`。修前对照是本功能轮已包含 P03/P12/paper 的工作树 server 快照 `server-before.js`，不是把该未提交工作树当作原 HEAD 文件；精确摘要见 [validation.json](validation.json)。原 `server-before.js` 快照留在本轮 scratch 验证目录，不随本交付目录复制。

## 已接通的范围

唯一入口是原 `V6_BO/server.js#pushAll`，新增被实际调用的 `src/server/assistant-stock-producer.js#createStockProducerGuard`。只在原 `prepareRecommendationDelivery` 返回 `ok:true` 且类型为以下之一时增加偏好限制：

| 原 delivery 类型 | 使用的原范围 |
| --- | --- |
| `intraday-recommendation` | 原已验证的 `recommendationRows` 及原 `delivery.newsRows` |
| `historical-trigger-observation` | 原已知触发时点的冻结 `recommendationRows`；不更新其原时钟 |
| `dated-stock-observation` | 原已通过新闻复核的冻结 `delivery.newsRows` |

这覆盖 P01 外围/板块联动、P04 盘中候选/哨兵、P06 复盘/一进二/连板/竞价等实际携带这些结构化输入的路径，也与原 P03 自己的 guard 合取。原静态 99 点清单仍固定 cdcb，不宣称整组 producer 的每个分支已迁移。

没有按标题、股票代码或 force/manual 推断 producer。原持仓/风险工作台/计划风险、安全验证码等不具备这些 delivery 类型的消息保持原独立链路；有效助理 capability 仍先经过原单次 claim 和当前 policy 复核，并继续由自己的 beforeSend 控制。伪造或失效 capability 在原入口已经拒绝，不能通过共用 helper 绕过。

## 行为与边界

- 未曾保存 `investmentAssistant` 时执行真实 guard 并保留旧偏好行为。明确保存 disabled 或关闭 stock 会拒绝这些已识别股票消息；缺失读取器或配置校验异常不会默认放行。
- 个人模式读取当前原持仓/自选，核对冻结行及整条正文可绑定的证券范围，包括额外代码和已知股票名引用。公开通道不得借个人模式读取私密范围。
- 行业模式要求每个正文证券都有原冻结行的行业依据，所有原行业以及正文明确行业均属于订阅；不从当前市场投影为缺失的原行业补证据。
- `important-opportunities` 缺真实独立机会等级，返回 `approved-opportunity-level-unavailable`。`risk-only`、`market-summary`、`ai-research` 与这些原股票类型无法证明匹配，返回 `stock-mode-evidence-unavailable`；不把分数、概率或 caller 的 approved/level 字段变成批准。
- P06 部分正文只显示股票名、同板 peers，原行未封存完整额外身份。在 holding/watchlist/industries 等受限模式下，只要原主行代码未出现在实际正文，就整条拒绝 `rendered-symbol-scope-unavailable`。这需要对应 renderer 后续封存完整引用身份；当前不猜名字、不过滤一部分正文后批准剩余部分。custom 仍按 stock 开关收窄原路径。
- 一条消息见过已保存配置后，该配置消失不能退回 legacy；拒绝对本次尝试保持。
- 原 `beforeSend` 与新偏好检查合取，在原回调后再次读取当前配置/个人范围。Promise 同步拒绝并吸收 rejection。
- 原回调可能推进报价时钟或使新闻失效，故完成回调及偏好检查后再执行同一个原 `_newsReviewBeforeSend`。没有复制新闻判断、延长 15 秒报价或创造 TTL。
- 初始偏好拒绝发生在消息额度之前，仅退回原 undo/modDay handles。进入原 sender 后，明确未发送沿原结算；I/O unknown 继续保留消息和事件占位，不自动重试、不公开兜底。

原普通额度、手动权限、副本限制、私密/公共目的地、新闻门禁、队列和同机器人 1200 ms 调度保持。helper 没有 A/B/C 分类、P0 授权、发送器、第二账本、定时器或配置存储。

## 变更文件

1. `V6_BO/server.js`：仅本代理拥有的 `pushAll` 新共用 guard 及原 `_newsBeforeSend` 合取段。
2. `V6_BO/src/server/assistant-stock-producer.js`：新增被消费的共用小模块。
3. `V6_BO/tests/assistant-stock-producer.test.js`：新增 32 项。

本阶段没有修改任何既有测试文件、P03/news/paper producer 段或第一份规则。原 P03 已修复的真实 enqueue 路径和全部断言直接通过。

## 对照及验证

| 日志 | 实际结果 |
| --- | --- |
| `before-final-27.tap` | 最初 27 个真实 sender 用例：8 过、19 败 |
| `after-first.tap` | 首版 27/27 |
| `source-boundaries-before.tap` | 两个确定回调后时序漏洞：0 过、2 败 |
| `final-source-probe-before.json` | 公共 current 报价变为 16 秒、私密 dated 新闻变 unknown 后，原错误路径分别实际进入隔离 gateway 一次 |
| `related-final.tap` | **32 新增 + 250 原关联 = 282/282，0 失败、0 跳过** |
| 语法 / diff | server、helper、新测试 `node --check` 及独占路径 `git diff --check` 通过 |

最终完整定向命令（工作目录 `V6_BO`）：

```sh
node --test --test-reporter=tap tests/assistant-stock-producer.test.js tests/recommendation-delivery.test.js tests/news-final-recommendation-gate.test.js tests/assistant-send-authority.test.js tests/assistant-intraday-producer.test.js tests/assistant-paper-producer.test.js tests/news-producer-dispatch-recheck.test.js tests/private-risk-feishu-delivery.test.js tests/phase4-private-notification-freshness.test.js tests/feishu-server-transport.test.js tests/dashboard-push-correctness.test.js tests/production-signal-evidence.test.js tests/runtime-trace-integration.test.js tests/fayo-r-adjacent-private-delivery.test.js tests/c-risk-delivery-review.test.js
```

早期 `related-first.tap` 139/139 与 `transport-related-first.tap` 141/141 合计 280 是首次阶段数；最终使用上表 282。最早 `before.tap` 中手动用例还被副本原 gate 拦住，已改成原主实例上真正获准的 manual/force 以隔离偏好缺口，正式修前数字仅使用 `before-final-27.tap`。

测试执行原 pushAll、原推荐/新闻复核、私密/公开队列、原消息额度以及原 capability 实现。供应源、时钟、个人状态和 gateway 均为明确隔离替身；没有真实外发、用户资料或设备接收证明。拒绝 Promise 在严格模式的独立进程中验证。

## 冻结及后续

本代理运行代码和测试已冻结，精确文件/`pushAll` 段指纹见 [validation.json](validation.json)。独立只读复核已完成，审查范围内没有未解决的确定缺陷；[两条实际 pushAll 组合 probe](../review/shared-stock-review.json) **2/2 通过**，源码指纹与本轮记录一致。

第一条证明公共与邮箱路径在第二次原回调将新闻改为 unknown 后均不发送，消息额度为 0，原股票与模块句柄各释放一次；第二条证明公共路径网关结果 unknown 时只调用一次、无重试，消息额度保持 1，原句柄不释放。独立复核没有重跑全量，也不代替真实网关或设备接收。

没有跑全量、提交、合并或部署。此层完成共用原股票路径的订阅约束，不等于第一份正式规则、真实 source-review、批准 TTL、稳定归属或 H01 合同已接通。全组冻结全量和新精确 CI 由 root 统一执行，不能移用 candidate4 的旧绿灯。

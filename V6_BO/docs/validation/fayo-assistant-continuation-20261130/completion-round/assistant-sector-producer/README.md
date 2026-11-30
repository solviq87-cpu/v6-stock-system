# P04 无个股板块观察：独立工作树候选

## 准确基线与交付方式

独立工作树 `/workspace/scratch/0b55d9319a70/sector-observation-worktree` 以 `28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2` detached 创建，随后应用 root 当前 9 个已跟踪运行/测试改动，并复制本轮 9 个新增运行/测试文件；含 reference-integration-quality VM 真实依赖修复。未复制文档。

在本候选新增任何代码或测试前，逐项读取 root 的 `validation/producer-functional-round/frozen-source.json`，**3573/3573 文件 SHA-256 匹配**，无差异。正式基线指纹为 `8e4a506d0a1b3c2002cab0ea6de400cf1e941b194a69a902ec5c5097999a86d8`。[baseline-root-freeze-comparison.json](baseline-root-freeze-comparison.json) 是逐项比较回执；[baseline.json](baseline.json) 中的 `75017...` 仅为 base＋恢复补丁＋18 个改动文件的增量摘要，不是另一份运行源码基线。

交付 [sector-observation.patch](sector-observation.patch)。只包含：

- `V6_BO/server.js` 的原 `sectorSurgeSentinel` 及其原观察窗口；
- 新增、被该原分支直接消费的 `V6_BO/src/server/assistant-sector-observation-producer.js`；
- `V6_BO/tests/assistant-sector-producer.test.js` 的 16 个真实入口用例。

针对原基线 3573 个文件的最终比较，只有 `V6_BO/server.js` 有本补丁增量，另外两个是新文件。root 工作树上只执行了 `git apply --check`，通过且**未应用**；独立工作树 `git apply --reverse --check` 也通过。没有提交、合并、部署、HTTP/浏览器运行或真实外发。

## 行为

原 `sectorSurgeSentinel` 有合格 picks 时，保持原 `recommendationSendOptions(picks)`、共用 stock guard、15 秒报价及新闻门禁。只在 picks 为空、实际正文为单一板块事实观察时，增加保存的 assistant enabled、sector 分类及 mode 约束。

未保存设置的旧用户仍执行实际 guard，并沿原允许路径发送；已经保存的关闭、类别关闭或不匹配范围拒绝发送。custom、market-summary、匹配的 industries-only 可保留原消息。holdings-only、watchlist-only 缺少正文内可证明的个人证券关联时拒绝，不读取私密持仓来猜关联；重要机会、风险、AI 研究模式也不能把该板块观察改成对应用途。一条在途消息已见过保存配置后，该配置消失不能退回旧用户兼容。

每个代码的本机首见事件仍是原 `{code, at}`，但同时保存原供应源行的不可变副本及原对象引用。**原 factEvidence.observedAt 与本机首见 at 分开保留**；不改写供应源时间。触发时只绑定实际构成该正文的入选事件，例如第三个代码使门槛成立时，只绑定当时三条，第五个随后出现的无关记录不污染本条正文。

发送前再次核对当前保存配置、原私密权限、原日与原 10 分钟观察窗口、同一原事件引用、原来源 ready/日期和原对象内容。事实用途复用 `reviewRecommendationEvidence(..., purpose: fact-broadcast)`，分别核原首见时点与本次发送时点；不复制另一套新闻或报价判定。缺来源证据、未来/冲突事实、原对象被改写、当前来源不可用或原窗口已失效均停止原发送。原文由封存 notice 交给同一个 pushAll／私密队列；不新增发送器、计时器或持久账本。

原 10 分钟是本机观察窗口，**不是新的批准 TTL**。原事实可用性不等于独立 source-review、策略批准、P0、机会等级或第一份目录准入；H01 未绕过。

## 同一生产者原去重缺陷

独立审查发现当前准确基线中已有标题错配：实际正文为“板块观察 · 板块”，原 pushedToday 只匹配“板块暴动 · 板块”。这不是本补丁改标题引入的缺陷。root 已授权在同一个 P04 补丁中补必要保护。

现只兼容原/现两种板块标题，并要求板块名完整匹配，避免“银行”误匹配“银行地产”。原 pushedToday、pushIsOutStatus、原日期判据与历史流水均不改写；网关受理和结果未知在重启后仍保持占位，前一日与明确未发送的记录不误阻断当天允许路径。

[reviewer-restart-before.json](reviewer-restart-before.json) 记录独立第二 VM 反例。审查者在修复前已确认其余新 guard 范围无确定问题，随后切回 root 的远端 UI 复核；最终标题修复由本候选对应真实入口测试验证，未声称独立审查者重跑最终补丁。

## 实际验证

| 阶段 | 结果 | 日志 |
|---|---:|---|
| 首批 13 项真实原 sentinel→pushAll→私密队列，修前 | 5 过、8 败 | [before.tap](before.tap) |
| 初版 13 项修后 | 13/13 | [after-first.tap](after-first.tap) |
| 初版与原 stock/fact 关联 | 62/62 | [related-first.tap](related-first.tap) |
| 使用生产时区、原 pushedToday 和第二 VM 的去重反例，原基线 | 0/3 | [dedupe-before.tap](dedupe-before.tap) |
| **最终关联** | **16 新增 + 49 原关联 = 65/65，0 失败、0 跳过** | [related-final.tap](related-final.tap) |

最终命令，工作目录 `V6_BO`：

```sh
node --test --test-reporter=tap tests/assistant-sector-producer.test.js tests/assistant-stock-producer.test.js tests/recommendation-evidence-review.test.js
```

三处修改文件均通过 `node --check`。运行结果、补丁与源码 SHA-256 见 [validation.json](validation.json)。没有跑全项目回归。

首次补去重用例时，夹具 todayStr 使用北京时间，而原 dayKeyOf 使用宿主时区；这两次诊断保留为 `dedupe-before-initial-clock-mismatch.tap` 和 `related-dedupe-clock-mismatch.tap`，不作为缺陷或通过证明。夹具随后明确执行生产 server.js 原本执行的 `process.env.TZ='Asia/Shanghai'`；正式 dedupe-before 和 related-final 才使用同一生产日期口径。原断言没有删除或放宽。

## 保留边界

原日内 `_secSurgeFired` 触发后占位、普通 quota、静默、原私密通道和同机器人调度保持；此层不新造自动重试或释放未知结果。原日内标记仍沿原早置语义，本补丁不创建“重新开启即自动补发”的新流程。

未改 P18 开盘自检、风险、安全消息、其余 producer、第一份规则或 root 当前候选。没有把供应源记录称为交易所认证，也没有把隔离网关称为真实设备接收。root 后续应用补丁后仍需自行登记新精确候选的必要集成验证。

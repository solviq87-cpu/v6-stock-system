# 原队列合法续审补充合同 v1

规则版本由 `2026-11-30.2` 升至 `2026-11-30.3`，schemaVersion 仍为 1，157 个原范围、流程和优先级条目不变。受影响调用方是原投资助理定时报告运行器、规则桥、原推送台账校验及同源预览。验证码仍走独立安全队列。

原 `.2` 的 19 文件交付清单不改写。修改过的 6 个交付文件以确定性 gzip 保存于 `../validation/fayo-push-integration-final-20261130/original-rules/`；manifest 记录原字节和保存副本 SHA-256。测试逐项检查全部 19 文件的原始字节，另验当前 `.3` 指纹。

## 可信回调

`evaluatePushRules(input, options)` 增加可选的 `options.verifyReservationContinuation(proof)`，仅供后台原运行器的本次发送闭包使用。浏览器输入、配置字段、事实解析器、页面预览及 `buildRuleInput` 不能提供此授权。回调必须同步返回严格的 `true`；缺失、异常、异步或其他返回值均保留原重复拦截。

`proof` 是不可变的标量对象，包含 `schemaVersion:1`、规则版本、messageId、eventId、eventVersion、userId、accountId、payloadDigest、reservedStatus 和当前判定时间 now。只有完整台账中恰有一条同版本、同消息的 queued/unknown 投影时才请求核实；accepted、receiver-confirmed、其他消息及重复占位直接拒绝。

`unknown` 投影不构成恢复发送许可。运行器必须回读原权威存储，证明它实际仍是本次闭包创建的 queued/sending 记录，并与进程占位的序号、正文指纹、账户归属、来源、规则版本和有效期完全一致。真实 unknown 记录及读回失败均拒绝。sending 的保守历史投影仍是 unknown，未被修改成“失败”或移出台账。

运行器在首次准入后先写原台账，再创建有效的续审条件。发送及原队列每次出站前继续检查当前订阅、排期、权限代次、主实例、私密通道、事实及全部审核；回执结束后闭包立即失效。重启不重建旧闭包，也不重发旧占位。回读过程中权限改变或时钟倒退仍拒绝。

## 正文绑定与状态

规则桥把实际输入的 `payloadDigest` 写入 policy 的 `reviewDigest`，并保存明确的 `ruleSetVersion`。原记录读取兼容没有这些字段的历史项，但历史项不能据此获得续审许可。最终复核必须返回相同摘要、规则版本、来源策略及账户范围。更改最终正文或引用证据，需要重新完成原审核。

回退兼容边界：较旧的严格台账读取器不认识新增 policy 字段。回退前须给旧代码保留这些字段的读取兼容，或以只读方式保全当前完整档案并停止发送；不能删字段、删记录或恢复旧卷来让旧校验通过。

输出仍为决策结果，`canExecute:false`、`deliveryVerified:false`、`requiresFinalRecheck:true` 不变。规则支持续审不证明生产事实、时效批准、正式发送或设备实收已经通过；readiness 的这些状态继续独立显示缺项。

回归命令：在 `V6_BO` 运行 `node --test tests/assistant-active-reservation.test.js tests/assistant-installed-catalog.test.js tests/assistant-catalog-rule-adapter.test.js tests/investment-assistant-runtime.recovered-subset.test.js tests/assistant-dispatch-index.test.js tests/push-rules-*.test.js`。另执行真实 HTTP 设置及状态检查 `node --test tests/investment-assistant-http.test.js`。

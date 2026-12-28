# MD30 与 C38 独立复核

检查 #1148 的 7aed707 后工作树。审查时 Git blob 分别是 `V6_BO/server.js` bcd81b73aaca2503624e13099c5d5b1e8605cb52、`src/core/monitor-capacity.js` 013b42393cab67f6067f3750a0d6ae2c43cd5b20、`tests/monitor-capacity.test.js` f3bfaf7220e01470ddc97f08fb82ed0cbcbe105e。后两者路径相对 V6_BO。

Node 22.24.0 预载拒绝 net.Socket.connect、dgram.Socket.send 及 global.fetch 的钩子，执行 `node --test tests/monitor-capacity.test.js`，33 项均通过，无取消、跳过。行情由原测试替身供给。未访问外部供应商，未实发。

- 用例 31 的普通提名和缺 f22 提名均复核在途名册失验、换版、同摘要同规模换成员及名册撤回。策略不接收该股票，公开观察数为零，包含明确拒绝与有效形状回包同时到达的场景。原请求分母仍保留。用例 32 检查无名册下的公开提名撤销及独立席位。
- 用例 3、21、22、29 复核私有观察和手工持仓边界。tick 的 originalMembers 与 discoveryNominations 只为当轮提名使用，monitorCoverage 输出计数、比例与时间，公开 marketMoves 只取公开席位。未发现新增私有代码进入公开回执的证据。
- 当次审查的 300 秒观察续期另有静态边界。createSpeedObservationContinuation.observe 会校验当前摘要和规模，但 eligibleProbeRecord 使用计划时 batch.rosterCodes。若名册在同摘要、同规模下替换集合，需另核续期成员。未证明真实名册支持这样的变更。该路径本身不授予策略执行权限。

独立审查不证明逐股物理请求在发现后才发出，也不证明盘中覆盖率。签收增量 0。

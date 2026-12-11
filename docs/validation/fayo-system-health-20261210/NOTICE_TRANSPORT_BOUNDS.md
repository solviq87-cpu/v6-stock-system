# 正式通知物理请求边界修复

唯一认领：[AUD-NOTICE-TRANSPORT-BOUNDS-01](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7609620554)，C修复、A独立反验。基线dev `477382d8c684d6ce09c6d9f11ea6591a5fd31899`，继承#994行情、#995离线预检及已有有效证据，不重复开发网关。

## 实际缺陷和改动

原 `server.js` 的 `feishuSendOnce`、`feishuProbeSend` 对响应无限拼接；socket空闲超时不包含DNS/连接前无socket阶段，持续碎片也可保持存活。原队列25秒看门狗只结算unknown，不终止底层请求，后续发送可能与遗留I/O重叠。这是准确原函数、原队列的隔离反例，不证明生产已经发生该故障。

仅在两个原入口限制响应为64KiB，保留公共15秒/私密8秒原预算并扩展为完整物理请求期限。取消时先锁定单次结果、清除期限、终止响应和请求；晚到end/error不得改成成功。成功/明确拒绝清除计时器，原解析器、签名、平台调度、优先lane、配额、授权、去重及策略门禁均保持。派发后的超时、超大响应和异常均为送达结果未知，不能释放原信号去重占位后自动重发。

## 有效验证

- 原测试fixture仅补实际请求销毁观察、可控碎片及原函数新增计时器注入，不mock业务结算。公共/私密各覆盖无socket、持续碎片、超大响应：旧代码6/6失败（期限内没有结算）；修复后6/6通过。实际后续独立事件可发送，原unknown不重试，晚到成功/错误只结算一次，成功后的计时器清空。
- `node --test V6_BO/tests/feishu-server-transport.test.js V6_BO/tests/feishu-signing-runtime.test.js V6_BO/tests/feishu-self-test-history.test.js`：54/54，零失败/取消/跳过；原签名与受保护HTTP历史真实fixture均保留。
- 额外原公共/私密64KiB精确UTF-8字节边界2/2通过，确认合法边界不被过早拒绝且清理计时器；这是新增边界，不重跑前述有效证据。
- 原feishuq、共享scheduler、安全lane、recommendation-delivery和private-send-audit五文件：42/42，零失败/取消/跳过；包含unknown配额/去重、明确限流重试、权限制动和独立安全lane。
- server语法通过；准确最终HEAD的完整CI/浏览器/覆盖按原门禁另验，不借本地定向检查冒签。

没有调用外部飞书、生产修改或真实交易，无新增依赖或费用。合成输入不是行情或业务送达证据；生产实际用户接收仍未知。

## 发布和回退

只有原 `V6_BO/server.js` 是运行变更；两个原传输入口须同批发布/回退，原配置和持久格式不变，全部旧/新增合法信号、通知记录与任务必须保留。原完整备份、18域隔离恢复、保新回滚、准确目标源码和唯一发布主体门禁继续适用，未部署。WorkBuddy v1.6.6网关维护直接继承，不改网关文件。

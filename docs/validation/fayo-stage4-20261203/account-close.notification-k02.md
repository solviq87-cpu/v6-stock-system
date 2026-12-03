# K02 续接：原通知结果的真实配置代次

缺陷 `S4-NOTICE-001`，归原第四阶段 K02。基线 `7717e5c2f4d9aa71c5c61af312d4ae47f55214d8`。此前定向核验已确认原队列会在发送前重新核验渠道/配置/主实例代次，但原结果档案没有保存实际那次 job 的非秘密绑定。本批补真实原接线，未将此前“已核队列门禁”误记为本项已完整交付。

总管将此批 `server.js` 写责任临时移交账户线；仅修改 `pushAll`/公私队列及回执相关段落。按协调要求只导入总管已保存 `06036d48223f082682d287d5d58fcef230f67f5d` 的 server/原 intraday 测试补丁，保留 K01 的未知涨跌幅、风险缺证和时效说明，不复制根交接/部署文档，也不回退其他功能。

新增 `src/server/feishu-delivery-audit.js` 是有界纯投影，无传输、队列、定时器、持久化、重试或授权能力。冻结绑定只含：

```text
deliveryAudit = {
  schemaVersion: 1,
  recipientClass: "private" | "public",
  channelRevision, authorityRevision, authorityEpoch,  // 安全非负整数，缺证 null
  capturedAt,                                       // 原捕获时点，缺证 null
  attemptCount, truncated, receiverConfirmed: false,
  events: [{ phase, attemptNo, at, gatewayStatus, queueOutcome, ...同一冻结绑定 }]
}
```

最多 3 次原实际 `sendOnce` 边界、8 个阶段。`attempt` 只证明调用原传输边界，不能认证网关受理、设备收到或交易所申报。`gatewayStatus` 只用于实际传输回调的 `receipt` 阶段；原队列 `settled` 仅有 `queueOutcome`，未尝试的本地拒绝不会被写成网关拒绝。状态为 accepted/rejected/unknown，未取得可靠时钟/版本保留 null。合法配置代次 0 仍是 0。

私密原 job 已冻结的 channelRevision/authority 是唯一来源；公开原 `feishuSend` 捕获的同一渠道/authority 随内部 job 进入原队列，原 adapter 只将原 text 交原发送器。保留直接 string 队列调用兼容，旧无绑定不伪造。发送前原配置/epoch、身份、原 15 秒、风险、配额及共享排程检查保持原样；重试次数、时机、选路、公私分界和状态含义均未改变。

异步回执绝不再查“当前设置”补旧值。`pushAll` 只在**原既有最终结果行**追加同一冻结 snapshot，调用原 `pushLog` → 原 `pushLogFlush`/加载 → 原受保护 `/api/push-log` 读回。没有另起尝试日志行、新状态或额外 fsync，500 条 cap 与原淘汰速度不变；旧正文、signalRefs、signalId、去重键、额度和重试不变。原私密 onReceipt 回调前先保留可信冻结 snapshot，回调改写其引用或抛错不能污染审计字段。没有新增可在出网边界执行的 audit hook。

白名单投影从不保存 botId、webhook、secret、设备 key、token 或个人接收者 ID；也不保存原响应正文/错误到新字段。原事件 ID 仍在原字段，不用配置指纹替换事件身份。旧日志缺字段继续表示未知，不按当前版本回填。私密结果沿用旧私密状态及原鉴权过滤，不新建可绕过过滤的日志状态。

## 真实路径与反例

原 `tests/feishu-server-transport.test.js` 执行生产函数、原 `feishuq`、共享 scheduler、原 HTTPS 分类器。仅 HTTPS、配置读者和确定时钟是隔离夹具，无真实发送。两条先失败反例：原 private 接受/public 超时已经发生一次传输，再修改当前渠道/主实例代次；旧程序实际 exit 1、2 fail，因为回执没有实际 job 绑定。修复后保留原 1/1/1 代次，绝不变成当前 9/10/8 等值。

新增持久路径实际执行原 `pushAll`、原 `atomicWrite`/pushLog writer、原启动加载代码及本地 HTTP `/api/push-log`，使用独立临时文件：

- 私密超时，onReceipt 覆写 audit 引用再抛错，原记录仍只有 1 行、保留原 signalRefs 与真实原 job 绑定；配额未退回，无公开或邮件回退。
- 明确公开的接受回执只写原公开结果行；私密旧日志仍无字段，没有借当前设置补代次。
- 原磁盘加载及 HTTP 读回字段完全一致、原去重键/合并数量不变，原文件字节不变、无额外发送；原鉴权谓词在注入角色边界下拒绝 viewer 返回私密日志。此局部 fixture 不冒充真实设备审批或生产登录。
- 原 429 受控重试有真实 2 次发送与不同 attemptedAt；同样的第一次拒绝后更换配置，原门禁阻断第二次出网，snapshot 只计 1 次实际尝试。
- 安全整数 0、缺证 null、冻结防修改、最多 3 次/8 阶段，以及未知时钟均有独立反例，不暴露额外输入字段。

## 命令与结果

同此前 `account-close.notifications.md` 的 24 文件通知组合，用 Node 22.16.0 执行，**349/349**；fail/cancelled/skipped/TODO 均 0。包含原公私签名、未知不重发、原持久恢复、配置变更、风险更正、原修复形态政策拒绝及 Bark/Web Push 隔离相邻路径。本批没有改变或启用 Bark/Web Push/SMTP。

```sh
# V6_BO，最低支持环境
/home/agent/.npm/_npx/5ca9cbacda008a4c/node_modules/node/bin/node --test tests/feishu-server-transport.test.js
# Node 22.16.0 在 PATH 中时执行原静态/语法/集成门禁
npm run check
```

Node **22.6.0** 原传输文件 **33/33**，实际 exit 0；原 `npm run check` 实际 exit **0**。完整原始 before、24 文件组合、22.6、check 日志均压缩在本目录，文件/源码 SHA-256 在 `account-close.notification-k02.json`。不是整仓 npm test 或整机验收。

新增生产依赖、定时器、日志行、flush 调用、前端静态字节均 **0**。典型序列化新字段测量：1 次尝试约 **977 字节**，3 次约 **2,001 字节**；这是有界结果元数据成本，不是测得线上 CPU/延迟或长时内存曲线。

**限制保留**：进程在原最终结果行产生前崩溃，没有完整尝试持久证据，本批不宣称写前日志、事务 outbox 或外部严格一次。原失败/拦截结果仍按旧落盘节流，历史保留仍受旧 cap；不能据审计缺失判断没发出，更不能自动重发。原 queued/attempt/settled 不认证手机送达，receiverConfirmed 始终 false。本批真实对外 **0 条**，无生产凭据读取/更改、用户账户改动或交易；最终准确组合 SHA 的全量、双端、生产/实机证据由总管统一验收。

回滚仅撤销此附加投影与消费者追加字段，保留原 K01 等已有效成果、合法新增 pushlog 与既有去重档案。旧读者忽略可选字段，不回滚数据或强行补旧配置代次。

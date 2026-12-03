# 第四阶段 K02/K03/K04/K05/K08：原通知消费者定向核验

本批在 `work/fayo-stage4-account-close-20261203` 继续，源程序基线为 `c9c0ad08ce992ca191241549b7837aae72dc1e61`。没有修改通知程序、生产配置、订阅、账户或发送权限；只在原测试末尾补两条 K04 反例断言，复用已存在的生产实现。未增加依赖、服务、定时器或推送渠道。`server.js` 和产品界面由总管/产品线负责，最终组合 SHA 与整机验收由总管重新绑定，本页不代替它们。

`account-close.notifications.json` 保存受核源码 SHA-256、分项状态、原始日志摘要及压缩文件 SHA-256。以下“定向核验通过”仅指本批实际执行范围，不等于 120 项完整验收、合并、上线或真实手机收到。此前各批测试不重复累加为本批成果。

| taskId | 原实现、消费者与入口 | 本批证据及结论 | 限制与下一步 |
| --- | --- | --- | --- |
| K02 | `server.js` 原 `pushAll` → `feishuSend`/`feishuSendPrivate` → `feishuq.js` → 共享 `feishu-transport-scheduler` → 原 HTTPS；`feishu-settings` 的私密主体确认；原 workspace 复盘通知配置代次 | 每次实际尝试重新核验原渠道 ID/签名配置/revision、primary 及撤权 epoch，排队后改机器人/密钥/代次/主实例会拒绝；私密失败不转公开或邮件；配置落盘/读回失败保留原配置。原 server 提取 fixture 真实执行这些函数，仅传输、配置、时钟为隔离夹具。定向核验通过。 | 发送范围只能缩小，测试不能授予新接收者。没有检查用户生产发送端/接收者。最终整机授权/配置继承另验。 |
| K03 | 原队列的不确定结果分类、`feishu-receipt`；`repair-pattern-delivery` 原持久研究档案；原 pushgov writer → `assistant-delivery-history`/`investment-assistant-runtime`；workspace 原通知租约档案 | 超时、断连、响应矛盾、已开始 IO 后抛错保持 unknown/unconfirmed；不会按“未发出”清空原预留。只有明确未发送且原规则允许时才能受控重试。原档案跨进程恢复保留 queued/sending/accepted/unknown/revoked 身份；迟到拒绝不能擦除未知或可信接受；旧预留不因切日重发。定向核验通过。 | 普通 `feishuq` 本身仍是有界内存队列，不借此宣称已实现覆盖所有生产者的事务 outbox。外部严格一次、真实接收端送达均不能由这些回执证明。 |
| K04 | 原 `enqueueIntraday` → 同类型/同股票缓冲 → `flushIntraday` → `buildAlertsReport` → 私密 `pushAll(signalRefs)`；原 participation 独立 milestone 身份 | 新增两条真实原生产者测试：同一股票不同策略类型及独立 signalId 均保留；五条/四只截断成四条/三只时正文与成员相符，遗漏股票不混入 refs。另一个原事件增强保留最高评分的冻结 ts/quoteAt/price；弱迟到记录和调用者随后污染不覆盖它。两处独立 mutation 分别令对应断言失败。定向核验通过。 | 原窗口内同股同类型的增强合并不是独立事件丢失；不能把测试人为生成的新 ID 当作原生产者已经拥有新事件语义。跨生产者的同类型独立事件仍依照其原身份模型。 |
| K05 | 原 risk-workbench 触发/清除与 receipt 历史、participation 事件；`repair-pattern-runtime` → `repairChangeMessage` → `assistant-repair-pattern-producer` | 风险更正/清除在入队后再核验原触发、账户 epoch、行情与配置；原接受记录、升级事件和旧更正分别保留，不将站内已看标为手机收到。修复形态原确认→撤回/候选、证据消失、过期与恢复事件可追溯，原消息 handoff 正确保留原 eventId、previousSignalId、时点和 correction 身份。部分覆盖，未强行放开。 | **`assistant-repair-pattern-producer.beforeSend` 明确返回 `assistant-policy-integration-pending`**：scope 匹配不等于统一 ad-hoc 规则/额度/静默/优先级审批，不能当作正式更正通知已接通。原测试中临时允许 producer 的调度场景只证明调度，不证明完整发送。未证明渠道支持编辑/撤回旧消息，不声称已撤回。需要统一通知政策负责人接原审批入口后另验，不新建发送服务。 |
| K08 | 原 `/api/test-push` POST、`/api/push-log` GET；原签名公私机器人 probe；`research-workspace-job` → `shortline/store.mjs` → `web-notices.mjs`/`bark-notice.mjs`；原页面内通知消费者 | 原 HTTP 自测与历史 fixture 实际运行鉴权、原私密 probe、分类器与 pushLog writer；viewer/副本/未配置在 HTTPS 前拒绝。公私原签名采用独立 Python HMAC 夹具核对。已有 Bark/Web Push 研究通知实现被原 workspace 消费，非空壳：固定合法端点、租约、撤销、配置代次、空/通用外部 payload、网关回执与手机确认分离均有隔离验证，没有启用新设备。隔离范围通过。 | 本批实际对外发送 **0 条**，手机证据 **未知**；没有读取现有 webhook/key/私密文件，也没有向真实 Feishu/Bark/APNs/邮件发送。SMTP 只核对私密不能回退邮件与公开消息最终检查，没有认证真实 SMTP 传输。原真实测试授权不扩大，现场由总管统一安排。企业微信无接入。 |

## 命令与结果

运行环境：Node `v22.16.0`，Linux 隔离临时目录、合成账户和明确标记的原字段夹具。传输以原函数最终 I/O 边界注入；`function-integration-notification-recovery` 另起真实进程并保留原 pushgov 私有临时文件。真实 HTTP 路由 fixture 在本地回环端口运行；不以 HTTP 200 代替业务状态、原档案身份或接收端回执。

在 `V6_BO` 中运行（`NODE=/home/agent/.npm/_npx/2ad0c2d1aba2dd61/node_modules/node/bin/node`）：

```sh
"$NODE" --test tests/feishu-server-transport.test.js tests/recommendation-delivery.test.js tests/assistant-intraday-producer.test.js tests/dashboard-push-correctness.test.js tests/repair-pattern-delivery.test.js tests/participation-push-integration.test.js tests/feishu-principal-binding.test.js tests/feishu-route-diagnostics.test.js tests/real-world-notification-facts.test.js tests/assistant-delivery-history.test.js tests/shortline-notice-faults.test.js tests/notification-delivery-view.test.js tests/feishu-self-test-history.test.js tests/function-integration-notification-recovery.test.js tests/c-closeout-notification-integration.test.js tests/repair-pattern-runtime-plan.test.js tests/repair-pattern-server-wiring.test.js tests/private-risk-feishu-delivery.test.js tests/phase4-private-notification-freshness.test.js tests/risk-workbench-runtime-notifications.test.js
"$NODE" --test tests/feishu-signing-runtime.test.js tests/feishu-config-rollback.test.js tests/shortline-web-notices.test.js tests/assistant-web-notices.test.js
```

两组分别 **281/281**（约 9.40 秒）与 **60/60**（约 5.80 秒），共 24 文件 **341/341**；fail/cancelled/skipped/TODO 均 0。其前 12 文件 173/173 仅作恢复基线，不再重复计数。日志为 `account-close.notification-targeted.tap.gz`、`account-close.notification-channels.tap.gz`；K04 单文件 30/30 另存。定向测试新增 2 条，不用测试数量充当功能完成率。

Mutation 只在短生命测试副本将读取到的原 server 文本分别替换一处：`codes: allCodes.size` → `codes: list.length`；最高评分比较 `>=` → `<=`。两次均只运行新 K04 两条，各为 1 pass/1 fail、进程 exit 1；对应新断言实际发现错误。没有改变原 `server.js`、门禁、阈值、正式断言或测试期望；副本已删除。原始失败日志压缩入本目录。

## 成本、回滚与验收边界

生产源码、前端产物、供应商请求和后台队列没有本批变化，因此新增生产依赖/CPU/常驻内存/网络及单文件静态体积均为 **0**。测试耗时不是线上延迟或长期运行证明。回滚只需撤销本批测试及本页证据，不修改配置、账户、原持久通知档案或合法新增数据。

仍需同一最终组合 SHA 的全量回归、完整后台、双端正式页面、自然交易日、正式发送端与物理 iPhone 回执。已有网关受理不等于锁屏送达，页面状态不等于已读；本批没有用户设备证据，不以隔离 fixture 冒充现场完成。K05 原统一 ad-hoc 政策未接通单列为程序接线剩余事项，不能归因于缺手机而掩盖。

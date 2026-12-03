# K02 安全入口范围及 #705 暂存同步修复交叉复核

本批只读复核原生产代码，不扩写 server 或安全通知，不新增敏感日志，不扩大授权。源程序 `9028bab7560396570bee4537245e5fe61237a9e7`；独立兼容候选为 #705 的 `594897db8d6d5ca5fabc793d257db55c59d27653`。下列是原 K02 及既有账户缺陷的范围澄清，不新计任务、缺陷或完成百分比。

## 原安全通知合同

| 原入口/消费者 | 真实已有绑定/门禁 | 原持久结果 | 未闭环范围 |
| --- | --- | --- | --- |
| `feishuSecurityQueue` → 原 `feishu-security-queue` → `feishuProbeSend`，供 `pushVerifyCode`/`privateOtp.issue` 使用 | 私密 lease 真正冻结 ID/secret、channel revision、原 authority revision/epoch；P0 独立有界 lane，重试 0；实际共享 slot 之后、挑战 isCurrent 回调之后，再核验同一 lease 和期限。结束清除 OTP 正文与 lease 引用。 | `pushVerifyCode` 原 pushlog 仅保留 `[验证码已隐藏]`、私密 channel、状态说明 note。`private-otp` 原 records Map 保存短期 HMAC digest/scope/deliveryStatus，状态接口只回 deliveryStatus/expiresIn；进程密钥/挑战不恢复为长期权威。 | 原 callback 只回 accepted/failed/blocked/unknown，未携冻结代次到既有持久结果。不能把此安全门禁验证写成“持久配置代次审计已有”。不为 K02 保存 OTP 码、digest、票据、个人ID或新敏感档案。 |
| 原 `/api/test-push` → 私密 `feishuProbe` → 原 pushLog | 原 editor、原私密目标/secret、authority 代次、共享 slot 与原 request guard；accepted/rejected/unknown 均真实分类，接收端未知。 | 已有原私密 pushlog status/detail，受原 editor-only `/api/push-log` 保护。 | 当前结果没有 K02 channelRevision/authority 代次；可选后续仅在**此原行**补真捕获投影，不能回调时读当前配置或伪造旧值。此次未修改。 |
| 通用 `feishuProbe` | 原 authority / slot / guard 与固定官方 HTTPS，raw gateway 回执。 | 通用函数只回结果，没有统一原持久记录。 | 无既有行不为凑覆盖另建日志；调用者的 recipientClass 必须由已授权入口显式给出，不能从目标 ID 猜或保存 ID。 |
| 原公开 `/api/feishu/probe` 新目标体检 | editor 才可调用，拒绝把私密目标作为公开目标；新目标不偷用旧签名。 | 原注释与实现均是“不落盘、不改动当前配置”，只返回待换/当前目标的脱敏 probe 结果。 | 未保存的新目标没有真实已配置 channelRevision，必须未知；不能套当前公开配置版本。此次不破坏原预检语义或加敏感日志。 |
| `sendPwdCard` 密码变更结果 | 固定原私密通道、原副本与可用性门禁；正文只报重置结果，不报口令。 | 接受时仅返回 accepted；失败有原脱敏失败行。 | 无原成功行，不为审计新增口令关联日志；失败行没有配置代次。本批不扩写。 |

`9028` 的持久审计补丁仅覆盖原 `pushAll` 公私业务队列最终行。此表是其**明确剩余范围**；安全入口自身门禁已有与“每个安全入口持久代次均完整”是不同结论。K02 尚不能以普通队列补丁冒充所有入口、所有渠道完整签收。

在 `V6_BO` 原 Node 22.16.0 执行八文件：`feishu-server-transport`、`feishu-otp-attempts-randomness`、`feishu-otp-private-readiness`、`otp-delivery-behavior`、`otp-delivery-status`、`feishu-self-test-history`、`feishu-principal-binding`、`feishu-signing-runtime`，均为 `.test.js`。**77/77**，fail/cancelled/skipped/TODO 均 0。传输是假 HTTPS 边界，状态/队列/解析/原 HTTP 路由函数实际执行；未读取生产配置、创建订阅或发送真实消息，实际外发 0。

## #705 与原所有权机制相容

先比较源文件：`594897db` 父版比 `9028` 的 `paper-application-service.js` 少本线 `accountRuleExplanation` import 与 reconcile 回执字段。整份覆盖会丢有效接线，必须只应用该候选的 **17 行变更**及对应 durability 测试。总管已负责唯一集成，本批不重复写修复代码。

独立目录 `/workspace/fayo-accounts-sync-review` 是 detached `9028`，只应用 `594897db` 精确两个文件 patch；没有用户未提交内容或生产数据。原 retained parent handle、stage inode/sameEntry、持有 stage fd 防 inode 重用等所有权机制均保留。新 `verified` 仅在原账本 transact 及 parent/directory 身份再次核验成功后置 true；最终清理或 parent.sync 失败在外层 publish 之前重新抛出，不能发布成功回执。若原业务已失败，则保留原错误；所有 handle 仍在 finally 关闭。不删除并发替换的外来目录。

实际运行：`cloud-authority-write-durability`、`stage4-paper-stage-ownership`、`paper-application-service`、`stage4-authority-audit-output-ownership`、`phase4-paper-session-backup-commit` 五个原 `.test.js`，**32/32**，fail/cancelled/skipped/TODO 均 0。包括外来目录、父路径置换、正常 portable 路径、故障持久化、原账户/审计包及恢复相邻业务。

再仅在此隔离目录暂换回 `9028` 原 paper 源码，保留 #705 的新版反例测试，实际 **11 项/10 pass/1 fail、Node exit 1**，失败为 `order-account rejects directory-sync without advancing the authority; retry preserves one result`。随后以保存的原字节恢复 patched 源码；未改本工作主线或总管目录。它证明该故障不是仅加严格断言而无修复，也确认新补丁能与原所有权保护共同工作。

全部日志与准确源码/patch 哈希在 `account-close.notification-security-and-stage-review.json` 及本目录压缩回执。没有整仓/最终 SHA 认证、实际部署、用户账户写入或生产故障注入。此独立组合验证不能代替总管最终联合 SHA 的全量回归；撤销复核只涉及本页证据，不撤销两条已有有效源码修复。

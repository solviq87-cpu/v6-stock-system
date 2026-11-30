# 第二份任务 · 五分钟验证码与授权当前性

> 指纹边界：本目录 `reviewed-scope.json` 的整文件哈希是安全专项执行时的阶段快照。最终集成 server 还包含候选组对 `investmentAssistantSnapshot` 的两处局部修改；安全作用域仍为原五个差异块。最终冻结源码及全量以 `docs/validation/fayo-assistant-reviewed-fixes-20261130/VALIDATION.json` 为准，不能将安全阶段整文件哈希当成最终候选哈希。

2026-11-30（北京时间）。本次用户任务书第十节明确六位验证码五分钟有效，覆盖前轮保留的十分钟设备授权码合同。沿原 `/api/auth/code`、`/api/auth/redeem`、私密 OTP、安全队列与配置正本实施；不引入新短信或认证服务。

## 已改行为

- 设备授权码兑换、返回 `expMin`、私密通知及双端文案统一为五分钟；到期等号立即拒绝。队列等待和兑换均沿用原签发时刻，不能续期。
- 原随机生成器连续碰撞后拒绝生成，不再使用时间戳后六位。随机源异常同样拒绝，保留已有有效请求。
- 每次私密出站、用授权码申请新设备 OTP、最终兑换均重新验证原授权对象、用途、身份、角色、期限、签发者当前权限、账户密码及代次、私密通道版本与主实例撤权代次。主→副→主不复活旧请求。
- 六位输入必须原样符合格式，额外字符、七位数字和非字符串不能被截断或清洗成有效授权码。原失败尝试限流与持久化失败保留有效授权码的行为保持。
- 原私密 OTP 票据及已验证的一次性凭证加入主实例撤权代次绑定；每次请求、验证与使用前核验配置正本。普通无关配置更新不修改原票据期限。原六个用途、账户/来源/请求/新设备指纹绑定、三错即焚、用后失效保持。
- 两个授权码接口明确 `Cache-Control: no-store`。明文验证码仅在原进程短时内存、授权签发响应及临时安全队列中；普通历史仍使用“验证码已隐藏”。

## 实际验证

| 检查 | 实际结果 | 范围 |
|---|---|---|
| 原授权码路由边界 | 修前 3/19，修后 19/19 | 五分钟边界、撤权/改密/换通道、角色/用途篡改、随机失败、输入规范、持久化失败、重放、限流 |
| 私密 OTP 原适配器 | 修前 1/4，修后 4/4 | 原角色代次撤销后挑战/凭证不复活、配置正本不可核验拒绝、普通配置不续期 |
| 安全专项十文件 | 98/98，零失败/跳过 | 含上述23项；原队列、共享1200ms、未知不重放、域绑定与过期反例 |
| 隔离HTTP与持久化五文件 | 17/17，零失败/跳过 | 真实Node/HTTP中299999ms成功、300000ms拒绝、原持久撤权拒绝、原新设备/找回输入及候选通道确认 |
| 语法与差异检查 | 通过 | `node --check server.js`、`node --check public/nova/operations.js`、`git diff --check` |

日志 `[auth-code-before.tap.gz](auth-code-before.tap.gz)` 与 `[otp-authority-before.tap.gz](otp-authority-before.tap.gz)` 保留修前失败。修后日志为 `[security-after.tap](security-after.tap)`、`[http-after.tap](http-after.tap)`。上述范围存在重叠，不相加充当全量测试数。全量及精确提交 CI 由当前集成候选另验。

测试入口：`tests/auth-code-boundary.test.js`、`tests/otp-authority-generation.test.js`、`tests/auth-code-http-boundary.test.js`；原 `feishu-server-transport.test.js` 与 `feishu-settings-browser-fixture.test.js` 只将十分钟合同改为用户新要求五分钟，其余原断言保留。

## 已完成修复的独立集成复核

用户要求避免与另一聊天重复开发后，本聊天停止追加回执专项。随后按“已修改内容可以合并进去”的授权，仅把本节已成型安全修复移入 `work/fayo-assistant-reviewed-fixes-20261130`，基线 `28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`。`server.js` 共五个安全差异块（增加62行、删除22行），与原已完成安全块逐字核对一致；不包含 `assistantProducer`、订阅偏好接线或尚未完成的回执修复。

运行变更仅涉及 `server.js` 与 `public/nova/operations.js`。三份新增测试为上述授权码边界、真实隔离HTTP边界和OTP撤权代次；原两份飞书测试与共享OTP夹具适配新合同。

独立复核进一步运行共享OTP夹具的另外四份消费者，首次17项中16项通过。失败项的旧夹具只用 `{exp}` 直接拼装“有效授权码”，不能再证明原请求、用途与签发身份。现让原用例通过实际 `/api/auth/code` handler 签发合法授权；保留过期拒绝、申请OTP不提前消耗授权码、只新增一次OTP挑战的断言，并增加残缺旧行不能授权的断言。此处只修改 `tests/helpers/private-otp.js` 与 `tests/feishu-otp-private-readiness.test.js`，运行门禁保持。

新工作树实跑结果分别为：

| 检查 | 结果 | 当前日志 |
|---|---|---|
| 原十文件安全专项（夹具最终修订后重跑） | 98/98，失败/跳过/取消0 | [reviewed-security-after.tap](reviewed-security-after.tap) |
| 真实隔离HTTP与持久化五文件 | 17/17，失败/跳过/取消0 | [reviewed-http-after.tap](reviewed-http-after.tap) |
| 其余四份OTP夹具消费者，修订前 | 16/17，1项失败 | [reviewed-otp-consumers-before.tap.gz](reviewed-otp-consumers-before.tap.gz) |
| 其余四份OTP夹具消费者，修订后 | 17/17，失败/跳过/取消0 | [reviewed-otp-consumers-after.tap](reviewed-otp-consumers-after.tap) |

完整路径与文件SHA256、准确范围及各日志结果记录在 [reviewed-scope.json](reviewed-scope.json)。这些结果只说明相应专项，不表示全量回归、远端精确SHA门禁、已合并或生产发布。初次修前日志和本次夹具失败日志均保留。

在 `V6_BO` 下可按以下原命令复跑；HTTP夹具仅启动隔离临时后台，外部网络有守卫：

```sh
node --test --test-reporter=tap tests/assistant-security-queue.test.js tests/auth-code-boundary.test.js tests/feishu-otp-attempts-randomness.test.js tests/feishu-server-transport.test.js tests/feishu-transport-scheduler.test.js tests/otp-authority-generation.test.js tests/otp-expiry-response.test.js tests/otp-per-origin-reuse.test.js tests/otp-request-origin-binding.test.js tests/otp-ticket-reuse-hardening.test.js
node --test --test-reporter=tap tests/auth-code-http-boundary.test.js tests/device-access-persistence.test.js tests/feishu-settings-browser-fixture.test.js tests/feishu-user-settings.test.js tests/password-reset-persistence-rollback.test.js
node --test --test-reporter=tap tests/feishu-otp-private-readiness.test.js tests/otp-invalid-ticket-recovery.test.js tests/otp-delivery-behavior.test.js tests/otp-delivery-status.test.js
node --check server.js
node --check public/nova/operations.js
git diff --check
```

## 现场边界与回退

所有邮箱、账户和传输使用隔离临时实例；网络守卫禁止访问外部供应商。**未实际发送飞书、未证明手机收码、未修改正式账户或正式私密通道、未部署。** 网关受理仍不等于设备接收；手机号仍只是找回标识，不声称手机号所有权验证。

新增绑定均为原进程的短时凭证，不增加持久化格式。重启使在途验证码失效，原账户/设备/配置保持。回退仅回滚代码并重启清理在途凭证，不能覆盖现有账户或配置文件；回退旧版会重新引入十分钟及旧授权当前性缺口，不作为本任务已验版本。

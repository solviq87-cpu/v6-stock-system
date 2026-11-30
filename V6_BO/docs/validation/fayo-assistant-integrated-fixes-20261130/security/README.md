# 安全修复与 dbed971a 集成复核

2026-11-30。复核工作树为 `fayo-integrated`，基线 `dbed971a95c244435c51cd01e68fa6bfca26f116`。本次审核只读取产品代码并执行隔离专项，没有再修改 `server.js`、测试或夹具，没有执行暂存、提交、推送、部署或真实飞书发送。该工作树仍由总管与其他专项并行集成；以下结论针对已移入的安全块，不替代最终冻结提交的全量与远端门禁。

## 增量是否重复

逐块比较原基线 `28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`、最新基线 `dbed971a`、上一轮已复核工作树及当前集成工作树：

| 能力 | dbed971a 原有情况 | 本次安全增量 |
|---|---|---|
| 私密OTP的五分钟期限、用途/账户/请求绑定、三错失效和单次使用 | 已有 | 复用；不另建OTP服务 |
| 独立安全队列、私密发送及同机器人共享出站间隔 | 已有 | 复用；不另建发送器 |
| `/api/auth/code` 设备授权码兑换期限 | 仍为十分钟，通知队列的可发时间单独受五分钟限制 | 兑换、通知内容、返回 `expMin` 和Nova提示统一为五分钟 |
| 授权码随机碰撞处理 | 连续碰撞后使用时间戳末六位 | 随机源失败或连续碰撞拒绝生成 |
| 授权码当前性 | 兑换只查Map；新设备OTP申请只查格式与过期时间 | 核验原请求对象、期限、用途、角色、账户、通道、签发者当前权限及主实例撤权代次 |
| 私密OTP挑战/凭证的原主实例代次 | scope尚未包含主实例撤权代次 | 加入原 `noticeAuthorityVersion()` 并核验配置正本 |

授权码存储辅助函数、两个授权码路由、`sensitiveOtpScope` 以及新设备挑战片段，在两个基线之间逐字一致；当前集成片段与上一轮已复核补丁逐字一致。因此这组修复没有被对方重复实现，也没有覆盖对方新生产者代码。具体比较和各片段SHA256保存在 `scope-and-results.json`。

`feishuSecurityQueue`、`pushVerifyCode`、`feishuProbeAuthority`、`authThrottle`、`authFail`、`confirmDevice` 在三个阶段均逐字一致；原安全链未被重新实现。

## 与最新普通消息消费者的组合

最新 `shortline-notice-scheduler.js` 增加了普通复盘通知的独立review lease。保存助理偏好时撤销普通review lease，不增加原主实例 `noticeAuthorityVersion()`；原角色撤权继续增加主实例代次。这样普通消息开关不会被误作账户撤权，主→副→主也不能恢复旧授权。

执行最新 `assistant-web-notices.test.js` 34项，与其他四份OTP消费者17项合跑，确认普通review开关、原风险通知、原权限代次与新安全绑定的组合；未为通过测试放宽任何运行门禁。

## 实际运行结果

| 日志 | 内容 | 结果 |
|---|---|---|
| `security-after.tap.gz` | 十文件安全专项 | 98/98；失败/跳过/取消0 |
| `http-after.tap.gz` | 原真实隔离HTTP与持久化五文件 | 17/17；失败/跳过/取消0 |
| `consumers-after.tap.gz` | 四份OTP消费者及最新普通复盘通知消费者 | 51/51；失败/跳过/取消0 |

`node --check server.js` 通过。当前组合没有发现需要补改 `server.js`、安全测试或夹具的问题。各专项结果不是全量回归，未在本轮使用任何历史绿灯代替当前运行。

在 `V6_BO` 下执行的测试命令：

```sh
node --test --test-reporter=tap tests/assistant-security-queue.test.js tests/auth-code-boundary.test.js tests/feishu-otp-attempts-randomness.test.js tests/feishu-server-transport.test.js tests/feishu-transport-scheduler.test.js tests/otp-authority-generation.test.js tests/otp-expiry-response.test.js tests/otp-per-origin-reuse.test.js tests/otp-request-origin-binding.test.js tests/otp-ticket-reuse-hardening.test.js
node --test --test-reporter=tap tests/auth-code-http-boundary.test.js tests/device-access-persistence.test.js tests/feishu-settings-browser-fixture.test.js tests/feishu-user-settings.test.js tests/password-reset-persistence-rollback.test.js
node --test --test-reporter=tap tests/feishu-otp-private-readiness.test.js tests/otp-invalid-ticket-recovery.test.js tests/otp-delivery-behavior.test.js tests/otp-delivery-status.test.js tests/assistant-web-notices.test.js
node --check server.js
```

真实HTTP使用现有临时实例和网络守卫，实际验证299999ms内兑换、300000ms拒绝、原设备持久撤权、OTP输入、私密通道确认和持久化回滚。夹具的传输回执仅为隔离证据，不代表真实飞书网关或手机接收。

## 回退与未验边界

本安全增量不新增持久化格式。重启使在途授权码与OTP失效，已有账户、设备、配置和通知历史应保全。回滚代码不能用旧账户或旧数据卷覆盖当前记录；回退到dbed971a会重新带回十分钟授权码及旧当前性缺口。真实飞书、手机收码、正式实例升级及持续运行仍待现场验收。

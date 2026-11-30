# 旧验证脚本独立复核与修复

## 范围

仅修改 `V6_BO/_test_param_boundary.js`、`V6_BO/_test_rollback.js`、`V6_BO/_test_push_window.js`，保留原负对照及其他全部测试组；未修改产品、规则合同、批准记录或生产配置，未提交或部署。

## 原失败与修正

| 脚本 | 完整原运行 | 原因 | 修正后 |
| --- | --- | --- | --- |
| `_test_param_boundary.js` | 51 通过 / 4 失败 | HTTP 字节限制已迁入 `src/server/bootstrap.js`，旧脚本仍定位 server 中的字符长度和日志字面量 | 64 通过 / 0 失败 |
| `_test_rollback.js` | 23 通过 / 1 失败，后续因 `_newsBeforeSend` 未注入而中断 | 旧断言要求回显 `boom`，与当前隐私化未知态合同冲突；VM 缺真实前置审核依赖 | 68 通过 / 0 失败，原全部后续组实际执行 |
| `_test_push_window.js` | 15 通过 / 3 失败 | 仍钉旧 pushWecom / pushAll 和消息文案，原入口已接新闻、运行通知 producer | 33 通过 / 0 失败 |

参数测试现在执行原 bootstrap listener（只替换网络监听）：当前 8 MiB 边界、超 1 字节立即 413、声明超限、分块累计、UTF-8 跨字符分块、字节与字符差异、拒绝后业务零调用、关闭连接和不回显私密参数。原无限累加代码实际执行作负对照。

回滚测试执行真实飞书队列和实际 `sendResultUnknown`：原四种双通道结算保持，补充未知态不退占位、同步异常不重发及隐私化原因；原 `_newsBeforeSend` 通过真实队列和原邮箱分支分别复核。原看门狗缺失负对照、授权码、设备状态回滚和真实持仓快照恢复均保留。

窗口测试执行三段原定时器：拒绝和抛错不置已发锁，允许后置锁，同日不重复。每段均执行“先置锁再发送”的旧写法负对照。所有原窗口、竞价时效和开关断言保留。

## 验证

`after.json` 保存命令、退出码、时长、源码 SHA-256 和日志 SHA-256。

三个脚本分别通过 64 / 68 / 33 项。对应现成 `http-bootstrap`、`assistant-news-digest-producer`、`assistant-operations-producer`、`operations-producer-wiring` 共 59 / 59 项通过，无跳过。

`syntax-and-diff.json` 保存三个 `node --check` 和限定文件 `git diff --check` 结果。原脚本字节备份为 `*.js.before`；完整原失败日志为 `*-before.log`。原失败没有覆写成通过记录。

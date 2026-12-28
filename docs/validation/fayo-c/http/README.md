# FN095、FN096、STR06 · 隔离 HTTP 复验

在 #1151 的 1ca78963 基线与七份候选补丁合用的副本根目录上，用真实 server.js、两个原工作线程、一次性本地编辑身份及 Linux 仅回环网络运行。见[原测试输出](research.tap)和[复验脚本](../../../../scripts/fayo-c/http/research.test.cjs)。测试进程销毁临时目录及身份。未调用生产服务。

```sh
unshare -rn bash -ec 'ip link set lo up; node --test --test-reporter=tap scripts/fayo-c/http/research.test.cjs'
```

- 6/6 通过，含父测试及 5 个子项。两个入口的匿名请求均收到 HTTP 200，业务层锁定，未返回结果。超 2 MiB 请求同样由全局入口拒绝，空研究参数返回 422。
- FN095 使用 WB122 原价，24 股均未获得四指数上下文，准入与学习更新均为 0。此项检验缺证分支。
- FN096 使用原合成成交夹具，两个生效版本的费率及最低佣金在四组情景下分别对账。51 基点费率的加倍情景超限，业务明确返回 unavailable。没有核实用户实际佣金、历史订单或生产验收。

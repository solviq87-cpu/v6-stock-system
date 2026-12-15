# FAYO 1.6.8-r1 升级基线修复包

唯一生产载荷为payload/self-upgrade.js，仅补入现网1.6.8显式兼容项。生产版本登记不变。包已完成13项Node22.13.1隔离验证及精确源码审查，待用户授权由原WorkBuddy独立维护端现场签名、备份与安装。

- [精确生产范围、原规则、生效及回滚边界](PLAN.md)
- [交给WorkBuddy的完整可复制指令](WORKBUDDY_EXECUTION.md)
- [发布清单](release.json)
- [精确源码审查](SOURCE_REVIEW.json)
- [13项验证原始输出](verification-node22.tap)
- [单文件修复载荷](payload/self-upgrade.js)
- [独立维护执行器](maintenance.cjs)

bundle目录提供可下载ZIP及其SHA256。reference目录为测试原件，不是生产载荷，不要直接执行其Guardian。测试仅使用隔离临时目录、本机临时端口和测试密钥；未改生产、未使用生产私钥、未购买服务。

本包不包含此前协作排空候选、三文件诊断或UI。#1125继续冻结，51条延期条件不变。原业务全根备份及恢复门禁仍约束后续诊断，不能用本包程序备份代替。

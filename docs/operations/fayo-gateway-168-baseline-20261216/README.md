# FAYO 1.6.8-r2 管理基线修复包（尚未授权生产）

PR #1131 的R1因独立安全审查缺陷撤回生产候选资格。R2仍只有原单文件9字节兼容修复；执行器补齐严格验收、中断恢复、最终具名文件核验和保留副本读回。

- [精确范围、原规则及逐阶段门禁](PLAN.md)
- [WorkBuddy完整执行文本：先授权前准备](WORKBUDDY_EXECUTION.md)
- [固定发布清单](release.json)及[ZIP摘要](bundle/ARTIFACT.json)
- [精确原件差异](SOURCE_REVIEW.json)
- [独立安全审查](security-review/INDEPENDENT_REVIEW.md)
- [R2新增26项隔离证据](security-review/r2-26.tap)
- [原13项继承证据](security-review/inherited-r1-13.tap)，[原测试字节](security-review/inherited-r1-tests.cjs.txt)
- [现场回执模板](site-readiness.receipt.template.json)及[门禁状态](BUILD_RESULT.json)

所有本地隔离验证均用临时目录和随机测试密钥，不等于生产签名、真实停写、业务全根备份或生产恢复。生产签名/备份/安装尚未执行；尚无本包WorkBuddy现场准备回执，因此不发最终生产授权申请。

ZIP以可信外部准确提交及摘要核验后才能执行。reference仅为原件/隔离测试材料，不得直接运行原Guardian。恢复走保留的独立Node入口；不要用依赖完整ZIP的wrapper冒充丢包后恢复入口。

不改业务配置或权限，不合并#1125、不切UI、不正式发布；原两阻塞及51条延期保持，零新增费用。

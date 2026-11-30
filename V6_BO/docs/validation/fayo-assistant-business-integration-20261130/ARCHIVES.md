# 原始验证证据归档

完整全量日志以 `full.tap.gz` 和 `first-regression/full.tap.gz` 保存；解压后与各自 `full-log-archive.json` 记录的原始字节和 SHA-256 一致。原 `full.json` 执行回执保持原样。

定位旧改密 VM 夹具依赖时使用的完整临时源码副本，分别保存在：

- `trusted-inputs/access-change-fixture-audit/before.tar.gz`
- `trusted-inputs/access-change-fixture-audit/after.tar.gz`
- `trusted-inputs/p24-otp-audit/baseline-static.tar.gz`

各自同目录的 `*-archive.json` 列出压缩件摘要及每个原始文件的相对路径、长度和 SHA-256。归档后已经逐成员读取核对；解压可还原原目录。修前失败、修后结果、诊断、补丁和原断言均保留。这些临时副本不计入新增功能、活动源码文件数或测试通过数。

全部归档文件的最终清单见 `EVIDENCE_MANIFEST.json`；活动代码、配置与测试另见 `SOURCE_MANIFEST.json`。

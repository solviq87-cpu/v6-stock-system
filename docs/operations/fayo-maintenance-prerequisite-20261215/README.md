# 两阻塞维护前置工具

本目录继承 WorkBuddy 2026-12-15T16:24:41Z 至 16:29:29Z 的 blocked_preflight 回执。回执已由现网只读接口取得并按原始字节核对，SHA256 为 ae71ce8dff008184dedb41491b31af8e8fd38ed1f7c7626f564ed68f380ddaac，6055字节。未进入维护窗口，诊断尚未部署。

## 本次可执行成果

writer-inventory.cjs 是供原独立维护端运行的零依赖只读采集程序。它固定读取 /workspace/v6-fayo 及 /proc，观察生产根 cwd/命令引用、业务进程及后代、Guardian、隧道候选、平台服务管理器和打开的生产根可写文件描述符。它记录 PID、PPID、启动 tick、线程数、命令摘要、文件路径摘要和观察错误。原始参数与环境值不输出，业务正文不读取。

程序不发信号、不调用服务管理器、不打开网络端点、不调用备份或部署。仅在生产根外 /workspace/fayo-maintenance-prerequisite-evidence 写入0700目录和0600证据文件。私有清单留在维护端，回传脱敏清单及摘要。

scanComplete 仅表示该次可见进程扫描无已发现错误且 PID 集合未变化。它不证明全部写者、作业排空或未来无写入，quiescenceCertified 和 futureWritersCertified 永远为 false。线程数不等于作业清单。外部写者、命名空间、短暂打开后关闭的文件、只在未来打开文件的任务及共享硬链接仍需由实际执行端核对。

## 已核实的原有机制

现网 guardian.js 为27547字节，SHA256 966c5375fad98ea862c13a7344e1b35f9ff5796a87c930840cac53eb1e0fc75f。release-tx.js 为89552字节，SHA256 9e6bae5edc42df0cd5d03086d2cbcf614344f855c1ab10f3c3fae2795d6fa293。guardian-proxy.js 为4826字节，SHA256 15bfdfcfcfc48701d3970e41b61d1d2f5b5a9585e1d558205e5994911c39c09c。

独立 Guardian 有 start 动作，业务停止后原则上不依赖业务 MCP。但其启动脚本包含按全机精确命令匹配 node server.js 的 TERM 清理，且启动参数硬编码，必须先验证进程范围和实际启动参数一致，不能直接认定安全。Guardian 的健康检查把端口收到任意 HTTP 响应当作存活，不能代替真实状态码和受保护业务验收。不得 require guardian.js 做本地探测，该模块导入会启动监听与 watchdog。

freeze 只暂停自动拉起。业务没有已验证的独立 stop-only 及作业排空入口，gateway.stop 只停止网关清理定时器，原 restart_service 依赖业务自身。平台 supervisor 管理 Guardian/隧道，不能为了停日志而停止平台 supervisor。现网业务源码还明确不使用 SIGTERM/SIGINT 做推送日志退出补写，因此不能把发 TERM 等同于有序排空。

## 继续原维护的门禁

必须先取得现场清单与现有正常排空/停止能力的证据，再固定每个写者的身份、正常停止入口、原恢复入口和恢复后验收。没有正常停止入口时，需另行形成最小维护机制改动、隔离验证及准确生产差量并取得授权。此目录不包含生产控制程序，也不授权新入口、裸 kill、SIGSTOP、SIGKILL 或手工启动。

独立 Node 的 createBackup、verifyAny、restoreAny 构造能力继承原回执，不重复运行备份。业务停后必须仍能调用原模块与审计，不得导入业务 server.js，也不得伪造备份成功。作业排空且实际写者受控后，仍须沿原方案取得当次新备份、完整校验、全根隔离恢复及三程序回滚证据，然后才应用原三文件诊断补丁。BACKUP_SOURCE_CHANGED 仍由原 F03 全源身份一致性判定，不能缩小范围或忽略日志。

## 新工具验证

命令为 node --test docs/operations/fayo-maintenance-prerequisite-20261215/writer-inventory.test.cjs。Node22.13.1 8/8通过，零失败、零跳过，真实输出见 writer-inventory-node22.tap。仅使用隔离模拟 /proc，未对生产进程执行测试。未重复业务测试、全仓审计或先前验收。

正式 dev 仍为 d4300fc7eadb4b5065aab0a9ab23c1dadfd876fa。两个后台阻塞尚未解除，51条延期条件不变，#1125冻结。原获批三文件方案仍固定于 e6c91cd5448e93371d142d86ba25229146d8bfa2 的 docs/operations/fayo-two-blockers-20261215/PLAN.md。本工具不计为后台首发验收通过。

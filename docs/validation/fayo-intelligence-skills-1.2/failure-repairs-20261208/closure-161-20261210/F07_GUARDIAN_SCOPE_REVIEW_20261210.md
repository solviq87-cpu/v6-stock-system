# F07：网关 1.6.1 独立回退控制只读复核（2026-12-10）

结论：应解除“当前 Guardian 必然缓存升级前四根文件回退范围”这一具体阻塞。当前 Guardian PID 35964 的真实启动审计在六模块签名升级落盘之后；原 Guardian 启动代码在监听前同步装载 `release-tx`，新模块直接引用同目录 `policy` 中的四目录及 47 个明确文件。新 Node 进程不继承旧进程的 require 缓存；当前独立 `task_query` 成功也证明事务引擎已经装载。现有证据不要求为这一点再重启 Guardian、改动白名单或执行一次实际生产回退。

本结论是结合实际启动审计与已审查装载路径的源码归属判断，不声称逐个读取了进程内模块字节，也不等于独立恢复全部 18 域、未来业务包完整可回退或 F07 总体验收。此次评审只读本地已有源码和真实回执；没有网络请求、生产写入、重启、回退或候选修改。

## 可复核时间线

- 09:35:21.997Z：`guardian.su.commit` 成功，session `su-mxhczdry-35220afb2a`，1.6.0→1.6.1，六模块原子落盘；digest `f24a2a8be36818c463b4801db3c3c964a42669b59d1e381c5323eb0784457b3f`，专用备份 `su-backup-1796895321970-c34da327`。原回执为 `upgrade-commit.json`。
- 09:35:57.115Z：原 Guardian 审计 `guardian.start` 成功、child 27159。
- 09:36:02.165Z：原 Guardian 审计 `guardian.recover` 成功，before/after 均 true。因此 `upgrade-recover.json` 的 MCP InternalError 只证明传输回执失败，不能再称实际恢复操作失败；也不能因传输错误重复执行。
- 09:41:38.629Z：原 Guardian 审计 `guardian.boot` 成功，PID 35964、watchdog true。
- 10:05:33.513Z：已有 `guardian-status-after-upgrade.json` 读回相同 Guardian PID 35964、PPID 61，业务 PID 35921，双端 HTTP200；业务版本仍 20261205aa、server SHA仍 `77a483eb401f82fc811df5efd7528c2c7830452f7921f9331c25a400f70d348b`。
- 已有 `guardian-tasks-after-boot.json` 返回 `ok:true,count:0,tasks:[]`。按原 `guardian.js:264-266`，引擎未装载会明确返回未就绪，因此这是真实装载成功的补充；空任务不证明全部旧托管侧任务已撤销。

原完整 Guardian 日志来自 `guardian-log-readback.json`，base64 解码 18299 字节、163 条 JSON，SHA256 `161afa2100d82230d30c24ba9c7d25fb37421e456d18845e386a30c96fab33b9`，`more:false`。历史有且仅有一条 `guardian.tx.load.fail`：2026-12-09T12:39:51.236Z，`Cannot access 'audit' before initialization`；它属于旧启动，不能改写成“完整日志从未报错”。本次升级后及当前启动没有该错误。启动变化的具体原因仍未知，不能据 PID 或日志推断人为重启、OOM 或平台退出原因。

## 实际调用合同及源身份

1. 原 `guardian.js:55-62` 先初始化 audit，再同步 `require(path.join(GW,'release-tx')).create(TARGET,path.dirname(TARGET),{audit})`；失败写 `guardian.tx.load.fail`；至 `:427` 才记录 server.listen 成功的 `guardian.boot`。本地审查原 Guardian SHA256 为 `966c5375fad98ea862c13a7344e1b35f9ff5796a87c930840cac53eb1e0fc75f`。
2. 原旧 `release-tx.js:32-38` 固定四目录及 server.js/em.js/package.json/package-lock.json。已签名候选 `release-tx.js:32` 改为从 policy 解构 `PROGRAM_PREFIXES,PROGRAM_FILES,isProgramFile`，回退枚举与删除仍统一调用该函数。当前候选 policy 保留四目录，明确列出 47 个受审程序文件，包含根模块、版本化 config、strategy 与 requirements；私有权威业务数据和网关程序不属于业务发布包。
3. 六模块实际签名提交的清单来自 `candidate-manifest.json`。关键 SHA256：policy `f8b518aed266abd41ee4133596bab557d87c1cb06944569759f4f832513ddc15`，release-tx `f424fe1cb0ad78d68b6f30bb3a9e118063c605d7cdb3afea6d211a2460d7dbbb`。新启动晚于落盘、引擎已就绪，不再有证据支持当前进程仍执行旧四根范围。
4. `doRollback` 优先使用这个独立本地引擎，并绑定专属 backupName/backupSha256/taskId；引擎明确失败直接返回，不能偷偷降级冒充成功。业务 MCP 降级仅在引擎未装载时存在，不能据此宣称业务完全失效时有独立回退。
5. `guardian_recover` 的 startScript 只针对 `node server.js` 业务进程；它不是 Guardian reload。`su_commit` 也只原子落盘，不清理 require.cache。此源码限制依然存在，但当前另一次真实新启动已解决这次旧缓存推定，无需再制造进程动作。

## 当前 F07 尚需的真实范围

- 取得最新获准 dev 的完整准确源码/构建包，固定 SHA、树与全部适用运行模块，逐路径证明均在受审程序范围，且包不混入网关、凭据、用户配置、历史及研究状态。2740 项 production manifest（digest `382b3ad39caccb93e6714fa88141a7ccf39f3b06326a037a63cfcd7291c3c6d1`）只是当前程序清单；不是目标包已齐全，也不证明私有数据恢复。
- 通过原正式签名发布、唯一批准责任主体、锁与在途事务门禁。B47 所需旧托管侧 journal/计划任务/授权/目标拒写证据仍由根线独立核对；当前 tasks 为空不能代签。
- 对精确待发布包与其专属备份，用原隔离恢复流程验证完整程序范围、删除/新增程序回退及所有适用消费者，保留实际耗时/错误。已有隔离测试与抽测继承，不将代码审查、task_query 或 HTTP200当作一次真实回退执行。
- 依原完整备份与一致性/停写流程核对 18 域、外部卷、私有权威状态及恢复连续性；回退程序不能覆盖后来合法新增数据。未有对应完整证据的范围继续登记，不夸大 34 文件抽测为整机恢复。
- 正式发布后再读回准确实际运行身份、双端版本、同批业务、配置/历史/两路原飞书及重启/回退连续性。网关升级成功本身没有部署最新业务包，也没有满足全部生产业务验收。

这些是原独立条件，不能因为当前旧缓存阻塞解除而一并结案；也不应把 F03 全部现场条件任意增添到 F02 只读诊断自身条件。

## 后续管理限制与安全路径

当前不需要新的管理动作来解决旧缓存问题。对于将来确实需要的网关自身维护：原 `self-upgrade.js` 的 `SUPPORTED_FROM` 仅包含 1.6.0/1.5.2/1.5.1/1.5.0，`begin` 在声明文件前拒绝当前已登记 1.6.1；白名单实际包含 guardian.js，但不包含 self-upgrade.js、dev-fetch.js。不能误称 guardian.js 不在白名单，也不能用改名载荷、伪造版本登记、扩大路径、改写白名单或经业务包夹带绕过限制。将来升级基线若确实需要修复，须由现有授权 WorkBuddy/平台管理流程维护受审、签名、可恢复的新管理程序基线；这不是已有工具已经具备的能力。

如果以后真正缺少新的 Guardian 启动/范围证据，应由现有平台管理主体按原 supervisord 管理程序在维护窗口处理特定 fayo-guardian 的受控重载/重启，保留当前源哈希和独立恢复备份，随后读取新 PID、原 boot 审计、事务引擎就绪和精确包的隔离回退结果。现有工具没有任意执行或 Guardian lifecycle 控制，不能替代为 kill、滥用 watchdog、创建新服务或改写托管配置。此为条件性管理依赖；本轮已实际取得新 boot，不再要求此操作。

原 `su.rollback` 是真实失败时从已绑定备份恢复的合法安全通道；它不保证重载当前 Guardian，也不应仅为了把 1.6.1 版本状态降回允许基线而执行。当前没有新的生产失败证据支持回滚这次已成功的六模块升级。

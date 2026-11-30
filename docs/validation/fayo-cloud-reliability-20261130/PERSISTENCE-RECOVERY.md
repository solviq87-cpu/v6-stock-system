# FAYO 云可靠性专项：保存与恢复证据

基线为 `dev@15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`，本次工作区分支为 `work/fayo-cloud-reliability-20261130`。本记录仅覆盖持久化子项，不新增原 60 项、ABCD、F 项的编号或完成计数。提交、合并、完整发布门禁与线上状态由根交接统一登记。

**本页结论：下述修改和隔离验证已经完成；正式节点、私有卷和真实升级/断电恢复未接入，不能标为现场通过。** 全部故障注入、账户、密钥占位符及研究记录均为临时目录中的合成夹具，无真实采集、推送、部署或私有数据入库。

## 两轮开发的实际修复

| 位置 | 复现的缺口 | 当前行为 |
| --- | --- | --- |
| `research-workspace-store.js` | 暂存文件未读回；发布后目录同步失败，重复请求可直接返回成功；清理失败反而把已确认保存报为失败 | 原不可变日志增加暂存/目标读回及文件、目录同步；重复请求同样确认原提交；清理失败只输出无私有路径的提示，保留可核验事件 |
| `research-workspace.js`、`model-forward-evaluation.js`、`research-problem-intake.js` | 三个业务重放分支提前返回，绕过底层提交确认；已存研究复访还绕过当前授权回调 | 复用同一 `appendEvent`、原请求 ID、原内容和原哈希，在原锁内重新确认提交与权限；相同研究问题换请求 ID 仍只引用原问题；截止后的预测重试只返回原预测，不生成新机会 |
| `access-settings.js`、`settings-paths.js` | 外置认证文件丢失后，会从代码目录重新导入旧设备及撤权状态；读取跟随符号链接 | 沿用现有 `.guard` 永久初始化标记语义；只允许无标记的首次迁移，初始化后的文件丢失关闭启动恢复；文件读取拒绝符号链接和非普通文件 |
| 同上 | 首次无密码初始化、旧格式只有恢复标识、已有文件升级以及只读副本均须兼容 | 首次完全空安装返回 `null` 且不预建标记；已有有效文件首次升级写入并同步标记；已标记的有效文件可由只读副本读取。标记不是额外授权凭据，也不是分布式锁 |
| `market-data-center.js::atomicWrite` | 正式订单/资金组合快照实际调用的 writer 吞掉目录 `fsync` 失败；缺少读回与失败回退 | 委托现有可靠原子 writer；保留暂存之后、最终 `rename` 之前的 `beforeRename` 报价/权限复核；失败保留原有效快照并向调用方抛错 |
| `holdings.js::saveHold`、`fast-stock-watch.js::set` | 持仓缺少同步/读回；自选在目录同步失败时已经覆盖原文件 | 同用原可靠 writer；持仓提交失败恢复原内存状态，自选重读仍为原列表；确认成功后才返回新值 |
| 固定持仓暂存路径的独立交叉检查 | 新增排他创建会被中断后留下的普通 `holdings.json.tmp` 永久阻塞 | 遇到已有普通暂存文件，保留其字节并为本次写入选择独立随机暂存名；不读取、删除或收养旧暂存；非普通暂存路径仍拒绝保存 |
| `holdings.js::savePushState/watch` | 原自动盯盘的去重状态缺少同步/读回，保存失败后仍继续发送，内存标记又可能挡住恢复重试 | 同用原可靠 writer；失败在发送前返回 `holding-notice-state-save-failed` 并输出无私有路径的明确日志，恢复本轮去重内存，存储恢复后仍可重试；成功记录由重建实例继续消费 |

共用 writer 的前两个参数不变，新增可选 `{beforeRename, io, temporary}` 仅供现有内部调用方。`io` 保留持仓原注入文件系统的故障验证能力。字符串与压缩分钟档案的 `Buffer` 都按原字节读回核对。一般暂存名保留账户原故障注入使用的 `.basename.*.tmp` 形态。

研究记录的 schema、顺序、哈希链、CAS、原始时点、研究权限标志和 2000 条/单条 2 MiB/总计 128 MiB 限制不变。研究判断、预测内容、评分、原 15 秒报价门禁、独立账户与风险结论均未修改。三个研究消费者属于与另一专项共享的文件：合并时只收录本次重放确认分支，不能用整文件覆盖对方研究增量。

`holdings.js` 同时属于原推送专项的共享文件，新增合并点只包括 `savePushState` 的 writer 和 `watch` 的保存失败处理。原去重键、30 分钟窗口、7 日保留、once 容量、私密参数、盘外语义和手动巡检均保留；没有将本地去重保存当成飞书实际送达凭证。

## 已执行验证

环境为 Linux x64、Node `v24.22.3`、原 util-linux `flock`。TAP 及交叉审查证据均在本目录；下表各组有重叠，**不得相加为功能完成数或不重复测试总数**。

| 场景 | 修前证据 | 修后及关联证据 |
| --- | --- | --- |
| 研究暂存截断、读回、同步失败、重试、清理、实际偏好消费者 | 6 项中 2 通过、4 失败，`research-durability-before.tap` | 原存储合计 17/17，`research-durability-after.tap` |
| 外置认证缺失、旧设备复活、首次初始化、旧本地升级、标记异常、符号链接、失败迁移 | 初始 7 项 0/7，`access-authority-before.tap` | 另补已标记只读副本兼容；原配置/账户/飞书/恢复与演练共 43/43，`access-authority-final.tap` |
| 三个实际研究重放消费者、撤权及截止后原记录重试 | 4 项 0/4，`research-replay-before.tap` | 10 文件含原 HTTP、研究授权、前向评估及问题登记共 118/118，`research-replay-after.tap` |
| 正式组合账户、持仓、自选的截断/同步/读回失败 | 9 项 0/9，`authority-write-before.tap` | 加旧暂存中断恢复，原账本进程故障矩阵、临提交报价/时钟、持仓 HTTP、恢复等共 71/71，`authority-write-final.tap` |
| 共用 writer 的其他原消费者 | 复用原有效测试 | 压缩分钟档案、条件单、风险通知生命周期、分段审计、学习注册、恢复调度、配置及持仓等 13 文件 106/106，`shared-writer-consumers.tap` |
| 原备份/恢复工具及账本/持仓关联 | 原工具和原断言保留 | 6 文件 34/34，`restore-rehearsal.tap`；本次最终 writer 组合又实际重跑恢复演练通过 |
| 原自动持仓盯盘的去重保存失败、同实例恢复重试、重建实例不重复 | 2 项 0/2，`holdings-push-state-before.tap` | 7 文件 51/51，`holdings-push-state-after.tap`；原完整持仓 watch 闸门脚本 17/17，`holdings-watch-gate.txt` |
| 独立交叉审查 | `data/holdings-stale-stage-cross-review.json` 记录一次新增恢复回归 | `data/holdings-stale-stage-cross-review-after.json` 确认旧暂存保持、同实例和重建实例继续成功；`data/persistence-final-guard-cross-review.tap` 56/56，最后报价/授权检查位置未放宽 |
| 最后持仓通知保存分支的独立交叉审查 | 同一新增故障未删除 | `data/holdings-notice-final-cross-review.tap` 4 文件 32/32；确认保存失败时未调用发送，恢复后仅一次私密通道调用且重建实例不重复 |

`research-durability-before.tap` 是最初 Node 默认 spec reporter 的原样输出，扩展名不能当作 TAP 格式认证；其 2/6 原始结果保留。其他 `.tap` 使用 `--test-reporter=tap`。最终源码完整回归、Python、构建、发布检查以及精确提交 CI 以根交接为准，本页不移用旧绿灯。

历史 `_test_logic_audit.js` 也实际运行。隔离基线与本候选均为 **97 通过、5 失败**，原样证据为 `legacy-logic-audit-before.txt`、`legacy-logic-audit.txt`。五项为：两参数 `atomicWrite` 定义正则、`saveCfg→atomicWrite` 正则、`isTradeDay` 内联告警、通用配置的两个旧赋值锚点、`/api/refresh` 中 `_g('sectors',...)` 文本。它们是本次之前已有的历史源码断言，不是本页改动后的新增故障，也不能由此断言相应业务已经通过。持仓原子写断言仅随实际委托链更新，增加对共享 writer 的同步、原子替换及读回的核对，未删除该检查。

## 保存路径与实际消费者覆盖

| 数据 | 当前持久路径 | 实际消费者及本次覆盖 |
| --- | --- | --- |
| 系统配置、飞书、通知偏好、常用工作区 | `V6_USER_SETTINGS_DIR/config.json`；未设置时为应用目录 | `user-config-store` 原锁/CAS/读回；原 HTTP 保存、刷新、进程替换测试；空白飞书 webhook/secret 沿用现有 `feishu-settings.prepare` 保留原值规则 |
| 密码哈希、设备授权/撤权、恢复标识 | 同目录 `access.json` 与永久 `access.json.guard` | 原 `loadAccessSettings`、`saveAccessOrRestore`、改密/设备/恢复消费者；新缺失恢复与只读兼容测试；会话仍按原过期及撤权机制，不把会话备份当永久授权 |
| 快速自选 | `data/fast-stock-watch.json` | 原 GET/POST 与 `createFastStockWatch`；失败不更改原列表、重启读回及备份恢复 |
| 股票研究观察清单 | `V6_STOCK_RESEARCH_WATCH_DIR`，默认 `data/stock-research-watchlist` | 原独立事件清单保留；本次未重写其业务或迁移其目录，生产备份须单独列入清单 |
| 我的持仓 | 应用目录 `holdings.json` | 原 `holdings` 工厂及私有 HTTP；可靠保存、内存回滚、固定暂存中断续接。`.holdings_ops.json`、`.holdings_bak/` 是不同的原审计/快照路径，不把主文件验证自动推广为其备份已完整演练 |
| 正式订单、模拟资金与批次账本 | `V6_ORDER_ACCOUNTS_DIR/<账户>.json`，默认 `data/order-accounts`；`paper.json` 是原兼容投影 | 原 `paper-application-service` 一份组合快照、订单/现金/批次一致性和去重；实际 `fill` 注入故障、重启、重复成交、恢复后原服务读取核对；未另建账本 |
| 研究结论、偏好、筛选、候选生命周期 | `V6_RESEARCH_WORKSPACE_DIR`，默认 `data/research-workspace` | 原不可变日志和 `workspaceView`；保存、授权、重放、恢复；筛选与候选投影仍引用同一来源事件 |
| 前向预测与评估 | 工作区同级 `<工作区名>-forecasts` | 原 `model-forward-evaluation`；保存历史预测后用原后续观察计算，恢复后核对同一结果；业务内容由研究专项负责 |
| 推送状态 | 原 `pushgov.json`、`pushlog.json`、`.holdings_push.json` 及通知生命周期目录 | 原用途/权限/去重结构保留；`.holdings_push.json` 已通过真实 watch 保存失败、恢复、重建实例去重，以及原窗口/once/30 分钟/TTL/手动巡检测试；共享 writer 的 `risk-alert-lifecycle` 原消费者测试通过。真实飞书送达及其余旧推送文件由原推送专项和现场分别验收，未外发 |

`V6_USER_SETTINGS_DIR` **只外置 config/access**，不是全应用数据卷开关。其余目录和根 JSON 必须按原部署挂载/保全清单处理。本机安全更新宿主的环境白名单不透传该变量，不能据此宣称既有 Windows 更新器已支持生产云外置设置迁移。具体主节点数据挂载和更新流程由根部署交接汇总。

## 备份存在与恢复成功分别验收

新增 `tests/cloud-persistence-restore-rehearsal.test.js` 实际调用原 `scripts/disaster-recovery.js`，不是仅检查备份文件存在。

1. 由原 writer 创建合成配置、撤权状态、自选，原账户服务创建订单/成交，原研究存储产生观察、偏好、筛选、候选及前向预测。
2. 所有写者停止后，按原目录分为 settings、account、workspace、workspace-forecasts 四组，共 15 文件，包含配置、认证及账户的 `.guard` 侧车。记录精确文件集合、大小和 SHA-256，再按同一字节预算捕获；无正在执行的交易或发送。
3. 每组 `verify()` 验证内容；`restore()` dry-run 不创建目标；显式 `apply` 恢复到新空目录后逐文件比对原哈希与私有权限。
4. 通过原配置、认证、自选、账户和研究读取器确认内容一致。恢复后重放同一成交，事件仍只有 1 条、现金仍为 98995、revision 不增加；候选保留原引用、预测评估与原结果一致。
5. 非空目标拒绝被旧快照覆盖；篡改备份拒绝恢复并不发布目标；原正在保全的配置和账本仍可正常读取。

原灾备工具只支持同目录的安全文件名集合，本次使用分组清单，不声称它已经成为在线跨目录快照或全应用自动备份。实际节点须先停止原唯一写者、等待在途事务/发送完成，再按完整私有路径清单捕获；恢复始终进入新空目录，由原服务读回校验后再受控切换。系统断电、文件系统/磁盘损坏、跨主机卷迁移与真实长周期保留尚未现场验证。

加密备份读取竞态及私有自检记录已由另一个专项的 **PR #641@3eb96d9a3e055deaf7b224cd3afa825f64fb1aab** 修复；本次不修改或重复搬入 `scripts/secure-backup.js`，只复跑原正常加密恢复消费者。正式集成须收录并复验该依赖，不能把本次明文隔离演练计为其新加密实现已经集成。

## 兼容、回退与交接限制

本次不改变保存文件 schema。已有有效认证文件首次启动会新增空的 0600 初始化标记，此后应将 `access.json` 和 `.guard` 一同保全；首次升级需能在该私有目录创建并同步标记。整个卷及标记同时丢失时，本地标记无法判断这究竟是新安装还是失联旧卷，必须依赖部署挂载核验及受控备份，不能宣称该风险已经由本补丁消除。

回退程序应保留**最新**私有文件、标记、日志链及遗留暂存，不将旧工程包携带的数据恢复覆盖。恢复动作只向新空目录进行；回退旧代码前先在副本验证读取兼容性。回退到本修复之前会重新暴露这里的缺失认证重导入和保存确认问题，不能删除标记来绕过启动拒绝。

本补丁增加必要的读回和同步，没有降低质量检查、有效输入或测试断言，也不将新增耐久性校验宣传成性能加速。接口/行情的相同场景性能结果由根性能证据统一给出；测试套件不同项目数的运行时不可作性能前后对比。

正式实例不可用的项目继续保留待现场状态：私有卷持久挂载、关闭用户电脑后的真实后台运行、真实进程升级后的长期数据、物理断电恢复、真实飞书去重与送达、备份保留周期。代码完成、隔离验证通过、正式环境通过分别登记，原全局能力不会因为本页局部测试通过而整体变绿。

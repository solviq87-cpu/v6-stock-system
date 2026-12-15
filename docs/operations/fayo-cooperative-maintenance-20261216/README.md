# 两阻塞协作维护候选

当前状态为 candidate_not_deployable。本轮已完成维护代码、原版本兼容误拒的候选修正和25项隔离验证。生产没有停写、覆盖、重启或部署，两个业务阻塞仍未解除。本目录不能作为进入现网维护窗口或首发验收通过的凭据。

## 继承及新增成果

直接继承 WorkBuddy run2，asOf 2026-12-15T16:52:08.788Z，回执SHA256 e38723e754f9b4bc22da981da60d60f4db6d444b2111e2bbdaa0605c3727c592。该摘要和清单由用户提供，本轮未重复采集。原45/5进程、扫描完整性及quiescenceCertified=false保持原义。原业务PID45296是该次观察，后续原生操作必须核对当时身份，不能按旧PID裸发信号。

新增可审查代码包括

- server-mount.js。仅在Node22.13.1正常启动业务前预加载，管理请求及周期任务准入，记录启动后异步资源，允许已接收的Promise、文件I/O、工作线程和延迟工作完成。未知活动资源保留为阻塞。只对Node22的DNS解析器容器及已核对HTTP连接检查定时器作明确分类，实际查询及连接工作仍计数。两次事件循环复核、冻结所有权及审计通过后由业务自行退出，不发送终止信号。超时恢复同一进程，deactivate可撤去钩子并继续原周期任务。控制仅使用生产根外0700目录内的0600 Unix socket及原Guardian认证，不开新TCP端口、不用inspector或代码注入。
- guardian.patch。以已核对的现网原文件生成，限定本生产根及Node进程身份。启动脚本移除全机同名进程清理，保留node server.js命令及原四项启动环境，通过NODE_OPTIONS在原选项前加入维护预加载。已运行业务拒绝重复启动及recover。新增固定status/drain/resume/stop/deactivate动作，经原Guardian鉴权转发，不执行任意命令。预加载摘要必须与载荷一致。
- guardian-client.cjs。仅调用上述固定动作及原freeze/start工具，复用既有Guardian MCP鉴权；只打印脱敏字段。写动作要求独立的--authorized-maintenance标记，该标记须由执行方在另获真实生产授权后使用，不能把标记本身当授权。
- self-upgrade-compatibility.patch。仅补入实际当前版本1.6.8的显式兼容项。CURRENT_VERSION、生产版本状态、目标递增检查、路径白名单、签名及哈希规则不变。生产self-upgrade.js不在原自升级白名单，本轮没有改写它。该修正仅在隔离目录验证，不构成已授权的生产门禁修复入口。
- prepare-candidates.py。按准确原摘要在生产根外重建候选，不部署、不重启。输出目录必须为新目录，原文件变化即拒绝套补丁。

## 准确载荷

| 文件 | 原字节及SHA256 | 候选字节及SHA256 |
|---|---|---|
| deploy-gateway/guardian.js | 27547 / 966c5375fad98ea862c13a7344e1b35f9ff5796a87c930840cac53eb1e0fc75f | 31556 / 005cf7ed6dabf834eb6e038885c2d21ed8625d28f66140d79063fe0e08a7f1bb |
| deploy-gateway/server-mount.js | 原读取未取得文件，执行前必须确认新增路径状态 | 13423 / bc45b47118942d009fa84270d549eaf462d2835837967b5b7d61c796a8a51dc8 |

原升级引擎为22288字节，SHA256 458163ce34e87fc763e1653fbc5a693bd28583dba989b94399385c177e60c125。隔离兼容候选SHA256 e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d。

## 验证范围

Node22.13.1最终组合25/25通过，零失败、零跳过，真实输出见verification-node22.tap。包括13项真实业务子进程/HTTP/文件写入/协作退出与撤回，7项Guardian范围及拒绝未加载控制器的检查，5项升级兼容正反例。隔离签名授权由未修改的原Guardian侧verifyAuth实际验签通过。初轮负例暴露HTTP内部资源分类、控制传输及SSE识别问题，记录在initial-negative-evidence.tap，修正后新增SSE收尾异步写不能漏计的反例。没有重复旧8项写者采集测试或既有后台全量测试。

未运行现网业务加载、生产停写、当次备份、全根隔离恢复、诊断覆盖及实际回滚。源码/隔离通过不证明这些结果。运行中的维护钩子会占用资源，其现网开销尚未量化，后续内存诊断必须保留这项观察边界。

## 当前执行限制

1. 原生gateway_upgrade_begin以目标1.6.9、上述两文件准备时被拒绝，原文为“当前网关版本不在可升级基线内：1.6.8”。没有返回sessionId，没有上传、preview或commit。不能下调版本登记、改白名单或跳过检查来推进。隔离兼容修正仍须由原部署所有者确定合法应用入口并取得单独生产授权。
2. 当前旧业务没有启动期维护钩子，磁盘更新不能让它自动加载。本候选不向旧业务发信号，也不提供热注入。可用的安全激活时点是原平台正常启动业务之前预加载；本轮未发生此启动，也未取得可验证的现有业务热加载入口。不能用restart_service、recovery_recover或裸kill去制造首轮激活。
3. 原自升级回滚会恢复备份内已有文件；新增preload的卸载、删除及运行中钩子撤回也必须纳入准确回滚步骤。deactivate只证明隔离行为，不代表生产程序回滚已验证。不得把原程序备份当作当次全业务一致性备份。

上述条件满足前，WorkBuddy不得执行本目录写动作。无需再采集写者清单。

## 条件满足后的原维护顺序

以下顺序以维护机制已另获授权、经合法入口生效、当前controllerActive=true且loadedPreloadSha256匹配为前提。当前停在该前提，命令列在这里供审核，尚不能进入窗口。

```bash
node guardian-client.cjs status
node guardian-client.cjs freeze-on --authorized-maintenance
node guardian-client.cjs drain --authorized-maintenance
node guardian-client.cjs status
```

同一窗口等待原任务完成，pendingResources必须为0、ready=true、untrackedResources=false；未知资源或审计失败不能忽略。排空超时恢复running后，本窗口不得继续。随后才可请求协作退出

```bash
node guardian-client.cjs stop --authorized-maintenance
```

stopAccepted只表示受理。独立维护端必须确认原PID与启动tick已退出、业务端口已关闭、原冻结所有权保持，并保留其他已知写者状态。不得补签exitConfirmed，不得追加TERM/KILL/STOP兜底。失败时沿原窗口恢复运行，不能启动第二个业务实例。

业务真实退出后，在已核实的独立Node上下文中沿原审计调用createBackup({confirm:true})，取得当次包名、SHA256、字节数、成员数、完整源稳定性。对该确切包执行verifyAny，并对照全部字段而非只看ok。restoreAny({backup:当次包名,files:['.']})完成全根隔离恢复及原读取器/适用域验证。源变化、缺域或恢复失败均中止。对未覆盖消费者、外部卷及平台恢复能力保持原边界，不伪造全认证。

通过后才继续原三文件诊断方案的签名、范围/语义门禁、审计、覆盖及三程序无损回滚步骤。停业务后的原受控签名应用入口也必须实际可用；不能直接写文件替代原门禁。本轮尚未执行或认证该覆盖流程。

业务恢复仅走原独立Guardian的安全start，不能使用会清理全机进程的旧脚本。恢复后核对实际PID、原版本、真实HTTP状态、受保护API、数据连续性及实际加载三文件摘要，再依原恢复周期采集归档read/write失败阶段和资源测量，区分九个字段的本轮输入缺失与归档未发布。原重试退避、原内存门槛和字段时点规则不变。

原获批方案固定于
https://github.com/solviq87-cpu/v6-stock-system/blob/e6c91cd5448e93371d142d86ba25229146d8bfa2/docs/operations/fayo-two-blockers-20261215/PLAN.md

结束或异常恢复按原冻结所有权解冻。程序回滚必须保留所有新增私有事实及正确数据版本，不能恢复12月11日旧私档。候选机制的撤回必须先保证running及原准入恢复，再走原专属程序回滚并核对原摘要和版本；未验证项保留未知。

## 复现候选验证

在隔离开发/维护目录运行，输出目录必须不存在。该命令只重建文件，不应用到生产。

```bash
python3 prepare-candidates.py /原文件目录/guardian.js /新隔离输出目录
FAYO_GUARDIAN_CANDIDATE=/新隔离输出目录/guardian.js \
FAYO_COMPATIBILITY_CANDIDATE=/新隔离输出目录/self-upgrade-compatibility.js \
FAYO_ORIGINAL_UPGRADER=/原文件目录/self-upgrade.js \
node --test cooperative-drain.test.cjs guardian-scope.test.cjs upgrade-compatibility.test.cjs
```

正式dev仍为d4300fc7eadb4b5065aab0a9ab23c1dadfd876fa。本候选未合并dev，51条延期原条件不变，#1125冻结，未改UI或入口，未正式发布。MUSE的既有接口和40卡资料继续继承，不转交未完成的后台阻塞。

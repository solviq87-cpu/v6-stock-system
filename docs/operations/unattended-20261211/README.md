# 绯曜无人值守与长期维护核查

2026-12-11；基线 `2c9fdbb07a84915b387294cca44d5bb848c5f73e`。唯一任务状态在 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7608208323)，本文是证据和维护说明，不是另一套台账。新增要求属于补充，继承 AGENTS、PERM17、ARC30、OPS-01、RES-01..03 和全部适用历史门禁。其他会话未取得的原文不宣称覆盖。

**当前不能验收“永久无人值守可用”。** 后台已有独立定时器、业务就绪度、私密健康告警及独立 Guardian；关闭浏览器不应停这些定时器。但当前生产旧版本、业务日期冲突、全域恢复未通过、平台生命周期和免费资源期限未知，仍有实质交付缺口。本文没有启用新任务、变更权限或购买服务。

普通用户先看 [故障处理手册](USER_GUIDE.md)；维护人员看 [运行与维护验收](OPERATIONS.md)；免费/会员影响见 [依赖说明](DEPENDENCIES.md) 和 [源注册清单](sources.csv)。安全证据见 [本轮只读观察](evidence.json)。

## 已观察事实及实际限制

| 证据 | 结果 | 可证明范围 |
|---|---|---|
| 12-11 03:00:06 UTC `deploy_identity` | 生产版本 20261205aa；server SHA256 `77a483eb401f82fc811df5efd7528c2c7830452f7921f9331c25a400f70d348b`；部署 Git SHA unknown | 磁盘身份和版本标签，不是所有已加载模块认证；当前 dev 修复不能当生产修复 |
| 02:59:05 `business_acceptance(consistency)` | 9/9 文件可读，strategyVsRecoveryDay=false，consistent=false | 业务日期不一致，不能用文件可读判正常；根因交 C 的 CORE-DATA/DAT-FRESH，不重复修 |
| 03:00:05 `business_api_probe` | health/diag 均 HTTP200 且 locked=true | 访问门禁仍生效，只证明端点响应，不证明后台健康 |
| 02:58:57 `ops_exec(disk_usage)` | overlay 256G，9.1G used，246G avail，4%；data 490M、durable 532K | 单点容量；不是配额合同、增长率、全文件系统或持久盘保障 |
| 02:59:07 `lock_and_task_state` | 1 个旧暂存会话，21 个增量回滚点 | 不能判为垃圾或自行删除；不含托管侧私有 journal |
| 网关 `capability_matrix` | 独立 Guardian + supervisord + 免费轮换隧道；平台重建需 restore 挂载 | 接口自述及历史演练不代本轮全域恢复；控制面/持久盘/固定域名无保障 |

生产只读观察来自 FAYO 授权网关，未读取凭据或私人账户正文。`business_acceptance` 顶层 dataIntegrity.hasRealData=false 与其 9 份 meta 可读并存，保留原结果，不据此重写为全系统无数据。旧 review.json 日期不能单独证明全部复盘停摆。

## 跨线缺口交接（不另开发）

| 缺口 | 原责任及验收要求 |
|---|---|
| 生产全市场有效报价/发布代次及日期冲突 | C：DAT-FRESH-15-01/CORE-DATA-01/#994；原时点、真实全量扫描分母和当前消费者回执，不删15秒门禁 |
| pushlog 缩水及历史保护 | A-2301：AUD-CONTINUITY-PUSH-20261211-01；按原差量和完整档案核对，不让清理掩盖丢失 |
| socket 备份、全域隔离恢复 | C OPS-BACKUP-RUNTIME-IPC-01 + A RES-03；不排除未知成员伪造成功 |
| 静默未注册/超时与业务失败不同；健康告警覆盖不等于全部任务覆盖 | C OPS-01 + A RES-02；沿原 scheduleTrace 扩核实际任务清单、缺席、积压、成功年龄；不另造监控引擎 |
| 全站日志轮转、定时完整备份、独立故障报警的现场安装证据尚缺 | A/WB 原运维 owner；给配置身份、周期、失败回执和自然执行证据；当前不声称缺失即不存在 |
| `_backup_data.js` 固定旧 Windows 路径、先 rm latest 再复制、无完整清单验收 | A RES-03/WB 核查现场是否仍调度；不运行、不直接移植，不将其当完整灾备。本轮检索 server/package/workflows 未发现调用，不能证明外部计划任务未调用 |
| 十一类状态缺备份/恢复统一用户视图 | D 展示，C/A/WB 提供权威只读合同；不把配置已读、声明内存、版本标签当实际健康 |
| 免费生命周期、主机重建与退出 AI 后维护入口 | WB/平台 owner + 本专项；需不依赖聊天工具的已认证入口及私有交接，固定公网地址和持续免费不可承诺 |

## 交付与续接

只提交维护文档及脱敏证据；应用、策略、交易、配置、存储格式、依赖和生产任务均未改。撤回本批文档即可回退，不动业务数据。未合并、未部署；准确 PR 门禁另验。普通用户手册是仓库交付物，尚未接入线上帮助菜单，不能当自助管理 UI 已完成。

下一维护者先 `npm run context:resume`，读根及 V6_BO/AGENTS、DEPLOYMENT、#168最新认领和历史索引，再核最新dev/活动PR/实际部署身份。本轮不修改 C/A/D 在途模块。私有配置与位置清单必须留在原私有交接库，公共仓库只存逻辑路径、权限和校验结果。禁止提交 token、隧道鉴权 URL、Webhook、私人数据或备份正文。

## 本轮验证记录

- Node 原有诊断测试：`node --test V6_BO/tests/fayo-scheduler-liveness.test.js V6_BO/tests/operational-health-failures.test.js V6_BO/tests/ifind-free-budget.test.js`：23/23通过、0失败/跳过；原始输出 [diagnostics-tests.tap](diagnostics-tests.tap)。这是原诊断边界的定向核验，没有新增测试或业务修复，也不代表生产/恢复通过。
- 文档相对链接存在、126条来源投影数量/顺序/ID与原注册表一致、费用及运行unknown标记检查通过；JSON解析通过；`git diff --check`、`npm run context:resume`通过。无运行代码变更，未重复全量业务/浏览器测试；远端准确HEAD必要门禁待PR，不提前宣称通过。
- 编辑后再次读取#168最新认领，保持C/A/D/数据及融合研究线范围；源码注册清单只作本专项依赖引用，来源合法性深入核查复用DAT-01/02独立数据研究成果，不另做外部采集器。

统一续接：准确bc340676的草稿预检发现sources.csv的CRLF被原diff门禁拒绝；仅规范为LF，逐项CSV解析126行与修改前完全一致。已正常继承devd700，双方交接保留；准确新SHA必要门禁另验，不以旧工作区diff结果代PR差异检查。

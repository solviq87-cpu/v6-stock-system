# 原DTL补跑消费者真实登记

沿#168及原factor-research-agent → dtl-rerun-schedule → runDailyCycle → executeDtlIncrementalRerun，未启用生产timer。父候选cb6943a0（#1116）保持原受检head，本组另树开发。

原DTL_RERUN_CONSUMERS空表已替换为两个代码固定消费者：fund-flow-receipt（09.h/30.c），extreme-session-coverage（11.a/11.b/12.a/13.a）。共17个原目录key，实登记consume/withdraw各2，其余15仍明确未注册，不能称全部注册完成。按实际key列原ID，不把第40批缺失的16候选清单补写成新编号。

消费者需要原回执内originalEvidenceFile绝对私有路径及originalFileSha256实际字节身份，调用原readCloseMarketResearchEvidence。核ready row的contentFingerprint与本次原evidence一致、覆盖起止日和knownAt/recordedAt共同约束、单位/范围或完整极端阈值。缺引用、原件不可读/变化、范围不符、输入位于补跑输出目录或取消时，返回ok:false；原执行器记failed且调度状态不前进。配置JSON不能注入代码。原件只读，原journal保留；withdraw仅撤回此只读派生投影，由原补跑journal封存，不改生产缓存/策略/账户。

默认注册旧基线反例0!=2失败日志保留；真实私有原件→原消费者→execute→sealed journal、缺输入/改字节/错范围/未知owner/prepareDtlRerun真实闭包及原agent回归共37/37。边界夹具为合成，消费者调用真实读侧，不当市场或独立验收。完整准确head门禁与审查另核。

80.p的证据路径限固定验证目录且只接受仓库相对ASCII路径，拒绝Windows反斜杠/控制字符绕过；不读任意配置文件。正式43/80、371/452保持，本组新增验收0。零费用、运行API零依赖，无生产部署/实发/账户操作。模块和调度调用方须成组发布/回退，保护原件、journal、冷却配额和新增事实。

续接最新dev f6767a03（第40批PR-C/D已合）后保留PR-C逐key缺口报告，实际两个消费者从缺口移除，余15明确未登记；原空表快照不再冒当前状态。原件替换反例修前2失败/7通过；感知加入固定两件有界私有原件实际SHA身份，prepare保存身份，settle重读同一身份且有效才前进。元数据原件没改也能感知底层变化，变更发生在消费后不能落账；未改原journal。集成后五文件28/28、0跳过。首轮测试编辑误把registry断言插入precheck的27/28记录亦保留，修正测试作用域后28/28，不把它误报产品失败。原items签认不改，新head完整门禁另核。

集中接入第40批PR-A/B/E原提交（已合C/D直接继承），各主题对应原条件见[SCOPE_ALIGNMENT.md](SCOPE_ALIGNMENT.md)，不另立验收条件。A因research-workspace-store原签认绑定失败，精确续接旧/新字节和两份旧audit；E因新增预检文档未显式进入原模板allowlist失败，现保留严格名单并补文档断言。B资产导致SW新内容哈希fb4ecaa36978。A/B专项31/31、33/33；E集成修前16通过3失败，修后21/21。timer预检两新反例修前5通过2失败：非法CLI被忽略与symlink被stat跟随；现逐参数拒绝、逐层lstat无链接，不读私有内容。全部只服务原任务必要依赖，正式新增0。生产新备份尝试失败BACKUP_SOURCE_CHANGED保留，18域未认证，不部署或启用timer。

最终复核原67.b/68.b/f依赖发现恢复日志为FIFO时，O_WRONLY open会阻塞在fstat之前；真实mkfifo子进程反例修前超时失败（原用例9通过、新1失败），未运行账本操作。仅加入O_NONBLOCK，FIFO无读者立即失败，有读者时原fstat拒绝，普通文件仍fsync；旧锁隔离及FIFO保留。修后10/10，超时阈值2000ms未改，不以加超时通过。此为本批原恢复链依赖，不新增条件；076098a9的门禁保留为旧头，新准确头重新核原门禁。

按用户原A协作及根AGENTS独立组合验收分工，对准确0f6940e3另做只读独立子代理复核（非外部人工签名）：原台账/源码身份68/68通过，独立11控5通过6失败，归为3项真实阻断，原报告与脚本/失败原件保存在independent-review-0f。三项分别为SSOT相同价格忽略复权口径、ISO不存在日被Date.parse静默改写、极端消费者元rows缺少实际量额/五字段支持仍成功。完整CI16329/16329零跳过成功不能覆盖这3个问题。

修复按原74.d/51.a/05.g/64.a及11.a/11.b/12.a/13.a/80.p必要依赖进行：同口径比较先核所有显式basis及alias；ISO原日期复用现有真实日期校验，保合法时区/毫秒/24:00，不新增历史秒阈值；极端消费者须有实际CNY同范围turnover与逐日五字段精确对应原rows。新增根回归SSOT10控修前9失败/1通过，极端16控修前10通过/6失败；修后五文件45/45。没有新增条件或放宽阈值，旧失败/源码/audit保留，新准确head完整门禁与独立差量复核另核。原两注册消费者与余15缺口、正式43/80及371/452保持。

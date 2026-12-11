> AUD-OTP-CLOCK-01：接dev492c2250，原私密OTP在签发后回拨60秒仍能在签发前验证且expiresIn=360。只修private-otp.js观测时钟边界：无效/非安全整数/超界/回拨时拒绝并清空临时挑战及一次性授权，不清限流预算；原排队isCurrent和迟到回执在时钟检查后核原票据，恢复时钟不复活旧票据。发送同步回调中的回拨和越过原5分钟期限也拒绝。旧5例1过4失败；新7例连原OTP、队列和实际HTTP发送适配器共88/88通过，语法/diff通过；原精确PR门禁另验。保留scope/三次尝试/原5分钟期限/重发/配额/角色/配置/通道门禁，不轮换凭据、不改变账户权限、不真实发送。这是单进程已观测时钟异常的fail-closed，不是对未观测漂移/时钟冻结、跨进程状态或生产NTP的全面认证；这些长期条件仍在原RES台账。回退仅本模块/原测试，不回写配置或恢复旧票据。

# 独立联合审计与搜索交互升级

基线dev `04bfea4b02122c1bac12a1d77909a52b9116ee14`，继承#982；其主线CI48629819788、浏览器48629819829及逐提交48629819803均已成功。本轮独立分支audit/fayo-log-design-followup-20261210，不改另一线server/行情/策略/通知/账户。

## 已有工作继承与设计协作

先核对活动#979/#984/#985与#986的全部改动路径。#986准确77642bc3452250296192b429c053493fdedf1dda已包含竞品研究、粉紫品牌研究终端方向、三方向原型、卡片原语、日线图表OHLC替代及双端证据；复用其成果，不重造设计系统、不同时修改其card-system/daily-candle-chart/decision-view/product-shell/SW/CI目录。已在#986协调。本线实际升级只改app.js全局搜索及原浏览器验收入口。

用户要求的设计专家已作为独立只读审查角色工作，Codex负责代码。已读云端FAYO design技能及仓库同名技能。沿用#986的B研究终端方向：品牌粉紫与市场涨跌语义分离，证券/日期/价格状态/风险优先，桌面并列比较，手机摘要→详情，卡片表现层不承担取数、权限或业务计算。

独立官方资料实读：IBKR Desktop官网 https://www.interactivebrokers.com/en/trading/ibkr-desktop.php 和W3C Modal Dialog APG https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ 均返回200。仅支持统一任务工作区、模态内焦点与关闭回原触发器的设计判断；未登录实测付费终端、不复制素材/专有字体。全球竞品矩阵和品牌/图表主规范复用#986原来源，不将官网宣传当实测。

## 问题、修复与证据

| 级别 | 定位 | 原证据与用户影响 | 改动/验收 |
| --- | --- | --- | --- |
| P1 | app.js openSearch收藏GET回调 | 原真实服务+浏览器中，Tab已到工作区按钮后config迟到回包replaceChildren，按钮断开，焦点丢失 | 有结果焦点时仅记录待更新，回到输入框才按最新收藏重排；输入查询和原权限/版本/取消门保持 |
| P2 | app.js openSearch入口 | 连续Ctrl+K先删除旧弹层，清空查询；Escape无法回到原搜索按钮 | 复用现有搜索弹层和查询，关闭恢复原触发器；不增加请求 |
| P1 待继续 | 搜索/身份模态 | 仅aria-modal与Tab循环，未使背景inert；源码风险，尚未完成辅助技术终验 | 本批不重写全弹层生命周期，后续独立修复需覆盖退出/撤权与背景恢复 |
| P2 后续 | #986移动首页fixture | 390宽“大盘一眼看”top4916.5，320宽5207.23，关键事实阅读距离仍长 | 沿原home-layout摘要层级审查，不能据卡片首批宣称全站升级完成；不是物理手机结论 |

旧源码在同一个浏览器用例实际同时失败：repeat shortcut cleared draft、close lost original trigger、late favorites detached focused destination。修后1440/390各3项通过，0页面错误/外部请求。原fayo-session-paths-browser-check追加两端同一路径，原32路径全部保留，总34路径通过；只在原已登记CI入口增加断言，不改#986的CI目录。原客户端日志/UX/新离线审计23/23及npm run check通过。未安装新依赖。

## 历史日志核查（只读）

通过原FAYO网关read_logs读取当前进程脱敏尾部300行；工具回执bytes=209397。未输出/提交正文，仅在内存计数，目标Webhook/Bearer/Basic模式匹配0。read_file分别读取生产根client_errors.jsonl及client_errors.jsonl.1，均返回ENOENT。以上只证明指定路径当前不可读/不存在及脱敏尾部无模式；不证明所有历史日志、已删除文件、备份或未脱敏原文从未泄漏。未检索无关私有配置，未清理日志、轮换凭据或触发消息。

新增离线scripts/audit-client-log-credentials.js：对操作者明确指定的有界普通日志只读，拒绝软链接/增长/超16MiB文件；仅返回文件整体SHA256、字节数、疑似模式计数，不返回路径、行、匹配值或凭据单独摘要。支持两层URL编码检测；模式不穷尽，因此始终completeDisclosureAudit=false，零匹配不出具无泄漏证明。合成凭据/编码、字节保全、CLI不泄露、空文件、软链接/超界/失败脱敏测试2/2。统一运维主体可在私有节点对留存文件执行，超界需在私有环境按受控分片流程审计，不能绕限。

若发现实际凭据暴露：先保全私有证据，仅报告类型/计数/受影响系统，再为具体撤销/轮换及消费者更新取得单独授权；本线未执行此类变更。

## #983具体提案与权限阻塞

当前集成读取branches/dev/protection就返回403 Resource not accessible by integration；gh同样403。仓库元数据admin=true描述用户角色，不能代替GitHub App的administration授权。未尝试扩大令牌、提取浏览器凭据或越权写配置。

可审查JSON为dev-protection-proposal.json，尚未应用：强制PR，要求最新基线及verify/verify-web/visual-geometry/commit-status-coverage/per-commit-evidence五个原稳定检查；适用管理员，禁止强推/删分支，解决对话后合并。审批数0，保留单维护者能通过原门禁正常合并；不授予新角色、不强制线性历史，保留原正常merge方式，不新增费用。strict要求新dev组合重新验收是预期安全效果。应用需用户针对该权限设置明确批准，并由具有administration权限的原管理员连接操作；未将准备提案写成已修复。

## 发布、依赖与回退

只发布app.js表现修复；后台核心运行不依赖此新增审计CLI/浏览器helper。现有SW publicShell在线no-store重新验证相同URL，因此不必为本补丁修改#986认领的SW；离线旧副本不等于上线。原APP_VER及接口/权限/数据格式不变。正式版本与统一缓存发布由唯一发布主体协调，不碰在途server.js。

原精确PR门禁及正常合并另记录在PR；不借#982或#986结果签收本候选。没有生产发布、重启、回滚、发送、交易或新费用。回退只撤本批app.js表现代码及审计工具/测试，保留其他线所有成果和合法数据。全站卡片/专业图表迁移、模态inert、完整备份恢复、历史日志全面性、真机/辅助技术和长期性能仍未完成。


## AUD-LOG-RESOURCE-01（续接492c2250）

只修原离线日志CLI的匹配计数内存，不改生产运行或其他线文件。原16MiB输入界内的12,800,000字节合成日志（400000条Bearer模式）在V8旧生代48MiB限制下，准确492c2250原脚本SIGABRT，stderr确认heap out of memory，未超时。原实现把所有matchAll结果存成数组，输入有界仍可随匹配数放大内存。改为逐项计数，不保留匹配数组；同一受限子进程通过并返回400000，原文件SHA和内容不变、不返回凭据/路径。新测试加原审计2项合计3/3通过；语法/diff通过，原隐私、编码、软链接、大小和失败合同保持。限制是V8旧生代而非RSS/整机总内存；不是生产负载或硬件耐久认证。旧源码取自git show，不换生产程序；禁用本地core dump，零外部请求、零生产写入。原必要PR门禁另验，不手工重跑未受影响旧全量。

## AUD-BACKUP-BOUNDED-READ-01（2026-12-11）

原离线WorkBuddy记录导出预检先stat限制32MiB，随后readFileSync(fd)读到EOF，且只检查原fd大小/mtime。实际合成临时文件复现：stat后稀疏增长会实际读33554433字节才拒绝；换名并置入新合法导出时，旧fd仍获file-hash-matched的旧快照；无writer的0600 FIFO在1.5秒子进程期限仍阻塞。最终旧3例0/3，未触真实备份或网络。最初计量曾重复计算readFileSync内层readSync，已去重，以上采用校正后实际字节数；初稿失败日志本机保留。

仅本CLI改为先lstat验证私有普通单硬链输入，复用未改动的bounded-evidence-json定长读取、路径/祖先/描述符身份验证及NONBLOCK/NOFOLLOW；将读取前私有检查与已读证据的纳秒身份绑定，保留原32MiB及0400兼容。原9项加3真实文件/CLI故障边界共12/12、0失败/跳过/取消；语法及diff通过。沿用原共享读器既有精确证据，不手工重跑未改完整套件。

只读结果仍是structure-only；不授予导入/恢复权限、不改变账户、不写源文件。它不证明309/2301历史变化已查明，也不解除生产完整备份/隔离恢复/保新回滚门禁；原A-2301资源故障及私有日志方案由各原owner接续。独立分支fix/fayo-backup-evidence-read-20261211，准确组合门禁与正常合并另验；零生产操作、外部调用或新增费用。
## AUD-BACKUP-BOUNDED-READ-02（2026-12-11）

相邻离线advanced-safety-operations的record/readSpec仍先检查大小后readFileSync到EOF。仅合成临时文件实证旧四例全部失败：源/清单并发增长实际读33554433/1048577B，两种路径换名仍继续预检。旧日志保存在本机/tmp/fayo-drill-read-before.tap，不含真实生产输入。

两入口复用未修改的disaster-recovery.captureBytes，沿原定长读取、尾部一字节探测、路径/描述符/祖先检查，不另造读器；32MiB源、1MiB清单、原账户/审计锁及加密隔离演练合同保持。原11+新4共15/15，失败/跳过/取消0，语法/diff过；原共享读器证据继承，未手工重跑无关全套。准确组合门禁/合并记录在同PR和#168原认领；未生产操作或增费，不代完整备份、309/2301归因或生产恢复验收。

## AUD-OPTIONAL-READ-01（2026-12-11，原RES连续性/资源条件）

四个现有可选证据入口（six-photo、public-probe、parallel-market、optional-research）在lstat后无界按路径读取。真实临时文件增长至原8/1/4/4MiB上限+1仍完整读取；同长换inode、无writer FIFO及无效UTF-8均未拒绝。原20项4过16失败，修复复用未修改的bounded-evidence-json与各自原上限，增长后正文读取0B。另six-photo只投影原instrument.kind/code，避免额外字段与原始对象引用进入dashboard。新21与原相关消费者共118/118；原FIFO反例在1500ms子进程期限阻塞，当前回归期限5000ms留CI调度余量，不作为性能指标。原unconfigured/invalid、schema、报价时效与只读/禁通知门禁保持；祖先符号链接按共享读器原安全合同拒绝，不增加公开目录或0600限制。

账户审计备份validateBundle原verify后按路径重读META；隔离增长176→1048577B仍完整读取并进入下一恢复阶段，最终原restore会再次verify并拒绝，不能宣称整个恢复错误成功。改为从刚验证的manifest取META的size/SHA，再用原captureBytes读取；不新增容量上限。新3+原ownership5与rotation14共22/22，原合法超过1MiB元数据保持兼容。子单元原提交fdfbfb36与本候选文件逐字节一致。所有输入均合成，无网络、生产读取或恢复应用；原始前后输出见[runtime-read-20261211](runtime-read-20261211/)。早期meta测试夹具错误未计为源码缺陷；源码未改后纠正夹具取得的旧2失败/1兼容通过才为因果证据。

准确组合PR/必要门禁/合并与生产分别验收，状态以共享#168原认领为准；不代2301/309归因、18域完整恢复、保新回滚或真实交易日/实际收件。

### 原AUD-OTP-CLOCK-01：冻结/慢走剩余条件

一次真实单调等待300216.864ms后，原模块在墙钟冻结/四分之一速度下仍允许challenge、排队isCurrent与先兑换grant；返回剩余300/225秒。原源SHA及纯合成统计在同目录otp-real-elapsed-before.json，无网络/真实发送/验证码或token输出。候选按票用WeakMap保存单调deadline，grant继承，剩余取原wall与单调最早截止；原绝对expiresAt与外部记录格式保持。原60秒冷却同时计经过时间但重发不重置5分钟或tries，8次/10分钟hits窗口原样且时钟异常不清预算。单调无效/回退继续撤销临时授权。新9项旧8失败/1通过→9/9，新及原OTP/队列/实际HTTP消费者75/75，原回拨7项不修改不重复单跑。otp-before/after/related.txt及authority-*.txt是Node原生spec输出，非TAP。此修复不是对同时停止的全部时间源、跨进程或生产NTP现场的全面认证。

保存的原始TAP/spec输出副本仅去除行尾空白以满足原diff门禁，测试内容/失败与计数未改；原始输出仍按原采证位置保留。

8f准确CI完整15277/15277，但browser48731855745原20秒controlled等待失败；两处等待原错误不可区分，本机原helper双端与online控制均保持原断言通过，尚未确证CI实因，不能称产品故障或已修复。原失败统计/本机隔离结果同目录保留；仅给两处原20秒等待补阶段/视口标识，C原请求时点注册逻辑、请求响应、Promise顺序及全部断言保持。正常继承新devc88b3c43/#1008后必须取得新准确组合门禁，不用旧成功签新头，不重跑未变本地全套。

### A最终收口：设备码、弹层返回及repair输入（2026-12-11）

三项均沿原#168独立认领，不改变策略或另建能力。设备授权码保留原五分钟绝对截止、设备确认/账户绑定/权限，仅加入进程内单调期限及已观察时钟异常的不可逆撤销；原真实300222ms冻结/慢走及到期后回拨反例、79项相关验证与最后新增3边界分别保存在auth-code-*，不重复相加。隔离确认夹具不代表真实设备越权。

原账户弹层→Ctrl+K→Escape丢失原入口焦点；WeakMap继承连接有效的原触发节点，1440/390真实浏览器各4例与原UX组10通过。设计专家源码/交互复核见modal-design-review.json；未签真实读屏、背景inert或物理设备。

repair私有读器复用原bounded-evidence-json，在原512KiB/2MiB与私有0400/0600限制内拒绝FIFO、增长、换inode。原7失败/3权限兼容，修后原19+新10=29通过。另新增原公共factory真实归档消费：旧源FIFO进入同步open并5秒超时，新源正常返回null、未进入open，单独1/1；不重复跑29。证据repair-read-*与repair-public-*保持原失败；不宣称增长输入被原策略接受，也不代普通磁盘停顿或生产资源延迟认证。

代码/纯合成证据已永久保存于设备码后续分支9ddf374e，现保完整父历史归入原#1009一次最终组合门禁。原462的19项/15283通过仅属旧身份；最终准确门禁、正常合并与生产部署分别登记。恢复/2301/309原现场、正式送达及实际交易日条件仍沿原owner，不以本批代码通过关闭专项。

### 原研究worker异常投影：AUD-LINKED-ERROR-01 / AUD-WORKSPACE-ERROR-01

真实隔离准入worker与原research-read-reply证实：损坏的证券记忆目录触发ENOTDIR，损坏为目录的workspace.guard触发EISDIR，原editor422响应均含私有绝对root；不是匿名越权或已发生生产泄漏证明。只改两个worker的失败投影，原研究算法、存储、账户锁、资源准入和权限不动。联动研究保24条原固定输入提示，其余异常固定文案；偏好只遮蔽带负errno/syscall及OS错误代码的原生I/O异常，原业务提示/403/409/422保持。未确证的相邻catch不盲改。

联动worker新真实可达/合法输入/成功对照与原消费者55/55，偏好新3旧2过1失败→新及原授权/诊断消费者15/15，分别继承不相加。公开前后证据：runtime-read-20261211/linked-error-before.json和linked-error-after.tap；private-worker-errors-20261211/workspace-before.txt、workspace-after.txt（原生spec输出，不冒TAP，仅归一化checkout前缀及行尾空白，原SHA保留）。异常正文和临时私有路径未入公开证据，损坏目录inode及合法原档案保持。独立子提交6a593029/2f1078c5原代码字节保留在本组合，无网络/生产操作/费用。

原#1009准确03b266c9完整15326中15325过/1失败（取消/跳过0）：旧view-session-entrypoints全文件首delete终点先于issueDevice，提取为空；实际redeem绑定未改。只限定原兑换路由后的提取、加正向索引断言，原5安全断言全保留，旧1失败→新1/1。原失败ci-failure-03b.json及view-entry-*.tap永久保留。因实际失败必须形成新准确头，本组35ef已保存的两项边界及新增原生错误状态修正正常归入同一#1009，不另开PR或重复完整门禁。生产统一发布、18域完整恢复/保新回滚、2301/309缺原件及真实业务/自然条件继续原owner，不以此代码验收关闭专项。

独立反审新增真实边界：私有路径含conflict时，同一原生EISDIR被旧正则误分类409；只让已识别的原生I/O优先422，原应用403/409/422逻辑不动。新增实际worker/reply旧1失败→新1/1（workspace-native-status-*.tap），未重跑仍适用的15/55。原两后续源码已35ef0c8b永久保存，最终以其正常子提交归原1009；旧03b浏览器自然完成、结果只属原身份，不取消或混签。

# SIGABRT / OOM：继承已有证据，保留未知因果

继续原DTL 67.e/f，沿[共享#168原认领](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7615590279)接续；不是新专项、新事故调查或新崩溃实验。本轮新增网络请求、生产读取/写入、测试子进程、发送信号、OOM/压力、市场计算、真实通知/交易和费用全部为0。

## 当前可以确认的继承范围

已把原A/C材料中的SIGABRT和OOM研究、真实有限现场观察、旧推断及后续范围解除分开保存。这里的“已继承”是准确文档与源码内容可追溯，不代表DTL独立认证了没有持有的原始stderr、宿主系统日志或生产根因；原67整项不签收。

|原条件|本包状态|不能据此宣称|
|---|---|---|
|67.e 继承SIGABRT相关已有研究证据|已有研究文档/旧新源码及修复后原CI证据已继承；原失败stderr未由本包独立认证|真实生产根因或全部67已验收|
|67.f 继承OOM相关已有研究证据|已继承合成受限heap OOM及生产原因未知的既有结论；不认证真实生产OOM|真实生产根因或全部67已验收|

## 七类历史上下文分别看

### synthetic-audit-resource

原观察责任：A独立审计执行线原离线日志资源反例；DTL仅继承。

原时间：documentSection=AUD-LOG-RESOURCE-01（续接492c2250）；exactRunTime=原段落未记录精确执行时刻，不补造；sourceDocumentLastCommit=46299e79188e6e818b7601cf6774f355fd8fee9b。

原材料已记事实：原A文档记录12800000字节/400000合成匹配在48MiB V8旧生代下旧492c脚本SIGABRT且stderr为heap out of memory；旧源码物化matchAll数组、新源码逐项计数可直接从Git核对。

未知：本包未取得该旧失败的原stderr/退出原回执；文档所述SIGABRT/heap OOM不由本次重新认证。没有真实生产OOM/宿主机物理内存耗尽证明。

因果边界：源码支持匹配数量引起额外分配风险及修复机制，不把合成受限V8旧生代现象外推为生产Guardian退出原因或RSS硬限制。

原责任链解除/接续条件：如需提高旧失败观测的独立证据等级，由A提供原有脱敏stderr/退出码/原运行身份；不要求重新崩溃，生产归因仍需原宿主/进程生命周期证据。

逐字来源索引：audit-synthetic-abort、old-array-count、current-stream-count、current-limited-subprocess。

### production-process-observations

原观察责任：原根执行线/只读现场复核；A独审，C恢复责任保留。

原时间：firstAsOf=2026-12-07T17:22:53.683Z；firstProcessStart=2026-12-07T17:20:45.022Z；secondAsOf=2026-12-07T17:28:46Z；secondProcessStart=2026-12-07T17:26:21Z。

原材料已记事实：旧公开回执记录两次不同启动时间与120行有限日志窗口，窗口分类OOM/uncaught等为0。早期F02根独审仍pending的决定原样保留。

未知：完整生命周期退出原因、宿主OOM/实例退出事件不齐；120行无命中不能证明历史无OOM，也不等于发生OOM。

因果边界：真实观察是文档中已记下的有限现场状态，本包无生产访问、未持有原系统日志，不能独立认证整段现场或推断重启人为/平台原因。

原责任链解除/接续条件：由A/C原授权只读运维链提供既有相同时窗的系统退出/容器或实例事件、完整原日志与准确进程身份；其他研究不被此缺口阻塞。

逐字来源索引：observed-first-process、observed-later-process、bounded-tail、tail-not-rootcause、original-f02-pending。

### guardian-scope-review

原观察责任：原F07根只读复核；A独审/C受控恢复。

原时间：oldLoadFailure=2026-12-09T12:39:51.236Z；postUpgradeBoot=2026-12-10T09:41:38.629Z。

原材料已记事实：旧审计有一条Cannot access audit before initialization装载失败；后升级新boot及task_query证据解除的是旧缓存回退范围推定。原文保留日志18299字节/163事件hash。

未知：Guardian生命周期变化原因依然未知；本包只有原公开复核及摘要，未重新读取原guardian原始系统日志。

因果边界：装载失败为一条具体历史错误，不能与全部启动变化混为同因；解除旧缓存范围阻塞不等于证明恢复全域或SIGABRT/OOM根因。

原责任链解除/接续条件：该旧缓存范围具体阻塞已由原证据解除，无需为此新重启；未来若缺新boot/范围由原管理主体按既有授权核验，未知根因另需原生命周期证据。

逐字来源索引：guardian-boot、guardian-load-error、guardian-scope-cleared、guardian-lifecycle-unknown、guardian-unknown。

### sys009-boot-count

原观察责任：原独立大体检/A线；C恢复与宿主管理权限责任不变。

原时间：sourceDocument=2026-12-10 RELEASE_CANDIDATE历史阶段；observedWindow=04:27Z至16:35Z；该段未单独给完整日期，保留原表述。

原材料已记事实：原只读Guardian记录61个不同PID的boot，15:20后5条boot没有已留存watchdog或发布事件。

未知：固定工具缺宿主退出/OOM/实例事件；61个PID不是已证61次业务崩溃，历史档案无损也未证。

因果边界：只能继承文档所述boot身份数量和缺项，不升级为事故发生次数、OOM结论或故障预测。

原责任链解除/接续条件：A/C原owner提供已存在宿主退出/实例生命周期与完整审计关联；不由DTL制造崩溃补因果。

逐字来源索引：boot-pids-not-crashes。

### f02-later-acceptance

原观察责任：原F02根正式验收归档；A/C既有职责。

原时间：runtimeProjectionAsOf=2026-12-10T14:49:25.223Z。

原材料已记事实：后续F02正式文件status=accepted，有限窗口242源码映射/已解析源码身份完成，不能仍把早期pending当作最新同项结论。

未知：同一正式归档明确Unknown restart/exit causes remain unknown; no OOM inference，deployGitSha仍null等边界保留。

因果边界：F02有限身份诊断验收不认证全部67、完整恢复、后续PID或未知退出原因；早期pending与后续accepted是不同阶段。

原责任链解除/接续条件：身份原条已按原范围验收，不人为重开；退出因果仍由原A/C拿原宿主/进程事件，不新增前置门槛。

逐字来源索引：formal-f02-accepted、formal-f02-window、formal-f02-unknown。

### worker-budget-history

原观察责任：原任务54 worker实现/接续主线C；A保留独审资源边界。

原时间：pausedAt=2026-11-26；历史封存状态，不冒当前部署状态。

原材料已记事实：旧9包装器声明合计1984MiB，后固定后台最多2个/768MiB及风险1个/128MiB；文档明确这些是V8老生代声明，不是RSS/跨进程或Python硬限制。

未知：该封存文本未证明真实OOM、生产负载/跨主机资源硬隔离；当时专项与最终组合状态分开。

因果边界：资源准入代码/声明总和不能作为实际内存峰值或生产OOM根因，不借历史暂停状态否认后续成果。

原责任链解除/接续条件：正式现场负载、跨进程/主机及子进程资源由原C/OPS/A在既有权限核验；不新增费用或重造调度器。

逐字来源索引：task54-no-oom、task54-not-rss。

### dtl-synthetic-boundary

原观察责任：原DTL隔离实验；生产根因仍A/C。

原时间：dtlScope=原DTL2026-12-11隔离控制及已有压力样本。

原材料已记事实：原第49批续接已明示SIGKILL/EIO不代生产SIGABRT/OOM；压力old-space参数和采样RSS不同，未来driver说明修订未再跑性能。

未知：本包不新增压力、故障或生产证据，没有全系统所有故障生存能力结论。

因果边界：不把人工信号、内核受限测试、堆声明或RSS采样替代真实生产异常因果。

原责任链解除/接续条件：原实验结果按已存样本复用，只有新输入/新反例才由原责任线评估是否需要额外隔离验证。

逐字来源索引：sigkill-not-production、pressure-no-new-benchmark、pressure-rss-scope。

## 对用户最重要的界限

- 原离线审计的12,800,000字节/400000匹配是合成输入；48MiB是V8旧生代参数。它不是生产负载、进程RSS或宿主总内存上限。旧数组计数与修复后逐项计数可从Git核实，旧SIGABRT/heap OOM原stderr未由本包取得。
- 两次进程启动、Guardian 61个boot PID及有限日志窗口都不能直接换算为真实崩溃/OOM次数。有限日志未匹配OOM也不能证明全部历史没有OOM。
- 早期F02 pending与后续正式accepted按时间分别保留。后续有限源码身份验收没有自动查明退出原因；F07解除旧缓存范围推定也没有要求为此再重启。
- 原SIGKILL/EIO是临时合成控制；旧worker预算和本压力old-space/RSS各有边界，不能混为同一生产事故或预测未来故障。

## 准确文件与身份

每份来源保存固定Git提交、blob、SHA256和字节数。原时间和23个具体句子/JSON字段原样保存在[inherited-crash-context.json](inherited-crash-context.json)，以下链接只用于阅读；身份以记录的Git对象为准。

|来源|准确Git提交|SHA256|
|---|---|---|
|[guardian-md](../../../../docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/closure-161-20261210/F07_GUARDIAN_SCOPE_REVIEW_20261210.md)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`2b961a98559b851dd9eeb99416b42d9fbd6e6fe34a6ad8c601bd54af43e68f1b`|
|[guardian-json](../../../../docs/validation/fayo-intelligence-skills-1.2/failure-repairs-20261208/closure-161-20261210/F07_GUARDIAN_SCOPE_REVIEW_20261210.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`b535880c1ee955c7ec9781865bb63d4e74cd20d55a51a30dbf8f5844a39531dd`|
|[formal-f02](../../../../docs/validation/fayo-intelligence-skills-1.2/v3/f02-formal-162-20261210/FORMAL_F02_162.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`d20618c3d1dd4256dce8b9b9d872ad129cf1b898e512d4fef83c8b3728e010c3`|
|[f02-runtime](../../../../docs/validation/fayo-intelligence-skills-1.2/v3/f02-formal-162-20261210/RUNTIME_PUBLIC_PROJECTION.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`94f3d9ade6b75a6f77c7ec6ce3d34e6acd4b5b0c5390e879b1b8f2604ce6e9f0`|
|[observation-readme](../../../../docs/validation/fayo-intelligence-skills-1.2/v3/increment-delivery-observation-20261208/README.md)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`be590149745889d9d828c3e582b557c2f77d4e724f1cc66945673988cce35d2e`|
|[observation-json](../../../../docs/validation/fayo-intelligence-skills-1.2/v3/increment-delivery-observation-20261208/observation.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`ca1270f6ce3bf21135fbef31c007787c4ca889fa49ddedbbb50269412e3ffa83`|
|[original-review](../../../../docs/validation/fayo-intelligence-skills-1.2/v3/increment-delivery-observation-20261208/original-scope-review.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`d02b636fe0401e12c4430e8a75c23bc1b5ecb00d0a3b4d3e6adb11e1870e7692`|
|[independent-audit](../../../../docs/validation/fayo-independent-followup-20261210/README.md)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`10b51de2d0f8803dc91ade38321207d92df20bc607793c5aedca2f414f592606`|
|[system-health](../../../../docs/validation/fayo-system-health-20261210/RELEASE_CANDIDATE.md)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`9611987d7cb9ad102aa123b446e40835c2c655604139bd33c0295a1431007124`|
|[dtl49](../../V6_%E7%AC%AC49%E6%89%B9_%E7%A6%BB%E7%BA%BF%E6%A8%A1%E6%8B%9F%E8%B4%A6%E6%88%B7%E4%B8%8E%E7%A0%94%E7%A9%B6%E9%97%AD%E7%8E%AF.md)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`bc56c70047ffa6943017395ebb8811e0526fe1658560222e35528e48874e0a0a`|
|[task54](../../../../docs/FAYO_TASK54_PAUSED_20261126.md)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`e31789031f7cba9180348fe8a9092f023f4106777571a89b22775f4bae4c930c`|
|[current-audit-test](../../../tests/client-log-credential-audit.test.js)|`e10ffff165ddfa5db4e9c57930ea8613c149f957`|`a20760c6938ced7e025ef62c3d2b774cb1e4689fea265823ce329a2f04def0df`|
|[current-audit-cli](../../../scripts/audit-client-log-credentials.js)|`e10ffff165ddfa5db4e9c57930ea8613c149f957`|`38523e9e263dcc84201d11c5181ab279f819323b738b9f2cb7724930f171130e`|
|[old-audit-cli](../../../scripts/audit-client-log-credentials.js)|`492c2250566c9e46c643de3ebc854484d6f829cf`|`3d8006e260348976bf9dd3a561fb1c630baab0ba91887e4b8b0d0406cf17de50`|
|[pressure-revision](scan-pressure-render-revision.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`3e454cecfd4013fa1b4c7b2cf5d5717cb32f3b0bbaddfffb4100fa26d4532440`|
|[pressure-summary](scan-pressure-baseline-summary.json)|`26eb912bbc8ca9afdc73d54d93ee7e6616368698`|`72b763a953b9564f3d4c5aadf43a9035338d40c715e4419eac4239111d838f1e`|

修复后另有原准确e10 CI通过行（不是本轮重跑）：`ok 1761 - dense bounded logs can be audited under a 48 MiB heap without retaining every match`。该行只支持当前修复后受限合成输入通过，不证明旧失败stderr或生产OOM；来源通过行文件SHA保存在JSON。

## 离线校验

```sh
python3 V6_BO/docs/validation/digital-twin-20261211/inherited-crash-context.py --check
```

该标准库程序仅用只读Git核原文/字段、源码和hash，不加载或执行旧CLI、不启动Node，不触生产。需本地保留指定Git对象；缺对象明确失败，不用当前源码冒原身份。

源码/文档hash只能证明准确保存的内容，不独立认证未持有的旧系统原日志、生产因果或所有历史事故；未明保留未知，旧局部阻塞按后续确证阶段解除，不让缺口阻断其他原80研究。

A保留独立审计与真实事故核验，C保留原恢复/发布责任；DTL只继承隔离研究上下文，不新增服务或越权排障。为遵守本轮不新增网络请求，未再次POST共享台账，继续原已登记67.e/f认领。

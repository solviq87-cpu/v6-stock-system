# 两轮开发、两轮检查与证据范围

## 当前08内容接口补齐后的冻结验收

继续原第二轮全项检查时发现08仍有本专项可做的内容适配，已补入实际workspace GET/export。新附件验证原事件body hash/inputHash和原候选投影，旧日/未来/到期及篡改明确拒绝；原复盘组合保留旧正文，发送、成交、批准和消息回执权限不变。

当前源码冻结 **2852文件**，指纹 `7937b9bb4d6d596b6f610b50c7184b70621e9cb28a0d8e1541c1182e2884afa4`。新9项及相邻接口 **45/45**，非作者反例 **9/11→11/11**，原复盘builder/producer/policy桥组合 **9/9**。固定17个规则/助理依赖文件逐字节匹配。原候选31例、评估11例及120根真实档案离线回放再次通过，0独立成熟新增效果样本。完整原生回归 **9783项：9782通过、0失败、0取消、1项本机PowerShell条件跳过**，399.3秒，退出0，TAP计数/计划完整；静态检查通过，2852文件前后字节一致。见 [最终本地回执](continuation/daily-notice/FINAL_VALIDATION.json)。新精确远端门禁记录在PR #643当前头。

[本次内容与验证](continuation/daily-notice/README.md) · [原消费者组合](continuation/daily-notice-interop/README.md) · [非作者原反例](continuation/daily-notice-cross-review/README.md)。`SOURCE_MANIFEST.json`绑定当前源码；下文较早的测试数字及指纹按各自历史范围保留，不能移作本次新源码回执。

### 前一2fd提交的六套门禁

`2fd4d0d9973c859841ffd74a10fe2b20257756a3`六套原工作流全部成功：PR/push主CI各9774/9774、0失败/取消/跳过，PowerShell实际执行；PR/push浏览器各45个UI脚本加1个clock成功，逐提交与覆盖成功。实际PR检出cd9f7d0，push检出2fd，两者树均为1a699808。两张1366/390日常结论截图经视觉复核，无裁切/重叠，未知市场、0优先/1观察、条件与风险可读。见 [完整历史回执](continuation/ci-2fd/README.md)。这些是隔离浏览器证据，不代替生产设备或后续新提交。


## 历史：来源声明与执行时钟补修后的冻结验收

本节本地全量绑定d8cf2cdb的运行及原生测试字节。该提交的首PR浏览器在原共享模板读取竞争处失败，日志保留；现复用3eb96d9a已交付的单脚本顺序修复，原24个断言全部保留，原5秒与3×150ms预算不变。生产源码和原生测试字节未改；当前源码清单仅该浏览器脚本变化，新精确远端CI仍须单独通过，见 [浏览器补修及来源](continuation/browser-gate-fix/README.md)。

本次完整原生回归：**9774 项，9773 通过，0 失败，0 取消，1 条件跳过**，402.3 秒，进程退出 0，原 TAP 完整性检查通过。唯一跳过仍为本机缺少 PowerShell 的 actual wrapper；没有跳过研究功能。静态检查及 `git diff --check` 通过。

最终源码、配置、夹具和资产冻结 **2850 文件**，指纹 `2bf80794ef818e25e840ee70e909cd5f2c0e772e30ae39e9a5001fecc55c316f`；全量前后字节一致。[SOURCE_MANIFEST.json](SOURCE_MANIFEST.json) 为当前清单，旧子目录源码清单保留为其历史检查的绑定，不能当作新版本全量回执。

本次候选原关联161/161、执行时钟原关联90/90、固定依赖推送组合20/20通过；范围有重叠，不与9774相加。最终候选31例、评估11例同输入比较再次通过。真实公开档案离线回放为120根日线、16次评估尝试、0可认证成熟效果样本；没有重新采集或外发。

两项真实反例均保留修前失败：来源声明丢失1/7→7/7，非正执行时钟1/11→11/11。非作者又分别执行11项候选边界与133个执行时钟断言，合法正控制及原四期限有效收益保持。

证据入口：[最终本地回执](continuation/FINAL_VALIDATION.json)、[本轮日志索引](continuation/LOG_INDEX.json)、[最终同输入比较](continuation/comparisons/README.md)、[固定依赖组合](continuation/push-interop/README.md)。运行 `node docs/validation/fayo-intelligence-quality-20261130/verify-delivery.cjs` 可只读核对当前源码、证据清单和正文链接。

## 两轮开发后的两轮全项检查

原开发过程中的即时自测及交叉纠错按下面历史顺序保留，不改写为从未发生过的执行顺序。本次在两轮开发成果均已存在后，再对原01—10分组进行两轮统一收口检查：

| 分组 | 第一轮：真实调用与缺口复核 | 第二轮：修后独立检查与冻结验收 |
|---|---|---|
| 01 | 保全123个旧修改文件，核对基线、任务和文件归属 | 新源码清单、原任务书、检查点及交接链接核对 |
| 02—04 | 实审环境、板块、候选、指数、解释与screen链路；发现负面声明丢失 | 修后161项关联、非作者11项边界及最终同输入比较；完整回归覆盖 |
| 05—07 | 实审归档、生命周期、协议、评估、全部分母和批准；发现非正执行时钟 | 修后90项关联、非作者133个断言及同条件比较；原档案真实数据离线回放 |
| 08 | 核对日常摘要页面/导出后，继续发现自身内容适配缺口与两个来源绑定反例 | 补实际dailyResearchNotice入口；45项关联、非作者11项和原复盘9项组合通过；正式共享调用与真实消息关联仍待 |
| 09 | 核对共享时钟、负面声明、缺失、策略和消息身份合同 | 固定13依赖文件一致；跨专项最终共同提交仍由总管集成复验 |
| 10 | 审核原日志、哈希、断链和缺少清单，保留全部失败证据 | 2fd六门禁历史归档；当前2852文件9783原生回归完成，精确提交门禁记录于PR |

本机浏览器复试：系统wrapper存在但主binary缺失；已有真实Chromium binary正常启动参数仍被宿主process_singleton socket EPERM及crashpad ptrace EPERM阻止。两次原日志保留，未改权限或放宽断言。最终远端双端浏览器及PowerShell门禁须读取本提交自己的原CI，不能把本机静态检查代替。分组08生产消息接线及09最终共同版本的依赖不因此转绿。

## 开发轮次

第一轮：核对完整工程、原研究和推送交接，冻结基线；开发来源可知时点、重复支持、原候选解释、生命周期截点、全 attempts 分母和固定评估窗口。保存修前失败，不把新增测试数当改善指标。

第一轮检查：各实现的原消费者回归、同输入基线对照和独立交叉反例。确认真实来源声明不能只在上层过滤，原 archive builder 与 benchmark 下游也须检查；原规则数量不能产生独立确认。

第二轮：修复交叉检查发现的风险默认值放松、负面引用丢失、缺原时点误优先、超长期限越过保存预算、目标未收盘分类、基准声明校验、两进程同请求协议时间竞争、证券身份冲突。补实际策略包版本/hash通链、两个研究端点等待前冻结、日常摘要和原页消费。

第二轮检查：由未实现该模块的检查者验证 root/候选/评估/生命周期边界，运行完整回归、真实公开源一次采集及原消费者、三模块推送组合。第二轮不只复跑第一轮正例，还保留独立反例修前/修后结果。

## 关键反例闭合

| 独立发现 | 修前问题 | 修后证据 |
|---|---|---|
| 超范围风险 101 | 严格输入规范化后意外变成中性默认 | 原夹到 100/risk_off/原拒绝保留；729 合法组合无变化 |
| 日常优先边界 | 晚到资料、撤回、独立反证、失效声明和无效期限可遗漏 | 原 1/9 正确 → 最终 10/10；有效正控制及显式合成来源负例同时存在 |
| 原协议并发登记 | 相同原 capture 两进程在锁外产生不同 registeredAt，误报内容冲突 | 原锁不变；仅同原内容复用首个事件，真实双进程检查 1/1 |
| 候选身份矛盾 | code 与 symbol 冲突可能交叉展示 | invalid-security 拒绝，原去向可查 |
| 期限超长字符串 | Date.parse 接受极长 ISO，破坏有界 context | 使用原 strict researchInstant；预算边界和反例通过 |
| 负面原 bar/benchmark 声明 | builder 投影时丢失，收益评估误收录 | 原输入整体拒绝，不静默删行改变持有窗口 |
| await 期间候选被改 | 原浅 slice 共享对象与原状态 | 原前 50 条深冻结；独立 7 项与原关联文件共 16/16 |

独立日志在各子目录及 `integration/`。同一测试可能出现在关联回归与最终全量中，不能相加称独立覆盖量。

## 续接前的历史本地验证

冻结运行源码及测试后的完整 `npm test`：**9756 项，9755 通过，0 失败，0 取消，1 条件跳过**，约 388.6 秒。跳过项是 actual PowerShell wrapper，本机缺少 PowerShell；不是研究功能跳过。原 TAP 完整性检查成功退出。

完整命令（`V6_MODEL_PYTHON` 指向已经具备原要求依赖的现有环境）：

```bash
TZ=Asia/Shanghai V6_TEST_CONCURRENCY=2 \
V6_MODEL_PYTHON=/path/to/existing-ml-environment/bin/python \
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 npm test
TZ=Asia/Shanghai npm run check
git diff --check
```

本机 Node 24.22.3，原生 Python `/usr/bin/python3`，现有模型环境具备 scikit-learn 1.8.0、LightGBM、XGBoost；没有新增外部 API、模型服务或付费依赖。并发 2 和单线程 BLAS 是验证进程预算，未修改生产资源配置。

`npm run check` 通过。全量包含实际隔离 HTTP 服务启动、原 worker、权限/撤权、研究档案和风控消费者；独立端点检查则执行当前实际路由代码，行情 I/O 为可控等待，两者证据范围分别说明。

首轮全量的完整失败记录也保留：9733 项、9730 通过、2 失败、1 跳过。两项旧日历测试运行在宿主默认 America/Los_Angeles 时区而失败；原应用启动明确使用 Asia/Shanghai，同文件按交易所时区重跑 5/5，最终全量也按此时区执行。没有为了通过而修改这些原日历测试或日历逻辑。

专项最后回执：候选与原消费者 132/132；评估消费者 263/263；生命周期 126/126；推送三模块组合 20/20。它们是定位证据，**不与最终全量相加**。具体受检文件 SHA 在各 manifest 中。

## 浏览器验证边界

本机已有 Chromium 156 且 `--version` 可运行、动态库齐全；实际原浏览器脚本启动失败：`socket() failed: Operation not permitted (1)`（process_singleton），并有 crashpad ptrace EPERM。没有绕过宿主内核限制，也没有把 HTML/DOM 静态检查冒充浏览器通过。

原 `fayo-research-discipline-browser-check.js` 保留旧断言，新增实际后端摘要 fixture 的桌面/手机内容断言与截图。使用仓库已有 `V6 UI Browser Geometry` CI 在独立分支精确提交上验证；最终运行链接与结果记录在 PR。提交前本文件的已通过范围不包含远端浏览器或生产设备。

## 真实来源一次调用

复用 `runStockObservationJob`，原预算 192 MiB、55 秒截止、单交互任务；symbol=600000，provider=tencent，historyDays=120，includeContext=true。约 42.7 秒完成，研究档案原路径另行隔离，消息发送次数 0。

取得 120 根已闭合 unadjusted/CNY 历史日线；原 raw response 9018 字节，SHA256 `26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b`。供应商 sourceTimestamp=null、supplierFinalityConfirmed=false；状态仍 observed-unverified。公开上下文八份来源响应有原 hash/接收时点，不能因此认定八份独立利好或全市场覆盖。

原 workspaceView 实际消费 120/120 bars，保存原 run `67bcb3e42d79e372e96e42b6cd6b143f9bc868e74d06de529baff2e65757a3ed` 及有效评估协议；四体系×四期限共 16 attempts，没有可计算收益的合格成熟项。原交易状态/公司行为可得时点、严格历史样本等阻断继续保留。16 attempts 不是 16 个独立自然样本。

公开接入回执与 consumer receipt 可查；只保存必要数值原响应及原档案的校验摘要，不提交账户、配置或通知凭据。没有认证来源许可、全天稳定运行、真实成交或投资价值。

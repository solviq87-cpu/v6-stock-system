# 云端运行、任务恢复：本轮开发与专项证据

## 基线、归属与状态

- 基线：`dev@15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb`。
- 工作分支：`work/fayo-cloud-reliability-20261130`；本目录由运行调度执行组维护，统一提交与集成由总执行代理负责。
- 直接修改：`V6_BO/src/server/decision-center-background.js`、`V6_BO/src/server/stock-observation-job.js`。
- 新增专项：`V6_BO/tests/cloud-background-lifecycle.test.js`、`V6_BO/tests/cloud-worker-failure-isolation.test.js`、`V6_BO/tests/cloud-market-consumer-integration.test.js`。
- 独立进程验收脚本：`V6_BO/scripts/check-cloud-detached-background.js`，复用 `full-server-isolated-smoke.js` 的完整私有副本/网络拦截夹具及 `center-history.test.js` 的提供方回执格式；原始数据生成辅助文件为 `V6_BO/tests/helpers/cloud-center-history-fixture.cjs`。
- `server.js` 的实际入口接线由总执行代理负责，已交叉检查并通过本目录贯通测试。未修改其他专项或 PR #641 的推送实现。
- 原能力沿用已有 F25 延迟回执、H06 Worker 预算及原后台恢复能力编号，不新增独立完成项，不将复用的测试数当成功能完成数量。
- 本文记录代码与隔离验证；不代表正式环境部署、关闭实体主机后的持续运行或真实供应商/通知验证。

## 已复现的缺口与修复

### 1. 撤权后重新成为主实例，会接续旧后台尝试

旧实现每个关键位置仅检查当前布尔角色。档案读取或采集等待期间发生 `primary → replica → primary`，原尝试在角色返回后会再次满足判断，导致旧查询继续派发、旧回执进入成功缓存。现有市场恢复与观察监视器已使用单调权限代次，本轮复用同一 `noticeAuthorityVersion()`。

后台尝试开始时固定权限代次，派发、接收和成功确认时检查仍为原代次，并继续检查原交易日、时段、启用状态及非倒退时钟。未知或读取失败的代次不派发任务。没有创建第二套权限体系。

采集回调增加第二参数 `{authorize}`。它绑定原尝试，并在原尝试结束后关闭。`intelligence-history-collect` 的现有 Worker 写入门禁接收这一回调；它不能在重新晋升后取得新代次的权限。历史档案写入仍使用原存储与既有授权握手。

### 2. 诊断写入未成功的状态不明确，意外异常还能阻塞后续任务

实际 `saveDiagnostic()` 对普通存储故障返回 `null`。旧包装层仅返回 `diagnosticId:null`，未说明诊断未保存。本轮在该情况下增加 `diagnosticStatus:'unavailable'`，保留原任务失败及原始文件。

另有一个隔离注入场景：若诊断模块出现未被内部捕获的异常，旧 `finish()` 在解除活跃任务和兑现原 Promise 之前抛出，导致本组后续调用持续“正在运行”。本轮隔离此类异常，原失败仍只返回一次。**此注入场景不能被描述为普通磁盘满必然永久卡死。**

活跃组及共享资源预算仍等 Worker 真正停止后释放。未缩短原 55 秒预算，未在超时后提前容许第二个 Worker；旧 Worker 的晚到消息、重复 `error/exit` 不会接管新任务。

## 接口与兼容性

`createDecisionCenterBackground()` 增加可选的 `getAuthorityVersion: () => nonNegativeSafeInteger`；旧调用方兼容默认代次 `0`，实际服务器必须传入原全局权限代次函数。`collectHistory(payload, {authorize})` 和 `collectFinancials(payload, {authorize})` 的第一参数保持不变。

服务器历史采集的原 `authorize` 应同时满足原 `enabled/primary` 条件与该尝试的 `authorize()`。财务采集在派发及缓存失效前检查此回调，撤权旧回执不能刷新当前消费者版本。

股票观察任务仅在失败回执新增可选 `diagnosticStatus`，原 `ok/error/diagnosticId` 语义保留。没有增加数据库、改变账本格式或迁移已有私有数据。

股票观察 Worker 本身没有新增跨线程逐次写入撤销协议；已在途的合法历史研究档案可保留，不能把它说成当前任务成功或交易权限。该边界与原监视器“保留历史、拒绝旧确认”的约定一致。

## 修前、修后证据

运行环境为本地隔离 Linux x86_64、Node `v24.22.3`。临时数据来自测试夹具，没有加载账户或生产密钥，没有对外采集或外发通知。

| 检查 | 原结果 | 修复后或当前结果 | 证据 |
|---|---:|---:|---|
| 权限 ABA、回调门禁、包装层异常隔离初始反例 | 9 项中 7 失败、2 通过 | 对应反例通过 | `before.tap`、`after-real-worker.tap` |
| 真实 Worker + 实际非目录存储路径 | 1 项失败：诊断状态为 undefined | 明确 unavailable，原字节保留，退出后新只读 Worker 成功 | `before-real-worker.tap`、`after-real-worker.tap` |
| 新专项与原后台、任务锁、Worker 资源预算联合检查 | — | 44/44，通过 | `after-real-worker.tap` |
| 实际服务器函数接线反例 | 接线前 0/3，缺原代次及原尝试门禁 | 3/3，通过 | `before-server-wiring.tap`、`after-server-wiring.tap` |
| 包含实际服务器入口的最终受影响回归 | — | 47/47，通过，约 0.97 秒 | `after-server-wiring.tap` |
| 原观察队列、恢复仲裁、跨日、条件意图等回归 | 复用已有实现与测试 | 90/90，通过，约 25.1 秒 | `reused-recovery-tests.tap` |
| 二轮交叉审查后的行情、启动恢复、就绪度及本组运行回归 | — | 46/46，通过，约 1.14 秒；与上表存在重叠，不累加为完成数 | `cross-review-market-final.tap` |
| 竞价最小完整快照的实际消费入口 | 修前 0/1；已保存 100 行却继续使用旧的 101 行 | 统一边界后通过，包含在上述 46 项内 | `auction-consumer-before.tap`、`cross-review-market-final.tap` |
| 完整隔离服务进程的无 HTTP 客户端持续处理与重启续接 | 原基础烟测跳过后台定时器，不具备该证据 | 独立 1/1，通过，约 3.61 秒 | `headless-process.tap` |

初始 `before.tap` 是 Node 的默认文本报告，保留原始输出，不伪称机器 TAP。其余报告显式使用 TAP。

实际 Worker 用例直接调用生产 `runStockObservationJob()`、原 Worker 文件和原共享预算。非法股票参数在输入校验时结束，随后读取空的私有板块档案；未替换 Worker、存储或预算对象，也不产生外部行情请求。

服务器入口测试执行 `server.js` 中真实 `decisionBackground()` 函数及真实调度器，以受控来源回执替代网络。该测试不是完整服务或生产环境验证。

## 第二轮交叉检查闭环

审查总执行代理的 `market-snapshot-runtime.js`、服务器接线与 `system-readiness.js` 时发现两处反例，均由总执行代理修复，本组没有改动其源码：

1. 价格缓存更新异常前已经切换股票池，造成真实 `S.stocksVersion` 与运行状态中的 `consumerVersion` 不一致。修复后先复制原价格 Map，在原 `ingestPx()` 同步完成后发布股票池；异常恢复原 Map，股票池/时点/版本保持原值。原 `ingestPx()` 只写入新条目，不修改旧条目内容，现有 Map 暂存与回退边界适用。完整的修前/修后原入口反例由总执行代理保存。
2. 原竞价分支使用 `fresh.length > 100`，全市场保存与启动恢复使用 `>= 100`。实际刷新恰好取得 100 行时已提交新全 A，但局部 `snaps` 仍指向旧数组。新增用例保留原时段、冻结、退避与有限重试判断，执行原 `refreshAllStocks()` 和实际文件写入，在竞价消费边界检验同一已提交版本；总执行代理将唯一遗留条件统一为 `>= 100`。原 3 秒有限重试仍保留。

同时确认四个实际采集入口（精选池冷启动、竞价、服务初始化、90 秒全 A 定时器）共用一个 `refreshAllStocks()`。磁盘保存失败不发布，真实文件/目录同步与回读失败走原回滚；状态仍区分已保存、已消费、历史恢复和当前失败，没有认证生产持久化或交易权限。

## 独立完整进程验证及明确的夹具修改

`check-cloud-detached-background.js` 启动了完整 HTTP 服务子进程，使用真实 `decision-center-background`、`research-workspace-job`、Worker 预算、跨线程写入授权检查、历史质量/来源门禁、历史尝试及捕获事件链。HTTP 客户端不登录；进程观察使用测试 IPC，不调用业务 API 发起采集。

隔离副本与未经修改的生产服务有以下明确区别：

- 从既有完整服务烟测复用复制与出站拦截机制，不读取或复制源工作区的账户、持仓、密钥或历史数据。合成账户凭据、16 个历史代码的前一日档案和测试目录均在临时目录产生并最终删除。
- 临时 `server.js` 仅保留原 `onListen` 中那一行 `decisionBackground().tick()` 的定时器注册。其他采集、通知与启动调度被隔离；本仓库服务器源码和 Worker 文件没有为此修改。
- 原注册间隔仍为 60,000ms，测试运行时只将该定时器加速为 100ms；每次回调把测试逻辑时钟推进一分钟。主进程与真实 Worker 通过测试专用共享时钟保持同一时点，日历为历史明确日期。
- 仅通过 `collectCenterHistory()` 已有依赖参数注入两个合成提供方回执函数。它们仍调用原解析器；不请求外部 API，不启动 SDK 或 Python 采集。来源登记、原研究配置、身份/单位/复权/日历/双源一致性检查、`canWrite`、Worker 的实际派发/退出和文件保存均保留。
- 观察钩子只计数连接、请求、登录、原定时器和真实 Worker 启动，并读取原运行回执；没有从 HTTP 请求发起后台任务，没有放宽任何业务判断。

实际结果：首次成功保存之前 HTTP 请求数、登录数、连接数均为 0；随后两个匿名 HTTP 请求都关闭连接，后台又保存至少两份目标日历史。`SIGKILL` 终止进程后，新进程从相同私有测试目录启动，原 4 份已完成目标日历史的哈希保持不变，又完成 1 份待补历史；已完成证券没有重新访问合成来源。提供方适配器只在真实 Worker 线程执行。出站与越界读写拦截日志为空，源工作区数据与配置元数据前后相同。

该脚本首次构造夹具时漏掉完整中心复权配置，被原质量检查拒绝；补齐原版本配置后通过。此失败是夹具不完整，保留在 `headless-process-debug.tap`，没有降低配置校验，也没有把失败计为通过。

脚本 SHA-256：`881b0b20db83e4bcdf7cea21fcebfe9e7cdc64db9ff9fe4b1c9f6bde3119d1de`。辅助回执文件 SHA-256：`b7d209868d37c5b3039a29c939ba1f670f2c2741c371f18ff8d912f05265b81c`。这是完整服务的受控隔离进程证据，不是未经修改的正常启动全部调度、真实浏览器界面、真实来源、正式云服务或实体电脑关机认证。未经修改入口的正常离线启动检查由总执行代理另行运行。

## 复用的恢复与资源能力

- 服务器监听后建立后台定时任务，`decisionBackground().tick()` 每 60 秒触发，运行路径不要求浏览器、页面登录或重复打开网页；实际托管进程是否常驻仍需现场取证。
- 原同名任务 `guard()` 在超时告警后继续持锁，只有原任务结束才释放；重复页面入口不新增同名任务。
- 当前队列有持久意图、完整事件链、有限退避和次数；完成回执使同一意图在重建监视器后不重采。中途杀掉 Worker 后能续接，跨进程竞态仍明确区分“来源可能被请求两次”与“只发布一次尝试”，不承诺外部 exactly-once。
- 原条件意图继续检查 15 秒报价、过期计划及原授权；重启不能复活撤销/过期意图；原账户已成交而意图未确认时先对账，不重复执行。
- 共享 Worker 预算保持两个后台席位和独立风控席位；声明的 V8 内存预算不是 RSS 或 CPU 保证。异常终止、构造失败、活跃 Worker 释放顺序及风险独立席位均由既有测试复核。
- 市场来源失败的有限重试、互不依赖的来源隔离、跨日原时点和撤权后旧回执拒绝均复用原 90 项检查。

本次去除的是角色变更后不应存在的旧派发。相同角色的 50 次重叠 tick 仍只发生一次有效采集，原质量门禁、数据范围、限频及 Worker 预算未放宽。没有据测试耗时宣称生产吞吐或延迟百分比提升。来源解析与其他性能测量由数据专项统一给出。

## 实际验证边界与交接

| 场景 | 本轮实际覆盖 | 正式环境状态 |
|---|---|---|
| 关闭网页后持续运行 | 完整隔离 HTTP 服务、原选定定时器、真实 Worker；0 请求时先保存，全部匿名客户端断开后继续保存 | 未观察正式服务关闭页面后的连续采集；未作实体电脑关机认证 |
| 重复任务与角色切换 | 调度器、实际服务器入口、原监视器、共享预算 | 未切换正式实例角色 |
| 断网、来源失败与恢复 | 原来源返回失败/抛错、有限退避、恢复成功的离线夹具 | 未切断正式网络、未请求实际来源 |
| 旧日、过期计划、撤权恢复 | 原跨日及条件意图测试，新增角色 ABA 门禁 | 未修改正式账户、设备或计划 |
| 写入失败与 Worker 停止 | 真实 Worker、实际不可用存储路径、异常注入及延迟退出 | 未制造正式磁盘故障 |
| 重启与重复意图 | 原持久队列重建、杀 Worker、原成交对账；完整隔离服务 SIGKILL 后新进程保留历史哈希、续接且不重采已完成目标 | 未重启正式后台 |
| 升级、备份及恢复 | 本模块无存储格式迁移；专项由持久化组与总执行代理记录 | 本文不替代正式环境恢复演练 |

本修改不需要迁移。合并时保留当前私有数据；若回退，只回退代码，不回放旧数据覆盖新记录。回退将重新暴露上述权限 ABA 和诊断状态缺口，应在回退前检查在途任务与权限。代码版本切换、完整发布检查、上线与合并后功能检查由总管统一处理。

### 复现命令

```bash
node --test --test-reporter=tap \
  V6_BO/tests/cloud-background-lifecycle.test.js \
  V6_BO/tests/cloud-worker-failure-isolation.test.js \
  V6_BO/tests/decision-center-background.test.js \
  V6_BO/tests/worker-budget-jobs.test.js \
  V6_BO/tests/worker-admission-budget.test.js \
  V6_BO/tests/runtime-task-guard.test.js

node --test --test-reporter=tap \
  V6_BO/tests/shortline-market-recovery.test.js \
  V6_BO/tests/fayo-r-recovery-arbitration.test.js \
  V6_BO/tests/fayo-d-cross-session-recovery.test.js \
  V6_BO/tests/stock-observation-queue.test.js \
  V6_BO/tests/stock-observation-monitor.test.js \
  V6_BO/tests/fayo-r-observation-monitor-role.test.js \
  V6_BO/tests/paper-conditional-orders.test.js

node --test --test-reporter=tap V6_BO/tests/cloud-market-consumer-integration.test.js
node --test --test-reporter=tap V6_BO/scripts/check-cloud-detached-background.js
```

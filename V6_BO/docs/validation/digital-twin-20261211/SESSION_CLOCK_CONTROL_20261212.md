# 原03.h/i/j：历史会话时钟的暂停、继续与倍率

工具为 [session-clock-control.cjs](session-clock-control.cjs)，普通发现的控制位于 `V6_BO/tests/dtl-session-clock-control.test.js`。基线80621b1c；不改原V6_WEB、src、策略、权限、UI或生产。此处只验证合成历史会话中的工程时间能力，不新增市场样本或市场效果认证。

复用原 `workbuddy-market-session.test.js` 的VM ClockDate、稳定timer推进及实际应用启动提取方式；执行原market模块、`marketScanAllowed`、`startMarket`、`restoreDeviceCollection` 和自动session调度。refresh/scan/classification/battle回调仅记录原调度调用，不计算行情、策略、成交或通知。fetch入口拒绝；演练另由原内核拒绝外连helper隔离。

`createHistoryClock({startAt})` 要求明确的历史毫秒时点，没有当前日期默认值。VM内 `Date.now()` 和无参数 `new Date()` 都读取这一游标；显式日期构造/parse保留原纯日期语义。实际登记时点、耗时、退出状态仅由外层回执记录，不能冒充历史决策时点。

接口均在frame边界生效：`pause()` 冻结游标及到期timer；暂停时 `advanceBy(driverElapsedMs)` 丢弃该elapsed、不排队积压；`resume()` 保留同一timer队列和原boot。`setSpeed(1..64)` 为整数倍率，`advanceBy(0..86400000)` 用显式driver elapsed推进虚拟毫秒，不读取或等待现实墙钟。到期回调严格按虚拟时点、注册ID排序，经过全部中间时段；加速不是直接跳最终快照。变速不改已有虚拟到期时点。`status()` 提供虚拟游标、倍率、暂停、帧/回调计数。

适用范围为这些frame/阶段边界，不抢占正在同步执行的consumer函数；进行中的advance拒绝重叠推进/变速/暂停。timer、frame和回调有界，错误停止游标推进并保留失败状态。异步timer回调的拒绝由内部catch收集并交当前/后续frame报错，不脱离原consumer另造事件循环或后台服务。

演练输入是2026-11-13上海09:14:59至15:00的显式合成历史会话。暂停覆盖开市/竞价间歇/午休边界，继续后用1/4/64倍依序经过原开市、竞价间歇、早盘、午休、午后、收盘。首帧开盘前关闭状态单独保存；原session仅发状态变化事件，不伪造首帧事件。测试比较1倍与4倍同虚拟终点的完整原事件/调度序列，另检查等量driver elapsed的真实游标差、resume不重复boot、坏输入、重叠、清除timer、失控回调与同步/异步错误。

运行保存沿原DTL独占run-id plan/result/raw stdout/stderr/exit receipt及文件SHA方式，不新增store、HTTP、前端或研究平台。新run只允许新私有0700目录/0600文件，既有实验/失败不覆盖。命令通过PATH中的Node22运行，不在测试中指定私有Node路径，也没有skip或APIguard豁免：

```sh
node --test V6_BO/tests/dtl-session-clock-control.test.js
node --max-old-space-size=256 V6_BO/docs/validation/digital-twin-20261211/session-clock-control.cjs --verify-source --source-commit FULL_HEAD
node --max-old-space-size=256 V6_BO/docs/validation/digital-twin-20261211/session-clock-control.cjs --demonstrate --source-commit FULL_HEAD
```

实际演练必须在原 `V6_BO/tests/helpers/deny-network-connect.py` 包裹及外层30秒终止边界下运行；256MiB是V8 old-space参数，不是进程RSS承诺。CLI要求完整准确HEAD、干净树、原bounded public corpus与Git逐字一致，并额外核对本工具/控制/原VM测试/原HTML/断网helper的精确字节。结果只称原consumer合成会话控制，不称真实盘中行情、策略收益、生产部署或原03其他条件通过。原API依赖审计继续覆盖本可执行文档工具，不增加豁免。零外部请求、API/SDK、实发、交易和新增费用。

原始输出和退出回执以本批独占证据保存，未运行前不得写成通过；任何实际失败都保留，不能改预期后覆盖旧run。

本批已在准确源码 `4c4e2712a388e92260997fc13575bfeac5e69ad0` 执行一次：Node22.23.5、原内核断外连、V8 old-space256MiB、总30秒边界。准确HEAD源码校验exit0；8/8控制通过，0skip；一组19帧原consumer演练exit0，6次原session变化、12次调度观测、同boot1次、transport0。源码与计划/输入在运行前以O_EXCL保存，运行后源字节未变；[原始证据manifest](session-clock-control-20261212/manifest.json)绑定逐字gzip日志、退出回执及原计划。最初计划误把首帧关闭状态计作事件，已在任何执行前依据原syncMarketSession源码另存勘误，原计划未覆盖。

附带全仓API依赖静态审计被本批每进程CPU5秒上限终止（SIGKILL/exit -9），stdout/stderr为空，**本轮该静态审计没有结论，不记通过**；终止原回执一并保留，无重跑/放宽/豁免。它不是控制或演练的业务失败，也不能以本批8项替代全仓CI、浏览器或API依赖门禁。原guard覆盖本工具的规则未改；后续仍交统一owner在准确组合头核原门禁。

独审另发现throw原值为0/null/undefined/false时，旧实现把fault真值兼作失败标识，会错误显示failed=false并允许resume。后续最小修复以独立hasFault布尔记录终止状态，原抛出值逐字保留。仅新增一类边界控制：同步/异步分别抛出0、null、undefined、false、空字符串及NaN，验证相同值重抛、暂停/失败状态、拒绝resume/变速/追加timer/推进、后续timer不执行。该新增控制在旧实现真实exit1、修复后1/1 exit0、0skip；[原始负控与修复证据](session-clock-falsy-20261212/manifest.json)包含运行前源hash、准确命令、原输出和退出回执。没有重复原8项、19帧演练或全仓API扫描，也未把160e的HEAD校验写成新修订校验。上述4c4e/160e原结果及资源失败保持原身份。

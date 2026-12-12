# 原70.a/b：五故障同场的实际结果与边界

本次只有**一个业务组**，没有业务重试。执行状态：**passed-limited-five-fault-overlap**；外层记录总跨度4.733041389秒（含退出后源码及私有文件hash核对，不是单独记录的精确wait4进程存活时长）、exit0、未超时。独立只读审查另由原DTL复用线承担，本说明只是保存结果的解释，不冒第二次实验或独立市场验证。

## 实际做了什么

在原私有完整服务中，原预算准入的worker调用一次`scanUniverse`，扫描600只明确合成股票：300只末根约+9%、300只约−9%，各61根自然日bar、来源simulated。实际600可用/600新鲜/600模拟，eligible **0**，线程CPU129 ticks，扫描约2.095秒。没有强改策略正选，也不是600只真实股票、涨跌停或收益样本。

同一有界组中，localhost假来源实际返回HTTP429，原governor按原60000ms冷却执行；冷却内第二个调用被拒，实际传输次数0。原共享通知队列实际POST到localhost假接收端，首条400负回执、随后两条200，仅为本地sink接受。原1200ms间隔、队列上限200、retry2/guard25000全部保持；没有真实飞书或收件认证。

在上述错误已经实际观察到以后，原磁盘worker发生一次限定临时fd的fsync EIO；其后两个原workspace只读请求确实挂在原tail，第三个被WORKSPACE_BUSY拒绝。两次读取最终均ok。原保存批次虽ok=true，但**saved=0、skipped=1**，旧缓存字节/身份保留、无临时文件残留，不能将批次ok当写盘成功。与此同时原风险HTTP实际200、advanced observed，canTrade=false/writesAccount=false；最终所有lease释放。

## 原初始计数字段的已知缺陷

原result保留继承框架的`preparationDiskJobs=0`、`concurrentDiskAttempts=0`、`factorWorkGroups=0`、`riskHttpRequests=0`与`steps=[]`；新driver没有维护这些初始字段。它们不能作为本组执行次数或未执行证明。实际准备保存、同场disk、scan及risk请求发生与否，依原私有prep/disk/scan/risk回执、共享时间trace、原stdout和本次九条件逐项核验。原件不回填或覆盖，后续工具才能修此仪表字段。

## 九个实测条件

|条件|实际结果|
|---|---|
|原scanUniverse真实执行600个合成输入|True|
|原governor消费实际429并阻止冷却内再传输|True|
|原workspace真实两个待办及第三个忙拒|True|
|原保存路径限定fd EIO且旧缓存保留|True|
|原queue收到实际400负回执并随后清空|True|
|原风险HTTP可用且不可交易/不写账户|True|
|原后台与风险lease最终均释放|True|
|EIO瞬间五类实际状态均满足|True|
|服务RSS采样阈值未触发|True|

## 同一EIO瞬间的五类状态

EIO相对原扫描开始为 **397.09709毫秒**。此刻扫描尚未结束、429冷却已生效、两个workspace任务尚未结算、通知首条负回执尚未由后续本地200恢复，风险HTTP也仍在处理。下表保留原hrtime纳秒与相对毫秒，不把分轮结果相乘。

|真实事件|原hrtime纳秒|相对扫描开始毫秒|
|---|---|---|
|原扫描开始|110716562724255|0|
|收到实际localhost429并进入原冷却|110716608451259|45.727004|
|原队列收到实际localhost400负回执|110716617218327|54.494072|
|原workspace两个读取任务提交|110716618797952|56.073697|
|第三个workspace请求明确忙拒|110716619663581|56.939326|
|限定临时文件fd实际抛EIO|110716959821345|397.09709|
|原disk批次结束（saved0/skipped1）|110716974574892|411.850637|
|原风险HTTP返回200|110717100942983|538.218728|
|第一个排队workspace读取完成|110717361339520|798.615265|
|第二个排队workspace读取完成|110717656909534|1094.185279|
|通知后续第一个本地200回执|110717862540195|1299.81594|
|原扫描结束|110718657979788|2095.255533|

五个逐点重叠观察均为true：原极端合成扫描内、实际429后冷却窗口内、真实workspace待办内、通知负回执至首个恢复回执内、原risk HTTP请求区间内。**网络和通知窗口是已观察失败的有效状态，不声称网络请求或首次通知仍在飞行。**

时间证明限制：原driver采用发起冷却复核前的blockedStart上界，但未单独保存该值；只读check使用已保存的probe响应时刻。此轮EIO早于两者超过2秒，布尔均true；不能补造缺失时标或宣称端点逐字相同。

## 因果、隔离与保存范围

网络governor与通知队列在同一隔离网络空间的orchestrator消费真实localhost请求；服务仍使用原完整server、预算与worker，driver通过私有IPC协调原扫描/保存/待办。它们是实际原API，不是仅配置标签；但这属于本实验编排，**没有证明正式市场producer已接通通知全链**。原governor只登记node-https/curl供应商transport，本loopback HTTP因此如实保留unobservedDispatches=1，不能借类别冒em.nodeGetBytes或供应商认证。

fresh user+network namespace只有lo up、IPv4路由为空；预先对文档保留地址的真实connect返回ENETUNREACH。原server仍叠加原seccomp出站禁令，不能外联。没有修改主机网络、源账户或全局时钟；完整日志/HTTP私有正文、合成原输入、扫描原正文与8处私有preload编辑原字节都留在0700档案，公开只展示派生量及hash。

原Git基线`ddee8a96d582b187c9d0739389e9cd9e95cbcf5c`，tree`f404aab84d01676bf92020e796efbb2aea606ca6`；1740份所选代码/静态资产在私有副本启动前和清理前核对，源文件前后未变。这不是任意动态模块/已加载内存的完整认证。Node22为既有缓存，无新增安装费用。

资源为55秒外层/每进程CPU30秒/core0/单CPU，主old-space256MiB，原worker192/384/128MiB与两后台/独立risk槽不改。服务338次RSS采样最大247604KiB、未触512MiB停止阈值；wait4口径maxRSS247492KiB另保原值，不能当生产RSS上限或最大承载。原fixture清理SIGKILL仅用于结束本实验服务。

本组不研究真实市场的收益、未来数据、正式策略晋级或所有故障组合；不承诺原70的所有生产环境生存。旧CPU/EIO/risk三窗、旧前置失败、旧市场研究原件都没有重跑或覆盖。

## 可复用入口

- 原实验计划：[five-fault-baseline-plan.json](five-fault-baseline-plan.json)。
- 实际结果：[five-fault-baseline-result.json](five-fault-baseline-result.json)；原执行回执：[five-fault-baseline-run-receipt.json](five-fault-baseline-run-receipt.json)。
- 只读核原hash/状态：`python3 V6_BO/docs/validation/digital-twin-20261211/five-fault.py --check baseline`。
- 只读核本中文/时间投影：`python3 V6_BO/docs/validation/digital-twin-20261211/five-fault-explanation.py --check baseline`。
- `--run baseline`因O_EXCL计划和已存在run-id必拒重复；本工具没有自动重试入口。此组不再执行，后续新增场景须另行预声明，不能为通过调负载/阈值。

本说明/时间表新增业务计算0，真实通知0、交易0、生产动作0、新费用0。

# 原24六条件组件研究：唯一组partial原样保留

本组只执行一次，**业务退出1、有效退出1、整体partial**，没有重试、换run-id、扩载、held/noop或修改工具求通过。原seed通过、source/funds/策略/崩溃/报警都有实际记录，但预声明附加要求“后台/hold已被server接收且早于进程实际退出”未达到。不能把原 `fullSameWindow=true` 单独拿来称整体通过：这个布尔只核首报警时策略仍pending的时间点，未包含另一个失败字段 `backgroundOriginalRequestActuallyAccepted=false`。

执行源为e5a134ed6893e7f34cbd5129fa9829278eaf65a4，底层固定596b33a7（代码继承dev2248）。原计划/child/launcher/夹具及首次syntax红、执行契约修订保持原字节；本页只解释既有原件，未更改canonical或先签六条。原24自身验收由独立审查逐条判断，附加hold判据的失败和整体partial不能被抹去，也不将它自动扩大为原24.h所有可能研究的额外条件。

## 实际接口与结果

|原条件|实际观测及边界|
|---|---|
|24.a 行情consumer源失效|原center/failover真实sync的两个源各一次503失败，attempt状态adapter-unavailable，最终unavailable/stale=true，不是只有governor429。网络是原注入协议和localhost合成响应，非供应商故障或真实许可认证。|
|24.c 资金缺失|原em.fetchBatchFlowEM/pool实际抛FUNDS_SOURCE_UNAVAILABLE；requested2、returned0、completeToday0、NO_USABLE_ROWS；原auditFundDependencies requiredUnknown2、zeroEstimates0。策略引用空fundDays，缺失没有填成真实零资金。|
|24.d 策略队列积压|一次64只人工帧，真实prepare64/run64、7批原ruleExecution；第一批10只完成后pending54，进程实际死时仍54，首报警接收时44；最终64处理、pending0。不是workspace tail或仅标签。|
|24.f 缓存TTL过期|原seed primary，T0=1793759400000；首次接收/可用/firstKnown/sourceObservedAt都是T0，seed mtime仅对齐一次；下一clock=T0+86400001，原24小时TTL与源码不改，失败后缓存字节仍相同且原消费者unavailable。不是仅以unavailable猜过期：需合看原seed/存证/同字节缓存/clock及固定默认TTL路径。没有给旧价续期或授权交易。|
|24.h 后台子进程崩溃|实际子进程进入原center fetch并发IPC，原策略已处理10只/pending54后实验定点SIGKILL，真实exit signal=SIGKILL；不是cleanup。server的/hold接收回调则晚99.898271ms，不能倒填成已在崩溃前收到请求。|
|24.j 主动报警|真实失败trace/原fundsCoverage经过原health collector/tick/alert、原queue，实际localhost收到2条私密类别报警：首条pending44，第二条pending0另列。只是本地sink，非真实飞书、客户端送达或生产caller接线。|

人工输入：32只+7.9%、32只−9%，每只80根人工自然日参考K线，+7.9%事前落原2–8筛查窗以调用真实原evaluator，未改阈值或强造正式策略pass。原seed另为1证券41根人工旧行情；没有复用旧600/5000压力组、真实市场价格、正式四类样本、收益或训练。当前quote和保留历史reference是明确分开的人工方法输入，不把过期import缓存偷渡成新行情。

## 原时间线（单调hrtime，毫秒相对极端帧发布）

|事件|原纳秒|相对发布毫秒|当时原队列|
|---|---:|---:|---|
|原fetch entered IPC（child）|126652744668461|−81.097190|尚未发布|
|人工极端帧开始发布|126652825765651|0|64等待|
|首10只真实批完成|126652964908142|139.142491|随后54等待|
|实验kill请求|126652965124750|139.359099|54等待/10处理|
|实际进程SIGKILL exit|126652973465122|147.699471|54等待/10处理|
|原health首条入队|126652974483473|148.717822|54等待/10处理|
|首本地报警接收|126653072831458|247.065807|44等待/20处理|
|后台/hold server接收回调|126653073363393|247.597742|仍在策略处理期，但进程已死|
|首次pending0|126653128345280|302.579629|64处理/0等待|
|第二本地报警接收|126654318522710|1492.757059|64处理/0等待|

`/hold`不是从未收到，而是接收回调晚于exit99.898271ms、晚于首报警0.531935ms。该回调记录不能证明网络请求的物理发送/内核接收时刻；IPC只证明进入原fetch，不能当作server已经接收。保留这项观测缺口，不对OS调度或生产根因作未经证实归因。

源unavailable、资金缺失、TTL已拒绝均在极端帧发布前已建立并持续有效；它们是故障状态窗口，不冒失败请求仍在飞行。首报警同窗和第二报警已无待办严格分开。整体原结果partial/退出1不变。

## 隔离、资源和保全

新user/netns实际只有lo、无IPv4外路由，保留地址负控真实errno101/ENETUNREACH；主机网络未改。没有真实供应商、飞书、账户、交易、生产、模型API、训练或费用。192个绑定源前后摘要一致；after-only require.cache列表不冒加载时字节或全过程不变认证。

外层5.805904154秒（包含包装器、等待、输出/源hash等，不是纯策略耗时），精确wait4 maxRSS101312KiB/user0.535317秒/system0.341042秒；196次进程组RSS采样最大160216KiB，未触512MiB停止阈值。两种RSS口径不同，不能混为主机峰值/SLA。没有timeout或资源停止，失败源于上述预声明控制。

- 原完整receipt SHA256：`40032d3ba4d2243a9520a45e1ef8aa5ff8436a4bad454cd96a47aba40abbca5f`。
- 公有`stdout.raw.gz`/`stderr.raw.gz`为完整原child流的确定性gzip，不是截断日志；`result-summary.json`是中文阅读所用的派生数字；公有receipt是去私有command/路径的投影，不冒原receipt字节相同。
- 私有原件包1,690,830字节、268成员，SHA256 `f2ceb54c7b74861a514820f69a2e8eac64f12304119f4161b7aa7d7b6fa00511`。保存58份所有业务原件、冻结工具和192份源字节后读回（与原前后SHA一致，不声称运行前另做了字节副本）；两个空guard仅存metadata、不读/复制锁正文。逐成员SHA、确定性再生与内存往返相同。仅有限凭据模式扫描0匹配，非任意秘密格式排除证明；当前未上传或跨机恢复。
- 原始授权回执保私有，公有不含其正文或批准私路径。本次没有修改原结果/工具/夹具或验收表，没有任何第二次业务组。

只读核验：`python3 V6_BO/docs/validation/digital-twin-20261211/remaining24-components-20261212/verify-public.py`。该入口只读已保存公开产物、原gzip和摘要，不调用Node/namespace/消费者或实验；不要再次运行原`--run`。

# 原24剩余六条：隔离组件复合场景（仅冻结准备，未执行）

本目录只准备原24.a/c/d/f/h/j，原80/452不变。原24.e及旧600/5000扫描、七轮source-fault等直接继承，不重复运行。固定源为596b33a71344362908611733ed8634724cfdefce，所有变化仅本目录；未改#1058受检树、登记表、core、策略、权限、账户、f55或根交接。

**当前没有实验结果。** 已完成人工夹具构造、准确源码/工具摘要、唯一anchor源码片段和静态语法/身份核对。root和next需先只读审本冻结版本，另写绑定plan/child/launcher及唯一run-id的批准回执，才允许执行一个组。没有批准文件不会启动组。本次没有试跑消费者、队列、网络命名空间或报警，更未产生生产授权。

## 真实复用与注入边界

- 行情：原 `createMarketFailover`→`createMarketDataCenter.sync`、原JSON/身份/日线/原始回执/文件/TTL校验，不用governor429代替消费者。原公开HTTPS地址只作原接口配置，正seed是明确人工provider/dataset/fixtureDeclaration的注入字节，无真实供应商身份认证。未伪造response.url；原URL/重定向/质量门禁不改，seed如被原门禁拒绝立即保partial。
- 资金：按既有 `em-funds-batch-recovery.test.js`方式提取原 `fetchBatchFlowEM/pool/observedFlowNumber/uniqueFlowRows/flowProvenance`及原inflight/dedup片段，只替换网络入口到本地空diff。原函数须真正抛FUNDS_SOURCE_UNAVAILABLE及自身coverage，不能手写成功回执或把缺失补成0。原auditFundDependencies及真实策略getFundDays空Map记录消费。
- 策略队列：原server `_radarPendingQuotes`→`observePublicRadarQuotes`整段，保原每10只yield。实际 `createOpportunityEvaluator.prepare/run`、rule checks、`opportunityRadar.observe/setWork`全部原模块；透明观测wrapper只计调用/时间并转交原返回，不stub谓词。私有map、人工时钟/role/session、SSE no-op和新闻未知返回是显式夹具边界。
- 后台崩溃：另一个真实子进程调用原center.sync，其注入transport已进入真实localhost `/hold` HTTP请求；确认实际原函数进入/本地请求接收，且策略第一批实际处理、仍有pending后才定点SIGKILL。退出signal和发生时序必须保存。后续cleanup信号另标，绝不能冒实验崩溃。
- 报警：真实失败trace/原资金coverage交原 `operationalHealthFailures`、server原 `_pushHealthTick/_healthAlert`，再到原 `createQueue.send`实际POST本地sink。不是手写报警数组或仅console。原每日分类去重、私密标记和1200ms间隔/队列上限不改；生产pushAll边界替换为本地原队列传输，不能宣称正式生产caller已接线/真实飞书送达。

四段server片段按唯一start/end anchor冻结原字节与SHA；原全server/em字节也绑定。192份公开字面相对require闭包及明确入口、原netns工具均与固定Git逐文件核对，片段literal require全部已包含；动态运行时另记实际cache，但不宣称全系统/任意分支完整认证。原server/em磁盘代码没有改写。

## 一组的冻结输入与顺序

`fixture.json.gz`是804006字节明确人工JSON的确定性gzip；含64只股票、32只+7.9%、32只−9%、每只80根人工自然日参考bar；没有真实行情、许可、正式名册/涨跌停认证。+7.9%事前明确落原2–8筛查窗口，以真实执行原evaluator；没有改变原阈值或强加正式策略正选。字段与原测试合同一致，外层人工/不可交易/不可通知声明保留；原输入已有负面标记不删除。

先一次人工seed产生原缓存/存证；原clock参数仅从2026-11-04 10:30推进86400001ms，mtime只seed一次对齐。后续源失败时默认24小时TTL应拒绝旧缓存，旧字节及原首知不续期。原默认12秒源超时/30MiB上限不改，明确retries0是原支持配置；不重跑旧两源超时控制。

原主备消费者随后实际消费本地503，资金适配器实际消费本地空diff；再启动真实后台原消费者待办和一次64只原策略queue。当前quote和历史reference为两个明确人工方法输入；保留的80根参考K线不是已过期import缓存重新偷渡给实时行情。此编排只检验有限组件的故障共存，不承诺正式全链同一数据源接线。

## 每一条件何时才能签

|原条件|必须实际保存的证据；没有就partial|
|---|---|
|24.a 行情源失效|原sync主备attempts真实失败、mode unavailable，不仅请求governor。|
|24.c 资金缺失|原fetchBatchFlowEM异常及coverage requested/returned/completeToday，原资金依赖审计和策略空资金读取；缺失不冒净流入0。|
|24.d 策略积压|原策略queue pending>0，并已有真实prepare/run和至少一批ruleExecution完成；不拿workspace tail代替。|
|24.f 缓存过期|原默认TTL被实际执行拒绝，age锚点及前后缓存/回执字节保留，不能只报旧缓存存在。|
|24.h 后台崩溃|原source consumer和真实hold请求已开始的独立进程，在策略处理期实际SIGKILL；不借清理。|
|24.j 主动报警|原health函数把实际失败发到原queue，真实本地sink接收及正文hash；不是文案预置或日志。|

更严格的共同时间点取 **后台实际退出后、且策略仍pending>0时的报警sink接收**；此时同一极端frame还在原queue处理，源unavailable/资金缺失/TTL已拒绝的有效状态均成立。网络已失败状态不冒仍在飞行，崩溃后有效故障窗口也不冒进程仍存活。若自然处理太快没有这个重叠，只保partial，不hold/noop、重复扫描、改阈值、扩样或换run-id寻绿。

## 预算、安全和失败保存

唯一组外层30秒、每进程CPU5秒、主Node22 old-space256MiB、后台128MiB、core0、单可用CPU/nice10；组内各PID RSS合计采样超过512MiB即停止，非硬RSS保证。fresh user/netns只lo up且无外路由，原 `five-fault-netns.py`须真实完成ENETUNREACH负控后exec；不支持就拒绝，不能放宽。无实源、凭据、真实通知/账户/交易/生产/训练/模型API或费用。

启动仅显式 `study.py --run <reviewed-run-id> --review-approval <root+next回执>`，新0700目录和O_EXCL文件；默认无运行。原完整stdout/stderr、每批规则结果、输入、源结果/资金coverage、报警正文、真实进程退出与错误都私有保留。首次异常停止，外层只清本次新进程组。公开之后只放中文派生及hash。

当前可用的静态入口是 `study.py --static-check`，不跑业务。`preflight-revision.json`与v0工具/plan保留第一次Node语法红：透明wrapper闭括号录入错误，未发生业务执行；格式修复后Node22语法通过。当前初步源码审核不能代替尚未执行的命名空间/功能/重叠实验，原条件一条也未因本准备签认。

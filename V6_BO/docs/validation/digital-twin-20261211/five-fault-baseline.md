# 原70：有界五故障同场实验

本组只有一次实际运行，属于原70.a/b接续，不是新增专项。原策略/权限/阈值/core/helper/test字节不改；原CPU/EIO/risk三窗实验及所有历史失败均独立保留。

实际状态：**passed-limited-five-fault-overlap**；退出码`0`，外层耗时4.733041秒。

五类实际路径：600只明确合成股的原scanUniverse；原governor消费localhost真实429并进入原60000ms冷却；原workspace真实disk任务tail后两个只读任务及第三个忙拒；原临时fd的fsync EIO；原feishuq消费localhost400负回执及后续200。扫描输入来自旧stocksFor构造但本次为新300上/300下组合，未重跑旧5000/真实单股/消融。通知内容为明确合成风险演练，无正式策略正选要求。

|实测条件|结果|
|---|---|
|actualOriginalScan|True|
|actualNetworkRestriction|True|
|actualTaskBacklog|True|
|actualStorageFailure|True|
|actualNotificationFailure|True|
|coreRiskAvailable|True|
|allLeasesReleased|True|
|fiveConditionsOverlap|True|
|rssGuardNotTriggered|True|

|EIO瞬间与实际状态重叠|结果|
|---|---|
|storageFaultInsideActualExtremeScan|True|
|storageFaultAfterActual429BeforeCooldownProbe|True|
|storageFaultWhileActualWorkspaceTasksPending|True|
|storageFaultAfterNotificationFailureBeforeFirstRecovery|True|
|storageFaultInsideRiskHttp|True|

只有五条件真实重叠才记该有限组合通过；未重叠/业务异常/前置错误一律保原失败，不改输入/阈值或扩大重试。网络冷却和通知失败窗口分别指真实负回执后至所记录复核/首次恢复，不冒请求仍在飞行。workspace积压窗口取真实入队至首个排队任务settle，不用仅任务标签当执行。

原governor只登记node-https/curl两类供应商transport，本组custom loopback HTTP沿run/checkResponse，不借node-https类别伪记；其measure的unobservedDispatches需与独立HTTP trace分开解释。合成localhost429不是Eastmoney/Tencent实际限制或许可认证。

通知保持原1200ms间隔/maxQ200/retry2/guard25000，真实时钟，无虚拟推进；400为实验接收端明确负回执，后续200只表示本地sink接受，外部收件确认false。网络、queue与服务是实验driver协调的原组件API，不冒正式producer已联通全链。

所有原始stdout/stderr、合成输入/扫描正文、旧缓存前后、risk HTTP全文、私有preload原字节/diff与原代码清单仅在0700私有档案；公开只派生trace/计数/hash，不公开令牌/账户正文。网络空间只有lo、无外网路由，原服务仍叠加seccomp出站拒绝；未改主机网络。

资源：外层55秒、每进程CPU30秒/core0、单CPU；orchestrator old-space256MiB，原worker192/384/128MiB和两后台/独立risk槽不改。512MiB为服务10ms采样停止阈值，不是RSS硬限额或生产峰值。原cleanup SIGKILL仅结束本实验副本，不冒生产崩溃。

没有真实行情、收益、正式交易/通知/生产操作、模型训练、外部取数或新增费用；不凭本组签所有极端场景、所有生产生存或长期运行。

只读复核：`python3 V6_BO/docs/validation/digital-twin-20261211/five-fault.py --check baseline`；它只核既有hash/退出/trace，不重跑服务或市场。

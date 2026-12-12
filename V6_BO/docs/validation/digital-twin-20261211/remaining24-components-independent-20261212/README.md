# 原24六条件独立只读核证

本目录仅固化对唯一一次已结束人工隔离组的原件阅读结论，不是新实验、独立重跑或验收总表修改。执行源固定 `e5a134ed6893e7f34cbd5129fa9829278eaf65a4`；原运行receipt SHA为 `40032d3ba4d2243a9520a45e1ef8aa5ff8436a4bad454cd96a47aba40abbca5f`。`manifest.json`仅保存脱敏原件名称、字节数、SHA及原源码身份，不包含私人目录、批准正文、机构数据或凭据。

独审支持24.a（源失效）、24.c（资金缺失）、24.d（策略积压）、24.f（缓存过期）、24.h（后台进程崩溃）、24.j（主动报警）按各自原文、有限组件模型分别验收；具体理由、证据和限制逐条见 `review.json`。不能据六条支持改写原运行结果。

原组仍是 `partial-no-claimed-full-overlap`，业务/有效退出码均1；192源前后相同，无timeout、RSS停止或重试。原 `fullSameWindow:true` 仅代表局部alarm/积压/已退出关系，另一字段 `backgroundOriginalRequestActuallyAccepted:false` 保留，绝不是整组PASS。

人工64证券帧为32只+7.9%、32只−9%，原2..8筛查阈值未改。原evaluator prepare/run各64次、7批，32上涨样本实际进入原规则检查，32下跌样本按原资格notChecked；不能把64次run说成64次完整规则命中。原队列pending64→54→44→0。

原主备transport真实localhost503、原资金requested2/returned0/complete0并明确unknown；这些状态在波动帧处理期间未恢复，不宣称HTTP始终在飞行。TTL依据不是仅mode=unavailable：primary seed和admitted原回执T0已保存，缓存SHA/mtime保持；虚拟推进86400001ms后，原默认86400000ms TTL拒收，不能把本人工时间冒供应商首次可知。

24.h原句是“剧烈波动同时发生后台进程崩溃”：原center.sync确实进入fetch（子进程IPC时点126652744668461），实验SIGKILL实际退出126652973465122，当时策略pending54/evaluated10，区别于spawn声明及cleanup。附加的“服务端退出前已接收hold”没有通过：实际server接收126653073363393晚于退出，不能倒填，也不附加为24.h原句的新门槛。保留该失败与整组exit1。

原health collector/tick/alert→原queue→真实localhost sink的首条供数告警在126653072831458收到，pending44/evaluated20，属于有限组合主动报警；第二条资金告警在126654318522710收到时队列已排空，不能将两条都宣称与积压同窗。没有外部飞书实发或生产通知验收。

本次仅原件阅读、哈希绑定及本目录写作；新增业务/测试/namespace预检/采集/费用均0，不更改owner原件、研究工具、正式策略、权限或canonical。它不是原04/09整项结案，也不认证真实市场效果、全部正式策略或生产故障根因。

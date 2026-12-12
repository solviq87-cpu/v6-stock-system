# 原DTL归档输入字节复用

沿原76.g缓存复用、76.i避免无意义重复回测，区分当前运行审计HEAD与实际实现字节身份。原完整sourceObservation的路径/hash/指纹全部保存，wrapper、daily-study及原显式helper也逐字绑定；原validateMonitorSource每轮及发布前继续严格核当前HEAD/干净检出/Git对象，不改native或ops门禁。

新dataset保留实际实现身份和原生成HEAD。重启仍完整核两链、日历、原consumer与current/不可变副本，只有完整目标dataset除生成HEAD外每个字节都等同时，复用原bytes/hash/runId；当前启动HEAD写入原diagnostics有界不可变回执，明确仅身份核验、不冒研究成功。原ops启动verifyBundle(replay:true)、inputsMatchBundle以及必要确定性重放不变。

无新指纹的legacy不追认，真实生成一次新版本。代码/helper/provider/原件变化须新版本，日历变化须新精确投影；坏current不能被作为缓存，可沿原两链和consumer正确重建；坏不可变version拒绝并保留，不覆盖旧件。诊断最多256件，满时停止新身份记录而不删除历史，不承诺无限长期运行。

原最小红反例已在6f75156d运行：仅换声明审计HEAD，完整原bundle重验真实发生，dataset hash仍变化，退出1。原命令、原始日志及红测试源码快照保留。修后断网新控制与原44项结果待记录；所有行情均为40根合成回执，不读已保存真实市场／五形态，不对现有monitor/watch操作。

回退只撤本wrapper及必要测试增量，保留所有新旧dataset/运行档案/诊断；旧版可能把审计HEAD再放入dataset，不能据此改旧历史。没有新调度、正式策略/UI/452修改、生产发布、通知、交易或新增费用。

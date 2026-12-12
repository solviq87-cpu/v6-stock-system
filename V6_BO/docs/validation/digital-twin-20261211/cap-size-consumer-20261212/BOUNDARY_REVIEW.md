# 原40.a消费者：三类独审缺口修复

本次仅修独审定位的三类接续边界。v1原码完整保存于`consumer-v1.cjs.gz`，与48cee/69959的实际12组/6组输出继续精确绑定；原结果、原回执、旧计划未重写、旧业务未重跑。`consumer-revision.json`区分v1/v2源码，旧只读核验器现在会分别核旧gzip与新源码，不能拿新源码冒旧实测身份。

1. **复用也确认落盘。** needs-data或已完成结果不再只从readEvents读到就宣称耐久复用，统一经原appendEvent传入原kind/data/requestId/recordedAt，沿原confirmCommit重新确认文件和目录fsync。事件hash和原recordedAt保留，不改首次时间。
2. **计算前预留保存空间。** 读取原严格journal字节/条数回执，按原2000事件、128MiB总量及2MiB单事件合同，保守预留登记、结果、失败三条及字节上界；原参数/输入本体加每资金档2048字节、每结果2048字节、事件16384字节与失败额外4096字节作为上界。登记的原writer锁内再核一次，每次容量调用前再为结果/失败核余量。超限返回明确capacity-backpressure、durable=false和模型0调用，不自动删档/提高预算。隔离budget合同对应原store精确常量声明；原声明变化必须重新审查。
3. **封存来源与时间对应。** 显式检查cohort.frozenAt不晚于查询now、同signalDay，并等于episode.originalCohortFrozenAt；cohort.feed必须等于episode.priceFeed；receipt.createdAt必须等于episode.capturedAt。原特征和回执指纹仍逐项核验，不通过时不调用容量。

保留独立capacity-workspace和原外层同名进程锁。上述保守预留不是向任何其他原journal writer发放跨进程事务预留token；不得让其他业务把该专用目录当共享workspace并绕过本消费者外层锁。没有修改原store/锁/正式core。若外部修改造成中断，原登记/失败/原件保留、不自动重放，不能承诺任意外部写入或磁盘故障下都能保存完整结果。

## 新增控制实际12/12

唯一新增边界组实际1.0432358570105862秒，business/effective退出0，未超时，257源/工具/计划前后相同；wait4 maxRSS87824KiB、user0.635244秒、sys0.359018秒。所有容量调用0、真实市场样本0、训练/费用0。

- 真正注入私有journal目录fsync EIO：首写虽已出现事件文件但确认失败；下次复用仍拒绝；解除注入后原append确认复用成功。没有改原store磁盘字节。
- 共用completed复用确认函数使用一条明确“人工持久化控制事件”单独检验目录fsync拒绝/恢复；它不是成功的真实容量结果或资格正向研究。
- 自洽重封SHA但cohort未来、同日冻结时间与episode不符、cohort价格来源不符、receipt与capture时间不符四类，均被新消费者拒绝。复用的是此前已保存人工三件原档案，未重新采集/冻结市场数据。
- 预算函数分别验证正常有限输入、1999条附近无预留、128MiB附近无余量、prior额外字段使2MiB结果不成立、已登记后需保留两条、非有限JSON拒绝。**这些是纯保守估算函数控制，没有真写1999个事件、填满磁盘或运行容量函数。**

新的直接控制使用旧私有人工原件，control-result记录启动时语义JSON hash；原件现存读回与既有保全包匹配。外层前后257守卫覆盖公开源/新工具/计划，未把旧私有输入追认成运行全过程字节守卫。

完整结果/stdout/stderr/原receipt见`boundary-publication.json`及其精确gzip。原receipt SHA `79393215bfc307814b8ce8b0b61114d6377fe46cedf15c49c0a6221aa2fe4411`。只读复核`python verify_boundary.py`；`verify_public.py`和`verify_hook.py`也仅验原件哈希，不重跑旧12/6/528d。

成功合格真实cohort→容量计算→完整结果归档这条正向路径仍未实跑，真实PIT市值与前日量额输入仍缺。本批证明上述独立工程边界，不签40.a、不称后台部署、供应商认证或策略效果。原模型不消费size、观察性非因果和现金缓冲限制保持。

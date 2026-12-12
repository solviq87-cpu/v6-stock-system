# 原40.a：结果重复元数据的预算补项

根与next复核指出v2上界漏计原`capacityScenarios`输出中再次复制的前日元数据。原`dataVersion`有128字符门槛，长dataVersion不能冒成功API反例；真正可出现的路径是`priceBasis=unadjusted`时额外`turnoverBasis`不限长度，原报告仍复制它。

v3仅把每行原输出的`source/dataVersion/observedDate/availableAt/priceBasis/turnoverBasis`实际可序列化字节计入预留，turnoverBasis默认回退与原函数相同。原input.prior那一份仍按原字节大小保留，新增计数是输出再复制的一份；原固定输出及事件headroom继续保留。不改原core、策略、数据域、费用、参与率或store限额。

v2源码精确保存为`consumer-v2.cjs.gz`，与0ec原12边界控制匹配。旧v1/v2回执、计划、结果不重写；只读核验器按版本分别核旧gzip和新源码，不追认新代码已经跑过旧控制。

唯一新增纯估算组2/2通过，0.1527858930057846秒，business/effective退出0、未超时、257源/工具/计划前后相同；wait4 maxRSS65696KiB、user0.099179秒、sys0.051591秒。原容量函数调用0。

| 纯估算输入 | v2 | v3 |
|---|---|---|
| 短metadata | 允许预留 | 允许预留，额外复制metadata186字节被计入 |
| turnoverBasis为1,126,400字节 | 估计单结果1,147,710字节，旧估算允许 | 再计输出复制metadata1,126,569字节，单结果2,274,279字节，超过原2MiB，拒绝 |

这组只运行旧/新`reservation`函数；v2从冻结gzip在独立进程内编译成内存模块，未写回源码。夹具是预算函数输入，不是完整已通过PIT门禁的容量调用；原API接受/复制路径来自固定原源码静态审查，**没有实跑模型或声称返回过成功容量结果**。不重复旧12、hook6、边界12、528d标签组或真实行情。

原件精确gzip见`metadata-publication.json`，原receipt SHA为`ecb7f34a7d1f1015829c486daa7b9abe0c80a7fae15e3b9765860eab75fbd185`。只读复核`python verify_metadata.py`；旧三份verify入口也仅做版本/哈希核验。

合格真实PIT cap+量额cohort仍未给到，完整正向调用/归档分支未实跑；不签40.a、不称已部署或真实规模效应。费用、模型API及生产操作为0。

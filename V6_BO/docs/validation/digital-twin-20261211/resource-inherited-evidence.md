# 原66/65/24/70：继承已有资源隔离证据

本包只读固定e10源码与原CI通过行，没有新并发实验或故障注入。原CI job149852928363的完整15331/15331回执来自ff0归档；本次直接绑定初审12测试文件、8份源码/helper，并补绑初审后读过的optional-control测试（单独标记，不回填成初始13/9）。不是完整运行依赖闭包。

|既有控制|实际适用证据|不能签收的范围|
|---|---|---|
|B31实际同负载CPU与核心HTTP|真实单CPU亲和性私有full-server中，原factor计算worker与实际风险HTTP同窗，固定/自适应两种准入完成相同输入输出；有真实CPU与请求观测|合成因子/空私有账户；不是行情源、全市场策略、历史回测、学习、通知全部并发；无OS优先级、生产延迟SLA或持续极限承载证明|
|B13/B15原full-service准入/恢复|两个真实held后台worker占槽时六optional wrapper拒绝；原页面/认证风险读取/风险worker仍可用；释放后原demand恢复且不重复分发|held worker不是CPU洪峰；只验证原HTTP/worker准入，不代表全部实时行情链或任何研究工作负载都无阻塞|
|实际慢盘worker与主loop推进|100次原cache保存仅worker注入5ms慢盘，主线程timer在完成前推进、第二请求忙拒、最终100文件；另有同步失败保护|无行情/风险HTTP同一轮并发，不把它与B31不同试验相乘成全链；模拟慢盘不是生产磁盘根因|
|嵌套worker共享原子槽|真实线程同时争抢共享槽仅一个获准；停父后nested heartbeat停止，独立risk根lease保留|不是OS CPU预留或真实业务吞吐；768/128MiB是声明old-generation预算，不是RSS上限|
|wrapper多故障清理控制|原wrapper共享预算、风险独立、构造/异常/退出/超时清理与授权排队合同有控制|Worker为EventEmitter替身，不能当实际CPU/全服务并发；各故障模式分开运行|
|真实worker失败并且诊断存储不可用|原真实Worker的非法输入在发源请求前失败，诊断路径非目录；保原文件、释放lease、随后新只读job成功；另三项为替身控制|不是真实主源网络故障，更不是极端行情+全系统存储/通知故障；不借假Worker三例冒实际线程组合|
|可选SDK正常启动隔离|原full-server正常init确实触SDK；缺包/抛错/悬挂等五模式两轮，页面/权限/风险unknown保持可用|五模式分别执行、没有同时发生；不是所有模块或前端资源失效传播测试|
|派生账户journal独立失败恢复|两个派生journal可同时损坏；分开恢复只清自身错误，保缺口/兄弟历史/authority且send0|不是行情、任务、存储、前端、通知同时故障；runtime实现本次未算入初始8源码闭包|
|原optional持久暂停及写失败|真实worker drain中完成保存失败，重启仍paused/需授权恢复；坏控制档保守停optional并保risk原槽|有限的控制档/worker组合；不是核心行情/通知全链容灾|
|忙与hung等原调度控制|注入WORKSPACE_BUSY不耗供应商未执行尝试；scheduler-liveness另有never-settling检测而不自动释放重试|注入/观测合同不是活跃CPU或真实源洪峰；检测hung不证明任务已完成|

12文件选中80条原literal顶层pass行，补充文件8条；动态/嵌套标题未穷举，不把这些行当新测试、市场样本或原条款分母。逐行原文、行号、源码断言和Git blob/SHA均在JSON。

B31有真实CPU/HTTP同窗，B13有真实worker准入隔离，100慢盘有真实worker与主loop推进；它们各自有价值，但并非同一轮完整行情/扫描/回测/学习/通知/保存同时执行。独立风险槽不等于OS调度优先或CPU/RSS预留，未证明生产SLA或持续最大负载。

旧B13-B15-B31-native-acceptance.json保留4份原历史同负载测量，协议rep16/core24/advanced4；原e10本测试协议rep8/core16/advanced3，身份分开。旧资料已明确CPU与核心HTTP P95改善不一致，不宣称生产提速，不为DTL重开已结项B31。

原inherited-controls control10–12的SIGKILL/幂等恢复，17/18/22/27/28的锁/存储/EIO均仅引用旧准确证据，不重复计新67/68实验。原40容量是参与率数学上界，也不代资源并发。

66.f/g、65只可登记现有有限组件/本地服务覆盖；66.a/b/c/d/e整条竞争及24/70的极端市场、主备源/网络、积压、磁盘、通知同时故障尚未完整证明。没有发现必须立刻新造的小型反例，不用门面编排或顺序stub拼出全链成功。后续若确需补，应预声明真实任务/接口、同场重叠和各故障边界，再独立认领，不能将分别通过的测试相乘。

复核只用本地Git旧对象：`python3 V6_BO/docs/validation/digital-twin-20261211/resource-inherited-evidence.py --check`。不要求最新C源码永远等于旧代码；缺Git对象则明确失败，不能改旧hash。原完整passed extract若已不在scratch，只说明原摘录不可重读，选中原文仍随JSON保留，不能据此虚构新CI认证。

C保原业务/准入/接线，A保生产安全与恢复，DTL只复用隔离证据；未改core/registry/rootdocs、生产、内核或费用。原实验身份sourceObservation遗漏analysis.js仅为root已登记的待核线索，本包没有开展该实验或修核心。

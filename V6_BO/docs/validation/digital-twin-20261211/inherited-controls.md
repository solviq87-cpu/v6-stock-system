# 原恢复与故障控制：复用已有准确通过证据

接续原DTL 07/08/67/68/69/72/73；不是新专项、新故障演练或市场研究。唯一协调仍为[共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7615590279)，未修改原80项投影、原182/Radar分母、核心或生产。

本包复用41条既有CI顶层通过行，绑定21份准确Git源码；**本次执行测试0、注入故障0、市场计算0**。这些通过行不是新实验数量、市场样本或故障发生预测。

## 已有结果从哪里来

准确提交：`e10ffff165ddfa5db4e9c57930ea8613c149f957`；[原CI运行/作业](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/48746821447/job/149852928363)。原完整日志由父执行线取得并报告15331 pass、fail/cancel/skip均0；其中主全量15319个顶层通过行、另12个嵌套。本包直接核对的是41条选中通过行及其源码，不用通过行子集独立证明整份CI完整成功。

来源是父执行线已去除GitHub时间前缀的通过行文件，原剩余行内容逐字保存在[inherited-controls-log-subset.json](inherited-controls-log-subset.json)；全15319行文件SHA256：`912448cf68e2f03721083524a0aa89f815178d67b94b4683f506989bd8bd4d13`。它不是原6MB日志全文。

源码身份及条款映射见[inherited-controls.json](inherited-controls.json)。源码一律以`git show e10ffff165ddfa5db4e9c57930ea8613c149f957:<path>`核对SHA256及Git blob，不借当前分支代码冒已测版本。

## 既有控制实际证明什么

C保留既有研究账户/日期实现职责，A保留既有恢复与安全复核职责；DTL只消费证据，不接管真实生产修复。这里按AGENTS职责记录责任线，未虚构历史PR作者或新的认领。

|控制|既有责任线|原条款条件|源码断言的中文说明|
|---|---|---|---|
|control-01|C|07.b、07.c、07.d、08.g|保存加载并追加65→67根后版本1→2；相同67根再次接续不重复升级|
|control-02|C|07.d、67.c、68.e|拒绝旧K线静默改写、缩短和变更来源|
|control-03|C|68.e|篡改快照报告终值后完整性检查拒绝加载|
|control-04|C|08.c|恢复时拒绝将maxPositions从2改为3|
|control-05|C|69.h|缺失日期的bar被拒绝，不虚构会话日期|
|control-06|C|07.c|两股历史追加长度不一致被拒绝|
|control-07|A|07.b、07.d、68.e、72.e|每次更新保留前一版本备份；有效主文件禁止回滚，损坏后仅显式恢复|
|control-08|A|68.e|拒绝跳版本及损坏当前账户继续覆盖备份；测试标题中的符号链接不代替具体断言|
|control-09|A|68.e|备份路径为符号链接时拒绝保存|
|control-10|A|67.a、67.b、67.c、67.d、72.c、72.e|提交前子进程收到真实SIGKILL；恢复一次完整成交，现金8999、事件1条，第二次恢复0条|
|control-11|A|67.a、67.b、67.c、67.d、68.c、68.e、68.f、72.c、72.e|写入中真实SIGKILL；同样恢复一次且幂等，并保留中断tmp供检查|
|control-12|A|67.a、67.b、67.c、67.d、72.c、72.e|提交后响应前真实SIGKILL；重启恢复不重复计账或扣款|
|control-13|A|67.c、68.e|截断权威账本后恢复拒绝，原损坏字节未被重置|
|control-14|A|07.b、07.d、68.e、72.e|正常第三版本保存保留上一主文件精确字节；损坏后显式恢复至版本2|
|control-15|A|68.e、68.f|备份发布边界被改字节时拒绝最终提交，旧主文件版本2不变|
|control-16|A|68.e|首次初始化途中出现备份必须核查，不覆盖既有备份或建立新主文件|
|control-17|A|68.b、68.e、68.f|注入主文件rename EIO失败，主文件和已验证备份不变，随后可正常重试|
|control-18|A|68.d、68.e|已有内核guard阻止竞争保存；主文件与备份字节均不变|
|control-19|A|68.e、68.f|最终提交前备份inode被替换，保存拒绝且主文件版本2不变|
|control-20|A|68.e、68.f|最终提交前备份被删除，保存拒绝且主文件版本2不变|
|control-21|A|68.e、68.f|最终提交前同inode备份字节被修改，保存拒绝且主文件版本2不变|
|control-22|A|68.d、68.e、72.e|保存与显式恢复共用内核guard；持锁拒绝写，解锁后可恢复|
|control-23|A|68.e|损坏备份保留原字节，既不被新快照覆盖也不用于恢复|
|control-24|A|68.e|合法但属于另一证券的备份不被静默替换|
|control-25|A|07.b、68.e、72.e|主文件缺失且备份存在时禁止重新初始化；dry-run不变目录，仅显式恢复|
|control-26|A|68.e|只读加载拒绝符号链接与60MiB+1稀疏文件，超界文件payload读取次数0|
|control-27|A|68.b、68.e|当前快照读取注入EIO时不回退旧账户，不创建corrupt归档|
|control-28|A|68.b、68.e、68.f、72.e|恢复最终rename注入EIO，损坏主文件仍原名并保留精确归档；重试才恢复|
|control-29|A|68.e、72.e|备份校验后被替换，拒绝重读未验证字节；保留损坏主文件，恢复原备份后可重试|
|control-30|C|69.h|日历开始不可用时nextDay未知，写入合成日历后无需进程重启即可恢复|
|control-31|C|69.c、69.d、69.e、69.h|跨2026/2027年仅在显式合成开市日提供后推进；未覆盖日期保持未知|
|control-32|C|69.h|日历被无效正文替换或删除后旧成功快照失效，不沿用旧结论|
|control-33|C|69.h|同大小且mtime保留的合成日历修订仍可见，不能被缓存遮蔽|
|control-34|C|69.h|切换操作者指定日历文件后不沿用旧文件内容|
|control-35|C|69.h|复盘目标严格依修订后日历，缺目标日不可拿更晚bar替代；日历坏后既有标签不再有效|
|control-36|C|69.b|北京时间日界固定UTC16:00；无效日期拒绝，不依赖UTC日界|
|control-37|C|69.b|4种TZ独立子进程得到同一北京时间日期标签|
|control-38|C|69.a、69.g|注入分页采样时钟倒退一分钟被拒绝，不产出混合快照|
|control-39|C|69.b、69.g|注入分页跨北京午夜被拒绝，不拼接跨市场日期快照|
|control-40|C|08.g、69.b|冻结now的101只合成两页快照可组装；无真实采集|
|control-41|C|68.a、68.b、68.e|原测试提取准确server atomicWrite，在临时目录将snapshot.json.tmp指向/dev/full；真实内核ENOSPC令写入返回false、可选回执cause.code为ENOSPC，原文件original字节不变且tmp清理|

三阶段SIGKILL确由原测试子进程对自身发送，账户、事务和文件均在临时合成夹具内；本轮没有发送任何信号。其现金8999、事件1条与重试0条等是原断言，不是交易收益。SIGKILL不能解释SIGABRT/OOM，更不能被写成真实生产崩溃根因。

EIO来自原fs mock注入；半写来自原临时文件/子进程中断。新增复用的ENOSPC来自既有/dev/full真实内核拒写：原server atomicWrite返回false、可选回执报告ENOSPC，临时原文件original字节不变且tmp清理。不是填满真实磁盘卷，也不自动证明原始信号、所有文件系统或断电恢复。本轮未重跑内核写入。

日历跨2026/2027及闭市日期均为synthetic-test-only夹具；时钟倒退/跨午夜来自注入时钟，TZ只在原测试子进程改变。不是未来真实行情、交易所日历认证或生产系统改时。

## 原条款逐条件对应与剩余缺口

### 07　实验状态持久化

现有paper-session是在已保存批次/追加日线的边界恢复，未证明任意长实验盘中暂停/逐任务断点/所有环境中断不丢进度。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|07.a|支持实验暂停|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|07.b|支持实验恢复|control-01、control-07、control-14、control-25|既有局部控制有准确通过证据；本包不作整条件签收|
|07.c|支持断点接续|control-01、control-06|既有局部控制有准确通过证据；本包不作整条件签收|
|07.d|支持结果保存|control-01、control-02、control-07、control-14|既有局部控制有准确通过证据；本包不作整条件签收|
|07.e|环境中断不丢失全部已完成长实验状态|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

### 08　实验可复现性

本次固定准确CI源码与通过行可追溯，并复用指定确定性夹具；未重跑历史市场或跨环境/全部输入复现，未独立记录原runner完整硬件环境。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|08.a|保存实验版本|control-01、control-02、control-03、control-04、control-05、control-06、control-07、control-08、control-09、control-10、control-11、control-12、control-13、control-14、control-15、control-16、control-17、control-18、control-19、control-20、control-21、control-22、control-23、control-24、control-25、control-26、control-27、control-28、control-29、control-30、control-31、control-32、control-33、control-34、control-35、control-36、control-37、control-38、control-39、control-40|准确Git源码及固定夹具版本/输入/日期已随本包绑定；不代完整实验版本管理验收|
|08.b|保存数据身份|control-01、control-02、control-03、control-04、control-05、control-06、control-07、control-08、control-09、control-10、control-11、control-12、control-13、control-14、control-15、control-16、control-17、control-18、control-19、control-20、control-21、control-22、control-23、control-24、control-25、control-26、control-27、control-28、control-29、control-30、control-31、control-32、control-33、control-34、control-35、control-36、control-37、control-38、control-39、control-40|准确Git源码及固定夹具版本/输入/日期已随本包绑定；不代完整实验版本管理验收|
|08.c|保存参数|control-04|既有局部控制有准确通过证据；本包不作整条件签收|
|08.d|保存随机种子或明确无随机抽样|本组无直接证明|本包无新增随机市场抽样；原测试临时路径含随机名，不据此虚构完整实验随机种子登记|
|08.e|保存时间范围|control-01、control-02、control-03、control-04、control-05、control-06、control-07、control-08、control-09、control-10、control-11、control-12、control-13、control-14、control-15、control-16、control-17、control-18、control-19、control-20、control-21、control-22、control-23、control-24、control-25、control-26、control-27、control-28、control-29、control-30、control-31、control-32、control-33、control-34、control-35、control-36、control-37、control-38、control-39、control-40|准确Git源码及固定夹具版本/输入/日期已随本包绑定；不代完整实验版本管理验收|
|08.f|保存运行环境|本组无直接证明|准确CI与原runner源码可追溯；本包未独立保存原作业完整硬件/运行环境，仍有缺口|
|08.g|相同输入和相同版本能复现对应结果|control-01、control-40|既有局部控制有准确通过证据；本包不作整条件签收|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

### 67　进程崩溃及重启实验

仅临时合成账户子进程SIGKILL及重启幂等；SIGABRT/OOM已有研究索引尚未在此包定位，真实生产根因、全系统任务恢复未证。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|67.a|隔离验证异常退出|control-10、control-11、control-12|既有局部控制有准确通过证据；本包不作整条件签收|
|67.b|隔离验证任务恢复|control-10、control-11、control-12|既有局部控制有准确通过证据；本包不作整条件签收|
|67.c|保护历史记录|control-02、control-10、control-11、control-12、control-13|既有局部控制有准确通过证据；本包不作整条件签收|
|67.d|防护重复任务|control-10、control-11、control-12|既有局部控制有准确通过证据；本包不作整条件签收|
|67.e|继承SIGABRT相关已有研究证据|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|67.f|继承OOM相关已有研究证据|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|67.g|人工崩溃不冒真实生产根因|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

### 68　存储异常实验

已有精确/dev/full真实内核ENOSPC、EIO、临时半写、竞争guard、备份变化/恢复失败控制；ENOSPC只证明临时原子写失败保全，未填满真实卷。原始信号全链保护、所有文件系统与多故障组合仍未覆盖。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|68.a|模拟磁盘空间不足|control-41|已绑定真实内核ENOSPC临时原子写拒绝及原字节保全；不是填满生产卷或全系统存储验收|
|68.b|模拟文件写入失败|control-17、control-27、control-28、control-41|既有局部控制有准确通过证据；本包不作整条件签收|
|68.c|模拟部分写入|control-11|既有局部控制有准确通过证据；本包不作整条件签收|
|68.d|模拟并发保存|control-18、control-22|既有局部控制有准确通过证据；本包不作整条件签收|
|68.e|验证历史记录受到保护|control-02、control-03、control-07、control-08、control-09、control-11、control-13、control-14、control-15、control-16、control-17、control-18、control-19、control-20、control-21、control-22、control-23、control-24、control-25、control-26、control-27、control-28、control-29、control-41|既有局部控制有准确通过证据；本包不作整条件签收|
|68.f|验证任务状态受到保护|control-11、control-15、control-17、control-19、control-20、control-21、control-28|既有局部控制有准确通过证据；本包不作整条件签收|
|68.g|验证原始信号受到保护|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

### 69　时间及交易日历异常

已覆盖注入倒退/跨日/跨年/合成闭市日期与复盘目标修订；未覆盖全部交易阶段切换、真实假日日历认证及旧信号全生命周期复活防护。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|69.a|研究时钟漂移|control-38|既有局部控制有准确通过证据；本包不作整条件签收|
|69.b|研究跨日|control-36、control-37、control-39、control-40|既有局部控制有准确通过证据；本包不作整条件签收|
|69.c|研究跨年|control-31|既有局部控制有准确通过证据；本包不作整条件签收|
|69.d|研究节假日|control-31|既有局部控制有准确通过证据；本包不作整条件签收|
|69.e|研究休市|control-31|既有局部控制有准确通过证据；本包不作整条件签收|
|69.f|研究交易阶段切换错误|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|69.g|避免错误扫描|control-38、control-39|既有局部控制有准确通过证据；本包不作整条件签收|
|69.h|避免错误复盘|control-05、control-30、control-31、control-32、control-33、control-34、control-35|既有局部控制有准确通过证据；本包不作整条件签收|
|69.i|避免旧信号复活|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

### 72　关键业务黄金样本

既有合成失败与恢复路径可复用，不是实际历史正常/极端行情或真实合法零入选全集，不签全业务金样本。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|72.a|黄金样本覆盖正常行情|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|72.b|黄金样本覆盖极端行情|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|72.c|黄金样本覆盖失败路径|control-10、control-11、control-12|既有局部控制有准确通过证据；本包不作整条件签收|
|72.d|黄金样本覆盖合法零结果|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|
|72.e|黄金样本覆盖恢复场景|control-07、control-10、control-11、control-12、control-14、control-22、control-25、control-28、control-29|既有局部控制有准确通过证据；本包不作整条件签收|
|72.f|历史业务样本可复用|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

### 73　自动回归场景库

这些测试已存在原tests/*.test.js发现机制，准确CI通过；本轮只映射复用，不新建场景或证明每次升级无需设计新边界。

|原条件|要求|可复用控制|当前边界|
|---|---|---|---|
|73.a|将长期有价值场景纳入现有回归|control-01、control-02、control-03、control-04、control-05、control-06、control-07、control-08、control-09、control-10、control-11、control-12、control-13、control-14、control-15、control-16、control-17、control-18、control-19、control-20、control-21、control-22、control-23、control-24、control-25、control-26、control-27、control-28、control-29、control-30、control-31、control-32、control-33、control-34、control-35、control-36、control-37、control-38、control-39、control-40|既有局部控制有准确通过证据；本包不作整条件签收|
|73.b|避免重复人工设计|本组无直接证明|本组未绑定直接证明；不能由其他小控制代签|

本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。

v2仅增加原68.a的control-41；原40条事实和通过行逐字不变，v1完整保留于提交`26eb912bbc8ca9afdc73d54d93ee7e6616368698`。本校验同时读取原Git版本核对前40条，补证不伪造新执行。

## 只核身份，不重复演练

需要本地Git保留准确e10提交。以下仅使用Python标准库及只读Git命令，不加载Node模块、启动账户、恢复进程或重跑市场：

```sh
python3 V6_BO/docs/validation/digital-twin-20261211/inherited-controls.py --check
```

如果原15319行文件仍在本机，可用`--source-passed-lines <本机文件>`同时核对其整体SHA及41条原行位置。该参数不是必须依赖的临时存档；永久子集和准确CI链接已随本包保存。浅克隆缺Git对象时明确失败，不补造源码。

原测试文件已处于原`tests/*.test.js`发现机制且在准确CI通过；本轮没有增加新回归或修改工作流。合成恢复路径可供原72/73复用，不冒真实历史全业务、正常/极端行情或合法零入选全集。

## 安全与真实性边界

- 41条是既有CI测试通过行复用，不是新做41个实验、41个市场样本或故障发生预测。
- 测试名称不是全部证据，证明以准确e10源码断言为准；含标题与实断言不完全同范围的控制已缩小说明。
- 原A/C控制与职责保留，DTL不接管正式账户/生产故障/发布；本包不修改原80投影或原182/Radar分母。
- 本地Git必须保留准确e10对象；浅克隆缺对象时校验失败，不能推定原测试失败或补造源码。
- 此包保留已选通过行及来源摘要，不能以通过行子集证明整个CI未失败；完整结论仍回准确CI原日志。

保留所有原失败与既有SIGABRT/OOM研究；本包仅提取特定已通过控制，不能用本子集删改或掩盖其他失败。零新增费用，不采集行情、不通知、不交易、不操作生产。

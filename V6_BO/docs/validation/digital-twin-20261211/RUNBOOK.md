# 原DTL实验的接续与复核入口

本目录接续原完整80项，唯一认领和合并协调在[共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。[逐项中文验收进度](ACCEPTANCE_80.md)保留原80项及452个显式条件，分别记录工程、实验、数据和外部条件；局部统计不能签整项完成。

## 先读实际结论

|原任务范围|本轮实际运行成果|结论的适用范围|
|---|---|---|
|36/40/46：成交容量条件|[真实归档容量研究](CAPACITY.md)|600000单股119个提供日期对；参与率0.1%、假设10万股时104/119受限。模型数量上界，不是实际买入或收益|
|10/21/25：指数与单股对照|[封存日线方向研究](INDEX_DIVERGENCE.md)|119日期对中两指数方向相反18次、两指数涨而该股跌32次；指数来自派生context，不代全市场广度|
|61：更大有限负载|[9000股单次合成样本](scan-limit.md)|扫描15.705秒、正常退出；退出后390.816MiB为整个子进程峰值，不当作生产上限或与旧提前采样RSS拟合|
|62：通知洪峰|[原队列虚拟调度](NOTIFICATION_FLOOD.md)、[通知分层证据](notification-inherited-layers.md)|5个5000普通任务情景，队列上限200；内存模拟端、虚拟时钟、未知/未派发/有效期分别统计，没有飞书消息|
|61：集中涨跌扫描|[合成压力结果](scan-pressure-baseline.md)|8个情景完成；5000股约8.7–8.8秒，原eligible为0。仅本机扫描样本，保留真实零命中和形态触发|
|72/73：原自动回归|[三个扫描金样本](GOLDEN_SCENARIOS.md)|已由原全量入口自动发现；比较封存输入/业务投影，实际3/3通过，性能不作断言|
|64：数据污染|[原始实测](DATA_CONTAMINATION.md)、[防异常误计修订实测](DATA_CONTAMINATION-guarded.md)|15例=1参考+14扰动，13类在所测门禁出现限制；数值乘100仍谎称股不能仅凭结构识破。两轮是同一组情景，不累计为28个独立样本|
|29/31/41/52：原决策解释|[封存判断中文投影](ARCHIVED_DECISIONS.md)|复用134原条件：17满足/28不符/89未知；四体系正式结论均未知，不冒胜负、漏选或正确拒绝样本|
|07/08/67/68/69/72/73：已有控制|[41条原控制复用](inherited-controls.md)、[SIGABRT/OOM历史继承](inherited-crash-context.md)|准确e10既有CI/源码与原历史材料分层引用；没有重跑40实验，也不据此认证生产根因|
|09：近期行情数据|[已知事实与实际采集](RECENT_DATA.md)|12月1日有局部回执，本轮BaoStock单次登录失败；具体不足与解除条件独立列明，不阻已有日线研究|

[后续有界采集诊断](RECENT_DATA_DIAGNOSTIC.md)另存第二次观测：原入口在当前环境连接被拒绝，仍无行情包发布；不倒填第一次底层原因。

原恢复控制41条与原通知层67条通过行有0条交叠，均为原准确CI证据复用，不能合计为108次新实验。手工风险摘要、业务私密queue、共享scheduler和OTP安全lane分别按已证范围解释。

容量统计与污染/压力实验分别保存，避免把真实档案、合成扰动、模拟约束和真实生产战绩混计。指数对照保留原reported字段与相邻close重算差异，并由独立Python复核；不把这种事后描述冒充历史当时可知的决策。

## 复核已完成证据，避免重复计算

从仓库根运行：

```sh
python3 V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py --check
python3 V6_BO/docs/validation/digital-twin-20261211/verify-execution-version.py
python3 V6_BO/docs/validation/digital-twin-20261211/inherited-controls.py --check
python3 V6_BO/docs/validation/digital-twin-20261211/inherited-crash-context.py --check
```

第一条检查原分母、条件、文件链接、数据绑定与中文投影；第二条及后两条只用Python标准库和本地Git对象校验已经保存的源码/结果身份，不运行市场计算或压力负载。需要完整仓库历史对象；浅克隆缺对象会明确失败，不能据此改写历史验证为成功。

[源码重建回执](execution-version-receipt.json)实际从Git重建`b25a68e0dd2882d09f3578d4953d33763a7d935d`的692个原实现文件（7,726,679字节），完整源码指纹与压力原回执一致，容量模型及污染四个门禁也一致。这里是事后重建验证，不把重建版本虚称为未记录的运行时HEAD。容量脚本与独立Python复核可从`38b8ec13883fd9f8df035f564a47698254d2c050`恢复；原压力驱动可从`1a72915445ab84f59efc350c660be91cc7c42543`恢复。输入身份、运行参数、环境及结果hash沿各自回执保存。

## 需要重新执行时

先判断是否有新数据、新版本或尚未解答的问题；对已完成同输入计算优先复用原结果。容量原复现命令见[容量说明](CAPACITY.md)，在独立历史检出中保存新输出并与Git保留的旧输出比对。压力工具要求新的`--run-id`且拒绝覆盖既有case；污染修订工具同样要求新的运行身份以保留旧证据：

```sh
node V6_BO/docs/validation/digital-twin-20261211/scan-pressure.cjs --run-id new-unique-id --case up-1000
env -u V6_OPTIONAL_RESEARCH_FILE python3 V6_BO/tests/helpers/deny-network-connect.py node --max-old-space-size=256 V6_BO/docs/validation/digital-twin-20261211/data-contamination-study.cjs --run-id new-unique-id
```

压力父工具为每个实际子进程安装原内核断网过滤，并限制512MiB old-space和55秒；污染命令明确沿同一原过滤器。过滤器自带禁止连接的负控制，加载失败会退出。只在隔离临时研究环境操作；运行时间和RSS会随机器、Node和负载改变，不能要求性能数字逐位复现。原阈值、正式策略、通知和真实账户没有接入这些离线命令。

污染工具独立审阅后区分预期门禁错误与意外程序异常，后者不算“保护成功”。[工具修订记录](data-contamination-tool-revision.json)保留原脚本确定性压缩副本及前后身份，旧结果、回执和报告继续完整保留。新运行若异常，保留失败和退出码后定位，不盲重、不删除失败样本。

## 会员与长期运行

上述本地脚本、Python标准库算术和既有Node模块不调用AI会员、收费模型或新增付费服务，代码和证据随Git保存。持续获得合法原始数据、原始修订、自然成熟结果及长期运行主机，仍由原DAT/C/OPS责任链提供并逐项复验；本轮没有验证永久在线或永久免费供数。新采集继续沿原数据源权限和采集器，数据缺口保留具体来源、日期、用途和解除条件。

QS复用研究字段、统计边界及中文解释；D负责正式用户界面与跨渠道展示；C负责正式接线/发布；A负责真实生产安全。本目录提供可运行离线入口和可读中文结果，避免另建回测、模拟账户、前端工作台或任务台账。

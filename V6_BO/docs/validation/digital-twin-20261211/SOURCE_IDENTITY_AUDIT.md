# 原08：原实验源码身份观察的有限反例

固定 Git `47bc3e4e3c0c8d7b315d8cd0f853b9ddd904a983` 的原实验入口漏观察其直接依赖 `analysis.js`：只改变该文件注释，新进程仍按同一实验ID复用旧完整结果。已观察的 `myrules.js` 作相同类型注释变化则被原冻结门禁拒绝。这证明文件身份观察范围有缺口；注释不改变策略行为，本次没有证明策略表现、输出或生产发生退化，也没有修核心。

|一次组三个新进程|私有副本唯一变化|实际原API结果|对照执行回调|journal|
|---|---|---|---|---|
|基线，0.356秒|无|原 unified runner 注册并保存完整结果，reused=false|基线走原 runner，不用对照回调计数判断是否执行|0→2条|
|analysis 对照，0.184秒|analysis.js 末尾注释|reused=true；原 registration/result ID、report digest 均相同|0次|2→2条、文件字节不变|
|已覆盖源拒绝控制，0.186秒|先恢复 analysis，再仅改 myrules.js 注释|报“实验ID已冻结，不能更改数据、参数、版本、种子或源码观察”|0次|2→2条、文件字节不变|

三个进程 PID 各不相同，都实际加载了 myrules、bazi 和 analysis；均退出0、无超时。0是采集子进程正常退出，myrules业务拒绝另有原错误正文，并未当成运行成功或完成新结果。每个对照的回调若被原API调用会立即记录并抛错停止，不能把重新计算冒充复用。

`analysis.js` 原SHA256为 `31cbd2f7d8d3d8cd95dbe626348270acbf9712fb134daa0de6bba16bebb68e72`，注释后为 `79daa7932db26b972173aa3b60e3e884681a529dc715cc2ed8d68214b483586e`。原登记观察692个模块，包含myrules而不含analysis；analysis对照的原观察指纹仍为 `170bb7a637ee346c390cf4e231a18bb502cf64c59f54c0ac8f6748d7d07ae593`。从原登记模块路径列表、当前副本字节和原S.digest重建的指纹相同。该重建并非调用私有sourceObservation；同ID实际复用是原API观测。myrules对照的同列表重建指纹变为 `392a168ca88bcca65e1dcc4c9e9d9616acae035c7085eae4457045d80b604493`，对应原拒绝控制。

固定源码证据：`src/core/native-strategy-experiment.js` 的sourceObservation只遍历src、strategies并显式加入myrules/bazi/统一CLI；myrules.js和bazi.js均第21行直接require('./analysis.js')。该实验版本观察遗漏有别于此前DTL审计工具自己的692文件枚举边界。已有e10 ok8756/8757测试的是被观察统一源码变化/运行中变化；本次没有重跑这些测试。#168认领7618420315；预检的六个在途PR文件列表未出现本项精确修复，后续PR变化不回填成已测新版本。

输入复用原native-strategy-experiment.test的44根合成自然日fixture（2025-01-01至02-13、标识600001、seed19）；这些不是合法交易日历、真实证券名册或行情。本次没有归档市场首次可知数据、收益评价、策略有效样本或四类样本，相关市场/成熟/基准字段均不适用。完整合成报告和账户只留私有证据，不在新公开文件复制价格、账户、成交或收益字段。历史readNativeExperiment读出原存档报告符合其只读职责，不能把myrules拒绝后仍能读旧报告另算缺陷。

699份Git源文件按原字节导出，全部源码身份在plan保存；私有副本只追加预声明注释。原工作树被读取的699份源码前后指纹相同；这不是所有运行依赖闭包认证。三子进程都在原kernel deny-network-connect及负控制之后运行，清理继承配置/凭据环境并unset可选研究文件。每个子进程old-space512MiB、CPU45秒、外层55秒、core0；未改OS全局设置。Linux/Node24.22.3；平台Python信息为运行后的只读环境记录。耗时为本机整子进程样本，不是生产性能结论，512MiB不是RSS上限。无重试、采集、费用、通知、真实账户或生产动作。

原始stdout/stderr、plan/result/run-receipt与独立校验均永久随本目录保存；stderr为空也保留原0字节文件。独立Python仅读保存正文和固定Git对象，核699个源文件SHA/Git blob、唯一改动和注释字节、三进程/同输入、原ID/report digest、回调0、journal不变和拒绝错误，结果通过，新增Node/策略运行均0。公开正文最终hash在publication，私有原副本、注释原字节、完整合成journal另存受限档案并绑定压缩包SHA，不包含于公开Git。

复核：`python3 V6_BO/docs/validation/digital-twin-20261211/verify-source-identity-audit.py`，只读不启动Node。需要固定47bc本地Git对象，缺对象即失败，不要求未来工作树仍等于旧源码。`source-identity-audit.py --run-id <全新身份>`是原一次组工具；本回执只对应baseline，禁止覆盖旧身份、失败或重标当前版本已重跑。

最小接续交原C研究版本owner：在原sourceObservation预算/路径安全边界内纳入analysis.js等真实依赖，并给其源变化拒绝回归；独立核查后再决定是否需要有界依赖闭包。保留原结果及历史只读能力，不能改写旧登记来冒充新版本，也不能据注释反例宣布真实收益失真。本DTL只交证据，不改核心、正式策略、registry、交接根文档或当前冻结PR，不签完整原08。

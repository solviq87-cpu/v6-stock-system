# QS-CLOCK-01：OHLC描述研究的证据版本时钟

唯一认领：[#168/7613255657](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7613255657)。基线0db4e262b54b53a1f7333c3c75ddfadc68a70c2c。属于QS44第14/37章的方法真实性补点，不是近期市场研究、独立市场验证或整章验收。

原OHLC波动研究只检查availableAt/knownAt/receivedAt/recordedAt四个字段：firstKnownAt或retrievedAt晚于查询截点、修订版本尚未收到、closed/final明确未完成、撤回等版本声明仍可能进入描述统计。新增11项确定性合成控制在旧源9失败/2通过；没有读取真实市场、生产档案或声称观察到实际污染。

现在原OHLC入口复用既有`src/strategy/model-evidence-clock.dailyModelClock`，不改变共享函数。每根日K按原收盘下界验证全部声明的来源/本地收据/修订时钟、完整性和版本有效性；保留原四字段的数值类型校验。无时钟的旧历史仍可作明确未认证的描述研究，不补造取得时间。明确无效版本导致整次研究返回not-evaluated/estimates=null/pathRisk=null，不删掉晚知bar拼成一个看似完整窗口。firstKnownAt/retrievedAt也计入原“每根提供本地时钟”字段，但这不代表来源、全日历或历史时点已认证。

用户解释：一份价格即使标着旧交易日，也必须在研究截止时点已经取得其完整版本才能使用。缺少当时版本时需补回原始版本及真实收据再重算，不能把后来修订的价格倒填到旧判断。

修后新增11项及原OHLC算式/HTTP持久读回/收盘序列/共享模型时钟CLI共34/34通过，失败/取消/跳过均0，Node24.22.3。前后完整输出分别为clock-before.tap.gz、clock-after.tap.gz；source check单独保存在clock-source-check.txt。准确PR完整组合门禁仍由主线收口，不以这些定向证据代签。

原消费链保持：`runEvolutionDiagnostics`→`volatilityResearch`→原研究作业及GET研究统计读回。波动算式、来源、samplePurpose、pointInTimeCertified=false、交易/通知禁止标志保持；没有新增API、持久格式、源、任务、前端或依赖。回退只撤本模块准入和对应测试增量，保留所有原档案/失败记录；不操作生产、不发送、不改正式策略、不新增费用。

独立方法反验发现首候选9d47f95存在阻断：shared clock的legacySimulation被无条件开启，真实来源的无时钟bar可带synthetic/status synthetic/quality.simulated而仍进入source-observation-unverified。新增三反例在9d47上均失败（连原11共11过3失败，clock-review-before.tap.gz）；现仅当原samplePurpose明确为synthetic-arithmetic时允许既有合成无时钟兼容。真实来源不允许借模拟标志混入，原共享函数不修改。此方法反验失败保留，不以首轮34/34掩盖；最终修复连新增与原相关组37/37通过，失败/取消/跳过均0，syntax/diff通过；回执见clock-review-after.tap.gz。

原TAP以gzip无损保留，clock-log-index.json记录解压前后SHA/字节数；没有删断言或失败正文。解压后仍为原始测试输出。

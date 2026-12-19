# #168 · 成熟开源技术适配 BK-01

补充任务，责任线为独立计算适配。分支 `research/fayo-batch-kernels-20261220`，基线 `dev e59f7a05baefb499200029ae86561e6c90e84fbf`。状态为代码完成，未开 PR、合并或部署。与 #1149 的 `4eb5e41b`、其审查分支及 PR 文件清单核对，改动路径无交集。沿用[原任务索引](../function-integration/tasks.tsv)与 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。下列编号表示相关原任务，测试范围限于所列函数，不推断路由已上线。

## 接入与验收

下表路径相对 `V6_BO/src`。所有调用点已替换，沿用原导出和输入，不需启用开关。撤回本次提交即可整批回退，无存储迁移。

|原任务|接入点|必须保持的结果|
|---|---|---|
|F/scan、F/cacheScan、F/diskScan|strategy/multihorizon-relative-strength.js 的 relativeStrengthResearch，供 universe-scanner 使用|每股每次只判一次收盘可见性，六周期仍各验尾窗、同日分组和并列排名。每次调用重建，盘后更正立即生效。代价是同时保留六组排名输入。|
|F/scan、F/backtestStart、F/ledger 与 #1144 量比|strategy/historical-indicators.js 的 barsToIndicators，连同 V6_WEB/src/vendor 同字节镜像|只算末端均线，保留逐项加法次序。前五根量均值排除当前。KDJ 两个九格单调队列从第一根预热。feed-quality、research-playbook-engine 与两条扫描链继续共用原上下文。平台突破仍为前20收盘新高且量比至少1.5。|
|04 来源到学习、#168 自动学习|core/stock-intelligence-memory.js 的 causalStats 与 stateAt|先按原证据时间判准入，再二分定位信号之后首次可见的日末。按状态和全样本累计胜数，避免逐日扫描全部旧标签。最终训练截止仍按信号顺序。仅用于研究。|
|04、#168 自动学习|core/factor-shadow-evolution.js 的 evolveShadowFactors|交易日索引取代逐日线性查找。先按原日历切段再排空，保留两处五交易日隔离和目标日重叠拒绝。|
|F/paper.read、#168 模拟盘|core/paper-execution-checklist.js 的 buildPaperExecutionChecklist|复用 planLedgerContext 已核序的同批次卖出，按排序后的观察时间单向累加。相同毫秒计入，跨计划重置。只读核对，不改撮合与账户。|

## 源码与授权

逐项链接锁定本次读取的源码和根许可。仅 pandas 和 d3-array 有代码移植，完整许可随适配函数内嵌，打包分发须保留声明和免责声明。其余为行为比对。未引入上游依赖、数据或服务。

|项目与源码|许可证|采用范围或排除理由|
|---|---|---|
|pandas · [pandas/_libs/window/aggregations.pyx](https://github.com/pandas-dev/pandas/blob/4df45fc08a4dc25364f0c97fdf080666e8060836/pandas/_libs/window/aggregations.pyx#L1397)|[BSD-3-Clause](https://github.com/pandas-dev/pandas/blob/4df45fc08a4dc25364f0c97fdf080666e8060836/LICENSE)|移植 _roll_min_max 的候选队列淘汰，限已校验正价固定窗口。双队列取高低，等值保留较新项。|
|d3-array · [src/bisector.js](https://github.com/d3/d3-array/blob/24c015e4d894ee44af6cf6a2cc9e300b1885b0d9/src/bisector.js#L22)|[ISC](https://github.com/d3/d3-array/blob/24c015e4d894ee44af6cf6a2cc9e300b1885b0d9/LICENSE)|将 bisector.left 简化为单调毫秒数组下界查找。相等纳入，起点限制为下一信号日。|
|hikyuu · [hikyuu_cpp/hikyuu/trade_sys/selector/imp/MultiFactorSelector.cpp](https://github.com/fasiondog/hikyuu/blob/bb6d8e401f65e18666e4334b0d80593ea7a9eb47/hikyuu_cpp/hikyuu/trade_sys/selector/imp/MultiFactorSelector.cpp#L225)|[Apache-2.0](https://github.com/fasiondog/hikyuu/blob/bb6d8e401f65e18666e4334b0d80593ea7a9eb47/LICENSE)|MultiFactorSelector 重算先清股票系统映射。扫描分组只在请求内复用，不跨股票池持久化。|
|QUANTAXIS · [QUANTAXIS/QAIndicator/base.py](https://github.com/yutiansut/QUANTAXIS/blob/232aa7ac9869966108f02a8fff85f1f7b09a9ce2/QUANTAXIS/QAIndicator/base.py#L81)|[MIT](https://github.com/yutiansut/QUANTAXIS/blob/232aa7ac9869966108f02a8fff85f1f7b09a9ce2/LICENSE)|HHV/LLV 默认满窗，绯曜首八根使用已有样本，故不直接替换。|
|quanti · [screeners/volume_breakout.py](https://github.com/coo-moon/quanti/blob/1277487044c852a72b23e80771690c9fbc6af188/screeners/volume_breakout.py#L19)、[quanti/backtest/engine.py](https://github.com/coo-moon/quanti/blob/1277487044c852a72b23e80771690c9fbc6af188/quanti/backtest/engine.py#L266)|[MIT](https://github.com/coo-moon/quanti/blob/1277487044c852a72b23e80771690c9fbc6af188/LICENSE)|放量基准排除当根，次日开盘先处理待单。沿用本地量比与 T+1，不引入其评分、订单队列。|
|qlib · [qlib/workflow/task/gen.py](https://github.com/microsoft/qlib/blob/8a165037314818e6d6b93dc165841e5582063a74/qlib/workflow/task/gen.py#L128)、[qlib/data/dataset/processor.py](https://github.com/microsoft/qlib/blob/8a165037314818e6d6b93dc165841e5582063a74/qlib/data/dataset/processor.py#L262)|[MIT](https://github.com/microsoft/qlib/blob/8a165037314818e6d6b93dc165841e5582063a74/LICENSE)|trunc_segments 以测试起点截断，RobustZScoreNorm 只拟合训练段。保留本地隔离期与样本外评分，不新增归一化模型。|
|vnpy · [vnpy/alpha/strategy/backtesting.py](https://github.com/vnpy/vnpy/blob/45710294136b82e006475ec0c245105a7655b3de/vnpy/alpha/strategy/backtesting.py#L607)|[MIT](https://github.com/vnpy/vnpy/blob/45710294136b82e006475ec0c245105a7655b3de/LICENSE)|new_bars 先撮合后回调，缺失时可能沿用前收。仅核对事件顺序，缺报不补价。|
|nautilus_trader · [crates/backtest/src/engine.rs](https://github.com/nautechsystems/nautilus_trader/blob/12245e880b28f78424d701d3775452bf8b463550/crates/backtest/src/engine.rs#L1117)|[LGPL-3.0](https://github.com/nautechsystems/nautilus_trader/blob/12245e880b28f78424d701d3775452bf8b463550/LICENSE)|先推进时钟再投递数据，截止后退出。按本地已核验流水推进观察，不链接引擎。|
|rqalpha · [rqalpha/mod/rqalpha_mod_sys_simulation/matcher/bar_matcher.py](https://github.com/ricequant/rqalpha/blob/4384c20ad791a2b72491eff3b8abfeefefb13b1f/rqalpha/mod/rqalpha_mod_sys_simulation/matcher/bar_matcher.py#L85)|[米筐定制许可](https://github.com/ricequant/rqalpha/blob/4384c20ad791a2b72491eff3b8abfeefefb13b1f/LICENSE)|成交量上限按标的扣减。商业及组织使用受限，排除移植和功能借用。|
|vectorbt · [vectorbt/generic/nb.py](https://github.com/polakowo/vectorbt/blob/16eae937db92ce990db544af5ac9434b1b1f4226/vectorbt/generic/nb.py#L709)|[Apache-2.0 + Commons Clause](https://github.com/polakowo/vectorbt/blob/16eae937db92ce990db544af5ac9434b1b1f4226/LICENSE.md)|滚动极值有有效计数及相等值处理，附销售限制。未移植，KDJ 采用 pandas 路径。|
|ta-lib · [src/ta_func/ta_MAX.c](https://github.com/TA-Lib/ta-lib/blob/3e2c16cc60ccda7b379db72108b19292d50ba896/src/ta_func/ta_MAX.c#L507)|[BSD-3-Clause](https://github.com/TA-Lib/ta-lib/blob/3e2c16cc60ccda7b379db72108b19292d50ba896/LICENSE)|极值过期会重扫窗口，单边行情重复工作，未移植。|

## 复验

Linux、Node 22.24.0。使用合成样本，先预热，交替执行两个版本，表内为各自中位数。每次用 deepStrictEqual 比对完整返回值，排名额外比对 Map 键顺序。耗时受并行测试影响，不作线上承诺。

|计算范围|轮数|dev 毫秒|本分支毫秒|
|---|---:|---:|---:|
|历史指标 5000 × 60|5|701|351|
|方向与涨停学习 32 × 500|3|676|292|
|六周期相对强度 5000 × 252|3|22203|7124|

相对强度使用 5000 个不同代码，复用 32 条价格序列以限制样本内存。该项只测排名模块，未计行情下载与全策略执行。整理队列变量名后复跑前两项为 962 → 414、886 → 357 毫秒。两个扫描入口各 12 股、默认滚动回测（0 成交）、本地均线选择器账本（18 笔成交）均逐项一致。早期账本样本开盘价含不足一分的尾数，原门禁正确拒绝，测试数据改为整分后才验证成交。

改前 123 项定向基线通过。最终 97 个测试文件共 988 项通过、0 跳过，发布兼容性另测 37 项通过。未跑全仓 CI、真实市场、浏览器和生产验收。无新增运行依赖。以下命令在仓库根使用可访问基线提交的 Git 副本运行，基线目录须为空闲路径。

```bash
git worktree add --detach ../fayo-bk-base e59f7a05baefb499200029ae86561e6c90e84fbf
node V6_BO/scripts/verify-batch-kernels.cjs ../fayo-bk-base/V6_BO
node scripts/ci/release-compatibility.cjs
cd V6_BO
files=$({
  rg -l 'historical-indicators|paper-execution-checklist|stock-intelligence-memory|factor-shadow-evolution|multihorizon-relative-strength|universe-scanner|walk-forward-backtest|paper-plan-observer' tests -g '*.test.js'
  ls tests/{position-ledger-backtest,phase4-execution-limit-integrity,research-stage2-*,research-stage4-indicator*,engineering-source-mirrors,indicators-ladder,paper-plan-*,phase4-paper-execution-clock,stage2-indicator-contract,paper-execution-*,multihorizon-relative-strength,stock-intelligence-memory,historical-indicator-context}.test.js
} | sort -u)
node --test --test-concurrency=3 $files
```

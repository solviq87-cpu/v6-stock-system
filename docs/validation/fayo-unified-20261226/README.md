# 绯曜 #1151 统一接管 · 2026-12-26

本阶段基于 2b95326ef37203ebb36bd76e149c5eee000f1372 及其后继独立候选 03a940ac93bc3f691942c68c79740bb48f90ef4b。统一结果只进 integration/fayo-wb129-phoenix-20261226。正式台账 #168 仍为 953/1229，剩余 276。只读取、未登记。独审 123a2a35 与原主线共同提请 17，另 12 项仅独审技术通过，23 项仅主线提请。逐项边界见 open.csv。全部编号在 ids.csv，按工作包的交叉关联在 packages.csv，不能合计。四线进度如下。

|线|已验证范围|待验证及未完成|
|---|---|---|
|主工程 #1151|原候选失败文件与相关路径定向重演，恢复设备、通知及权限读回|新头全套、原编号各缺口与主路径接线|
|逻辑审计 03a940ac|原候选代码与分片来源可追溯，分红、费用、行情时点、复盘市值和低开反例已复验|自然盘中、实盘外的独立前向与真实公告覆盖|
|独立验收 123a2a35|沿用 handoff 中逐号原件、24 核验点和 13 实质对象，原反例需按本次新头另核|技术证据不能自动签收，未满足条件见逐号记录|
|独立运维 6da56fdc|沿用 candidate/fayo-ops-dr-third-20261226 的 deploy-authority-independent/ 原件，不将运维程序并入业务|生产身份、现场冷恢复、受控终端需要现场权限。不执行上线操作|

## 证据索引

- proof/priority.tap 是 5 个原失败 WB129 文件、两组低开和两组市值，88/88。proof/impact 逐行列出另一次定向复跑，含原 31 个后端失败文件和相邻文件，proof/resolved.tap 为 303/303。二者重叠。Linux、Node 22.23.4，工作树 f7e16f944 的 V6_BO。日历、低开和重点监控合跑 calendar-final.tap。原两条线上失败分别在 GitHub 51918206116、51918212870。
- 历史信号和诊断冻结摘要原值仍逐一核验。tests/wb129-architecture-audit.test.mjs 从 4d7a387a 的真实 Git 对象逆向比对 8 个诊断和 2 个信号输入，包含篡改拒绝例。当前完整清单另按确切源码逐字锁定。没有修改指纹生成函数。恢复证据只认相同 server.js。用 python V6_BO/scripts/verify-1151-paired-restore.py /新建空目录路径 可重做隔离双恢复。devices 与 notifications 在 ../fayo-1151-browser/ 下。没有发布或接收端送达结论。
- cap/browser 指 proof/cap-browser.json，隔离浏览器走原 HTTP 路由的合成边界样本。总市值 50–300 亿只标偏好，流通判据独立。quotes/after、quotes/perf 对应 proof/after.tap 与 perf.json。原 5582 条规模的 CPU 投影不能推断现场采集速度。当前 5 秒重点监控目标和 15 秒证据有效期保持。历史窗口缺证据时继续标缺口。
- logic 指 ../fayo-logic-20261226/ 的原实测与工具。http、cents 是临时账户实测。原始 A01 在 proof/plan.json、freeze、replay.json，沿用以前预注册的时序研究，50 基点时失效，不升级。benchmark.md 和 proof/sources.json 为此前公开能力比较，沿用原日期与限制。matrix 指本目录。ops 见独立运维分支。
- 回退对照 2b95326e，保留账本和历史回执。不要以回退程序冲销账目。未部署、未合并、未签收、未调整权重和正式阈值。不得把本阶段结果当成全部任务完成。

## 统一候选第二批

远端第一批为 b2219bca5a07d98a9e28623dcec1fb3e77f90c12，回滚候选可用其源树。以下路径位于 proof/second/。文件和运行选集有重叠，不加总。保留正式分母、原权重和风险阈值。

|风险与原范围|已经复现的情况及处置|验真和限制|
|---|---|---|
|P0 02、07、08 量化池与全部命中|server.js 的 quantPicksScan 使用前收日线也可产生条件 2、5、6。开 6.28、高 6.40、现 5.83 的合成样本曾同时命中 5、6。改为同日、同基准、价格和累计量可核对。较新累计量需单调，两端分别满足原判据。盘中连涨只读此前三个完成日，仍沿用原 pct 正值定义。|sameday-red.tap.gz、quant-http-before.tap.gz、quant-guard.tap、tests/fayo-quant-dated-http.test.js。12 股原 HTTP 测试两端同批 4 票。遇前收冲突保守漏选，缺单位计入未判定。全部命中是量化六条件并集。|
|P0 09、14 申报风险|C09 从原 holdings 的 declared 视图读取同一批次的开盘观察。拒绝开盘、前收、方向、OHLC、相同时间行情冲突。申报成本与前后复权价不能混算。|c09.log、tests/fayo-c09-quote-integrity.test.js、fayo-declared-price-basis.test.js。临时账户、合成行情。已发生低开与盘后风险仍须区分。|
|P0 13、14、22 模拟权益|账本成本 1005 元，市值 1001 元，原页面写亏 4 元却涨 0.1%。统一为亏 0.4%。报价早于变动、缺价缺成本或来源冲突时留空。复读失败清空可用现金，按结算日回退已实现收益。|tests/fayo-paper-book-mark.test.js、fayo-paper-snapshot-wiring.test.js。三代旧桌面控制器输入和保护后输出均锁定，复测含篡改拒绝。未改变下单引擎。|
|P0 12、15、16 研究时点|nextSessionReview 找不到买入日时下标回绕到档案起点。原 7 月日报还可能读到 12 月的恢复、竞争和预注册。无效日、停牌、非最终、复权与迟报按缺口处理，分期限截断。RankIC 按对应交易日配对并列各因子分母。|horizon-after.json、horizons.tap、tests/fayo-ledger-replay-boundary.test.js。135 笔模拟买入，614 个可复算窗口，61 个未成熟。历史回放时间、实际学习完成、审批时刻分列。|
|P1 15、17、19、20|复用 C19 公告原档和个股详情，双向关联、错股拒绝、跨日清屏。C23 不把失败任务的结束时间写成学习完成。C19、C23、C37 的读回时刻统一为北京时间。|c19.json、c19.log、c23.log。上交所和巨潮原档，003025 的行情为隔离样本。代码关联仍需主体核实，无实时覆盖声明。|
|P1 18、21、29|已复核的本地请求在同步仍显示待处理时禁止再次入队。原界面现有提示。独立的第二条待处理样本仍须通过确认及入队。|native-browser.json 两宽度，临时系统、无发布消费者。review.json 与 delta.json 是独立运维复核。旧验收器拒绝新程序，单独备份 V6_BO 会漏掉根目录学习档案。现场生产仍须另核。|
|P2 05、23|同一次重点监控计划复用发现排序。保留每次阅读的时效核验及 10 分钟、5 秒、15 秒三种时钟。|monitor-comparison.json。5582 行相同合成输入交替各 28 次，3 票 CPU 中位 3.70→1.85ms、220 票 8.17→5.85ms。后者 P95 25.80→36.36ms，尾延时未证改善。历史 27/40 只表示窗口的发布时间，逐股即时覆盖仍未知。|

### 复跑

先在独立完整检出安装项目已锁定的依赖。以下命令从仓库根运行。浏览器用本地 Chromium 和临时隔离账号。回放不得配置生产服务。

```sh
D=docs/validation/fayo-unified-20261226
T=$(mktemp -d)
python "$D/tools/regressions.py" > "$T/resolution.csv"
cmp "$T/resolution.csv" "$D/proof/second/failure-resolution.csv"
python "$D/tools/audit-a01.py"
node "$D/tools/confirm-horizons.cjs"
node "$D/tools/contracts.cjs" > "$T/contracts.json"
(cd V6_BO && node --test --test-concurrency=3 --test-timeout=300000 --test-reporter=tap $(cat ../"$D/proof/second/stitched"))
(cd V6_BO && node ../"$D/tools/browser.cjs" && node ../"$D/tools/http.cjs")
(cd V6_BO && python ../"$D/tools/c19_real.py" "$T/news.json" && python ../"$D/tools/pools.py" "$T/pools.json")
(cd V6_BO && node ../"$D/tools/focus-perf.cjs")
bash docs/validation/fayo-logic-20261226/tools/replay.sh "$T/isolation"
```

原 16 个失败与 9 个低开失败按全名无交集，前 16 中 13 个与 WB129 原失败相同。两个改名断言逐名对应，见 failure-resolution.csv。stitched.tap 是 5d152f790 的定向 759 项，horizons.tap 是 4d83e9372 更新后 100 项，另有旧控制器和跨年分组复核。首批远端 V6 CI 51929427718 工件 17905068916 记录 8 条失败，full-red.json 保留该原件。UI 51929427724 另记已复核请求被拒绝。后续状态需按新头独立核对。

研究 A01 沿用冻结版本，未新增参数或再训练。audit-a01.py 按原名册、交易日和单据独立重算既有价格路径、成本和时间分割。留出期 1.2 倍量分组只有 24 个事件、13 个交易日，20/50/100 个基点的日等权均值分别为 1.094、−28.906、−78.906 个基点。最后 4 个交易日没有输入，档案时钟也不能证明初次采集。1 日期限无法作为当日买卖成交。结论为证据不足，未升级为策略。

完整清单、编号状态和证据包中的历史 SHA 仅限各自已跑范围。没有自动签收。本批不合并、不部署、不触发真实消息或真实账户。

## 第三批交接

[逐条差异和复现](third.md) 对照远端第二批 df73f62398d5493ee52ef29713a7ca87aca84c94。[32 包](packages.csv) 的新增列和 [10 类场景](scenarios.csv) 把已验证的片段和仍缺的原始证据分开。[原号](ids.csv) 与 [未签收原项](open.csv) 维持 #168 交接口径，实测修复不会自动改写原裁定。例如 C07、C25 的实发告知已经修正，私密绑定与实际送达仍需独立取证。实际撮合和成交只在临时纸面账户模拟。

本轮纳入统一业务路径的改动涉及全部命中快照、K 线、申报关联公告、学习窗口、纸面账户和推送提示。隔离 831714118 重跑原逻辑审计套件，工作树运行前后相同。原浏览器脚本在补全模拟会话单位后，1366 与 390 两种宽度均显示 50/250，评分排除当天未完成 250 根 K 线。见 proof/third/market-browser.json。它验证的是原界面与原接口在隔离场景中的对应，不证明自然交易日实时效果。

运维补件仍与产品分开保留。独立原始材料在 6da56fdc，临时目录内只用 Git 可跟踪业务文件。四份根目录学习档案、两份沪深日历、天枢页面和三份 C23 模块补齐后，两个独立空目录与直接导出对照的业务结果相符。缺件、同长改动和版本冲突被拒绝。旧发布审批不因该结果而改变。按新提交对照运行结果和 Git 差异包见独立交接包。

## 第四批交接

[原入口与反例、隔离修复、复测和限制](fourth.md) 覆盖同批总市值、证据时钟、推送页、公告修订、研究统计和旧抽屉。以 [32 包记录](packages.csv) 最新一列作为增量索引。独立回执与远端 CI 按各自源码树解释。

## 恢复页冻结兼容性

远端 de213399 的交接门发现旧恢复页 app.js 改动。现已回到 181e14e3 冻结字节，保留该页历史措辞限制。详见 [第四批后续更正](fourth.md) 与 [原校验回执](proof/recovery/original-gate.json)。天枢页面、原 22 池、显式总市值筛选和独立流通市值条件不受影响。

## 竞价强势池的来源修正

基准 cc22e8af747ce09ef18cce573b47c0d40d34c37e。P0，关联工作包 03/04/07/08/09/15/30 与 MD30、C03。V6_BO/src/core/auction-source-rows.js 原 38–40 行仅按代码附加报价元数据。server.js 原 6924、6984 行的 captureAuction 使用流通市值判断强势。原档 fayo-1149-opening180 的 002617 在 12 月 21 日 09:22 报指示价 5.98 元，前收 5.70 元，涨幅 4.91%。保持这条原报不变，受控输入 36 亿元流通值。旧日报价、未来收件都可导致误入，得 22 分。这些市值和入池结果只属于对照实验。不可据此推断历史上真的误发过信号。

改后须与有效的当日同股、同前收、原时钟及报价权限相符，才允许指示价沿用元数据。已撤销、冲突、错日、未到达的字段不得改变市值、行业、上市日期或风险名称。同日合格源的 ST 或退市风险不可被旧自选普通名称覆盖。撮合前的参考价仍是参考，撮合后按原开盘字段核对。未改变 35 亿流通条件、原有例外、独立流通条件或 50–300 亿总市值偏好。配对检查不重新启动报价的有效期，不放开通知和交易。原 09:24:59 正例误用了 09:25:20 收件，旧输入现断言不得入强势，再用已到达报价走原正例。

从独立检出根运行 node docs/validation/fayo-unified-20261226/tools/check-auction.cjs。输出含当前提交、模块摘要、原始指示价及合成输入，错误返回非零。proof/auction/before.json 和 after.json 为前后原件，后者指本地产品提交 79e5c52f7。进入 V6_BO 执行下列命令。独立的双源解析、日志与首见复核留在交接包。混合证据不计自然入选。

```sh
D=../docs/validation/fayo-unified-20261226
node --test --test-concurrency=3 $(cat "$D/proof/auction/impact.lst")
```

原档未能重建某些历史强势记录当时的流通市值，不能倒填。次强研究档可能收录因上市资格不足而未进入强势的记录，原合约的次强漏因分析须与正式发现数分开。未将研究档改成信号。旧恢复页用语限制与第四批回执更正见 fourth.md。原有历史审计结论按各自提交保留，最新回执见单独交接包。

## 决策中心热力图的总市值和时点

相对 46114bf9d4e00d950af4ce201898cea938771a72，P1，工作包 02/04/06/19/20。原 server.js:31435 的 GET /api/decision-center/visuals 调用 src/core/intelligence-visuals.js:17–25，完整热力图由旧工作台消费。凤凰只读雷达的入口与热力图分开。原投影将显式 120 亿元当 120 元，且显示已撤销、证券交易所冲突或流通超过总值的行。同代码同一时刻的旧冲突还能因行序不同遮住后续有效报价。

本次仅修正显示证据。使用合格来源及元单位，缺证不换算。冲突按证券和原报价时刻拒绝，有新的有效报价可以恢复。保留同日观察的原始报价和可知时间，不授予即时交易、通知权限。实际 GET 的编辑、只读两身份都从六行缩为两行，保留总市值 28 亿和 390 亿。行值为有意构造的隔离样本。原入口无新增请求、服务或依赖。冻结信号与诊断清单复算不变。

在独立检出的 V6_BO 内执行下列命令。proof/heatmap 含原回包选段、修复回包、负例和分组选集。修复原件对应本地产品提交 209b5716c。旧版的完整签收状态保持原样。

```sh
D=../docs/validation/fayo-unified-20261226
node "$D/tools/heatmap-http.cjs"
node --test --test-concurrency=3 $(cat "$D/proof/heatmap/tests.lst")
```

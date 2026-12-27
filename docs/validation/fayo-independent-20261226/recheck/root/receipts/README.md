# 原始运行记录的脱敏索引

范围截至北京时间 2026-12-27 14:37。测试按原执行时限和原版本记录，没有为交接发起复跑。runs.csv 给出 39 份 TAP 的 SHA256、计划是否齐全、真实通过、失败、取消和跳过。tap.json 含失败用例名、末号、原始字节数。run 是本轮记录标签。只分组阅读，套件含相同用例。recordedCheckout 如与 base 不同，是只留在临时无远端仓库的本地试验提交，不可当 GitHub 可检出版本。用相应基线与差异生成副本。保留的是复现脚本、验收所需原件及脱敏记录。未外发运行时全日志、用户私密数据或供应商整库。

## 真实停点

- full3e 是中途停止的首次运行。full1227 为 3e29ad44 的独立完成记录，19,097 中通过 19,096，PowerShell 包装器缺环境跳过一项。后来在有 PowerShell 的副本另核包装器，不回写前一结果。
- full6493 为 649386b7。总数 19,120，通过 19,118，失败 1、取消 1。见 ../retest/limits.json。两个原用例在单跑和相同超时条件下分别通过。并发下仍有预算问题。
- full5404 为 54040488。用户要求收口后等待 fayo-integration-http-1229.test.js 结束，2026-12-27T06:37:22.846Z 以 SIGINT 停本线隔离进程组，退出 130。至 6568 项顶层已落盘，没有结束计划。无授权计为通过，后续不需在旧版从头补。若要验证新版全量，仅在新隔离树依当前风险选择，原命令于 V6_BO 执行 npm ci --offline --ignore-scripts --no-audit --no-fund --omit=optional，npm run check，再以 V6_TEST_CONCURRENCY=1 运行 npm test。无真实凭据，Linux 单独网络命名空间仅启回环，Node 22.23.4，Python 3.11.18，scikit-learn 1.8.0、LightGBM 4.6.0、XGBoost 3.1.3，PowerShell 7.7.1，仅用已有离线依赖。完整一次与定向跑分开。
- 897c0177 联合试验在交接时完成。依 ../joint/union897c/sequence.json 的 25 份差异只进无远端副本，52 路径含自动生成的 sw.js。128 个测试文件，1,327 项，1,324 过，3 败。1152、1163 失败在 456 文件诊断指纹，9 路径变化；1282 在 25 文件策略源清单，learnall.js 与 server.js 有变。16 文件预注册指纹也有一处变化，未另算测试失败。失败不属于原始候选。在 ../joint/union897c/fingerprints.json 与 signal-inputs.json 逐文件核对。原冻结值未改。仅如需复现，依次用 bash root/joint/union.sh 原版目录 独审recheck目录 不存在的临时目录、bash root/joint/union-tests.sh 该临时目录。
- 14f8c342 另存较小组合，组装开始于交接请求之前，结束在该请求之后。../joint/comp14/sequence.json 列 14 份差异，35 路径。三个清单的输入分别为 456、16、25 文件，字节未动。../joint/compatible.sh 参数同 union.sh。只起草副本和检查静态输入。联合运行 NOT RUN。不得套用 897c 结论或改写门禁。
- 两组可由 revision.txt 回看本地提交、树与父版本，changed.txt 保留准确清单。父版本在 GitHub，局部组合提交不在 GitHub。组合不具备业务合并许可。丢弃另建的临时副本即可回退。

## 接续入口

从独审 recheck 目录设置 D=$(pwd)。每组从独立空目录开始。保护原权限，禁真实外发，禁联网重放通知。仅在有相应授权原件时重建私有输入，输入摘要不同即标其他样本，不追溯补填首知。

- learn-order 是 C23、53.e、STR13 同一历史输入的顺序实验。业务基准 649386b7，来源见 ../c23/input-result.json、../c23/inputs.py。先读 ../c23/replay.sh 前 15 行，私有摘录和原市场档在 3e29、6493 的原核验证据流程中使用，含首收时点。结果目录需包含 private.json 和 input-result.json，先对原输入摘要。无授权摘录时请复用 v4/large.json 及 v2–v4，不用空库代替。
- ../learn-order/continuity.diff 为第四版，含 learnall.js 和 server.js。v1、calendar.patch（v2）、v3 是历史替代方案，禁叠用。v2/v3/v4 目录内 base 与 trial 分列原版、隔离结果，订单无关。v4 45 组中 43 组经合格更正可恢复，另两组需从完整原史重建，涉及缺旧游标凭证和较早历史变动。隔离库仅加可校验的 learningBoundary，未迁移正式库。真实后取 1,113 只 × 82 日共 91,266 样本，整批、增长、滚动三组同值，原有收益标签未改。另 12 股原服务，错误日期可入库，修前 984 对应天计数之和 983、84 日期，12/01 少 3；隔离后日期 82、合计 984，重放幂等。原学习模块和复盘门禁仍需主工程接入。
- 离线纯函数入口为 node "$D/root/learn-order/order-check.cjs" "$BO" "$INPUT" "$NEW/result.json"，大样本换 replay-clean.cjs。BO 为副本的 V6_BO，INPUT 是上文私有输入目录。服务入口在该 BO 的无外联回环环境，临时 HOME、TMPDIR 均为空，运行 PYTHONPATH="$BO/scripts:$D/root" python3 -B "$D/root/learn-order/routes.py" "$NEW/results.json" "$INPUT" controls，另起新副本用 clean。原定向三文件为 tests/learnall-passive-reuse.test.js、tests/fayo-c23-rule-rates.test.mjs、tests/fayo-c23-learning-clock.test.mjs。13/13 仅隔离。
- ../new14/run.sh 三参数为 14f8c342 干净检出、新临时目录、独审 recheck 目录。候选原 14/14，追加 12 个控制中 1 过 11 败；secondary.diff 只进隔离后 12/12 且原 14/14。两套反例有重叠。正常代理 27 与 32 个异常均拒绝，直调误收 26、31，修后均 0。6 与 7 个正控全留。entrypoints.diff 是另一份未运行草案。冻结依赖没有授权改动。
- ../muse/recheck.sh 参数为原检出、独审 recheck 目录、全新临时目录。1973 与 aa52 的中间失败和纠正版均在 runs.csv。1973 中间 guards.json.empty 是原 0 字节失败输出，不作有效响应。aa52 采用适配后的 remaining 和 views 差异，避免重复导入。问题源包括旧断言、浅历史、临时 HEAD 和 VM 依赖。真实接口与跨端场景另证。原 test/*.test.mjs 由 ../muse/archived-suite.sh 单列。aa52 原 3145 中失败 7、跳过 1，隔离通过 3144、跳过 1。../browser1973 记录真实浏览器与受控回包，1973 桌面观察行超时，aa52 两宽双身份处理成功。没有实体手机。
- 3e29ad44 的 catalog、fields、matches-3e29 与 quant 保存登记、快照回放和真实回环 HTTP。注册 268 字段与实际 297 观察位分开。../c26*.json、../dual.json 为早期 40186199 至 7e33433a 交替期间的记录，单条未封存 commit，禁止反推精确受测头。000008 双源 120 根 OHLC 一致，53 个成交股数完全相同，最大差 50 股。../units.json 留原端点与摘要。没有用双宽替代全卡、真机及板块链路。
- ../window.json 与 window-*.csv 仅 7e33433a 后取探索分层。174316 条记录中 158332 项可评，原计划的完整切分没有完成，禁止给它贴事前注册、无幸存者偏差或可交易收益标签。../retention.json 仅静态入口与导出扫描。
- ../ci 下实测版本各自保存。早期抽取、后续查询、L4 核验各按原提交检查，优先同号最后一次状态。部分工件受权限或寿命影响未完整取得，见 readError。不得把 workflow 成功推断为每一步都运行。未收集生产数据。

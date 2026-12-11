# 原行情容灾状态读取补缺（2026-12-11）

继承用户数据一致性/六策略/iOS指令、原141/41/Radar24独立条件和唯一共享#168/7616095683。基线dev d1da36e48016b074edcbaaef7200c6ce104169e4，分支fix/fayo-market-state-bounded-20261211。当前仅本增量代码完成，准确CI、正常合并、生产及真机分别核验；不新建专项编号，不调整完成数量。

## 实际修改与复用

- `V6_BO/src/core/market-request-governor.js` 原readPrivateState改用已有bounded-evidence-json的readBoundedEvidenceBytes。O_NONBLOCK、原size+1实际读取上限、路径/描述符身份复核避免FIFO卡死及读中增长；保留16KiB、0700/0600、owner、单硬链、schema V1/V2、持久冷却与旧other继承规则。共享reader不修改，uid兼容其BigInt stat。
- 原`market-request-governor.test.js`增加3项真实临时文件控制：换inode为原已有保护，保留回归；读取前增长65536B，旧实际读65570B，新只准原size+1；普通文件换真实FIFO，旧子进程3秒超时，新立即拒绝。全部无供应商请求，不是生产故障证据。
- 继续允许冷却前已发出的合法成功响应完成，这是既有明确测试和限流语义，未擅自变更。未新增API、限流器、行情缓存、模块或依赖。

## 已实际执行

- `git status --short --branch`：初始dev干净；`npm run context:resume`成功，真实HEAD与origin/dev均d1da36e4；随后`git ls-remote`核对。
- `node --test --test-reporter=tap V6_BO/tests/market-request-governor.test.js`：41/41，零失败/取消/跳过，after.tap.gz。
- 从原Git取旧governor，临时副本运行新增三控制：旧1通过/2失败（增长65570B、FIFO超时），before.tap.gz。未覆盖旧失败或原保护。
- `node --test --test-reporter=tap V6_BO/tests/bounded-evidence-json.test.js V6_BO/tests/em-request-budget.test.js V6_BO/tests/phase4-market-failover-recovery.test.js`：34/34，零失败/取消/跳过，consumers.tap.gz。
- `node --test tests/radar-pattern-execution.integration.test.js tests/daily-pick-review.test.js tests/quote-contract-integrity.test.js`（V6_BO）：54/54，零失败/取消/跳过，existing-chains.tap.gz。
- `npm run check`成功，check.log.gz；`git diff --check`成功。完整`npm test`首次结束：15334注册/15298通过/31失败/5环境跳过，退出1，full-first.tap.gz。31失败位于9份ML文件（默认轻Python缺项目固定sklearn）；临时venv继承现成主Python的sklearn1.8.0，按原requirements-models-optional安装固定lightgbm4.6.0/xgboost3.1.3，`V6_MODEL_PYTHON=/tmp/fayo-ml-venv/bin/python OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 node --test --test-reporter=tap --test-concurrency=2 --test-timeout=120000 <9原失败文件>`重验66/66、零失败/取消/跳过（ml-recheck.tap.gz）。不是一次完整全绿；原完整CI/浏览器另验，不把分段结果相加冒正式完成率。
- 独立只读代码审查已执行；按建议将增长注入实际第一次读取、同时兼容旧readFileSync与新readSync，并要求0<读取量<=原size+1。初次实现uid number/bigint比较导致原5回归失败，已修正，完整原41项通过；不删失败断言。

## 复用与避免重复开发

六形态已有`opportunity-observations → radar-pattern-execution → radar-rule-execution`，保留原ID、版本和unknown。N反转/箱体突破/老鸭头仍有research标识，不提升正式认证。未改数学定义、参数、评分、共振公式或正式权限。

原`daily-pick-review`、`daily-pick-runtime`、原服务端15秒调度已有原始名单冻结、报价身份、版本及到期复盘；本次复用而非新建名单库。`quote-observation-view`已有报价合同及复权/原时点门禁，定向通过不代所有页面一致性。

iOS已有mobile-viewport.mjs、16px输入、安全区、44px目标及恢复逻辑；D在途设计源码保持。未改锁定主页、布局、Service Worker或APP_VER，未模拟真机证据。

原141入口`docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/ACCEPTANCE_141.md`，原41入口`v3/increment-original41-current-20261207.md`，Radar入口`docs/validation/fayo-opportunity-radar-20261203/requirements.tsv`，均保原状态及有效证据，不新增结案。

## 生产只读事实与明确缺口

2026-12-11约09:27–09:32 UTC，经已授权FAYO网关：

- 线上版本20261205aa，server SHA256 `77a483eb401f82fc811df5efd7528c2c7830452f7921f9331c25a400f70d348b`；deployGitSha=null，不能用本地仓库HEAD冒实际部署提交。
- 原生产恢复partial，lastAttemptIssue=archive-failed、consecutiveMisses=5；腾讯60/60只是股票列表抽样。quant摘要扫描5582/展示9，竞价4606/候选4，均不能代六策略真实全市场闭环或当前合格逐股覆盖率。
- 实际卡片样本：000521长虹美菱，price=7、pct=10.1，researchEvidence.tradeDate=2026-12-11/source=em/receivedAt=1796974220683。该样本缺完整原始quoteAt及复权身份，不提升为当前实时交易认证。conditionCoverage=partial、calibrationCertified=false，不将研究排序99称胜率99%。
- consistency工具检查的日期/可读性为true，不能代同股同时间同口径的跨卡片数值全检；其dataIntegrity.hasRealData=false与可读meta并存，按实际有限字段解释，不隐藏差异。
- 飞书12月10日公共/私密已有HTTP200/code0受理回执；没有message_id或用户手机确认，实际送达未验。未追加测试实发。
- 最新既有备份`v6-fayo-backup-20261211091208-wb-allwriters-20261211.tar.gz`，248476002B、39810成员，SHA256 `3589e06afde2e29a6388ed2b928c887522bcbc15cdd72edde4e4b85be78d1d93`，tarIntegrity=true。对governor/共享reader两文件的隔离恢复哈希与生产一致；仅两个文件，不冒18域、采集一致性、全部消费者或外部卷完整恢复。
- release_preflight(freeze=false)给preflightPassed=true，仅其固定范围；原完整恢复/保新回滚与唯一发布主体门禁未因此解除。Guardian在线及双端HTTP200不能代真实登录后浏览器、业务加载身份、真机或全链验收。

解除条件：按既有唯一集成窗口完成准确HEAD完整CI/浏览器/覆盖和正常合并；统一生产owner取得完整可信源码闭包、全域一致备份/隔离原reader恢复/保新回滚证据后受控发布；真实正式六策略/跨卡片/次日自然成熟结果及手机收件、物理iPhone分别取证。供应商缺数继续原合法免费恢复链，不补造行情或收益。

回滚：只撤本governor源码与对应回归增量；共享reader仍为原依赖，同组核验。禁止删除/重写cooldown状态、合法新历史、配置、账户或飞书回执。生产本批未写入，不伪报生产回滚成功。新增费用0，无付费API/服务器/订阅或新依赖。


## 实际基线变化与当前交付

代码459494527cd4700378eed422f8e8e970c96d8762已推，原PR #1020。ready事件实际启动准确完整CI48755628675/browser48755628727，不取消它们，结果仅属该旧基线；期间dev又正常合入#1016变1c4fc67c，因此恢复草稿并正常继承最新dev，两交接冲突保双方、全部DTL文件原blob保留。本增量governor/回归原字节保持，未强推、未推进dev；新准确最终组合门禁/正常合并仍未完成。原A#1009浏览器及D#1019最终组合各保原责任，不抢合。

生产复盘只读新证据：2026-12-11 review.json有57项涨停、historyCoverage.available=7/missing=50；原close-review-reports目录16份交易日报告。只能证明这些真实落盘记录，不代表用户要求的每个昨日原始信号均已完成次日评价。没有倒填名单、原始报价时间、真实成交或手机收件。

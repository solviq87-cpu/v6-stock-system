# 绯曜 #1151 代码治理与回退说明

唯一验收记录为 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。本批按 1015/1229 继承，未增签。余 214 项中技术待裁定 113，实际遗留 101。原需求、凤凰九窗口、40 卡、22 池、策略权重、模拟资金规则、历史证据和发布授权不变。

从 0f37b1c2 开始隔离，逐次核对 882e378e、153f6d47，交付比较基线为 [b661848b](https://github.com/solviq87-cpu/v6-stock-system/commit/b661848bd1b56c9ec54a023b40bb0c0e2725e1ec)。手工与自动成交提交前复核使用主工程 153f6d47 的整笔原始请求校验，已去掉本线重叠实现。代码批次截至 [976f8dca1](https://github.com/solviq87-cpu/v6-stock-system/commit/976f8dca1b3a216ee12b170823268c5cb748feb5)。以下路径除 scripts/ci 和工作流外相对 V6_BO，测试名均对应 tests 下的同名文件。

## 盘点范围与证据边界

- 代码提交运行根目录 scripts/fayo-source-audit.js，Git 跟踪条目 16168 个全部匹配。JS、TS 和 Python 解析 5944，JSON 解析 4428，其他类型 5796 未做语法检查。静态边 67702，本次语法或文件一致性报错 0。历史审查索引只有 2 个精确匹配，20 个已变更。本次按下面的反例作业务核验，不能推导其他模块的业务正确性。
- 从原件 docs/validation/fayo-168-20261217/items.csv 保留 1229 个唯一编号。直接文件名可定位 820 项，其中 529 项可匹配字面 API 路径。其余 409 项保留历史入口和测试线索，等待人工追索。未将文件名、路由或测试命中当作通过。
- 用 V6_BO/scripts/fayo-api-inventory.cjs 比对 b661848bd 与 bf42b851b，之后 976f8dca1 在该工具的六个扫描范围内没有文件变化。核验 1182 个文件，210 条路径候选，唯一数量差异为 /api/paper 的条件从 3 个变 2 个，调用点仍为 5 个。187 个动态点、7 条未找到字面处理器的路径与基线相同。外部服务、动态分发和间接调用需追索实际处理者和权限，不能直接删除。
- 主工程的历史核验记录继续有效。独立工作树分别处理行情和模拟盘，复核覆盖资金退回、原凭据、时点、写入中断、日期及战法差分。技术债记录随代码回退，正式验收仅以 #168 为准。

## 真实反例和修复

|优先级及原号|代码入口和旧行为|改动与反证|
|---|---|---|
|P0 SYS15|src/server/bootstrap.js 的预检与异步异常直接输出堆栈，模拟令牌及整行 Cookie 出现在日志|e9f08f84f 复用 client-error-diagnostics 的 diagnosticConsole。http-timeouts 走回环 HTTP，验证 400、500、故障位置和敏感值消失。不能推定任意无标签文本均可安全记录|
|P0 C10、C27、SYS29|src/core/paper-application-service.js 的对象索引把数组订单号当成字符串，真实接口会误撤单、解冻。server.js 在联合 GET 之后还有永远到不了的独立 GET|77273d81d 在 fill 和 cancel 读订单前要求字符串自有键。stage4-paper-account-http 和 paper-dual-read-http 检查角色、余额、版本和写后失效。联合路由所有路径均返回，保留 paperReadEvidence、POST 和副本限制，删除后置分支。_test_two_instance_parity.js 改查真实身份链和历史页面实际加载的 app.js，原 5 处失效定位已纠正|
|P0 C27、SYS29|paper-account-ledger、paper-order-store、paper-transaction-coordinator 分别写文件，目录同步错误被吞，描述符泄漏，过大记录写入后读不回。首单直接创建会残留半单和锁|77273d81d 增加 paper-record-io，共用 writePrivateSettings 的替换、读回和回滚，按 UTF-8 字节预检读限。首单用私有暂存与独占硬链接，复用 acquireAccountGuard。paper-publication-integrity、paper-order-store 覆盖 EIO、超限、SIGKILL、重试与重开。8 次目录故障注入，描述符净增长 8→0，错误入账 8→0，预热余额 98995 保持不变|
|P0 MD12、MD26、MD29、MD30|em.js 先缩减字段，失败回包、撤回、错证、错日可被算作已观测的零流入。quote-observation-view.js 漏判延迟别名和错误类型，复制候选丢失否决信息|bc63d2954 在批量和板块投影前共用 fund-batch-coverage、market-evidence-quality 及报价声明判定。拒绝冲突、混用时钟或过时观测，保留真实零和独立资金来源。em-funds-batch-recovery、candidate-fund-evidence、sector-flow-semantics、quant-quote-use-flag-types 覆盖反例。源时钟缺失仍为 null|
|P0 MD10|market-request-governor.js 从标记开始计时，传输前被挂起 45 ms 会使相邻调用只隔 955 ms|065796aef 单进程同步派发返回时再采样，测试 node-https、curl、fetch 均间隔 1000 ms。跨进程调度和原限频值不变。per-item-acceptance-1229 精确逆除这段新增代码后须还原 b661848b 的完整文件摘要，再执行原桌面差量、并发读回及 WB123 归档校验|
|P0 C19、EV15、MD10|src/server/issuer-research-queue.js 的 revision 变化让在途限流失效，同批次解释撤回后缓存仍显示旧命中|dad2e62d9 保留供应商恢复时间，旧事实不得转给新版本。复用 retainableQuote、marketEvidenceAdverse，先验时间和凭证再复用缓存，冻结嵌套结果。issuer-research-queue 验证限流截止前后、原时点、撤回、同批判断和未来补充证据|
|P1 C01、MD29|closing-card-snapshot 与 market-display-snapshot 互相加载|e4561b8be 由展示快照持有原 beforeClose，卡片继续兼容导出同一函数。closing-card-snapshot 验证无反向导入及原收盘边界，未用显示时段批准交易|
|P0 SYS32、SYS33、SYS49、73.a|scripts/ci/impact.cjs 只看叶节点，把 return 换行导致返回值改变判为 L0。未跟踪副本掩盖删除。runner.cjs 部分浏览器映射缺失、超时清理返回零都可能报成功|313800da 比较语法树结构和 Git 双树，保留被删依赖边。映射不全拒绝，超时独立计失败。ci-smart-runtime 在临时 Git 仓库运行真实 CLI 与子进程，含正常退出、断言失败、丢失映射、SIGTERM 清理和浅克隆|
|P1 SYS49、STR08|a-share-price-limit、historical-session、research-v2-limit-ladder-engine 重复解析自然日。calendar-contract-reuse 的 100 次同日调用曾触发 400 次 Date.parse|bf42b851b 复用 a-share-calendar 既有严格判断，缓存最多 1024 个已验证日期，满时清空，不缓存交易日、时效或权限。相同调用解析 1 次。三组 BO 与 WEB 镜像和浏览器产物同步|
|P1 SYS49、STR08|两套 research-playbook-engine 重复维护十条候选规则，缺两种关键评分时仍计算无人消费的梯队。playbook-ladder-consumption 两个缺证样本实测 2 次|976f8dca1 由原版负责十条规则，研究版只加风险字段及一票否决。两个缺证样本均不再计算。真实零仍走全链，独立扫描仍完整计算。historical-indicator-context 保留 13 次计算及 39 次命中的完整路径，缺分路径单列 13 次计算及 26 次命中，两个路径都执行时效和硬风险反例|

## 调用关系和数据边界

```mermaid
flowchart TD
  RAW[供应商回执] --> GOV[market-request-governor 限频与退避]
  GOV --> EM[em.js 批量资金与板块]
  EM --> F[fund-batch-coverage 元数据与证券身份]
  F --> Q[quote-observation-view 报价及资金声明]
  Q --> S[候选证据与监控]
  Q --> I[issuer-research-queue 联合研究只读比较]
  N[公告目录与财报原时点] --> I
  Q --> D[market-display-snapshot]
  D --> C[closing-card-snapshot]
  H[bootstrap HTTP] --> A[server.js 现有身份和角色门禁]
  A --> R[GET paper 及 ledger]
  R --> P[paperSnap 与 paperReadEvidence]
  A --> O[获准的模拟操作]
  O --> B[paper-application-service 组合账本]
  B --> P
  L[离线订单与事务恢复] --> W[paper-record-io]
  W --> V[私有原子替换与回滚]
  B --> V
  T[回测和两版扫描] --> J[对应 strategy-service]
  J --> Y[research-playbook-engine 十条规则]
  Y --> Z[研究版原有风险否决]
  Y --> K[有合法评分时的连板分类]
  T --> K
  K --> X[交易日历与原限价规则]
```

图示业务流向，不代表每一条都是直接 import。报价按原证券、来源、交易日、原始与接收时间配对。股数、人民币金额、估算值和可执行性分别校验，缺失、撤回、过期不补成零。研究结果不得授予交易或推送权限。离线订单工具不接券商，不能把它的文件另作在线余额来源。

## 持续治理与剩余风险

1. 每批先确认 #1151 的真实提交和 #168 当前归属。仅对增量和已证实回归补测。按原功能与最小反例分别记录旧结果，禁止用历史源码副本恢复已替换的入口。
2. 新增生产者、接口或采集先检查原链路。写清入口、消费方、账户范围、时间口径、来源、精度、缺失语义和冲突时的拒绝条件。只读展示与交易许可分开。变更须由另一执行者复核调用关系、恢复能力与反例。
3. 网络调用沿用供方预算、取消和超时，重试必须有上限、退避及解除条件。持久化前复核权限、版本与幂等键，验证中断恢复、并发冲突和重启读回。日志仅留经脱敏的故障定位信息。
4. 保留首次失败和基线，以同一 SHA 的有效结果解除阻断。直接凭据日志自动拦截，其他提示逐一审查并给出保留、复用或延期原因。只改样式或名称的 P2 避开首版关键路径。

### 本批检查与回退

- 在 Linux 使用 Node 22.23.4，按 V6_BO/package-lock.json 安装 TypeScript。根目录运行 `node scripts/ci/debt.cjs <40位基线SHA>`。V6 CI 的 verify-web 在影响计划之后执行，输出随 ci-impact 保存。比对 Git 两版的相对增量，新增直接打印凭据会失败。依赖声明、外部导入、解析不到的本地路径、同文件重复函数体、退役接口调用和超千行模块增长供复审。扫描覆盖运行时 JS/TS、选定入口和 HTML 内联脚本，不证明动态调用、间接日志或全部语言安全。
- 相对 b661848b，扫描 23 个运行源码，em.js 净增 8 行为唯一增长提示，保留原因是必须在原字段丢失前验证回执。共用验证放入已有模块。不得复制第二套资金或阈值逻辑。后续每批须附原编号、生产者和真实消费者、单位和时间、负例、读写权限、重试解除条件、恢复及回退证据。额外依赖须说明无法复用的理由与费用。删除前核验直接、动态、测试和恢复用途。
- WB129 只读图从 839 模块、2791 条边、13 个循环组变为 840、2801、12。未解析边和整文件重复组均为 0，仅限 V6_BO/src 字面量。剩余循环组按相关迭代拆解，特别是报价、股数单位与个股计量三者。不能因缺少静态入边就删除动态加载或恢复资产。命名和格式整理列 P2。
- **发布仍受阻。** 181e14e3e 在指定 Node 下复算 456 项，摘要 76a31410。b661848b 已有 459 项、d3a11cf7，增加 close-membership-receipts、factor-capture-provenance、notification-delivery-view、paper-order-expiry，减少 bark-notice，另 41 个同路径内容改变。本批 460 项、936b7385，增加 paper-record-io，已有 11 个文件变化为 a-share-calendar、a-share-price-limit、fund-batch-coverage、market-request-governor、paper-account-ledger、paper-application-service、quote-observation-view、historical-session、research-playbook-engine、research-v2-limit-ladder-engine、research-v2-research-playbook-engine。WB115-08 和同源冻结断言仍须逐项独立裁定。仅在历史原件、授权差量、同 SHA 全量门禁和受影响链路都确认后解除，禁止直接刷新摘要消红。
- 初期隔离候选 efa52fa3d 启动完整 npm test，已见上述冻结失败。该运行不能证明 976f8dca1 全量通过。中间版本的同一 HTTP 测试影响分析样本保持 L4，读取次数 9862→4933，耗时 299.6→84.9 秒，进程峰值 RSS 1191936→351912 KiB。共享机器单样本，不外推生产。422 股离线模拟的 31 对样本在首轮声明核验后 CPU 中位 16.28→39.32 ms，传输数保持 155，须跟踪更大批量延迟。未做生产、盘中、实体手机和 Windows 私有卷验收。
- 升级或回退先停旧写者，禁止不同锁协议并发写同一目录。Linux/WSL 需既有 util-linux flock 与同卷硬链接。未知旧 .lock、遗留私有 .tmp、.bak 保留供离线核验。先核验账本、意图、订单及待恢复事务，再逆序撤销代码提交，重开比对文件权限、余额、冻结、事件 ID 与历史。不得直接覆盖用户数据或清空锁。代码回退不代表旧版可安全投产。

## 隔离回归记录

313800da 在 Linux、Node 22.23.4 执行全部本批改动的 tests 文件及相邻 HTTP、交易时段、公告、监控、CI 与集成用例，558/558，105.42 秒。另有发布兼容性 37/37、历史双实例 49/49。独立策略实验室 21/21。V6_WEB 单独导出时因缺少 V6_BO 共享源码失败，映射回同一工程后构建产物测试 44/44。各轮有交叉，不能相加。重放专项从本批基线比较，执行以下命令。

```bash
node scripts/ci/release-compatibility.cjs
node V6_BO/_test_two_instance_parity.js
cd V6_BO
git diff --name-only --relative -z b661848bd 313800da -- tests | xargs -0 node --test --test-reporter=tap --test-concurrency=2 tests/{client-error-security,market-display-session-evidence,market-display-snapshot,market-snapshot-quote-time,local-readonly-roster,automatic-paper-commit-quote-time,paper-dual-read-http,issuer-public-facts,issuer-event-linkage,market-batch-evidence,shared-observation-contract,watch-condition-alert,ci-smart-acceptance,commit-check-triggers,fayo-integration-gates}.test.js
```

### 后续最小差量及首版解除条件

- bf42b851b 的日期与历史时点 113/113、镜像相关 48/48、V6_WEB 构建后 44/44，dist 与库内逐文件相同。独立新旧日期与收盘可见性差分 77312 次无差异。审计、接口和交接工具自测 13/13。
- 合并战法时首轮相邻 167/168，原缺评分样本少了一次梯队调用，导致缓存命中数由 39 变 26。拆分完整和缺评分路径后，受影响的五个文件 39/39，976f8dca1 的 20 文件组合 168/168。与 bf42b851b 比较，95 组输入走两种战法得到 190 份报告，18 股走两版扫描器的两种严格度得到 4 份报告。194 份完整 JSON 逐字一致，输入未变。旧研究版风险拦截、ST、停牌、差一分、0 分、65、70、85 边界与真实来源门禁均保留。
- 在同一两股各 110 日离线样本调用 runCompleteWorkbench，打开多窗口并给超预算 windows=7。313800da、bf42b851b、976f8dca1 各测三次，所有 JSON 的 SHA-256 均为 f9f0267abe2b2b95e4dfbd0d771155cdd267a80a17c35f6d2212404b4e934c9c。首次 Date.parse 次数依次为 1602252、325026、223242。进程 CPU 中位 17065、10656、9695 ms，墙钟中位 16446、17371、12993 ms。共享机器并发负载不同，不能据此外推线上延迟或最差耗时。
- 首版必须保留 complete-workbench-multi-window-readout.test.js 的早期 300 秒超时记录。bf42b851b 在原限额下 24/24，293.92 秒。976f8dca1 在相同上限下 24/24，217.76 秒，发布兼容性复测 37/37。
- 早期全量另见数值模型预算及因子权限 HTTP 超时，bf42b851b 单并发重放这两组已通过。evolution-server-integration 和 evolution-sources-http 两个真实回环请求仍有等待响应头超过 5 秒的失败，内存盘也复现。主工程 b661848bd 在同一环境的两文件 1/3，两个相同用例分别在 5023、5027 ms 超时。早期全量的 fayo-financial-selection-repair 另见同类响应头超时，fayo-a-learning-registry-history 超过 300 秒，仍需在交付候选上核定。这些结果受共享 CPU 影响，尚无确定根因。不延长超时，不绕过源码身份校验、CAS、账户隔离和权限。与冻结差异同列首版阻断，须在相同候选的标准环境保留完整测试通过记录。
- 继续按原校验运行，禁止把一条远端分支的结果用于另一条分支。后续优先跟踪 12 个剩余循环组、422 股批量核验开销、动态路由和未定位原号，按实际调用证据逐项关闭。P2 命名及格式整理随相关功能维护。

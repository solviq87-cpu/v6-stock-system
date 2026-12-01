# 集成版本、原 22 项证据与现场边界

本次使用 GitHub 仓库的默认分支 `dev`，开工 SHA 为 `975d5871d7ca780a892673fd7f12fac2dd6576c0`。它已经包含 PR #660 和 #665。融合工作目录以 #666 的 `ec5ec9e9e2e0732f6f3eba1e93a26bac86613191` 为起点，逐个纳入 #661–664 的固定头提交，形成初始组装版 `02ce5c224efb3b01786da337dada0d27d066034a`。本文的逐卡、逐股、旧版本比较和原始浏览器截图均明确绑定这个初始组装版。后续修复与最终测试须查各自记录。[版本和父提交机器回执](coordination.json)

## 历史版本与源码保全

|版本|提交与角色|完整 Git tree|所有跟踪文件 / 应用路径文件|
|---|---|---|---:|
|名为 main 的分支|`a2b2f15ddfb8c79c459875647ff1711af2a9bfda`。本次 GitHub 明确返回为仓库初期单 README 分支。|`3882ab67b5079df32e7f35ab0029312339626867`|1 / 0|
|历史交接的 738c92b6|`738c92b617b9ca0a790c989ac029881ef05a864e`。2026-11-29 09:03:09 UTC 的 #638 merge，包含超过旧整包上限时的完整工程分片与恢复支持。|`614c9f9923fa33699659abd4696b069200d4c156`|5,068 / 883|
|开工默认主线|`975d5871d7ca780a892673fd7f12fac2dd6576c0`。相对上述历史版本向前 187 个提交、落后 0 个。|`121ac14d44c68b8a8dd07de1ccc6fcbe76667e6b`|6,724 / 985|
|集成初始组装|`02ce5c224efb3b01786da337dada0d27d066034a`。保留 #666 以及 E1、E2、E3 与证据获取分支的 Git 父链。|`42dc29be4f3026ea04ed14bde1e91a2307d351f7`|6,970 / 1,005|

历史版本到开工 dev 新增 1,656 个路径、修改 301 个、删除 0 个、保留相同 4,767 个。开工 dev 到初始集成新增 246 个、修改 85 个、删除 0 个、保留相同 6,639 个。应用子集包括 `V6_BO/server.js`、包声明与锁文件、`src/`、`public/`、`scripts/`、`config/` 和 `strategies/`。程序、预置规则和模板的 Git 哈希能够比较源码内容；它不含用户真实账本、实例配置、运行中模型或设备授权状态。完整清单和应用清单均按路径、模式、Git blob 生成 SHA-256。十九个关键文件另记逐版 Git blob 和本地两个固定提交的原字节 SHA-256。[版本清单及算法](coordination.json) · [历史 #638](https://github.com/solviq87-cpu/v6-stock-system/pull/638)

|集成提交|原始 PR 头|重新合并差异中出现的人工解决路径|
|---|---|---|
|`5b3afbf`|#661 `79ae5ef8`|`DEPLOYMENT.md`、`HANDOFF.md`|
|`37e0cda`|#662 `717788bb`|`DEPLOYMENT.md`|
|`743f0b9`|#663 `521d1ddd`|`DEPLOYMENT.md`、`HANDOFF.md`|
|`02ce5c2`|#664 `07989c41`|空|

对每个提交实际运行了 `git show --remerge-diff --format= --name-only <sha>`；重新生成的合并没有发现业务源文件的人工覆盖。即使三方合并干净，业务也可能接错。共享的 `decision-center-background.js` 同时承接历史采集回执、异步财务和调度；应另外验证回执作用域、历史任务游标和重新判断的实际返回。原始 #661、#663 与组装后该文件的 blob 均在回执。[合并记录](coordination.json)

## 第一版代码冻结及整包复验

第一版本地业务代码冻结于 `4869401864f319430181b41e2e1e02c1ff29b166`，根 tree 为 `7d90497459ccd88acca102747be86615a8243649`，`V6_BO` 子树为 `1197ba80b88c1f44faa942466f78c490abf1b76f`。较初始组装版新增 15 个路径、修改 26 个、删除 0 个、保留相同 6,944 个，应用清单 1,005 个文件。冻结后重新向 GitHub 读取默认分支，仍返回开工的 `975d5871…`。当时源码检查返回 `development-modified`，工作区含尚未提交的验收文档。前后端与 Service Worker 均为 20261126ab；生产安装、签名、业务数据恢复及 CI 字段仍未获认证。[完整树与版本字段](coordination.json)

在本机用原打包器从该 SHA 的 Git 对象构建临时归档，随后独立调用 `verify`。二次检查均通过，逐文件验证 6,985 个 Git 路径、285,187,918 字节原始数据，ZIP 大小 148,866,964 字节，SHA-256 为 `e06a5354ffb78aeae8b522b0b9e4a941972195fb7f089a89239b5b9f1584decf`。归档只包含该代码冻结提交的文件。其后增补的验证文档对应另一个 Git 树，正式交付包应按获准发布的最终提交重新构建并核验。本次未安装或部署，也未对实际用户卷执行恢复。[第一版执行命令、时间与双重核验回执](validation/source-bundle-48694018.json)

同一批复核了巨潮 600519 三季报原件，193,430 字节，SHA-256 为 `96ba51ebf414f841bce79b3ba019927df2f795142392e12e96a9d559e96ebb9b`。原 CLI 在本地重读 12 页，结构化财务值从 0 行增加到 16 行。现金流与净利润比值 1.259930743101135 进入原 `research36.cashflow`，得到一项研究支持，自由现金流缺失使评分保留 null。本次使用既有合法取得的原件，未向生产卷归档。原生组合 104/104，三组变异均检出；11 对 CLI 测量记录了解析成本。任意合并单元格、OCR、全市场覆盖及正式生产适用性仍待核实。[原件回执](validation/financial-real-review.json) · [财报验收与限制](financial-report.md)

## 第二候选的本机与远端差异

首个代码冻结点全量 12,298 项，12,295 通过、2 失败、1 跳过，未通过整体验收。[首版真实全量记录](validation/candidate-4869401/final-runs.json) 随后 `da9326d` 在本地独立净树运行全量，12,307 项中 12,306 通过，0 失败、0 取消，Linux 上条件跳过一个 Windows PowerShell 包装用例。组合验收 17 文件共 149 项，149 项通过。浏览器标准路径两视口各 16 项，物理设备、Windows 执行及生产安装另外验收。[该版本本机原始清单](validation/candidate-da9326d/final-runs.json)

首页两项归档读取补上有界忙态恢复后，四个可重复的双视口 HTTP 503 均恢复为 200。其他修复及其回归结果见总索引。[首页实测及原始报文](home-read.md) · [本轮验收总索引](README.md)

追加修复的代码冻结提交为 `da9326d346d867d5494fa69299be2b55c13f48ed`，根 tree 为 `e94b15436caa6a556f940e5e9ce9f788f665113f`，`V6_BO` 子树为 `bae3d4ff2a88db4eed4cbea58447cb15002e1dce`。同一打包器在该提交完整构建，独立校验通过。清单逐项验证了 6,990 个文件、285,224,312 字节原始数据；ZIP 为 148,886,355 字节，SHA-256 为 `8039a40be367e2b96bfe756b393ec726c7dd3490e407074da0edc78fcb1e20e1`。该包对应代码冻结点，最后交接文档由后续提交补齐。生产负责人仍需按实际批准的发布提交检查安装、配置、运行中版本与业务卷。此次均未部署，交付分支提交草稿 PR #667。[草稿 PR #667](https://github.com/solviq87-cpu/v6-stock-system/pull/667) · [该版本本机整包回执](validation/source-bundle-da9326d3.json) · [逐版代码指纹](coordination.json)

同一 `da9326d` 的 GitHub push 工作流 12,307 项中有 1 项失败；应有一位人工成交记录写入者成功时，该次实际为零。PR 合并预览检出另一个提交 `23b8a0e3…`，源码树相同，12,307 项均通过。两份远端结果与本地成功均保留。此候选不满足全部环境通过的验收条件。[GitHub 两个作业及对应树](validation/github-da9326d-verify.json)

## 最新代码冻结点

本轮以 `056336a1c3ef86fe2a937220a14644a1474df7ce` 重新冻结代码，应用树为 `610c5eb26d650de54ed1968ab35c8e2017ff3752`。新增确定性交错验证覆盖临时文件无覆盖发布和删除过渡阶段，并校验人工成交目录 fsync 失败时不会报告保存成功。本机从该提交完整构建并单独执行 verify，根 tree 为 `a60ad9292b4076c5e26828d0c0a202820458db44`，共 6,990 个文件，原内容 285,229,137 字节，ZIP 148,887,838 字节，SHA-256 `e6922d66b785b065aebd3b58e484c702e86b5073a71f97753c383c82d38be74b`。该包按功能冻结点核验；后续资料提交 H 的完整包由总管另行构建。[本版整包独立核验](validation/source-bundle.json) · [验收记录](validation.md)

最终功能 SHA 在独立本地净树执行根目录全量，12,310 项中 12,309 通过、0 失败、0 取消，Linux 条件跳过 1 项 Windows PowerShell 封装，耗时 439.541 秒。19 个文件的组合验收 173/173，静态检查、两个隔离启动与两个视口的原生操作均通过，V6_BO 子树未漂移。最终有界负载回执按同一 SHA 单列，手机实机、生产部署及自然交易日运行仍需现场证据。[全量命令及原始回执](validation/final-runs.json) · [两视口操作](validation/final-browser/native-paths.json) · [本版负载](validation/current-bounded-performance.json)

GitHub 的官方逐提交启动检查复核了 52 个提交，52 个通过。四个集成 merge 和原 `18e7559` 的历史启动证明由五个独立验证引用运行 Per-Commit Smoke 取得。每个引用额外触发的全量与 UI 共十个冗余运行被明确取消，不能算作五个引用的全量或 UI 通过。原 PR 的正式流程继续独立运行。[五个引用和取消的运行](validation/merge-smoke-refs.json) · [逐提交覆盖审计](validation/merge-smoke-coverage.json)

## 22 项的原始身份及本轮重验

原总管台账由 #657、#658 的 A01–A10、B01–B12 组成。#659、#660 在原范围内继续整改。原表分别登记接入、工程、真实资料和正式环境。已保留每一行的原始编号、位置与四列判定，另列本轮代码、专项、组合/双端和剩余缺口。E1 的 22 项和私人投资助理的第 22 项另有任务来源，均不纳入此 22 行的分母。[总管原表](../validation/fayo-cards-pick-review-20261201/README.md) · [原 22 行交接](handoff22.tsv)

- 使用仓库原 `fayo-card-inventory.cjs`，在冻结组装版完整运行了桌面 1440、手机 390 像素及两种身份。共 81 条路由、324 个路由与身份/视口组合、3,548 条卡片或操作记录。原字段归类器列出 48 条“已核对渲染字段”、1,148 条同一渲染代码行实读、1,574 条路由级待核及 778 条操作/跳转。该统计含重复视口/身份，不代表独立业务功能数量。四组未报告页面错误，两个编辑者视口各记录两次 HTTP 503，两处捕获当时仍有 API 在途。这四次503后来定位到首页两个私域读口争用工作器，两个桌面在途定位到收盘复盘等待。原有界初版记录与修复后的双视口实测分别保留。[后续定位与修复](home-read.md) [逐路由 JSON](validation/handoff22/inventory.json.gz) · [逐卡 CSV](validation/handoff22/card-register.csv.gz)
- 原 `fayo-pick-review-browser.cjs` 的合成 600000 案例保持源决策哈希。临时研究账本中冻结 1 只、观察到 1 只、下跌 1 只。两个视口打开统计不需额外点击，展开逐股需 1 次。前端对日期乱序和私源读取失败的隔离也有回执。此票名称和“腾讯”字段属于夹具，这条记录不能用作真实入选或交易绩效。[逐股回执](validation/handoff22/stock-review.json) · [桌面截图](validation/handoff22/isolated-stock-desktop.png) · [手机视口截图](validation/handoff22/isolated-stock-mobile.png)
- 对已经合法留存的 600000 原公开行情重新校验和回读。源码恢复归档 `67bcb3e4…`，真实原始行情 SHA-256 为 `26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b`，120 根日线、16 次研究尝试、0 个独立成熟效果样本。四个历史截点对应资料都在截点之后收到，回验无原始入选名单、无可执行收益；受限身份访问私域返回 403。这属于当前版本读取历史实源，在此步骤中没有新采集。[逐股历史可知性](validation/handoff22/public-replay.json) · [档案双端 HTTP 与卡片](validation/handoff22/archive-browser.json) · [双端原图及摘要](validation/handoff22/receipt.json)
- 聚焦相关的原生 Node 测试 13 个文件，124/124 通过，无跳过、取消或失败。其中包括跨休市日冻结、未完成与零条、延迟及撤回、余额重复扣款、T+1、同池基准、发布清单篡改和原 HTTP 角色门禁。部分测试注入受控行情或私源失败；这提供可重复的工程反例。完整执行命令的文件列表和工具版本在回执。当前组装器测试不能作为所有真实财报、公告、122 条渠道和生产下游的验收。[原始输出](validation/handoff22/related-node-tests.tap.gz) · [逐项索引](handoff22.tsv)
- 当前能力台账按专项 19 项和原功能迁移目录逐条映射。相同 API 可以被多个功能、角色或操作复用，采样路由看到一个 HTTP 响应不能证明已执行每个相关写操作。对未知或只具备源码接线的项分别保留说明。[分轴台账](tasks.tsv)

## 当前运行版本、数据与发布

对初始组装版调用既有 `inspectReleaseProvenance`，它读到开发源码 SHA `02ce5c2`、后端/前端/Service Worker 版本 `20261126ab`、前端 revision `integration-audit-20261126-2`。返回状态 `development-source-only`，`verifiedInstalled`、`signatureVerified`、`ciVerified`、`businessRecordsRestored` 为 false，SBOM 状态为 `not-built`。这次本地读取并未取得正式节点安装回执。APP_VER 在多个提交间可以相同。模型版本与指纹由概率评估原协议校验，运行清单有输入摘要；真实部署时仍需采集对应模型、配置与持久记录的版本。[本地发布溯源结果](coordination.json) · [现有发布溯源实现](../../V6_BO/src/core/release-provenance.js) · [概率模型登记](../../V6_BO/src/core/probability-reliability.js)

沿用原发布负责人的流程。从最新实际业务卷备份并核验当前配置、账户、授权、研究/学习档案、名单与回执，然后用精确验收 SHA 重新构建完整工程，按包 manifest 和版本检查程序与静态壳。数据库及档案须在副本验证旧 reader 对新记录、迟到更正、储存升级及未完成任务的兼容性。回退程序时保留业务卷上所有真实新记录，按原规则恢复与核对；禁止用 738c92 的旧整包覆盖当前代码。用户曾按该历史 SHA 自行部署的文字并不提供此刻实例哈希、配置、卷或安装回执。[原部署入口](../../DEPLOYMENT.md) · [完整工程打包清单](../../FULL_PROJECT_PACKAGE.md) · [恢复与更新](../../SAFE_AUTO_UPDATE_OPERATIONS.md)

仓库留有 2026-11-30 用户自报原手机能收到消息，以及曾授权一次原私密自检的历史记录；同一记录写明当时没有正式管理会话，也未取得与当次候选对应的设备/已读凭据。本轮的真实通知按当前任务要求，需要新授权及指定的“测试”消息。本次未向任何接收人发送。既有预览、授权、调度、网关回执、设备确认和查看是不同事件。前台、后台、锁屏、断网后恢复、去重、过期、撤回和查看均须实际同一测试事件的签收证据；目前物理双端与生产状态未知。[历史状态与授权记录](../../V6_BO/docs/validation/fayo-assistant-business-integration-20261130/VALIDATION.json) · [原设备验收矩阵](../../V6_BO/docs/validation/fayo-assistant-continuation-20261130/ACCEPTANCE_MATRIX.md) · [本轮模拟消息与恢复](runtime-integrity.md)

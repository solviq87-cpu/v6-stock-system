# 原47.g/h：本地HTTP隔离展示候选（未执行）

本候选固定基线7517e5e107390b5f96440b87e6c2da0bc923d582，只验证原similarCaseReadout中文展示。两次file方案失败、旧全部工具/计划/原件保持原字节；不签47.g/h，不修改正式nova/CSS/权限、原引擎或市场计算。新run-id为`reviewed-http-netns-once-47gh`，O_EXCL私有目录拒绝第二次执行。

## 最小变化与合法边界

仓库已有标准本地HTTP UI测试方式：`V6_BO/scripts/fayo-advanced-safety-browser-check.js:45–75`只在127.0.0.1临时端口给Playwright提供测试文档/模块。本候选仅复用这种开发测试传输形式，不启动全app、账户、auth/server、前端工作台或真实会话。

网络边界是**显式变更**：旧全deny-connect改成原已验证的`five-fault-netns.py`，fresh user+network namespace只有lo、无IPv4路由，并在每次真正运行时先取得文档地址ENETUNREACH负控再exec Node。该wrapper逐字不变，主机网络不变，但不能宣称旧断网字节或能力边界未变。未执行新的namespace/浏览器来冒运行验证。HTTP若仍被管理员策略拒绝，保存失败、不调整管理策略/浏览器参数/网络权限或自动重试。

HTTP server只接收3个精确GET原始req.url，内存Map body；其他method/path/query/编码别名均404，无目录解析、文件路径拼接、API或代理。浏览器再作同origin+三URL+GET白名单，serviceWorker禁用；意外请求拒绝并使本组失败。模块body来自原已封存文本，原产品文件在运行前后另核SHA。

|路由|原字节SHA256|字节数|
|---|---|---:|
|`/`|`72746168c5aeb21df8c5357e43f1c316d4c11801c1c6afff79d1f7cd5016baf2`|333|
|`/nova/similar-case-readout.mjs`|`bbaafafb5cf52c78708102199b137c00f2dd00016052847ab57572b95c0ceb0e`|5140|
|`/nova/ui.js`|`22fec8560ee0101e73bbc126abfdbf23e71012dc4f131cc6597bf7fb5d5c6fe5`|21309|

/正文与旧测试文档相同：醒目人工展示/非行情案例战绩、仅mount。两模块与旧快照/current固定基线一致；fixture继续引用旧44ac85143cb0578bd9aba04482f38a7b294ee6844b7da360fba64961e6a1ab83原件，不复制或改手工数值。mixed失败负价变+未知、abort、零匹配、view权限4机制及断言不改；不加新“小样本”等产品文案，亦不把人工案例冒原引擎真实失败。ctx.api继续抛错，选股/研究按钮只用本地spy。

原Chrome flags（pipe/single-process等）不变，旧allow-file-access标志现在不用但不新增或放宽；原1100×950、Node256MiB、CPU8秒每进程/单核affinity/nice10/core0、外层30秒不变。短TMPDIR为/tmp中随机唯一0700目录，<=40UTF8字节；空env无HOME等常用变量覆盖。Node堆不等Chrome RSS上限，wait4口径不冒生产SLA或主机峰值。

## 新批准合同（尚未授权）

只允许root+独立reviewer新批准后一个固定组；旧两份批准无效。私有批准JSON须包含：`approvedByRoot:true`、`approvedByIndependentReviewer:true`、`planSha256`、`childSha256`、`launcherSha256`、`fixtureSha256`、`routeBodySha256`（下列三个route path→bodySHA字典）、`namespaceSha256`、`sourceSha256`（plan.sources的path→SHA字典）。批准正文不进公开产物。运行入口仅：`python study.py --run --review-approval /OWNER-ONLY/NEW-REVIEW.json`；本页不执行该命令。

源码/fixture/旧证据/路由body漂移均拒绝；运行后再核所有guard，发生漂移则effectiveExitCode非零，即使原child退出0也不算通过。namespace启动或policy失败保全stdout/stderr/receipt、无重试。原child沿用的executedRenderer字段是固定目标函数名称，不能单凭该名称证明执行；需实际outcome/DOM/可见文本/控制回执。真实DOM、可见中文、两截图只有原renderer真正执行通过后才可形成；本静态预检不是动态展示、D视觉验收或47结案。

## 实际静态预检

已完成Python AST解析、Node --check（只解析不加载）、--prepare和--static-check，均exit0；浏览器/renderer/netns/HTTP启动/业务/市场计算均0。原件与命令回执见static-preparation-receipt.json，差异见child-vs-file-harness.diff。需要独立静态审查、root明确唯一组授权后才可能执行。零新增依赖/费用/API/实单/实发。

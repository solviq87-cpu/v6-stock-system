# 架构复核与运行健康诊断

台账中的 `src/`、`scripts/`、`tests/` 路径相对于 `V6_BO/`，专项材料相对于本目录。分支从 `dev@c958da0c151255dc72abd762726e884cc3a3aadd` 切出。算法与工程两批均在同一独立工作树递进，任务拆分、消费者、整改与验收边界见[任务台账](tasks.tsv)。

## 原入口出现错误健康状态

`V6_BO/server.js` 的 `systemReadinessFor` 原先在函数入参处取 `Date.now()`。随后它读取行情、账户检查状态、后台任务、worker 声明预算和 trace，最后读取定时器运行回执。只要这段工作跨过一个毫秒，`schedules.observedAt` 就会晚于传给 `buildSystemReadiness` 的 `now`。原健康投影按设计拒绝未来时间，导致刚取得的正常回执也被判为 `invalid-evidence`。这会影响编辑者的 `/api/system/readiness`、PC `/api/state` 和手机 `/api/mobile-digest`。原调度任务执行本身不依赖这个投影。

修改集中在 `systemReadinessFor` 这一函数。先收齐同一轮原回执，然后记录默认查询时点，按这个时点解析交易时段和就绪状态。显式传入的历史时点继续使用原值。时钟真实回拨仍会触发原来的拒绝。原编辑者权限、GET 限制、运行 trace、worker 准入以及风险策略均由各自原入口负责。[服务端实现](../../V6_BO/server.js) · [时间与范围核验](../../V6_BO/src/core/runtime-trace.js) · [只读投影](../../V6_BO/src/core/system-readiness.js)

|同一组输入|基线|修后|
|---|---|---|
|1 次回调正常，读取其他回执模拟消耗 5 ms|`invalid-evidence`|`callbacks-observed`，投影时间等于实际收齐时刻|
|同一组回执，显式查询取回执前的历史时点|`invalid-evidence`|`invalid-evidence`|
|收齐回执后壁钟回拨 1 ms|`invalid-evidence`|`invalid-evidence`|

2026-12-01，Linux、Node v24.22.3，独立目录。VM 执行真实服务端投影函数、原 trace、原调度状态机与原 readiness 校验器，通过受控时钟和后台读取耗时重放上述 3 个样本，基线 2/3，修后 3/3。测试同时检查异常消息含合成私有标识时，公开回执中没有该标识，不授权交易或推送。含 7 个已有测试文件的 66 项组合全部通过。另起隔离本地 HTTP 服务及真实 worker 的已有套件 1/1 通过，实际验证编辑者 GET 成功、游客/查看者无结果、POST 返回 405、响应不带临时私有目录、原测试账户字节级不变和无外发。双端使用的后端共用函数已定位，当前这组测试没有实机浏览器画面或生产高峰样本。[回归用例](../../V6_BO/tests/intelligence-readiness-observation.test.js) · [基线 TAP](validation/readiness-baseline.tap.gz) · [修后 TAP](validation/readiness-fixed.tap.gz) · [HTTP TAP](validation/readiness-http.tap.gz)

```sh
node --test V6_BO/tests/intelligence-readiness-observation.test.js V6_BO/tests/fayo-scheduler-liveness.test.js V6_BO/tests/fayo-h01-diagnostic-evidence.test.js V6_BO/tests/system-readiness.test.js V6_BO/tests/runtime-trace-integration.test.js V6_BO/tests/runtime-trace-worker.test.js V6_BO/tests/runtime-trace.test.js V6_BO/tests/phase4-runtime-summary-resource.test.js
node --test V6_BO/tests/advanced-account-risk-live.test.js
```

## 模块复用、循环与消费范围

离线读取 Git 对象，对指定提交中 `V6_BO` 根目录及 `src`、`scripts`、`public`、`tests` 下的 `.js/.mjs/.cjs` 做语法树遍历。识别静态字符串的相对 `require`、ESM import/re-export 和 `import()`，按文件对去重，计算强连通分量，比较 `src` 文件完整内容的 SHA-256。脚本仅读取 git，不加载被检查的业务代码，也不安装依赖。Node 24 内置 Acorn 8.18.0 仅供这项离线审计使用。[复现脚本](audit-imports.cjs) · [基线结果及完整分组](validation/imports-baseline.json)

```sh
node --expose-internals docs/intelligence-reliability/audit-imports.cjs c958da0c151255dc72abd762726e884cc3a3aadd
```

* 2,687 个文件全部解析，涉及 561 个 `src` 文件，找到 5,069 条本地 JS 引入边。由 `server.js` 沿该类引用能到达 459 个 `src` 文件。134 个动态表达式、130 个没有解析成范围内 JS 的相对字面引用另计，后者包括非 JS 资源。HTML、Python、部署脚本、worker 路径、别名和外部调用并非此图的完整范围。到达不等于函数已运行。
* 仅一个 `src` 文件未见上述字面导入。人工核实 `research-job.js` 通过 `new Worker(require.resolve('./research-worker'), …)` 启动它，不能认定为无消费者。其余模块有引用的范围包括脚本和测试。该审计没有证明所有 561 个模块均已接入生产。[worker 调用](../../V6_BO/src/server/research-job.js)
* 共 10 组循环。其中 `market-data-center ↔ market-data-evidence` 及 5 类供应商、`investment-assistant-runtime ↔ assistant-dispatch-index`、`model-forward-evaluation ↔ research-problem-intake` 均含函数内的延迟加载。还包含策略回测与扫描、模拟计划/观察、研究工作区/观察 worker、收盘卡和行情快照，以及 3 个前端模块群。当前静态图无法把这些环直接判为初始化失败或死锁。保留原消费者和时序，避免在初始化时将内部延迟加载提到顶层。
* 在 561 个 `src` 文件内，整文件字节完全相同的组数为 0。语义重复通过调用方另行核对，例如普通与 research-v2 持久研究缓存原有相近的访问流程，两个 K 线适配器仍有不同输入契约。本次让两条路径复用同一缓存管理实现，并保留各自适配器。概率评估、因子试验、调度、运行 trace、worker 配额分别使用已有实现。[缓存实现](../../V6_BO/src/strategy/persistent-research-cache.js) · [research-v2 消费者](../../V6_BO/src/strategy/research-v2-persistent-research-cache.js)

在当前分支复跑 8 个既有文件，反事实、原评估合同、策略健康、模型比较、学习成熟、订单归约、worker 预算等合计 140/140 通过。[复用路径 TAP](validation/reuse.tap.gz)

## 共享接口和回退

核对远端 PR 时 `dev` 仍为 `c958da0`，其中已合入 #659。另从 GitHub 拉取 #661 `79ae5ef`、E2 #662 `717788b`、E1 #663 `521d1dd`、E3 #664 `07989c4` 并对比各自与 `dev` 的差分。E1 在同一个 `systemReadinessFor` 添加 `sourceHealth`，仍需其已有 5 个采集器键。用 `git merge-file -p` 对本次 `server.js`、共同基线和 E1 HEAD 进行临时三方合成，无冲突，`node --check` 通过，合成内容同时包含 E1 的 `sourceHealth` 与本次收齐回执后取时逻辑。本地语法合成未替代两条完整分支的联合回归。E2 行情和 E3 公开文本采集、#661 主动补证均有独立模块和数据契约，本次使用既有研究输入，未复制供应商、采集队列、证据存储或健康中心。[E1](https://github.com/solviq87-cpu/v6-stock-system/pull/663) · [E2](https://github.com/solviq87-cpu/v6-stock-system/pull/662) · [E3](https://github.com/solviq87-cpu/v6-stock-system/pull/664)

回退单项诊断时，在当前 `systemReadinessFor` 中恢复默认查询时点的原调用顺序，保留其它分支以后加入的回执字段，无需修改存储或重放任务。回退会重新引入上述跨毫秒误判。基线、专项工作树、未来集成分支需分别运行原健康套件和独立 HTTP 测试。该脚本、测试、只读诊断均不修改生产配置或执行交易。

最终业务提交 f8cd35b 以同脚本复核，2691 个 JavaScript 文件、5079 条静态文件依赖边、459 个由 server 直接或间接可达的 src 文件。源码文件仍为561个，新增的四个 JavaScript 文件均为反例测试。强连通分组与基线相同，现有循环未新增。动态表达式与无法静态解析的路径单独保留，不能从这张调用图断言所有动态模块均已覆盖。[冻结版依赖图](validation/imports-final.json)

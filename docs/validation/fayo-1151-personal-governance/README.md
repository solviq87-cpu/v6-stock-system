# 绯曜 · 个人日线候选

[唯一台账 #168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)　[22 池的输入和消费者](pools.md)　[旧断言](legacy.md)　[安装、备份及恢复](../../../V6_BO/deploy/windows-host/PERSONAL.md)

本版可在独立的 Linux 或 WSL 环境安装。能自动处理本人已授权的日线文件、查找原策略形态、查看风险、复制代码、跟踪与复盘。导入方式和内置档案均限历史观察。无合格供应商、风险证据及主实例授权时，正式信号、飞书实发和新训练均关闭。禁止覆盖原有部署。

## 同一份结果如何到达各入口

```mermaid
flowchart TD
  A["个人 CSV、通达信 .day 或固定历史档"] --> B["数据层 · 核对身份、交易日、口径、原始文件"]
  B --> C["调度层 · 单写入锁、启动补查、目录事件、15 秒补查"]
  C --> D["同一计算线程 · 原策略、形态、连续收涨"]
  D --> E["风险层 · 原审核、流动性、证据冲突和缺项"]
  E --> F["按来源、交易日、版本保存结果和 signalId"]
  F --> G["个人工作台 · 选股、策略、跟踪、复制"]
  F --> H["唯一私密飞书审核 · 历史观察入口拦截"]
  F --> I["复盘 · 相邻交易日、状态变化、新增风险"]
  J["原学习档案 · 独立核对标签与样本资格"] --> I
  I --> G
  H -. "仅隔离测试注入" .-> K["离线队列、回执、持久防重"]
```

### 模块和数据所有权

均以 V6_BO 为根。单进程服务只启一个日线计算线程，目录通知和定时补查共用同一调度入口。工作台发起的历史查询也复用该线程。通知层只能否决已发布的记录，不能重算评分。

|职责|入口|可核对的边界|
|---|---|---|
|数据|src/server/personal-daily-store.js、personal-inbox.js|名册只提供身份，收盘时间只用于日历。导入原件与行值核对，旧版缺原件的凭证仍限观察。相同原值跳过，冲突整批拒绝。|
|调度|personal-daily-route.js、personal-daily-scheduler.js|持久检查点在 data/personal-observations。启动先核对已提交的数据，再逐份接纳新文件。文件系统事件丢失时补查。进程锁不授予主实例推送权。|
|策略|personal-daily.js、personal-steady.js、src/strategy/candidate-evaluation.js|只取截止当日的连续日线。原综合扫描至少 27 根，连续收涨独立至少 25 根。两者不得共用总市值门槛。|
|风险|personal-risk.js、src/strategy/risk-filter.js|复用原归一和风控。批次与末根分别审核，任何一方的风险都不可被覆盖。缺依据与实际排除分开计数。|
|工作台|personal-shell.js、public/nova/home-layout.js、market.js、tianshu-session.mjs|只发布列明的静态文件。列表、复盘的代码、日期、价格、信号及状态需相符。账户、设备、撤权和恢复沿用原实现。|
|私密通知|personal-delivery.js、personal-quota.js、personal-log.js、personal-news.js|历史资料在入队前拦截。离线用例复用原私密身份、队列、传输调度、归档及回执分类。仅隔离替身提供本人、主实例、额度和资讯复核。整榜校验后最多取前六条。回执未知保留占位，不认定本人收到。|
|复盘学习|personal-review.js、原 learning-outcome-integrity 和 learning-sample-audit|按下一交易日的开收盘对照，标示未复权。只读原有私有 stats.json，区分缺档、空档、回测、事后、异常和到期标签。检查不产生新训练或自动调权。|

### 实际清理范围

- 精简分支的 server.js 从交接版 3282 行降到 1802 行。移除了持仓与资产操作、行情终端、独立 K 线、无来源次日计划等无用处理路径和关联初始化。原本的登录、设备撤权、恢复、账号锁、私密安全通知、跟踪和日志保护继续使用。
- 删除旧工作台重复视图、样式、路由和重复身份判定。静态接口按清单发布。浏览器缓存仅含应用壳，不缓存账户和私有行情响应。
- 拆出公共报价证据、报价冲突对照、市场广度统计、交易日历、配置加载、原策略评分和通知版本。行情对账无需导入图表和模拟成交。个人包不含 paper-fill、行情抓取、研究任务存储、终端视图、独立对比服务或交易入口。原宿主安全核验仍会创建禁用的 paper.json，不运行模拟盘。
- 仓库仍有受旧测试、历史复核和原构建引用的源文件。未确认可删除的历史依赖保留在源码树，不进入个人运行包。全部原断言和历史记录保留。
- `npm run check:personal` 从入口解析真实模块关系，拒绝依赖环、跨层引用、未分类个人模块、直接外联、额外定时器、已撤销的子系统和超过预算的文件，检查大段相同函数体。静态分析不保证识别语义相同的不同写法。构建器使用相同依赖清单，不打包整个目录。

### 复现

使用干净的候选代码提交，在 V6_BO、Linux 和 Node 22 中执行。构建需开发依赖中的 TypeScript，使用时无需安装 npm 包。产物路径必须尚不存在。

```sh
npm ci --ignore-scripts --omit=optional
npm run check:personal
python3 scripts/build-windows-host-bundle.py --personal --sha "$(git rev-parse HEAD)" --output /tmp/fayo-candidate.zip
unzip -q /tmp/fayo-candidate.zip -d /tmp/fayo-candidate
bundle=/tmp/fayo-candidate/tian-shu-windows-host
(cd "$bundle" && sha256sum --quiet -c SHA256SUMS.txt)
node tests/personal-install.cjs "$bundle"
node tests/personal-browser.cjs "$bundle/payload" /tmp/fayo-candidate/screens
(cd .. && node scripts/ci/release-compatibility.cjs)
```

浏览器验证环境另需已有的 Playwright 和 Chromium。安装验证可追加上一版解包目录作第二参数，分别初始化各版新目录，停机后只复制隔离账户测试的私有记录，再逐版核实。此试验不调用生产更新器，不证明生产授权、远程升级或本人真机送达。

### 回退

原版回退点为 `f70ee23781e88556096b0f6855b3511302681466`，首轮精简交接点为 `9664a7410882b9b144330324c15062ec12ba8853`。停机并核验私有整目录备份，保留升级后的新增数据及原卷。仅从与备份对应的已验证程序版本恢复到新位置，复核账户、跟踪、日线和信号编号。发现版本、哈希或记录不一致时停止启用，保留现场。禁止强推回滚、覆盖原卷或将副本改为主实例。

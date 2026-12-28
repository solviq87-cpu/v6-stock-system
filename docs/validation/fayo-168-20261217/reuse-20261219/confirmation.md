# 盘中异动与单股核价复核

复核 [FAYO #1148 的 9deb84660280bf2f1a7f7ed19155821953632066](https://github.com/solviq87-cpu/v6-stock-system/tree/9deb84660280bf2f1a7f7ed19155821953632066/V6_BO)。下列路径相对 V6_BO。之后的 f8fa474 未变更下列调用链。主代理在 f8fa474 基础上修改单股诊断，本文由行情提供器复核代理独立核查，未修改项目代码。关联原台账 `docs/validation/fayo-168-20261217/items.csv` 的 MD30、MD13、MD16、MD36、SYS06、SYS08、C38、C11。正式销账 0。

**MD30 仍有缺口。** 系统会重新计算原报价的年龄，发出前也会检查缓存中有没有相互矛盾的报价。现有盘中主链没有强制取得一笔在发现后才发起、属于该股票的新报价。雷达“原条件确认”和飞书“网关受理”均不能证明这一步已发生。

## 人工与异常来源核对改动的独立复测

核对 `public/nova/market.js:quoteCrossCheckPanel`、`server.js:checkStockQuote`、`/api/quote-cross-check`、`src/core/quote-cross-check.js:createQuoteCrossCheck` 及两份同名核价和异常接入测试。POST 仅收单个受支持的沪深代码，等待前后均复查编辑权限。手动核对、L02 来源冲突触发传入 freshOnly。若存在在途请求或仍在 30 秒冷却内，直接返回 rate-limited、空来源列表及空参考价。可发起新读取时，公共行情请求指定 no-store。原有请求治理、可选 iFinD 预算及日历未放宽。例行自动抽样仍可按原始时钟复用。

用断网受控输入接入真实调度函数与核对器，同股首次例行核对时以 0 毫秒为起点。1 毫秒后触发 L02，受限且不填旧参考价，不结算异常。2 毫秒时例行调用仍返回 0 毫秒的原始结果。30000 毫秒时 L02 才新读，实际放行的两路模拟请求均有 no-store。31000 毫秒时人工核对受限且参考价为空。此处时间由测试驱动，线上定时器仍每 30 秒采样一次。另令供应商在本轮返回比请求开始早 10 秒的两个一致时点，得到 sources-agree-unverified，保留早 10 秒的报价原时点。请求重新发起只能证明没有复用程序里的旧结果，不能证明供应商已更新一笔报价。

核对结果及异常回执均不授权交易或通知，L02 仍声明 confirmsOriginalQuote=false。已有历史诊断可能留在 decisionCrossChecks 中，限频结果不会替换旧记录，也不会给旧记录续期。原有决策及参与计划路径对 15 秒内的冲突仍能作否决。此次差量没有修改 tick、策略入场、盘中通知或审批条件。权限复查覆盖返回给请求方的响应，内部诊断记录在最终复查之前更新。未获得真实终端、供应商或交易权限的新增证据。

## 已有调用和实测边界

|环节|代码位置|执行事实与限制|
|---|---|---|
|基础轮次|src/core/refresh-cadence.js 的 REFRESH_LAYERS、baseCollectionSlot，server.js 4395–4455、22817–22826|对齐交易时钟，基础层每 600 秒调度。refreshAllStocks 与面板共用同轮结果及在途锁。补缺完成后复核原始报价，过期收回权限。仅在版本变化后提交 S.stocks 并调用 observePublicRadarQuotes、observeQuoteAnomalies。调度无法证明全部名册在时限内收齐并完成扫描。|
|基础发现|server.js 7260–7374，src/core/quote-observation-view.js 122–154、183–195|雷达按代码合并，批间让出事件循环。基础筛选准入可到同交易段原报价 10 分钟。规则运行或复用后 7352 写入 _radarEvaluatedQuotes，7354 对不能即时通知的报价停止发布。此举正确阻止旧价升级，但这类基础命中不会由该分支直接进入定向复取。|
|重点名单|server.js 1993、7382–7457、22799，src/core/monitor-capacity.js 16–68、171–269|5 秒触发 tick，前轮未完会跳过。最多 220 个名额，先有持仓、候选前 100、板块前 20 的领涨代码及最多 20 个有效自选，余量还要预留个人持仓。公开跟踪与新发现交错，超额时部分轮换。新发现限 90 秒内基础发布、00/30/60 开头、涨幅 2% 至不足 8%、换手和成交等符合条件且涨速为正。缺涨速的补测还受名册及剩余席位限制。已在其他名单的股票可能获复取，名单外任意规则命中没有同等保证。|
|定向行情|server.js 7442–7483，em.js 1874–1916、2050–2110、2288、2741，src/core/fast-stock-moves.js 148–167、242–256|fetchBatchSnapshot 对同轮代码去重，东财与腾讯按受控优先级补缺。原时点大于接收、接收晚于判定、跨日或超过 15 秒不能保留即时用途。汇总后统一复核，区分 staleAtReceipt、expiredWaiting 和缺行。重点池同股同源 5–10 秒实收要看实际前后回执，不能用定时器代替。|
|雷达与快报|server.js 7173–7200、7489–7506、7688–7775、7849，src/server/opportunity-radar.js 212–236、253–267、430–442|快速异动窗口写 S.fastStockMoves 与公开视图。tick 的新鲜快照另行生成 alerts，逐条重审、治理、冻结证据，进入通知缓冲及 SSE。雷达允许同一原行且条件已满足，或无条件且触发在 15 秒内时形成 observed，读取时仍须对齐价格、来源、时间且 canTrade=false。此次确认可以与发现使用同一报价。|
|治理与投递|server.js 196–206、228–241、268–316、10979–11063、11976、12038–12069、12591–12615、12861–12911、12931–13006|govTake 复核新闻、个股风险与配额，模型审计含 calibrationCertified=false。armIntradayFlush 按原始到期时间预留 2 秒。prepareRecommendationDelivery 检查冻结行，S.lastPx 的当前合格异价只能否决原文。首次出队前若原触发可信但已过期可改为历史观察。私密队列每次尝试前重新检查当前推荐，失效则拒发。没有在此请求新行情。业务受理、网关受理、终端确认须分开。|

## 容易误认成完成的另两条路径

- `server.js:14705–14744,24498`、`src/core/quote-anomaly-intake.js:8,23–46,82–109`、`src/core/quote-cross-check.js:9–11,90–116` 的 L02 接收新鲜原行情中的明确来源冲突。主实例、研究开关与时段允许时，最多保留 32 条、90 秒内，与候选前三轮流使用每 30 秒一个检查机会。基线允许并发合并和冷却复用，修订后仅例行抽样保留此行为。结算核对实际开始时间，明确返回 confirmsOriginalQuote=false、canNotify=false、canTrade=false。不能拿来给涨速异动背书。
- `server.js:15987–16024,16082–16124,22878`、`src/core/abnormal-move-evidence.js:11–35` 的 abmove 使用三日涨幅门槛，每 2 分钟扫描，缓存最多 60 秒。历史起点与盘中原价分开校验，慢请求后再查期限，沿 reviewedRows、govFilter、pushAll 发私密观察。该策略不提供每次快速发现后单股重拉的保证。MD34、MD35 原始盘口及板块异动事件仍另需授权证据。

## 最小接线位置与验收条件

1. 在 server.js 7352–7354 之间，仅给当前基础版本、具备基础用途且确有规则命中的股票记待核价意图。携带代码、版本、交易段、规则及其版本、原时点和发现时点。冲突、撤回、拒绝来源不得进入有效信号。把意图接入 monitorPlan 的公开候选分配，复用原席位与限频，不另起全市场高频轮询。缺预算与未轮到分别保留原因。
2. 在 server.js 7442 与 7475–7506 之间保留每股真实请求开始、原报价及接收回执。仅接纳发现后才启动的定向请求，原时点须推进，价格数值可不变。若需单独单股请求，在已授权余量内使用现有 fetchBatchSnapshot 的单代码输入，与同期定向请求去重。不得复用发现前已发出的请求，禁止用服务端收包时间代替行情原时点。
3. 以新原始行重算原条件，在 7688 的治理与占位之前保留旧发现和新判定两个记录。缺资金、历史验证、独立策略交叉证据或有效单股回执仍待核验。独立快讯按其专属规则检查历史和当前有效性。沿用 12595 的最终重审，禁止更新旧证据时钟。检查 15 秒边界、重复回执、旧批次重放、成交条件反转、午休、来源冲突及队列中途过期。自然盘中按发现、排队、复取、条件复现、发送、回执各自分母核验，接回 C38 及 C11 两端再判断签收。

## 离线复核

在 V6_BO 内使用 Node 22，阻断实际网络连接并运行既有隔离测试，85/85 通过，无跳过。测试报价、时钟和通知均受控，未调用行情商或飞书。直接反证为 `tests/opportunity-radar.test.js:10–17` 在首次同一报价形成 currentValid，`tests/recommendation-delivery.test.js:35–55` 在无新行情请求的受控发送器内允许新鲜原行，60 秒及 180 秒场景只保留历史触发。两项行为均不能替代自然盘中验收。

```bash
node --import 'data:text/javascript,import net from "node:net";globalThis.fetch=net.Socket.prototype.connect=()=>{throw Error("offline audit")}' --test tests/{recommendation-delivery,opportunity-radar,monitor-capacity,quote-anomaly-intake}.test.js
```

修订后加入单股核价、可选提供器和来源共识测试，共 192/192 通过，无跳过，其中已包含上述 85 项。

```bash
node --import 'data:text/javascript,import net from "node:net";globalThis.fetch=net.Socket.prototype.connect=()=>{throw Error("offline audit")}' --test tests/{quote-cross-check,quote-anomaly-intake,ifind-stock-quote-wiring,ifind-stock-quote,multi-source-price-consensus,recommendation-delivery,opportunity-radar,monitor-capacity}.test.js
```

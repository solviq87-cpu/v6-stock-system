# 绯曜 FAYO 后台接口与天枢智策联调交接

后台源码 `3dea8e24a226b399869d637d1e4354f1d66476e8`，V6_BO/server.js 的 SHA256 为 `7ae82c33ccb887c35e26ddf6edf153ddaa8448a062c53ba125331336712d5afc`。
冻结页面 #1125 `307e20869d2543eb124ac34bd2fd1348731975c0`，V6_BO/public/nova/tianshu.html 的 SHA256 为 `8111922bcebb92bb682e03c9541e21714c51eeba2548828fee13091ea0f07392`。

共 162 个 HTTP 路径模板，195 个方法与路径组合。原 117 项功能均定位到方法和路由。#1125 定义 32 个不同路径，均有后台分支。声明路径的数量不代表已调用或验收数量。

## 联调前结论

当前版本适合核对契约。真实设备、实时行情、推送送达、生产自动运行和未结原编号仍按各自证据判定。冻结页保持原样，正式入口仍由现有 Nova 提供。

1. **身份与写结果须先校正。** 现有隔离回执 `integration/contract.json` 记录 #1125 的 GET push-log、GET quant-picks、POST fast-stock-moves/watch 收到 HTTP 200、locked=true、needPassword=true，适配器均给出 ok。原生客户端拒绝未授权写请求。冻结页 2008–2058、2449–2455 行只带同源 Cookie，缺应用会话头。应统一通过 `public/nova/client.js` 的 createClient 读取现有会话。自定义 apiBase 与当前应用会话不应混用。第 4073–4082 行自定义基址分支只改内存模式，仍可能保留演示数据。
2. **禁止把真实操作标作模拟。** 设备批准、拒绝、撤销、授权码和订阅保存需明确影响、确认与回读。撤销对话框第 3594 行写“原型只模拟”，实际 live 会调 POST lock/revoke。撤销时必须使用服务器返回的完整设备 id 并先确认唯一，按 revoked 计数和设备重读核对结果。未验证的自选条件不可显示“已保存”。私密通道测试、手工巡检、OTP 和配置验证有真实外部影响。
3. **空数组需要解释。** 只读身份无权读取持仓和选股复盘。编辑身份在隔离数据下裸读 research/evidence-workbench 返回 422，必须指定有效 mode。v6/matches 的未发布快照不计入零命中。验证用的是隔离服务，不含外部数据。下面只继承该次结果，未执行生产请求。
4. **不能把未交付能力推给界面。** 在这版 HTTP 入口未找到通用回测或实验停止接口、覆盖全部通道的统一总开关、自选量比与证据分变化触发器、按自选单独配置的发送前预览。若原验收要求这些能力，仍属后台未交付。页面只能按当前真实能力展示，禁止用取消浏览器请求、局部设置或普通收藏冒充。

## 最小接入示例

在同源 Nova 模块内复用现有客户端。下例仅定义读取函数，调用者负责在身份失效时立即清空受保护视图并交回原登录入口。不要在页面日志、查询串和导出文件中保存口令、凭据、设备标识、私人账实数据。呈现来自服务端的文本用 textContent，现有拼接 innerHTML 的外部字段逐个转义。

```js
import {createClient, assertAuthoritySnapshot} from '/nova/client.js'

export function makeReader(onUnauthorized) {
  const {api, invalidate} = createClient({onUnauthorized})
  async function state() {
    const x = assertAuthoritySnapshot(await api('/api/state'))
    if (x.snapshotSchemaVersion !== 1) throw Error('未知快照协议')
    return x
  }
  async function editorRead(snapshot, path) {
    if (snapshot.sessionRole !== 'edit') throw Error('仅编辑可读')
    const x = await api(path)
    if (x?.ok !== true || x.hidden || x.locked) throw Error('未取得有效业务响应')
    return x
  }
  async function review(snapshot, day) {
    if (typeof day !== 'string') throw Error('缺少原数据日')
    day = day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('原数据日无效')
    const q = '?' + new URLSearchParams({day})
    const {result} = await editorRead(snapshot, '/api/decision-center/pick-review' + q)
    if (!Array.isArray(result?.rows)) throw Error('复盘行不可用')
    return result
  }
  async function logs(snapshot) {
    const x = await editorRead(snapshot, '/api/push-log?n=50')
    if (!Array.isArray(x.log)) throw Error('无可核对的流水')
    return x.log
  }
  async function templates(snapshot) {
    return (await editorRead(snapshot, '/api/research/evidence-workbench?mode=templates')).result
  }
  return {state, review, logs, templates, invalidate}
}

export function followup(row, days) {
  const matches = (row.windows ?? []).filter(w => w.days === days)
  if (matches.length !== 1) return {status: matches.length ? 'conflict' : 'unknown', pct: null}
  const w = matches[0]
  return {status: w.status, target: w.target,
    pct: w.status === 'observed' && Number.isFinite(w.changePct) ? w.changePct : null}
}
```

先以应用原有的登出处理函数创建 `const reader = makeReader(onUnauthorized)`，再执行 `const snapshot = await reader.state()`。编辑用户按需 `await reader.review(snapshot, snapshot.snapshotDay)`、`await reader.logs(snapshot)` 或 `await reader.templates(snapshot)`。关闭页面调用 `reader.invalidate()`。原生 ApiError 的 status、body.code、body.purpose、body.error 可用于区分拒绝、版本冲突和验证挑战。诊断失败时保留错误体可见的诊断分项。网络失败且身份未变时才可保留标有日期的旧行情并标陈旧。有效回包中的空值、缺失及拒绝不能被浏览器旧值覆盖。敏感数据必须随身份变化清理。

## 字段与业务边界

### 行情、选股及评分

|对象|字段类型、单位和空值处理|
|---|---|
|通用|code 或 symbol 为六位字符串，保留前导零。北京时间交易日按接口区分 YYYY-MM-DD 与 YYYYMMDD，竞价或封板接口可用 YYYYMMDD。数字 quoteAt、receivedAt、publishedAt、ts 为毫秒。asOf 依接口取交易日或时间戳。来源时间、采集时间、服务端时钟及页面接收时间分别保留。未知值为 null 或缺字段，不能以 0 或当前时间补齐。|
|state|snapshotSchemaVersion 为 1，sessionRole 为 edit 或 view。marketClock 含 day、trading 和 nextOpenAt，snapshotDay 是原快照日期，常为 YYYYMMDD。传给复盘前须标准化为 YYYY-MM-DD。保留 isSnapshot、snapshotRetained 和 snapshotSource。closeSession 可空，非空时有 day 与 cards。systemReadiness、pushLogRevision、learningRevision 和 configRevisionHint 只供编辑，提示版本不能用于写配置。|
|dashboard|indices[] 含 code、name、price、pct 和观测元数据。指数为点位，个股价格为元，pct 为百分点。mood 含 label、advice、note、upN、downN、flatN、ztN、dtN 与 upRatio。upRatio 是百分制。rows[] 的 explanation、factorValues、factorEvidence、playbookAnalysis 对应候选依据。未知评分不作零分。|
|同股关联|研究行、持仓、搜索结果与冻结信号分开存。使用 code 关联当前报价，来源用 quoteSource 和 quoteAt。可选的 currentCardObservation 包含 publishedAt、snapshotVersion 和可空 quote。quote 的 tradeDate、quoteAt、receivedAt、price、pct、priceBasis、quoteStatus 与研究原行独立，verifiedLive、canTrade 与 canNotify 均不由前端提升。|
|两融|external.items.margin.note 是同一快照说明。date、scope、partial、stale、error 和 previousSummary 保留。rzBalance、rqBalance、totalBalance 为元或 null，0 有效。exchanges.sse 与 exchanges.szse 分所显示。只有 scope 为 sse+szse-summary-ex-bse、partial=false 且原日可核时才按沪深合计展示，北交所不在范围内。历史值不与新值拼接，sourceQuoteAt=null。详见 external_data.js。|
|机会池|quant-picks、auction-resonance、intraday-strong 读 items[]，board 为 all、main 或 gem，max 默认 20，上限 50。wash-trend 仅编辑，默认 12，上限 30。保留 boardFallback、completeForBoard、sourceBoard 及 note。shortline 的候选为 candidates[]，周期为 cycle，另有 timing、generatedAt。marketFrozen、freezeUnavailable、snapshotRetained 表明休市归档状态，归档不可用不得显示本日零命中。|
|preseal|开发者可读。day 为 YYYYMMDD。实时聚合中涨停池日期不符时 items=[]，sealedN、preN、preRate 均为 null。原日合格时 sealedN 为按代码去重的在池数，preN 仅含同池竞价记录或同日首次封板前已发生起涨／冲板的代码。preRate 为百分数，分母 0 时为 null。items 可包含未封事件，禁止用数组长度重算分子。休市读取冻结归档，标原日。|
|v6/matches|量化六规则的已完成扫描，limit 为 1–100，默认 50。cursor 透传 nextCursor，按 snapshotId 防止跨页混合。读取 totalScanned、totalStocks、totalSignals、coverage、items、hasMore。行含 hit[{id,text}]、hitIds、blocked、riskLevel。not-ready 保留未就绪，snapshot-changed 丢弃旧页从第一页读，liveCertified=false。|
|详情与日K|analyze.asOf 为最后日线日期。价格可空，paper 随权限裁剪。kline 的 n 默认 60，限制 20–240，n=600 只得最多 240 行。hasMore=true 时按 nextEnd 回传排他游标 end，按 date 升序去重。rows[] 含 date、open、high、low、close、volume、amount。dataQuality 提供 source、priceBasis、dailyFinality、amountMethod、amountUnit 等。金额若为 close-times-volume-estimate 必须标估算。月年汇总仅在同口径历史齐备时计算，未完整周期需注明。|
|决策中心|GET decision-center 返回 cards、qualityByCode、evidenceByCode、conclusions、calculatedAt 与 ruleVersion。scanCode 分支另取冻结阶段，扫描阶段、天气、风险排除和落选分别处理。strategy/dashboard 的 market 分值范围 0–100 或 null。|

### 持仓、信号、跟踪及复盘

- 申报簿 GET holdings?view=declared 的 items[] 字段包括 code、name、cost、shares、locked、muted、price、pct、level、acts、quoteQuality。summary.capital、market、cost、profit、dayPnl 为金额，positionPct 与 floatPct 为百分数。cfg 中 stopPct、reducePct、takePct、maxPosPct 为阈值，maxPosPct 是总仓控制。估值 pending 或 incomplete 时未知合计与单项保留空值。申报持仓不证明已成交。
- 持仓静音仅影响该持仓链。POST holdings 的 action=mute 接收 code 和布尔 muted，成功后读回 items[].muted。action=check 可能触发私密推送，成功回 fired、time，不能把发出候选条数称为实际送达数。risk-workbench 的 account 为 pool 或 pre，code 可选。alerts 是独立提醒状态，写入须核对 accountEpoch、rootCauseId 和 expectedRevision。
- 每日复盘 GET decision-center/pick-review 返回 ok、result。day 可选，asOf 为不晚于当前的正整数毫秒。查询历史版本需 day、code 及 64 位小写十六进制 revision。案例分页 caseOffset 允许 0–24000，caseLimit 为 1–100，可选 caseCode、caseCategory。类别允许 loss、missing、nonexecution、modelCounterexample、pending。
- result.status 为 calendar-unknown 或 no-freeze 时保留原因。result.rows[] 用 freezeHash、code、role 关联原选择或未选记录。保留 price、quoteAt、source、priceBasis、scanStage、scanStageStatus，跟踪按 windows[].days 的 1、3、5、10、20 个交易日定位。target、status、changePct、benchmark、execution、netReturn 独立。仅 observed 且有值才展示 changePct。冲突、停牌、缺K、等待收盘、尚未复盘、公司行动未核都不补零。价格涨跌不代表扣费收益。
- signals/evidence 按 date、code 及可选 id 定位冻结证据，records[]、total 与 canTrade 独立。参与记录只用自己的候选键、账户期间及回执标识，不以同股最新一次信号代替。POST participation-lifecycle 的 freeze、revise、preferences、settings、withdraw-plan 走 requestId 和 expectedRevision。confirm-received 单独绑定 deliveryId、receiptId、receivedAt、confirmed，仅在存在真实确认时可调用。

### 通知、配置与身份

- GET config 返回 revision（非负安全整数）、writable、投资助理设置、cfgSet 和 cfgRange。POST 必须提交编辑起点的 expectedRevision。409 表示重读并由操作者核对差异。禁止保存前先取最新版本强行覆盖。普通更新示例为 `{expectedRevision: loaded.revision, investmentAssistant: {enabled: false}}`，仅展示结构。布局和 optionalResearchWorkers 单独提交，通道配置单独处理。
- investmentAssistant.enabled 为布尔，minimumPriority 为 P0、P1、P2 或 P3。quietHours 含 enabled、start、end，北京时间 HH:mm，启用时起止不同。maxOrdinaryPerDay 为 0–200 整数，cooldownMinutes 为 0–10080 整数。60 分钟冷却不意味着整点合并。categories 逐键为布尔，键为 market、sector、stock、portfolio、research、operations、news、security。mode 支持 holdings-only、watchlist-only、industries-only、important-opportunities、risk-only、market-summary、ai-research、custom。计划和偏好完整约束见 src/core/investment-assistant-preferences.js。旧通道共享限额、静默和冷却，助理开关不覆盖全部原通知。
- fast-stock-moves/watch 返回 items 及 limit=20。写入 code、enabled 和可选 condition。条件对象含 direction（above 或 below）、price（正数）、approachDistance（非负且小于价格）、expiresAt（有效正整数毫秒）。单个价格穿越无法表达涨跌幅双向阈值。雷达 opportunity-radar 的 watch-save 可在独立版本控制下分别设置 pct 的 >=3 与 <=-3，规则最多 12 条，非上述单个订阅。receiver 的 read、preferences 使用各自 revision，focus 为最多 100 个唯一代码，minimumPriority 为 1–3 整数。雷达已读不证明飞书到达。
- GET push-log 默认 200，n 上限 500。取 log[]。按 ts、title、channel、deliveryStatus、deliveryLabel、deliveryBasis 与 gatewayAccepted 展示。deliveryStatus 可能为 gateway-accepted、queued、not-sent、unconfirmed、unknown。receiverConfirmed=false 不可提升为用户到达。planNotice 查询返回 result 分支。investment-assistant/history 的 rows、nextCursor、coverage、wholeHistoryComplete 与此流水独立。
- 锁页或鉴权失败先停用敏感视图。lock/status 的 role 可能为 edit、view 或 null。敏感修改由受信编辑设备、当前编辑口令与相应用途验证。lock/forgot 返回 ticket、expiresIn、resendAfter 和 deliveryStatus。lock/otp-delivery 查询票据，lock/verify-code 携带同一 purpose、ticket、code，取 otpToken。重置口令流程另有 resetToken。新设备还要保持同一 fp。私密通道不可用不回退公共通道。
- GET settings/feishu 返回脱敏 public、private、pending、requiresOtp、revision。save 或 disable 在原主实例按当前版本及原身份校验。私密候选 awaiting_confirmation 仍需按最新 revision、候选 ticket 和验证码另行 confirm，saved 才算保存。网关 accepted 与终端送达分开。test、probe、验证码与候选验证均可能实发，不得自动执行。
- GET research/evidence-workbench 必须指定 mode。templates、model-status 可独立读取。replay 限 symbol、runId、asOf、window、board，窗口为 7、14 或 30。evidence-gaps 的 include=similar 还需绑定有效 runId 和 asOf。写模板用 action=save-template、raw、requestId、expectedRevision。HTTP 层请求上限 8192 字节。不要为展示研究结果自动触发耗费性计算。

## 复核方式

`python3 apis.py <本地仓库路径> <仓外输出目录>`。需要现有 Git 对象与带内置 Acorn 的 Node 运行时，脚本不执行应用源码，不启动服务，不安装依赖。默认按上方后台 SHA 与冻结页生成。可另给 `--backend <提交SHA>` 重建新版本清单，变动后的人工语义说明需随源码复核。覆盖范围是 V6_BO/server.js 的 handle 函数及其已挂载 /api/ 子处理器。独立运维网关、静态资源、离线命令与历史副本不属于本表。原 117 项、天枢 40 卡与 80 项 452 条验收按各自编号保留，不能相加。


## #1125 原 40 张卡片与后台功能

编号、标题和优先级取自冻结页 CARDS。表中路径省略 /api/ 前缀。所列为对应接口与最小调整建议，不表示页面已逐项调用。行号均指冻结的 tianshu.html。

|原编号|功能与定位|对应后台|消费差异与建议|
|---|---|---|---|
|C01 · P0|刷新与时点状态胶囊<br>1996,2340,2739–2804|`state`<br>`diag`|按 marketClock.trading 与快照日控制轮询。行情年龄取有效 quoteAt，收到 HTTP 只更新 receivedAt。勿将刷新倒计时当报价年龄。|
|C02 · P0|市场脉冲<br>2127–2143|`state`<br>`mobile-digest`|用 dashboard.indices、dashboard.mood、snapshotDay。移除 live 的 MOCK.forms 和缺数转零，保留有据的 0。|
|C03 · P0|机会池（七池）<br>2102–2165,3026–3053|`quant-picks`<br>`auction-resonance`<br>`intraday-strong`<br>`wash-trend`<br>`preseal`<br>`shortline`<br>`v6/matches`|分接口解析。短线取 candidates，六规则按 nextCursor 翻页，命中依据取 hit。locked、计算中、读失败或快照未就绪均不能显示扫描后零命中。|
|C04 · P0|竞价复盘<br>990,1948,2242|`auction-log`<br>`auction-review`<br>`review-detail`|用竞价历史及 code、date 查询 signal 和 outcome。次日选股复盘的日聚合不能代替竞价逐股证据。|
|C05 · P0|全局搜索<br>2203–2215,3096|`search`|q 经 URLSearchParams 构造。items 至多 15 条。仅用于检索，未知价和涨幅允许 null，不覆盖原选股证据。|
|C06 · P0|个股详情<br>2105–2121,2171–2203,3118,3190–3212|`analyze`<br>`kline`<br>`kline-marks`<br>`stock-news-risk`|保留同股不同上下文，K线按 nextEnd 补页。price、pct 为 null 时禁调 toFixed。brief 与 wash 不得覆盖冻结理由。|
|C07 · P0|自动推送偏好与实发<br>2273–2314,2382–2444,2609,2864,3272–3298,3986|`config`<br>`holdings`<br>`fast-stock-moves/watch`<br>`investment-assistant`|助理开关仅控制相应业务。采用编辑起点 revision、typed patch 及服务端回读，静音读 muted。取消前端互斥删除，禁把量比等条件存为普通关注。|
|C08 · P0|持仓资产簿<br>2221,2374,3420|`holdings`<br>`holdings/ops`|申报估值可取 view=declared，读 items、summary 和 cfg。缺价、成本或未完成估值不算收益。持仓、风险、偏好可共用一次估值读取。|
|C09 · P0|风控巡检<br>2232,2458,3439–3447|`holdings`<br>`risk-workbench`<br>`risk-workbench/alerts`|显示 summary.capital、positionPct 与 cfg.maxPosPct。GET 仅查状态，移除固定一项告警。主动巡检 POST action=check 可能实发，不能自动调用。|
|C10 · P0|模拟盘<br>2238,3439|`paper`<br>`paper/ledger`<br>`paper/execution-score`<br>`paper/execution-report`|sim 当前返回 null。模拟账务需取 paper.pool、paper.pre，分别显示。申报持仓不能补模拟账本。导航不执行账户写操作。|
|C11 · P0|推送记录与回执<br>2258–2269,2449,3394–3411|`push-log`<br>`investment-assistant/history`<br>`test-push`|取 log、deliveryStatus、deliveryLabel 和 receiverConfirmed。自检只在 ok 为 true 且 gatewayStatus 为 accepted 时可报网关受理。|
|C12 · P0|检测中心<br>2316–2327,2464,3451–3492|`diag`|展开 backoff、dayGuard、financial、notificationArchive。新检查按键替换旧说明和状态。诊断 ok=false 保留错误体供展示。|
|C13 · P0|身份与访问<br>2478,2556|`lock/status`<br>`lock/unlock`<br>`lock/trust`|身份以 role 为准，移除固定人名。edit 角色与受信设备不同。沿原入口登录和清理会话，退出后清空私有视图与在途请求。|
|C14 · P0|口令安全（修改密码）<br>2491–2504,3527–3559|`lock/change`<br>`lock/forgot`<br>`lock/otp-delivery`<br>`lock/verify-code`|已受信编辑设备核验当前编辑密码。用途 change-password，验证码只认对应 ticket 和 otpToken。编辑密码改变后处理旧票失效。|
|C15 · P0|设备授权与管理<br>2506–2541,3563–3608|`lock/devices`<br>`lock/pending-list`<br>`lock/pending-approve`<br>`lock/revoke`<br>`auth/code`|真实变更禁止显示模拟确认或模拟回执。撤销按 id，审批按 req。prune 不依赖某个设备 id。获取授权码前校验角色并确认。|
|C16 · P0|找回手机<br>2543–2555|`lock/phone`<br>`lock/bind-phone`<br>`lock/forgot`<br>`lock/verify-code`|绑定或改绑用 bind-phone 验证用途。只显示 masked，ownershipVerified=false。当前有适配函数，未见改绑表单调用。|
|C17 · P1|板块主线与指数<br>2128,2140,2341|`state`<br>`decision-sector-context`<br>`reference-indexes`|保留原数据日、指数来源及行业统计范围。sectors[].mainInflow 未知保留空值。两融说明取 external.items.margin.note。|
|C18 · P1|ETF 及大资金<br>1015,2560|`research/deep/capital-policy`|编辑专用。读取 result，来源日期及缺口按原值展示，研究结论不发信号。已声明函数不代表卡片有调用。|
|C19 · P1|政策事件与新闻公告<br>1019,2564|`research/news-evidence`<br>`stock-news-risk`|公告按 symbol、asOf、offset、limit 分页，保留 retrievalCoverage。区分证据不可用与未发现风险。|
|C20 · P1|策略竞争<br>2565,3644–3662|`strategy/dashboard`<br>`reference-strategy-stats`<br>`reference-strategy-research`|仪表盘和归属统计走专用读口，四体系研究须显式提交。通用 evidence-workbench 无法替代策略结果。|
|C21 · P1|AI 研究与因子<br>2566,3644–3662|`research/agent-status`<br>`research/public-factors`<br>`research/learning-runtime`|先读取能力与状态。公开因子计算是编辑 POST，不由浏览卡片触发。未配置模型时保留原状态。|
|C22 · P1|历史回测<br>2567,3644–3662|`backtest`<br>`backtest/result`<br>`research/paper-account`|启动为编辑 POST，结果读 pending、empty、error、recordedAt。未发现停止后台回测路由，取消客户端请求不能显示任务已停止。|
|C23 · P1|复盘进化与学习<br>2242,3648|`decision-center/pick-review`<br>`learn-status`<br>`learnall-status`<br>`learn-fused`|只读学习用 GET，复盘按 rows[].windows[].days 取 changePct。复盘记账与处理到期证据分开。|
|C24 · P1|研究档案<br>2568,3649|`research/workspace`<br>`research/shortline`<br>`research/evidence-workbench`|阅读、比较、导出复用 workspace。写入按对应版本及请求编号，模板单独处理。区分正式、演示与自定义研究账本。|
|C25 · P1|通知路由与通道<br>2449,3394–3416|`settings/feishu`<br>`config`<br>`test-push`|专用通道接口执行身份核验和私密候选阶段确认。test-push 是真实私密发送。当前通道变更按钮仅说明流程。|
|C26 · P1|数据采集与研究证据<br>2569,3650|`research/stock-observation-status`<br>`research/stock-observations`<br>`research/stock-memory`<br>`research/observe-stock`<br>`research/public-sectors`<br>`research/sector-capture-relations`<br>`research/eastmoney-breadth`<br>`research/decision-pipeline`<br>`research/import-workbook`|先查状态、档案与记忆。采集、研究执行和导入由用户显式触发。不要将阅读页面当作启动采集的信号。|
|C27 · P2|权威账本<br>2575,3665|`research/order-account`<br>`paper/ledger`|研究账户读取用 action=read 或 audit。模拟账本可只读 GET。配置、结算与模拟指令必须独立确认。|
|C28 · P2|风险证据导入<br>2581,3666|`research/order-account`|按 risk-evidence-status、preview-risk-evidence-import、import-risk-evidence-batch 区分。批次提交需匹配预检身份、证据列表和版本。|
|C29 · P2|36 规则<br>2570,3667|`research/strategy36`<br>`research/strategy36/observe`|GET 读 catalog，显式 POST 评估或观察。不修改正式策略、权重与阈值。|
|C30 · P2|自适应与完整实验<br>2571,3668|`research/adaptive-latest`<br>`research/adaptive-market`<br>`research/complete-run`|先读最新状态及 stale。实验是显式任务。未发现通用实验取消路由，超时后结果未知。|
|C31 · P2|缓存磁盘实验<br>2582,3669|`research/cache-scan`<br>`research/cache-ledger`<br>`research/disk-save`<br>`research/disk-scan`<br>`research/disk-ledger`<br>`research/history-refresh`|分离内存与磁盘，显式 codes、limit，显示 skipped 及 verifiedLive。不在导航时补采或写盘。|
|C32 · P2|模型运行与容量检测<br>2583,3670|`research/learning-runtime`<br>`research/agent-status`<br>`research/capabilities`|用专门的运行、进程、容量读口。POST 仅允许显式 probeModel=true。不能以 diag 代替。|
|C33 · P2|系统就绪与版本<br>2584,3671|`system/readiness`<br>`lock/status`|编辑读取 result。appVer 仅版本串，不能证明运行进程与源码一致。前端无权限时不可用。|
|C34 · P2|受控源码<br>2577,3672|`source`<br>`source-all`|受控源码为高风险编辑功能。仅按白名单读取，不能把页面浏览当作保存或发布授权。|
|C35 · P2|发布收件箱<br>2578,3673|`release/requests`<br>`release/command`<br>`release/update`<br>`release/publish`|只读区只查请求与队列，写请求及发布独立授权。未接线不代表发布完成。|
|C36 · P2|外观与本机偏好<br>3636|—|仅本机外观，无后台请求。|
|C37 · P0|决策中心与每日选股复盘<br>2133,2242,2374|`decision-center`<br>`decision-center/pick-review`<br>`decision-center/account-summary`|决策看 cards、conclusions、qualityByCode 与证据，选股复盘单独编辑可见。按 freezeHash 关联，不用现价回填。|
|C38 · P0|机会雷达与异动盯盘<br>2133,2423|`state`<br>`opportunity-radar`<br>`opportunity-radar/receiver`<br>`fast-stock-moves`<br>`fast-stock-moves/watch`|读取 opportunityRadar.items、scanProgress 与接收设置，替换固定空数组。已读与关注有独立 revision，不能代替订阅、推送或回执。|
|C39 · P1|投资助手<br>2572,3651|`investment-assistant`<br>`investment-assistant/history`|读取 preferences、deliveryReadiness、runtime、historyCoverage。投递历史有范围限制，不将空表标为从未发送。|
|C40 · P1|证据工作台与深度研究<br>2573,3652|`research/evidence-workbench`<br>`signals/evidence`<br>`close-review-evidence`<br>`research/automatic-evidence`<br>`research/deep`|按来源分开查证。query.mode 选择模板、反馈或模型状态，工作台不能代替历史信号和收盘原档。|

## 全部 HTTP 路由

表中省略前缀 `/api/`。A 为登录或独立校验流程，V 为已授权查看，M 为按角色投影或分操作控制，E 为编辑，T 为受信编辑及敏感校验，S 为同步专用。所列角色是集成边界，细分校验以服务器为准。星号表示当前分支没有直接列出该方法，由独立处理器校验或按业务约定选择，不用于推断服务端拒绝其他方法。

输入列中 ? 表示查询参数，{} 表示 JSON 正文。字段为跨分支可见键并集，不能一次全部提交。响应列为主要字段，动态字段、证据对象及分支错误需结合所列源码行、委托模块和前文的条件说明。[API.json](API.json) 另含 action 取值、处理模块、原 117 项编号、历史表单定义与 #1125 路径声明位置。冻结页全部 32 条路径有消费字段类型说明，见 consumerFields 和 consumerTypes，按响应分支取值。主快照与移动摘要的直接投影键见 projectedKeys。

|方法|路径|权限|功能|输入|响应字段|server.js 行|
|---|---|---|---|---|---|---|
|GET＊|`records`|E|云档案CAS|—|ok revision records writeContract readOnly accountRecoveryVerified|[24204](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24204)|
|POST＊|`records`|E|云档案CAS| {} name title author content expectedRevision requestId|ok revision appliedRevision reused writeContract|[24204](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24204)|
|GET＊|`records/receipts/{requestId}`|E|云档案回执|—|ok receipt writeContract accountRecoveryVerified|[24204](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24204)|
|POST＊|`client-error`|A|前端异常上报| {} msg stack where ua url|ok|[24297](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24297)|
|GET＊|`diag`|V|数据源诊断与投递存档状态|—|ok at ts backoff dayGuard financial notificationArchive|[24314](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24314)|
|POST|`test-push`|E|私密飞书实发自检|—|ok time detail gatewayStatus mask channel tip|[24318](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24318)|
|GET＊|`settings/feishu`|T|通道设置、验证及私密候选确认|—|ok revision requiresOtp public private diagnostics continuity pending stage gatewayStatus testedChannel|[24357](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24357)|
|POST＊|`settings/feishu`|T|通道设置、验证及私密候选确认| {} channel action expectedRevision webhook secret oldPassword otpToken recoveryCode ticket code|ok revision requiresOtp public private diagnostics continuity pending stage gatewayStatus testedChannel|[24357](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24357)|
|POST|`feishu/probe`|E|公共飞书探测| {} webhook secret|ok mask detail tip desc|[24362](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24362)|
|POST|`push-note`|E|手动推送| {} text title private force|ok time len force|[24382](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24382)|
|POST|`release/sync-box`|S|发布请求同步| {} requests|ok count at|[24427](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24427)|
|GET＊|`release/requests`|E|发布请求读取|—|ok date count requests syncedAt lastRelease onlineVer|[24442](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24442)|
|POST|`release/update`|E|请求状态变更| {} file stage detail|ok file stage detail|[24468](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24468)|
|POST|`release/publish`|E|发布排队| {} files|ok queued count dedup existingId note checkResult|[24499](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24499)|
|GET＊|`release/command`|E|命令队列|—|ok pending status queue files at from force id|[24569](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24569)|
|POST|`release/command/status`|S|发布状态写回| {} id status result|ok status|[24591](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24591)|
|POST|`release/command/clear`|S|发布指令归档| {} id|ok|[24610](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24610)|
|POST|`news-digest`|E|新闻汇总| {} holiday|ok holiday dates label archived|[24628](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24628)|
|POST|`scan-now`|E|即时扫描| {} dry sim simGap|ok sim sent fired blocked preview diag|[24699](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24699)|
|GET|`learn-status`|E|学习状态与重算|—|ok status total voided resolved pending samples ran seeded|[24799](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24799)|
|POST|`learn-status`|E|学习状态与重算| {} force seed limit|ok status total voided resolved pending samples ran seeded|[24799](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24799)|
|GET|`push-log`|E|推送流水与计划回溯|? planNotice n only|ok result replica count sentToday shown log gov|[24819](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24819)|
|GET|`nextplan`|E|次日计划|—|ok date applyDate time cand universeN missKline plan text message|[24859](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24859)|
|POST|`nextplan`|E|次日计划|—|ok date applyDate time cand universeN missKline plan text message|[24859](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24859)|
|GET|`myrules`|E|个人规则|—|ok date time count scanned items all|[24881](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24881)|
|POST|`myrules`|E|个人规则|—|ok date time count scanned items all|[24881](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24881)|
|GET|`trend-scan`|E|趋势扫描|—|ok items prog basis|[24933](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24933)|
|POST|`trend-scan`|E|趋势扫描| {} n|ok pending note|[24897](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24897)|
|GET|`steady-up`|E|连阳扫描|—|ok items basis|[24982](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24982)|
|POST|`steady-up`|E|连阳扫描| {} n|ok pending note|[24938](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24938)|
|GET|`ztpre`|V|涨停前形态|—|ok n baseZt rules prog items basis|[24976](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24976)|
|POST|`ztpre`|E|涨停前扫描| {} n|ok ingest scan items|[24958](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24958)|
|POST|`kline-backfill`|E|日线补齐| {} n|ok pending prog note|[24986](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L24986)|
|GET|`auction-log`|V|竞价历史|? n|ok count items|[25009](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25009)|
|GET|`auction-review`|V|竞价复盘|? code date|ok code date signal outcome sigDay|[25025](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25025)|
|GET|`decision-sector-context`|V|交易日板块联动|? date|ok rows canTrade|[25045](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25045)|
|GET|`selection-command/context`|M|选股条件与决策背景|? view day financials days|ok day until byCode financialByCode researchOnly canTrade status days expectedDays flowHistory|[25053](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25053)|
|GET|`kline`|V|日K与指定日分钟线|? code period day end n|ok code name rows n asOf hasMore nextEnd offlineTheme ma dataQuality|[25076](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25076)|
|GET|`review-detail`|V|复盘详情|? code date|ok code date name auction nextDayK|[25112](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25112)|
|GET|`kline-marks`|M|K线标注|? code date|ok code name asOf replica canSeePaper syncedAt algo flow flowWhy wash focus paper paperHidden|[25124](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25124)|
|GET|`search`|V|代码名称检索|? q|ok items|[25183](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25183)|
|GET|`analyze`|M|个股分析|? code|ok code name price pct asOf ma algo flow flowWhy wash brief paper paperHidden|[25224](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25224)|
|GET|`stock-news-risk`|V|新闻风险|? code|ok code schemaVersion status canRecommend matches reason scope|[25234](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25234)|
|POST|`quote-cross-check`|E|个股报价交叉核验|? code|ok code mode ifindResearch ifindProbe|[25241](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25241)|
|GET|`smallyang`|E|小阳线|? n|ok time scanned klineOk steady jumpy items|[25251](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25251)|
|GET|`learnall-status`|E|全量学习状态|—|ok ver n hits hitsZt rate rateZt buckets updatedAt lastDay days codes labelThr kline rulesUp3 rulesZt|[25290](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25290)|
|GET|`learn-fused`|E|融合学习报告|—|ok report emp la cache|[25327](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25327)|
|POST|`learnall-ingest`|E|学习入库|—|ok pending note|[25343](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25343)|
|POST|`review-digest`|E|复盘汇总| {} dry|ok pending dry note|[25356](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25356)|
|POST|`auction-strong`|E|竞价强势| {} dry top|ok sent top validCount strong auctionTime preview pending note|[25468](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25468)|
|POST|`auction-digest`|E|竞价汇总| {} dry|ok readyCount strong sectors ztInfers leader auctionTime sent|[25515](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25515)|
|GET＊|`stream`|M|SSE实时通知|? dev dname|text/event-stream|[25552](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25552)|
|GET＊|`devices`|E|当前在线设备|—|ok time edit view items groups ips|[25599](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25599)|
|GET＊|`sync/export`|E|私有导出|—|ok readOnly ts appVer files|[25614](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25614)|
|GET＊|`lock/status`|A|身份状态|—|hasPassword hasViewPassword local role hasBoundPhone boundPhone appVer pushRole feishuReady gen viewGen viewIdleHours|[25632](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25632)|
|GET＊|`heartbeat`|A|实例心跳|? role|ok role|[25643](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25643)|
|POST|`lock/setup`|A|初始化身份| {} role password currentPassword otpToken|ok readOnly role note code token|[25648](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25648)|
|POST|`lock/unlock`|A|解锁| {} password role fp name otpToken|ok role token deviceToken note needViewSetup needSetup|[25710](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25710)|
|POST|`lock/change`|T|口令变更| {} role password currentPassword newPassword otpToken|ok readOnly role unchanged note code token|[25764](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25764)|
|GET|`lock/pending-status`|A|申请状态|? req|ok state token role|[25983](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L25983)|
|POST|`lock/pending-list`|E|待审设备|—|ok list stats recent|[26010](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26010)|
|POST|`lock/pending-approve`|E|批准或拒绝| {} req allow|ok state name|[26030](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26030)|
|POST|`lock/forgot`|A|私密验证发起| {} purpose phone authCode password fp|ok ticket expiresIn resendAfter deliveryStatus deliveryChannel note|[26074](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26074)|
|POST|`lock/otp-delivery`|A|验证码投递状态| {} purpose fp ticket|ok deliveryStatus expiresIn|[26103](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26103)|
|POST|`lock/verify-code`|A|验证码校验| {} purpose fp ticket code|ok otpToken expiresIn resetToken|[26109](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26109)|
|POST|`lock/reset-pwd`|A|找回重置| {} resetToken recoveryCode newPassword kick fp name|ok code role token deviceToken kicked keptDevices note|[26115](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26115)|
|POST|`lock/bind-phone`|T|更改找回标识| {} action phone password currentPassword otpToken|ok bound masked ownershipVerified note|[26210](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26210)|
|GET|`lock/phone`|A|绑定状态（编辑可见掩码）|—|ok bound masked ownershipVerified|[26227](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26227)|
|POST|`lock/trust`|A|设备信任| {} password name role fp otpToken|ok role deviceToken token|[26230](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26230)|
|GET|`lock/devices`|E|授权设备与清理|—|ok readOnly items groups ips viewIdleHours viewIdleSoon|[26256](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26256)|
|POST|`lock/devices`|E|授权设备与清理| {} action days|ok readOnly removed note|[26313](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26313)|
|POST|`lock/revoke`|E|撤销授权| {} id|ok readOnly revoked|[26279](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26279)|
|POST|`auth/code`|E|创建设备授权码| {} role|ok code role expMin|[26374](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26374)|
|POST|`auth/redeem`|A|兑换设备授权码| {} code name fp otpToken|ok role deviceToken token|[26424](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26424)|
|GET＊|`research/evolution`|E|演进研究|? symbol asOf horizon export|ok result|[26463](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26463)|
|POST＊|`research/evolution`|E|演进研究| {} action requestId expectedRevision value symbol asOf horizon|ok result|[26463](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26463)|
|GET＊|`research/shortline`|E|短线研究档案|—|ok result|[26480](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26480)|
|POST＊|`research/shortline`|E|短线研究档案| {} revision action payload|ok result|[26480](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26480)|
|GET＊|`research/evidence-workbench`|E|证据工作台|? mode symbol runId asOf window board include|ok result|[26492](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26492)|
|POST＊|`research/evidence-workbench`|E|证据工作台| {} action + 模板/解释/反馈参数|ok result|[26492](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26492)|
|GET|`participation-lifecycle`|E|参与计划、偏好与回执|—|ok result|[26501](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26501)|
|POST|`participation-lifecycle`|E|参与计划、偏好与回执| {} action requestId expectedRevision candidateKey shares planId reason positionId muted locked settings deliveryId receiptId receivedAt confirmed|ok result|[26501](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26501)|
|GET|`research/manual-loop`|E|手工执行档案|—|ok result|[26563](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26563)|
|POST|`research/manual-loop`|E|手工执行档案| {} action + 执行记录对象|ok result|[26563](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26563)|
|GET|`research/workspace`|E|研究工作区|? symbol runId compareId screenId asOf offset experimentOffset limit status minScore export|ok result|[26581](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26581)|
|POST|`research/workspace`|E|研究工作区| {} action requestId symbol provider nativeEvidence runId prediction problemId expectedRevision evidence hypothesis validUntil value name revision|ok result|[26581](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26581)|
|POST|`research/strategy36/observe`|E|36策略观察| {} symbol provider historyDays config|ok result|[26625](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26625)|
|GET|`research/strategy36`|E|策略目录与评估|—|ok catalog|[26645](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26645)|
|POST|`research/strategy36`|E|策略目录与评估| {} stock asOf config|ok result|[26645](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26645)|
|GET|`research/news-evidence`|E|新闻证据|? asOf offset symbol limit|ok result status|[26658](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26658)|
|POST|`research/order-account`|E|研究账户与风控证据| {} accountId action initialCash order riskContext orderId eventId quote query evidenceList expectedRevision evidence configuration settlement pagination state reason acknowledge|ok paperOnly verifiedLive brokerConnected result|[26675](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26675)|
|GET|`research/stock-observation-status`|E|个股观察任务|—|ok enabled running researchOnly canTrade|[26709](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26709)|
|GET|`research/public-sectors`|E|板块存档与采集|—|ok result|[26718](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26718)|
|POST|`research/public-sectors`|E|板块存档与采集| {} boards|ok result|[26718](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26718)|
|POST|`research/observe-stock`|E|个股采集| {} symbol provider historyDays includeContext sectorCode|ok result|[26728](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26728)|
|GET|`research/stock-observations`|E|个股原观察|? symbol provider|ok result|[26728](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26728)|
|POST|`research/sector-capture-relations`|E|板块关系| {} sectorIds|ok result|[26728](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26728)|
|POST|`research/linked-intelligence`|E|联动研究| {} 联动证据对象|ok result archive|[26748](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26748)|
|GET|`research/stock-memory`|E|个股记忆|? symbol|ok result archive|[26748](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26748)|
|POST|`research/public-context`|E|公共资料采集| {} symbol date sectorCode historyDays|ok result archive|[26748](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26748)|
|GET|`signals/evidence`|E|信号证据|? code date id limit|ok schemaVersion canTrade records total|[26771](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26771)|
|GET|`risk-workbench`|E|风控证据|? account code|ok result locked readOnly|[26783](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26783)|
|POST|`risk-workbench/alerts`|E|风险提醒状态|? account code {} action accountId accountEpoch rootCauseId classification mutedUntil expectedRevision|ok result locked readOnly|[26783](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26783)|
|GET＊|`research/deep`|E|深度研究|—|ok result|[26805](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26805)|
|GET＊|`research/deep/acceptance`|E|研究验收读取|—|ok result|[26805](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26805)|
|GET＊|`research/deep/capital-policy`|E|ETF份额与政策|—|ok result|[26805](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26805)|
|POST＊|`research/deep/evidence`|E|导入研究证据| {} requestId revision type + 材料|ok result|[26805](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26805)|
|POST＊|`research/deep/alternatives`|E|冻结方案| {} requestId revision horizonDays selectedId alternatives|ok result|[26805](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26805)|
|GET|`research/risk-center`|E|风险中心|? advanced|ok result|[26828](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26828)|
|GET|`research/learning-runtime`|E|学习运行状态|—|ok result|[26859](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26859)|
|POST|`research/learning-runtime`|E|学习运行状态| {} probeModel|ok result|[26859](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26859)|
|GET|`research/agent-status`|E|研究进程状态|—|ok agent catalog|[26878](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26878)|
|POST|`research/import-workbook`|E|工作簿导入| {} 已解析工作簿对象|ok result|[26886](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26886)|
|POST|`research/public-factors`|E|公开因子| {} 公开因子数据对象|ok result|[26896](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26896)|
|GET|`research/adaptive-latest`|E|最新自适应报告|—|ok status revision reportFingerprint asOf ageDays maxAgeDays stale sourceStatus result|[26904](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26904)|
|POST|`research/adaptive-market`|E|自适应市场分析| {} 市场研究数据对象|ok result|[26916](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26916)|
|POST|`research/complete-run`|E|组合研究| {} history calendar paperConfig snapshots pythonEvidence|ok result|[26924](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26924)|
|GET|`research/paper-account`|E|历史模拟账户|? accountId|ok empty account report updated reconciliation|[26931](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26931)|
|POST|`research/paper-account`|E|历史模拟账户| {} accountId action history config|ok empty account report updated reconciliation|[26931](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26931)|
|GET|`research/capabilities`|E|研究能力与历史覆盖|—|ok verifiedLive capabilities memoryKlineCount diskKlineCountAtMost100 diskError note|[26957](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26957)|
|POST|`research/disk-save`|E|日K缓存存盘| {} codes|ok saved skipped verifiedLive|[26971](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26971)|
|POST|`research/disk-scan`|E|磁盘扫描| {} codes|ok verifiedLive provenance selected skipped result|[26971](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26971)|
|POST|`research/disk-ledger`|E|磁盘账本| {} codes|ok verifiedLive provenance selected skipped result|[26971](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26971)|
|POST|`research/history-refresh`|E|历史补采| {} codes|ok verifiedLive source retrievedAt requested success accepted rejected warning|[26994](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L26994)|
|POST|`research/cache-scan`|E|内存扫描| {} limit codes|ok selected accepted skipped verifiedLive provenance warning result|[27014](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27014)|
|POST|`research/cache-ledger`|E|内存账本| {} limit codes|ok selected accepted skipped verifiedLive provenance warning result|[27014](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27014)|
|POST|`research/scan`|E|研究数据扫描| {} stocks market start end initialCash topN holdDays feeBps slippageBps sellTaxBps lotSize tradingDates strictHistoricalStatus maxParticipationPct minPriorTurnover maxDrawdownPausePct maxDailyLossPausePct feeSchedules riskPolicy universeHistory settlements|ok verifiedLive provenance warning result|[27041](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27041)|
|POST|`research/ledger`|E|研究账本推演| {} stocks market start end initialCash topN holdDays feeBps slippageBps sellTaxBps lotSize tradingDates strictHistoricalStatus maxParticipationPct minPriorTurnover maxDrawdownPausePct maxDailyLossPausePct feeSchedules riskPolicy universeHistory settlements|ok verifiedLive provenance warning result|[27041](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27041)|
|GET|`holdings`|E|申报持仓、估值、阈值与巡检|? view|ok items summary cfg allTags level time valuationStatus recordKind userConfirmed brokerVerified pnlBasis holdingPeriodKnown canTrade|[27076](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27076)|
|POST|`holdings`|E|申报持仓、估值、阈值与巡检| {} action item code data capital cfg codes remote locked muted tags|ok msg muted fired time|[27087](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27087)|
|GET|`holdings/ops`|E|持仓操作流水|? n|ok ops snapshots count|[27145](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27145)|
|POST|`holdings/restore`|E|持仓恢复| {} file|ok msg|[27153](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27153)|
|GET|`source`|E|白名单源码|? file|ok file content|[27162](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27162)|
|POST|`source`|E|白名单源码| {} file content|ok file time|[27170](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27170)|
|GET|`source-all`|E|源码导出|—|ok count size source|[27206](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27206)|
|GET|`srcpkg`|V|源码包元数据|—|ok has ver name size time|[27231](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27231)|
|POST|`srcpkg`|E|源码包写入| {} b64 ver name|ok sent url note|[27236](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27236)|
|GET＊|`similar`|M|相似标的|? force|ok time items freshness lastTime gate stats|[27248](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27248)|
|GET＊|`shortline`|V|短线周期与候选|—|strongPositiveRate cycle timing candidates generatedAt marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27274](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27274)|
|POST|`research/eastmoney-breadth`|E|市场广度|—|ok verifiedLive|[27286](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27286)|
|POST|`research/live-market`|E|研究行情| {} scores scoreSource scoreDate minCoverage|ok candidateInputScope verifiedLive|[27295](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27295)|
|POST|`research/decision-pipeline`|E|决策研究| {} scores scoreSource scoreDate minCoverage|ok candidateInputScope|[27318](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27318)|
|GET|`research/automatic-evidence`|E|自动证据|? symbol|ok result reuse|[27338](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27338)|
|POST|`research/rule-comparison`|E|规则比较| {} scores myrulesInput baziInput pythonResult|ok analysis verifiedLive note|[27366](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27366)|
|POST|`research/observed-regime`|E|已观察环境| {} snapshot scores scoreSource scoreDate minCoverage|ok verifiedLive analysis note|[27387](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27387)|
|POST|`reference-strategy-research`|E|参考策略研究| {} history snapshots pythonEvidence splitDay|ok research note|[27411](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27411)|
|GET＊|`reference-strategy-stats`|V|策略统计|—|ok items|[27437](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27437)|
|GET＊|`strategy/dashboard`|V|策略看板|—|ok code updatedAt market regime items evidence|[27447](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27447)|
|GET|`close-review-evidence`|E|收盘证据|? list date retained|ok needAuth latestDay recentDays archivedDays result archived|[27488](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27488)|
|GET|`system/readiness`|E|系统就绪度|—|ok result|[27522](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27522)|
|GET|`opportunity-radar/receiver`|V|雷达已读与关注|? day|ok locked result|[27528](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27528)|
|POST|`opportunity-radar/receiver`|V|雷达已读与关注|? day {} action revision items preferences focus|ok locked result|[27528](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27528)|
|GET|`opportunity-radar`|M|雷达研究与设置|? view day fromDay code until step|ok locked frame result groups|[27541](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27541)|
|POST|`opportunity-radar`|E|雷达设置更新| {} action revision watch id feedback code day|ok locked frame result groups|[27541](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27541)|
|GET＊|`state`|M|行情主状态|—|dashboard now trading snapshotDay marketClock marketRecovery sectors external opportunityRadar exchangeListing auction auctionObservations dabanke intradayDiscoveries indexChannels snapshotSchemaVersion sessionRole closeSession systemReadiness configRevisionHint learningRevision pushLogRevision isSnapshot snapshotRetained snapshotCapturedAt snapshotSource canTrade stocksAt stocksAgeSec sectorsAt sectorsAgeSec sectorsDay fastStockMoves|[27583](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27583)|
|GET|`decision-center/pick-review`|E|选股复盘与冻结版本|? day revision code asOf caseOffset caseLimit caseCode caseCategory|ok result|[27586](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27586)|
|GET|`decision-center/account-summary`|E|账户概要|—|ok summary|[27605](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27605)|
|GET|`decision-center`|M|决策中心与扫描阶段|? scanCode scanDay|ok cards authority schemaVersion calculatedAt ruleVersion ruleFingerprint resonanceByCode conclusions qualityByCode evidenceByCode approvedFactorRanking authorityNote code day stage finishedAt poolFunds fundsArchive|[27629](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27629)|
|GET|`decision-center/visuals`|M|决策证据图|? code section day|ok day authority radar|[27662](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27662)|
|POST＊|`decision-center/feedback`|E|决策反馈| {} revision day proposalFingerprint|ok revision result|[27675](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27675)|
|GET|`decision-center/research`|E|决策研究|—|ok result|[27680](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27680)|
|GET|`fast-stock-moves`|M|快速异动|—|schemaVersion servedAt trading isSnapshot fastStockMoves providerLimits|[27692](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27692)|
|GET|`fast-stock-moves/watch`|E|自选监控|—|ok items limit|[27702](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27702)|
|POST|`fast-stock-moves/watch`|E|自选监控| {} code enabled condition|ok items limit|[27702](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27702)|
|GET＊|`reference-indexes`|V|指数参照|—|ok source asOf asOfKind crossValidated items missing|[27719](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27719)|
|GET＊|`mobile-digest`|M|移动摘要|—|dashboard now trading ready isSnapshot snapshotDay stocksAt stocksAgeSec mood auction ztPool marketRecovery snapshotSchemaVersion sessionRole marketClock closeSession systemReadiness configRevisionHint learningRevision pushLogRevision|[27762](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27762)|
|GET|`v6/matches`|V|六规则快照分页|? limit cursor|ok source scope completeForScope liveCertified coverage snapshotId asOf totalScanned totalStocks totalSignals offset limit items hasMore nextCursor|[27775](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27775)|
|GET＊|`quant-picks`|M|量化候选|? force max board|items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27781](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27781)|
|POST|`quant-picks`|E|量化强制重算|? force max board|items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27781](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27781)|
|GET＊|`auction-resonance`|M|竞价共振|? force max board|items count note sentinel auctionObservations marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27799](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27799)|
|POST|`auction-resonance`|E|竞价强制重算|? force max board|items count note sentinel auctionObservations marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27799](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27799)|
|POST＊|`admin/enrich-industry`|E|行业补充写入|—|locked ok n sample note|[27820](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27820)|
|GET＊|`admin/industry-file`|E|行业表|—|locked empty|[27836](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27836)|
|GET＊|`preseal`|E|封板前哨|—|day sealedN preN preRate items note marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27842](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27842)|
|GET＊|`intraday-strong`|M|盘中强势|? force max board|items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27848](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27848)|
|POST|`intraday-strong`|E|强制刷新盘中强势|? force max board|items count total note sentinel marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27848](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27848)|
|GET＊|`wash-trend`|E|洗盘趋势|? force max board|items count total note boardFallback marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27862](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27862)|
|POST|`wash-trend`|E|洗盘趋势|? force max board|items count total note boardFallback marketFrozen isSnapshot snapshotRetained snapshotDay freezeUnavailable canTrade canNotify|[27862](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27862)|
|GET＊|`abnormal-move`|E|涨幅异动|? force max|locked note count total items|[27883](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27883)|
|POST|`abnormal-move`|E|涨幅异动|? force max|locked note count total items|[27883](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27883)|
|POST|`refresh`|M|模块刷新| {} module tradeDate|ok readOnly marketFrozen note module errors skipped cached reviewVerification time|[27894](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L27894)|
|GET|`paper/orders/offline`|E|离线模拟指令|—|ok data|[28023](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28023)|
|POST|`paper/orders/offline`|E|离线模拟指令| {} 离线模拟指令对象|ok data|[28023](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28023)|
|GET|`paper/ledger`|E|模拟账务|—|ok ts paper|[28036](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28036)|
|GET|`paper/conditional-orders`|E|模拟条件单|—|ok replica engine|[28050](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28050)|
|GET|`paper/execution-score`|E|模拟执行评分|? date|ok replica paper note day dailyReport reportHistory checklist reportRuntime observer|[28058](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28058)|
|GET|`paper/execution-report`|E|模拟执行报告|? date|ok replica dailyReport note day reportHistory runtime|[28091](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28091)|
|GET|`paper`|E|模拟账户操作|—|ok ts appVer paper|[28104](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28104)|
|POST|`paper`|E|模拟账户操作| {} account action orderId expectedRevision planId requestId code day decisionId amount|ok msg plan reused enabled changed notes|[28109](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28109)|
|GET|`investment-assistant/history`|E|助理投递历史|? limit cursor q status reportKey fromAt throughAt|ok readOnly canTrade schemaVersion scope coverage wholeHistoryComplete priorHistory query archiveRevision archiveDigest capturedTransitions matchedTransitions offset rows nextCursor receiverConfirmed|[28295](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28295)|
|GET|`investment-assistant`|E|助理状态|—|ok readOnly canTrade revision preferences defaults session center rules deliveryReadiness preview runtime channel dispatch history historyStatus historyCoverage integration|[28316](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28316)|
|GET|`config`|E|用户设置|—|ok revision writable cfgSet cfgRange workbenchLayout mailReady favoriteWorkspaces investmentAssistant optionalResearchWorkers|[28324](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28324)|
|POST|`config`|E|用户设置| {} expectedRevision investmentAssistant favoriteWorkspaces workbenchLayout optionalResearchWorkers cfgSet及cfgRange白名单键 qqMail currentPassword password otpToken 单通道兼容键|ok revision writable cfgSet cfgRange workbenchLayout mailReady favoriteWorkspaces investmentAssistant optionalResearchWorkers config|[28329](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28329)|
|POST＊|`backtest`|E|回测启动|—|pending|[28427](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28427)|
|GET＊|`backtest/result`|V|回测结果|—|recordedAt pending empty error|[28509](https://github.com/solviq87-cpu/v6-stock-system/blob/3dea8e24a226b399869d637d1e4354f1d66476e8/V6_BO/server.js#L28509)|

## 原 117 项功能对应

对应原 V6_BO/docs/FAYO_FUNCTION_MIGRATION_20261115.json 的 ID。保留旧入口便于溯源。历史角色与旧参数示例不能覆盖当前敏感验证和版本控制。

|原编号|功能|当前方法与路径|原入口|
|---|---|---|---|
|`state`|共享市场状态|`GET /api/state`|`#/pulse/overview`|
|`digest`|手机市场摘要|`GET /api/mobile-digest`|`#/pulse/market-overview`|
|`quant`|量化候选|`GET /api/quant-picks`|`#/opportunities/quant`|
|`auction`|竞价共振|`GET /api/auction-resonance`|`#/opportunities/auction`|
|`intraday`|盘中强势|`GET /api/intraday-strong`|`#/opportunities/intraday`|
|`wash`|洗盘趋势|`GET /api/wash-trend`|`#/opportunities/wash`|
|`preseal`|封板前哨|`GET /api/preseal`|`#/opportunities/preseal`|
|`shortline`|短线速览|`GET /api/shortline`|`#/opportunities/shortline`|
|`matches`|全部命中分页|`GET /api/v6/matches`|`#/opportunities/matches`|
|`indices`|指数雷达|`GET /api/reference-indexes`|`#/pulse/sectors`|
|`strategyStats`|原策略比较统计|`GET /api/reference-strategy-stats`|`#/lab/strategies`|
|`search`|搜索股票|`GET /api/search`|`global command search`|
|`analyze`|个股分析|`GET /api/analyze`|`stock drawer / 诊断`|
|`kline`|日/月/年历史K线及旧页|`GET /api/kline`|`stock drawer / 走势`|
|`marks`|K线策略标记/指定日解释|`GET /api/kline-marks`|`stock drawer / 当日标记`|
|`auctionLog`|竞价复盘列表|`GET /api/auction-log`|`#/pulse/auction-review`|
|`auctionReview`|竞价原分时与次日表现|`GET /api/auction-review`|`#/pulse/auction-review`|
|`strategyDashboard`|策略仪表盘|`GET /api/strategy/dashboard`|`#/lab/strategies`|
|`backtestStart`|启动原历史回测|`POST /api/backtest`|`#/lab/backtest`|
|`backtestRead`|读取回测结果|`GET /api/backtest/result`|`#/lab/backtest`|
|`holdings.read`|读取持仓|`GET /api/holdings`|`#/assets/holdings`|
|`holdings.add`|新增持仓|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.update`|编辑持仓|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.remove`|删除持仓|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.removeMany`|批量删除持仓|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.clear`|清空持仓|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.mute`|持仓静默|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.setlocked`|持仓锁定|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.lock`|快捷锁仓|`POST /api/holdings`|`#/assets/holdings`|
|`holdings.capital`|总资金|`POST /api/holdings`|`#/assets/risk`|
|`holdings.cfg`|风控参数|`POST /api/holdings`|`#/assets/risk`|
|`holdings.check`|巡检并提醒|`POST /api/holdings`|`#/assets/risk`|
|`paper.read`|读取双模拟盘|`GET /api/paper`|`#/assets/paper`|
|`paper.toggle`|暂停/继续|`POST /api/paper`|`#/assets/paper`|
|`paper.reset`|重置账户|`POST /api/paper`|`#/assets/paper`|
|`paper.setInitial`|改本金并清空|`POST /api/paper`|`#/assets/paper`|
|`paper.setInitialKeep`|只改本金|`POST /api/paper`|`#/assets/paper`|
|`paper.repairPositions`|修复持仓账实|`POST /api/paper`|`#/assets/paper`|
|`paper.archivePhantomTrades`|归档虚假交易|`POST /api/paper`|`#/assets/paper`|
|`authority.read`|读取权威账本|`POST /api/research/order-account`|`#/assets/authority`|
|`authority.audit`|审计账本|`POST /api/research/order-account`|`#/assets/authority`|
|`authority.configure`|保存风控上限|`POST /api/research/order-account`|`#/assets/authority`|
|`authority.settle`|导入权益结算|`POST /api/research/order-account`|`#/assets/authority`|
|`authority.preview-risk-evidence-import`|预检风险证据|`POST /api/research/order-account`|`#/assets/authority`|
|`authority.import-risk-evidence-batch`|提交已预检证据|`POST /api/research/order-account`|`#/assets/authority`|
|`authority.risk-evidence-status`|核对证据齐备|`POST /api/research/order-account`|`#/assets/authority`|
|`devices`|受信设备|`GET /api/lock/devices`|`#/settings/devices`|
|`online`|在线设备|`GET /api/devices`|`#/settings/devices`|
|`phone`|找回手机状态|`GET /api/lock/phone`|`#/settings/security`|
|`pushLog`|推送记录|`GET /api/push-log`|`#/inbox/push`|
|`source`|读取源码|`GET /api/source`|`#/settings/source`|
|`sourceAll`|完整源码|`GET /api/source-all`|`#/settings/source`|
|`releaseRequests`|发布请求|`GET /api/release/requests`|`#/settings/release`|
|`devicePrune`|清理旧设备|`POST /api/lock/devices`|`#/settings/devices`|
|`pendingList`|读取待批准设备|`POST /api/lock/pending-list`|`#/settings/devices`|
|`pendingApprove`|批准/拒绝设备|`POST /api/lock/pending-approve`|`#/settings/devices`|
|`revoke`|撤销设备|`POST /api/lock/revoke`|`#/settings/devices`|
|`authCode`|生成设备授权码|`POST /api/auth/code`|`#/settings/security`|
|`password`|修改密码|`POST /api/lock/change`|`#/settings/security`|
|`viewPassword`|设置观看密码|`POST /api/lock/change`|`#/settings/security`|
|`bindPhone`|绑定找回手机|`POST /api/lock/bind-phone`|`#/settings/security`|
|`config`|保存通道/策略配置|`POST /api/config`|`#/settings/preferences and #/settings/channels`|
|`testPush`|测试推送|`POST /api/test-push`|`#/settings/channels`|
|`sourceSave`|保存源码|`POST /api/source`|`#/settings/source`|
|`releasePublish`|确认发布请求|`POST /api/release/publish`|`#/settings/release`|
|`releaseUpdate`|复核发布请求|`POST /api/release/update`|`#/settings/release`|
|`authStatus`|身份状态|`GET /api/lock/status`|`authorization gate`|
|`unlock`|密码登录|`POST /api/lock/unlock`|`authorization gate`|
|`trust`|信任本设备|`POST /api/lock/trust`|`authorization gate`|
|`setup`|首次配置|`POST /api/lock/setup`|`authorization gate`|
|`redeem`|授权码登录|`POST /api/auth/redeem`|`authorization gate`|
|`pendingStatus`|等待批准|`GET /api/lock/pending-status`|`authorization gate`|
|`forgot`|发送找回验证码|`POST /api/lock/forgot`|`authorization gate`|
|`verifyCode`|核对找回验证码|`POST /api/lock/verify-code`|`authorization gate`|
|`resetPassword`|重置密码|`POST /api/lock/reset-pwd`|`authorization gate`|
|`workspaceRead`|研究档案分页/回放/导出|`GET /api/research/workspace`|`#/lab/records`|
|`workspaceWrite`|研究复核/偏好/模板/预测封存|`POST /api/research/workspace`|`#/lab/records`|
|`capture`|采集同股历史|`POST /api/research/observe-stock`|`#/lab/sources`|
|`captureRead`|读取同股历史|`GET /api/research/stock-observations`|`#/lab/sources`|
|`captureStatus`|采集队列状态|`GET /api/research/stock-observation-status`|`#/lab/sources`|
|`sectorSaved`|读取板块档案|`GET /api/research/public-sectors`|`#/lab/sources`|
|`sectorCapture`|采集板块|`POST /api/research/public-sectors`|`#/lab/sources`|
|`sectorRelations`|板块关联采集|`POST /api/research/sector-capture-relations`|`#/lab/sources`|
|`newsEvidence`|新闻证据|`GET /api/research/news-evidence`|`#/lab/evidence`|
|`stockMemory`|个股研究记忆|`GET /api/research/stock-memory`|`#/lab/memory`|
|`publicContext`|读取公共上下文|`POST /api/research/public-context`|`#/lab/memory`|
|`linkedIntelligence`|联动研究|`POST /api/research/linked-intelligence`|`#/lab/memory`|
|`strategy36Catalog`|36规则目录|`GET /api/research/strategy36`|`#/lab/strategies`|
|`strategy36Evaluate`|36规则评估|`POST /api/research/strategy36`|`#/lab/strategies`|
|`strategy36Observe`|36规则采集评估|`POST /api/research/strategy36/observe`|`#/lab/strategies`|
|`riskCenter`|风险研究中心|`GET /api/research/risk-center`|`#/lab/desk`|
|`agentStatus`|研究代理状态|`GET /api/research/agent-status`|`#/lab/strategies and #/lab/learning`|
|`publicFactors`|因子计算|`POST /api/research/public-factors`|`#/lab/strategies`|
|`adaptiveLatest`|最近自适应研究|`GET /api/research/adaptive-latest`|`#/lab/strategies`|
|`adaptiveRun`|自适应研究|`POST /api/research/adaptive-market`|`#/lab/strategies`|
|`complete`|完整历史研究|`POST /api/research/complete-run`|`#/lab/backtest`|
|`historicalPaper`|历史研究账户|`POST /api/research/paper-account`|`#/lab/backtest`|
|`learnRead`|学习状态|`GET /api/learn-status`|`#/lab/learning`|
|`learnRun`|更新学习|`POST /api/learn-status`|`#/lab/learning`|
|`runtimeRead`|研究运行条件|`GET /api/research/learning-runtime`|`#/lab/learning`|
|`runtimeProbe`|本地模型检查|`POST /api/research/learning-runtime`|`#/lab/learning`|
|`capabilities`|研究容量|`GET /api/research/capabilities`|`#/lab/backtest`|
|`scan`|导入历史扫描|`POST /api/research/scan`|`#/lab/backtest`|
|`ledger`|导入历史账本|`POST /api/research/ledger`|`#/lab/backtest`|
|`cacheScan`|内存扫描|`POST /api/research/cache-scan`|`#/lab/backtest`|
|`cacheLedger`|内存回测|`POST /api/research/cache-ledger`|`#/lab/backtest`|
|`diskSave`|保存K线缓存|`POST /api/research/disk-save`|`#/lab/backtest`|
|`diskScan`|磁盘扫描|`POST /api/research/disk-scan`|`#/lab/backtest`|
|`diskLedger`|磁盘回测|`POST /api/research/disk-ledger`|`#/lab/backtest`|
|`historyRefresh`|刷新历史|`POST /api/research/history-refresh`|`#/lab/backtest`|
|`observedRegime`|导入市场环境|`POST /api/research/observed-regime`|`#/lab/desk`|
|`breadth`|市场宽度|`POST /api/research/eastmoney-breadth`|`#/lab/desk`|
|`liveMarket`|市场与候选交集|`POST /api/research/live-market`|`#/lab/desk`|
|`decisionPipeline`|研究主链|`POST /api/research/decision-pipeline`|`#/lab/desk`|
|`ruleComparison`|四体系对照|`POST /api/research/rule-comparison`|`#/lab/strategies`|
|`nativeDaily`|原生四体系逐日研究|`POST /api/reference-strategy-research`|`#/lab/backtest`|
|`workbook`|表格导入|`POST /api/research/import-workbook`|`#/lab/sources`|

## 行情采集与供数独立审查

**结论**　本次修复了可由离线输入确定的错误。多源组合仍缺正式调用方，不能认定已经实盘接通、稳定达标或签收。审查基线为 PR #1149 的 ed6a923e9c00a7f30fa313dea23fc9da5246e68d，以下源码位置均按该基线，省略前缀 V6_BO/public/nova/。编号沿用 #168、HANDOFF.md 第 85、162 行分层口径及任务 14，只作缺陷关联。

|风险和关联项|基线定位|复现与影响|本次处理|
|---|---|---|---|
|高 · MD07、08、12|muse-source-core-bridge.mjs 88–89、150–202|两条同时同价记录中有一条不带证券代码，或原时间与日期冲突，也能被认作双源。now 或 maxAgeMs 为 NaN 时跳过时效。|核对六位码、原时标和上海日历日，拒绝冲突时钟、畸形时限、无有效报价或无身份。独立验证需不同来源及可辨上游，未披露上游不算独立。|
|高 · MD13、15、16、30、36|muse-source-core-bridge.mjs 236–264、311–318、419–423|全市 600 秒内报价加分钟资金即可标为可即时决策。取数延时越过 15 秒仍可放行。|保留全市 10 分钟和重点 5–10 秒观察能力。即时复核仅限单条、同日同时段、原时点有效且无冲突，重新检查注入的决定时钟。仅单条即时确认报价执行 15 秒时效复核，资金沿用原 mainForce.verdict，按自身粒度核验错日、已知未来和明确未授权。没有新增资金时效阈值。离线用 09:59 分钟资金配 10:00 报价，10:00:15 通过，报价第 15001 毫秒、时钟回拨、未来或错日资金、明确未授权资金均拒绝。未改正式策略、权限、风控或真实来源就绪状态。|
|高 · MD34–36|muse-source-speed-anomaly.mjs 150–165、332–334、400–441|刚收到的分钟点可标为可确认，调用者传 decisionFreshMs=600000 还可放宽报价时效，缺身份或来源的点能借用序列信息。|分钟点只供发现，确认需发现后新增、有独立身份和来源、报价粒度的同股点。单条报价上限 15 秒，保留原有可配置的发现后等待窗口。未改涨速及放量阈值。|
|高 · MD10、11、13|muse-source-batch-failover.mjs 140–174、378–411|原缓存同时含 sh600000 旧值和 600000 新值时，迟到的中间值能覆盖新值。失败后同 ID 重派，旧回执能冒认备源分片已完成。|保留首见键名，按源时点和序号选较新有效值。每次重试复制任务并分配独立回执 ID，迟到回报不计完成。未改频率、重试次数、主备次序。|
|高 · MD02、04、12|muse-source-tencent-extra.mjs 69–137，muse-source-sina-extra.mjs 68–78|腾讯批量未校验外键与行内代码、重复行和分片请求集，一片抛错可丢整批，非正分片步长有循环风险。新浪将裸码 920002 发往沪市。|腾讯验证行码和日期、标记坏片、按片取交集、只保留成功片，字段缺失不作零。新浪复用现有代码归一识别北交所。保留板块及旧码停滞识别。未对非法分片步长实跑死循环。|
|高 · MD07、30、资金分档|muse-source-mainflow.mjs 82–96、268–299，muse-source-core-bridge.mjs 236–254，muse-minute-fund-flow.mjs 44–51|来源 constructor、时间 09:70 被放行，异股或累计与增量数据能形成共识，路由声明元却可传万元。|核验自有来源、计量单位和粒度，证券及累计口径参与同刻分组，冲突不输出共识区间。明确万元换元继续可用。|
|中 · MD04、07、08、五档|muse-closure-batch4.mjs 103–104，muse-quote-backup.mjs 8–9、43–50、97–130，muse-minute-series.mjs 67–70、101–117，muse-source-core-bridge.mjs 93–143|期望日月份 13 抛 RangeError，腾讯未给期望日时旧价报正常，盘口超大数量通过。分时 0970 被日期函数进位。注入器忽略中止时会卡在读取正文。|沿用日期判定真源，腾讯缺省按上海当日，盘口畸形隔离而保留可用价格，拒绝非法分钟。新增 muse-source-deadline.mjs 供并行桥、腾讯单股与分时及批量、七档取数共同限定请求及读正文的总等待时间。外部读取器不响应取消时能释放调度等待，无法保证外部工作本身停止。|
|中 · 任务14|muse-multitimeframe-kline.mjs 25–59、100–110、159–181|2 月 30 日、09:70、空量、十六进制、异股明示代码、同刻不同文本或把 5 分钟缓存复用到 15 分钟均可误判。非数组还会使整链抛错。|核日期、数字及显式身份，统一终点去重，缓存按来源、复权、量单位、顺序、代码、周期和时点逐档隔离。保留 5/15/30/60 分钟和日周月七档及同族一票、未完成不计的约束。|

**周月线原件补验**　任务14，基线 muse-multitimeframe-kline.mjs 46–59 把当月截至最近交易日的动态末根误标为已完成。用主审取得的 sh600000 新浪 1200 与 7200 原件（各 240 根）在上海时间 2026-12-19 10:00 离线验证。12 月 18 日周线继续正常参与，月内快照 10.41 保留为 forming，仅观察。最后参与计算的月线为 11 月 30 日 15 时收盘 10.23。缺交易日历时按周五和月末最后一个工作日保守核尾根。节假日提前收盘可能须等下一根出现才能确认上一周期，未更改原始日期或价格。

**接线与待核风险**

* 高 · MD01–04、13、15、16、34–36。基线 nova 下 36 个非测试 muse-source-*.mjs，32 个没有非测试源码静态调用方。仅 field-router、speed-anomaly、mainflow、core-bridge 有非测试引用。muse-integration-hub.mjs 35–36、470 仅导入和再导出，未找到向 runRoutedCoreChain 注入 fetchersByField 的实际入口。旧 wave20 文档 27/31 已过时。muse-candidate.html 978–992 与 muse-core-chain.mjs 634–698、928–943 仍走独立直取，分场景目录、候选页直连和既有正式服务不可合并计算覆盖。
* 中 · 任务14。planKlineFetch 143–156 未接入入口，缓存计划没有证实跨切换去重。无代码原件只能按请求归属，周月末根、复权、是否定稿与交易所日历、涨跌停单侧盘口及零量停牌均需原始凭据。crossChecked 仅供核对。muse-quote-backup.mjs 133–156 的旧 crossCheckQuotes 按同日价格比较，单独不能证明同时点可执行。资金来源有无许可、定义及分母仍须逐源复核。
* 复用既有独立盯盘成果。V6_BO/server.js 7144–7157、7378–7405、14144 已接 fast-stock-watch、fast-stock-moves；V6_BO/src/core/fast-stock-moves.js 14–74、97–108 可复用同源原时钟和争议撤证。优先用 quote-observation-view.js 100–152、239–244、452–518 现有基础、即时、资金及涨速证据，market-request-governor.js 188、569–570 统一限频。建议仅在既有角色范围内只读复用记录 ID、名册、原报价及接收时间，缺字段再由已授权服务补采。现有主备与同上游通道保留，不另开并行全市采集、账户操作或提醒链。
* 隔离范围。本分工仅离线使用主审提供的原件，没有发起行情网络请求，未改生产入口、策略、台账、凭据或正式调度。自然盘中延迟、完整覆盖、真实故障恢复、生产时钟、页面 CORS 或付费权限均未验证。不能据此签收 R24。

**验证与回退**

Node 22.24.0。用 git archive 提取 ed6a923e 的 nova 源码并仅复制本次新测试，12 组全部复现失败。工作区 12 组转绿，13 个变更文件 node --check 及差异空白检查通过。以下命令 612 项，611 通过、0 失败、0 取消、1 跳过，跳过原 LIVE 腾讯公网用例。另一次合跑架构检查时遇到既有 push-log-readout.mjs 弱 ok 和 account-readout.mjs 未接判定真源，已转集成线，未计入以下定向结果。

```bash
cd V6_BO
env -u LIVE node --test --test-concurrency=3 --test-reporter=spec test/muse-source-*.test.mjs test/muse-{core-chain,multitimeframe-*,batch82-core-chain,batch82-market-timeliness,batch85-offline-defects,batch86-offline-defects,batch77-offline-groups,code-normalize,closure-batch4,closure-batch6,closure-batch9,closure-batch15,closure-batch18}.test.mjs tests/{market-batch-evidence,market-request-governor,market-source-cadence,fast-stock-moves,quote-observation-view,quote-cross-check}.test.js
```

回退按同一差量恢复上述 11 个原模块中本次修改的部分（muse-minute-series.mjs 与主审共改，请按同一集成差量核对），移除新增的 muse-source-deadline.mjs 和 V6_BO/test/muse-source-audit-1149.test.mjs。保留失败记录，不涉及磁盘格式、历史数据或账户迁移。

## 补测

两条补丁都保留可配置的异动等待时间。发现后等待 20 秒才取到新报价，配置允许等待 30 秒，原报价年龄 1 秒能确认，16 秒不能确认。仅即时判断受报价年龄上限约束。第 91 批已独立处理主力来源自有属性和日级语义，分支 B 保留该修正与跨口径仅比方向的规则，并增加分股票和累计口径分组。

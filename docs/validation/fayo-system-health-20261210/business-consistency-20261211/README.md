# 原数据一致性与六策略业务实证接续

沿唯一共享#168/7616376799及具体交原owner的7616461390，不新增专项编号或更改141/41/Radar24完成数。基线dev1c4fc67c；本目录为原系统的只读真实样本验收附件，不是新数据服务、行情缓存、页面或策略引擎。生产未写入、未通知、未重启、未部署、未交易，新增费用0。

## 真实输入和可读结果

先读[真实对照结果](RESULTS.md)。原已授权FAYO read_file分段读回并本地核对原始字节SHA：

|原生产文件|原字节数|原SHA256|
|---|---:|---|
|data/market-display-snapshot.json|785627|b5813b2d3719f1886f962323955057aba3a0073179939c8b76df5936eced4941|
|strategy_cards.json|64860|156d26c61f52b812d49de92328270c504a6863dfc017a7deda01475280712981|
|data/market-response-snapshots.json|31258|ec7f9d520544d09921b5765528b813de0f610b9caa0d8e531c155762c6597ff7|

文件异步读取，不声称共同原行情时点。原`src:em`/`researchEvidence.source:em`保留；表中的规范报价来源未提供不等于源端毫无来源，不能把研究来源静默填为原报价来源。原文件未全部公开：仅抽取000521/600127/600000/003033/920116的21条真实记录，保留原标量、研究来源和条件。originalRowSha256是原完整行指纹，observations.json为字段投影，不冒原完整行；其capturedAt为本地投影封存时刻，不替代源端quoteAt、首次可知时间或原文件生成时刻。生产原件仍原owner保管，不能拿本文恢复其全部数据。

原始报价身份缺失的事实保持：000521多个模块记录价7元；600127竞价/涨停池9.57元；600000量化10.41元、量40445314，但该量化行quoteAt=null，priceBasis/volumeUnit未提供。已知“新浪”不等于可以从供应商名猜单位。记录同日和价格相等也不等于同截点认证。000521原10.06289291381836与10.1不能武断当矛盾或合成新涨幅。

## 已执行原消费者验证

`verify.cjs`只读加载本目录封存输入，实际导入原`market-evidence.js/projectCardPrices`与`market.js/stockPriceReadout`，仅在本机回环端口提供原public静态资产，拒绝外域请求。既有playwright1.57.0（原CI同固定版）临时安装在/tmp/fayo-ui-driver，不修改项目依赖；使用现有/usr/bin/chromium，无付费服务。

实际命令：

```sh
NODE_PATH=/tmp/fayo-ui-driver/node_modules node docs/validation/fayo-system-health-20261210/business-consistency-20261211/verify.cjs
```

21条中15条具有price字段，才进入价格组件；6条只含证券引用，不把其无价格认作空壳行情卡。390/1440×light/dark四独立Chromium上下文，各15条原读出一致、页面错误0；对应PNG/result.json/原日志已保存。data-fy-theme及原两CSS实际生效。快照未包含dashboard.currentQuote，不能因此声称当前生产API没有逐股数据。结果只认证该离线输入上的原组件输出及缺证提示，不是全页面真实路由、真实手机/电脑同步、PWA离线或生产iOS验收。

原价格/单位/历史隔离消费者：

```sh
# cwd V6_BO
node --test --test-reporter=tap tests/public-quote-real-sample-20261110.test.js tests/fayo-market-recovery-ui.test.js tests/current-market-quality.test.js tests/stock-daily-facts.test.mjs
```

31/31、零失败/取消/跳过，price-consumers.tap.gz。原600519腾讯/东财11月10日封存报价解析回归保原股/手×100及原6秒时间差，不能用历史通过数代当前时效/全市场覆盖。

原生产者/复盘消费者：

```sh
# cwd V6_BO
node --test --test-reporter=tap tests/pick-producer-freeze.test.js tests/radar-next-session-review.integration.test.js tests/producer-strategy-evaluation.test.js
```

31/31、零失败/取消/跳过，lifecycle-consumers.tap.gz；这是实际临时journal/worker与合成业务输入，不是生产自然五期战绩。两组独立31不合并成专项完成率。

## 核心业务链逐项边界与原owner

|用户优先事项|真实核验/已有能力继承|剩余事实和解除入口|
|---|---|---|
|同股跨页/卡片/设备|5股21记录，15适用价格读出四上下文一致；原api/state、共享state和quote投影复用|未认证所有生产页面和物理设备云端同步；C供同股原始身份，D原展示，A/总验收实机|
|全市场/时效/复权/量单位|原15秒、未知与合法零值、复权隔离及原股手解析保持|生产盘面有限快照input5582/observed0/unqualified5578/untraded4；universeSize=null，不能把5582作已认证真实分母。C原供数/SSOT恢复；不以缓存补实时|
|六策略→机会池|opportunity-observations→evaluator→capturePatternChecks已有全部6形态版本与unknown，原定义不改|三research形态未证直接进入正式公开候选/通知；以下原ID/窗口不冒正式晋级；C原正式定义与接线，Q/DTL已有验证，D展示|
|次日与五期|7生产者冻结、中央池独立分母、1/3/5/10/20任务与追加评价原机制复用|生产review.json有57项、历史可用7/缺50，不能当全部昨日信号已完成五期；C原自然积累/复盘，未造自然结果|
|正式飞书/实际消费|flushIntraday→pushAll→FSQ原signalRefs及去重/状态沿用|queued≠accepted≠delivered；已有历史HTTP200/code0仅受理。C通知/真实送达，A反验；本轮未实发|
|真实内容/中文/来源/时间|原读出保留记录价，缺原时点则显待核验；本附件提供中文逐行解释|研究source/day/receivedAt与报价来源不可混填；D原展示负责人已获字段级缺口，C仍负责报价合同，不新增第二状态层|

原Radar六条身份/最低数据窗口（仅继承，不改数学定义）：

|形态|原ID/版本|kind|最低根数|
|---|---|---|---:|
|N字反转|research/n-reversal / research-bar-patterns-v1|research|7|
|倍量过左峰|fourteen/volume-left-peak / v6-fourteen-native-2|native|61|
|均线粘合|fourteen/ma-glue-break / v6-fourteen-native-2|native|60|
|箱体突破|research/web-box-break-close / research-bar-patterns-v1|research|16|
|老鸭头|research/old-duck-head / research-bar-patterns-v1|research|80|
|强势趋势|analysis/strong-trend-shape / native-analysis-shapes-v1|native|60|

七发布原调用：ztPre/trendScan/steadyUp/candidate-pool/trend-pool/yier/lianban→freezePublishedPickRows→dailyPickRuntime.publish→原daily-pick-producer-freeze任务。原任务身份绑定producer/sourceDay/code/originalOrdinal/signalId/calendarHash/registeredAt/capturedAt/prospective/days/target/status；到期目标15:10，晚取独列；readProducerPublications→reviewOriginalPriceWindow保持同provider/unadjusted/完整窗口，追加outcomes/sourceHashes，不覆盖原名单。没有新任务队列。

真实600000历史附件直接继承原`live-intake/archive/000001.json.gz`：腾讯/unadjusted/observed-unverified，11月30日OHLC10.48/10.55/10.10/10.23，135666400股，原腾讯1356664手×100；120根、amount缺失、sourceTimestamp=null/无quoteAt。knownAt21:05:17.596与收盘15:00不混，四体系134条件17满足/28不符/89未知且整体unknown沿原封存结果，不重算或冒正式六策略信号、实时价格、五期评价或通知。既有DTL容量/量单位独立结果不重复执行。

## 独立收口与保护

#1020只处理已复现的旧行情状态读取两缺陷，本轮不扩展防御模块；其准确完整门禁和安全合并沿唯一PR执行。本目录与产品源/策略/配置/权限/源/SW/调度完全隔离，不应进入生产发布清单。原C/A/D在途成果按正常Git历史继承，未解除原完整恢复或生产门禁；未改141/41/Radar原编号/计数。回退只撤本派生附件/离线工具，不动生产原件、账户、历史、冷却或通知。


## 原字节与字段投影的独立读回

`node docs/validation/fayo-system-health-20261210/business-consistency-20261211/verify-capture.cjs /tmp/fayo-business-20261211`实际验证3份原文件SHA/字节数、21条原完整行指纹及411项投影字段全部相同，capture-verify.log.gz。脚本保留原提取规则，需显式提供操作者私有原副本；不自动读取生产或凭据。它验证的是同一原副本的字节与投影关系，不认证供应商真实性、当前状态或同时伪造输入。没有私有原件时不能拿投影行重算原完整行哈希。

独立审查已核同一范围，并指出最初“报价来源缺失”措辞过宽，现已修为“规范报价来源未提供（不代表原研究来源缺失）”。原15条适用价格/6条证券引用、无dashboard不推断整个生产无数据、异步时点、原量单位未知、实际设备未认证均复核保持。没有改变产品CSS/原展示或任何业务数据来通过验收。


## 正式通知模板的实际业务消费缺口（交原C）

`node docs/validation/fayo-system-health-20261210/business-consistency-20261211/verify-notice.cjs`隔离执行原server buildYiErMessage/fuseLine，仅检查资金行，不加载server、不启动任何传输。真实000521标量投影mainInflow=0；另两项明确合成控制仅将该字段改null或删除。三者都输出“主力净流入 0万 · 封单 1.2亿”，原结果/准确serverSHA见notice-consumption.json。S/当天日期/空经验表仅隔离格式上下文，不作为真实生产名单、统计或完整消息计数；只认证被检查资金行的原函数行为。

真实行无资金来源/原时钟，不能认证0是合法资金观测；但这也不证明其原上游必然缺失。原scanYiEr/scanLianban还存在snap ? (snap.mainInflow || 0) : 0路径，故修复应由原C资金/通知owner同时处理producer与展示合同，保留合法零/未知/失败、资金原时点及来源。已交#168/7616635720，不在本线重复改模块、策略、通知门禁或生产。未声称真实发送或收件。


## #1020真实收口回执

准确dcc79134的CI48756637746全部12作业成功，原生15337/15337、fail/cancel/skip0；完整browser48756637738/149885655296成功。合并前最新dev1c4fc67c，39个最新检查及1状态上下文全部success、源码树ebafc97fbb57baa7930ebe4d620bc3014c89e2af。2026-12-11T10:04:58Z正常合并ead8b820e11cb1a09c10f4cd7dec260d3c756806，实合树与受测/预演完全相同；没有强推/绕门禁/生产操作。原旧459和草稿阶段回执只属其身份，不覆写失败。

本业务附件现正常继承该真实合并dev，原两个交接冲突保双方；10份实际消费源/CSS身份与封存时完全一致，既有有效浏览器/算术证据继承，不重复跑市场实验。运行源、策略、权限、配置、任务、SW无本附件增量。1020-final-gate/merge及CI/browser摘录分别保准确身份和有限范围，摘录不是完整原日志归档，原GitHub作业是原始入口。原C/A/D剩余正式条件已交唯一共享#168，未新增专项分母或发布本附件到生产。

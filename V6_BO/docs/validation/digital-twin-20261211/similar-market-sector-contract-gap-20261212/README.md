# 原47.b/c：市场与板块相似合同只读盘点

结论：**47.b“研究市场相似场景”、47.c“研究板块相似场景”继续未验收。现有原导出已经够用，不新增frame exporter；真正缺口在原相似引擎的市场/板块实体消费合同。** 本盘点不改canonical、core、引擎或旧结果，不运行业务、统计、旧实验、测试或消费者。读取基线为`3bce0757e6c6bfa53ab50efdb1a5333ae833661b`，准确路径/字节SHA/Git blob、旧CI原行和限制见[inventory.json](inventory.json)。

## 已有导出，直接复用

实际函数名是`workspaceView(root,query,options)`与`exportResearch(view)`，不是另一个待建的exportWorkspace。所选analysis经`selectedRun={id:latest.hash, sequence, recordedAt, ...latest.data}`完整保留，再原样作为导出的`run`；原editor接口`GET /api/research/workspace?...&runId=<hash>&asOf=<cutoff>&export=1`和原bounded worker已经接通。

|所需身份/资料|已有准确字段|
|---|---|
|原analysis/event hash|`export.run.id`，也是查询runId|
|journal顺序/接收时间|`export.run.sequence` / `export.run.recordedAt`|
|analysis观察时点/查看截点|`export.run.asOf` / `export.asOf`，两者不混|
|原板块/基准证据|`export.run.context.marketLinkageEvidence`完整normalized对象|
|板块真实身份|`boards[].code/category/name`，不以stock代码冒板块|
|当时分类/成员|`classification.version`、`boards[].members`、`membersKnownAt/membersEffectiveAt`及原event hash|
|来源、口径与收益窗口|run provider/priceBasis、linkage provider/knownAt/window/returnBasis及benchmark/board各knownAt|

没有专名`memberVersion`字段，不能杜撰；原分类version、成员值和时钟被完整事件hash绑定。单次export只带所选run，timeline不是所有旧analysis原件；已有runs分页和runId查询可逐条导出，严格store.readEvents/readEventReceipt也已存在。为取得同样字段再造导出器没有独立差异。

源码透传证明与执行证据分开：原e10 CI12830实跑鉴权HTTP写入、重启、回放及导出且run.id对应；CI12864实跑原selected workspace/overview导出。它们不等于本轮已经动态逐项复验每个marketLinkage成员字段，本盘点没有运行这些入口。

## 原方法确实运行过，但对象边界不能跨越

原e10 CI3018/3019真运行stock五维/11维相似，覆盖分母、成熟与未知、晚消息/未来OHLCV不能改变早先相似顺序。当前core/public的similarCases函数体相同；但**旧e10不存在core/shortline/backtest.mjs这个path**，旧CI不是当前core完整依赖闭包新运行认证。

当前core parser已原生接受`stock/index/sector`及真实非stock代码，这些是上下文资料的入口；`observations`仍明确跳过`role !== stock`，`similarCases`候选又来自该observations，后效是stock的1/3/5/10期OHLC标签。五维中的indexTrend/themeCycle、11维扩展中的市场信息，不会自动把样本变成市场或板块实体。禁止改600000/指数000001/sector代号成stock、改名或借外输regime分组冒充原市场分类。

原workspace已调用`buildMarketSectorStockLinkage→enrichMarketLinkageHistory`，复用analysis journal。CI8333实算五冻收盘，8336等数换成员拒绝，8337晚存档/未来首知不越截点，8347两行业同rank1共存且缺项后eligible1/rank未知，8348不兼容版本不产比较。合计上述**七条方法CI**直接继承。它们已有五日同群相对强弱、迁移、lag和限定行业比较，**不是跨历史相似neighbours及成熟后效检索**，不能据相对强弱/行业排名直接签47.c。

G17的`similarSamples(symbol,runId,asOf)`仍是同策略版本、条件状态签名、regime和来源的早期描述分组，源码明确`similarCases.pending-integration`、不是五维匹配。当前定向入口没有native market/board similarity entity API或DTL可直接调用的该类回放入口。

## 原责任线与解除条件

- **C原相似/研究API**：在原引擎及原入口接市场/板块entity/query/候选和标签消费合同，保stock兼容、时点/缺项与source identity；不是另写引擎、换代码或新工作台。解除条件是原接口按真实entity id、asOf/来源版本可查，并输出匹配分母、首知/可用时间和成熟状态，有原消费者回执。
- **QS原研究合同**：定义真实市场/板块适用特征、分类/成分/窗口口径及成熟标签。不是把个股形态/换手/量能字段名称直接套过去。
- **DTL原47**：现有workspace/export/journal直接复用；待原entity入口及合法输入足够后只补必要适配与有界调用，不新增frame exporter、采集器、调度或展示模块。

真实资料缺口单列：合法市场/板块历史特征及真实首知/修订/接收记录、当时成分/分类版本及生效时间、同basis窗口和可成熟后效。现五股价量不提供这些；人工journal方法不认证真实长期市场/板块资料。请原C/DAT复用已有合法库/原件提供合同，不重复采集；本线未取得不等于其他私有库或全球无数据。

原D `LIVE_TERMINAL.md`只用于G17的C生产者/统一实体时域身份、QS研究、D不构造缺字段责任。该文档旧UI-directory迁移行已经过时：当前backend已使用core/shortline，不能再把迁移或正式部署当作47隔离研究前提。G17正式runId/逐条来源等边界保留，但不机械阻止其他有真实输入的限定方法。

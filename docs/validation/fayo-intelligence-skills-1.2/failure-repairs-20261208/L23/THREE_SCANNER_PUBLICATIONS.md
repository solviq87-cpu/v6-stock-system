# 原141 · L23 三个独立扫描榜单的发布观察续接

日期：2026-12-08（北京时间）。**本文件是待验收候选的差异说明，不是绿色签收、真实行情认证、现场运行收据或生产部署证明。**

## 固定原目标与继承

原 L23「股票池→观察监控：按明确规则生成去重的观察任务，不擅自改用户自选配置」。沿用已归档 #838 的完整原141审查和 #839 原四个共享池（精选、趋势、连板、一进二）现有私有观察队列，不重计 A36/L18 或其他原ID。

完整复审指出的三个独立生产者仍缺消费链。本次只在原 `V6_BO/server.js` 原扫描成功发布结果处接线：

| 原生产者 | 原结果 | 原日期证明 | 唯一消费者 |
|---|---|---|---|
| `scanTrendUniverse` | `S.trendScan` | `S.trendScanBasis.day` 与每条 `researchEvidence.tradeDate` | `queuePublishedStockObservations('trendScan', ...)` |
| `scanSteadyUp` | `S.steadyUp` | `S.steadyUpBasis.day` 与每条 `researchEvidence.tradeDate` | `queuePublishedStockObservations('steadyUp', ...)` |
| `scanZtPre` | `S.ztPre` | `S.ztPreBasis.day` 与每条 `researchEvidence.tradeDate` | `queuePublishedStockObservations('ztPre', ...)` |

只有原扫描器本轮成功形成且具有有效原行来源日期的榜单行才具有候选入队资格。聚合基准日仅作榜单日期完整性门禁，不能改写个股日期；按每股原来源日期分组，缺原日、未来日期、非法格式及同股相冲突日期均拒绝，原卡片仍保留，不把历史K线价格当作实时价。

## 不变门禁

- 原 `V6_AUTO_STOCK_OBSERVATIONS=1` 显式 opt-in、主实例、非副本、原请求真实编辑身份与授权 epoch；撤权/角色切换期间重审
- 原 `stock-observation-queue.js` 私有耐久哈希链、容量限制和同证券/来源日跨池去重，三池仅扩展原 `publication.pool` 白名单
- 不更改原自选、排名、研究分数、行情、风险、交易、通知、调度和外部服务；原工作器采集时间独立于原榜单来源日
- 不把合成输入、测试回执或原HTTP 200当作真实生产接入；新增费用0

## 已编入代码的原生回归（尚待CI实际执行）

`V6_BO/tests/stock-observation-pool-publication.test.js` 追加三个扫描器发布位置、调用前固定权限、有效日期与逐行筛选、未知/错误日期、紧凑原日期兼容、三池耐久入队/跨池幂等，以及失权后的延期入队阻断。全部先运行原语法和原本地回归，再取PR最终准确头CI/浏览器/覆盖的实际执行结果；不能引用 #839 或旧版成功头冒充本候选。

## 合并纪律

#839 必须先完整通过并正常同树合入 `dev`；本候选随后只保留上述三个原文件与该说明的差异，在当前 `dev` 重新核准完整测试/审查/准确受测树。原 L23 是否变绿，以原全范围（包括自然日现场条件与旧数据保全）最终裁决为准，**创建PR不是结案**。无生产部署、重启、飞书实发、真实交易、授权变更或新增收费。

## 独立复审补缺

在原 #841 头 `d91a54452ea6218971db0ce0805d98bb78999491` 核对实际 HTTP bootstrap 与三个手动 POST：请求异步链均被标记为 manual，但三个入口没有绑定原编辑谓词，导致自动候选可入队、合法手动扫描却被拒绝。另原权限 epoch 在发布时才捕获，不能阻断扫描期间的主实例 ABA；原榜单按总体众数日过滤也会漏掉有明确旧来源日的真实入选行，且截断日期字符串可能接收错误后缀。本补丁仅沿用原私有队列、编辑会话、主实例/opt-in 和 epoch：三原手动入口在任何扫描或入库等待前绑定原编辑复核与 epoch，扫描起点固定授权，发布和延期入队继续复核；原行日期严格解析并分组、矛盾证券日期隔离。保留原展示、价格、风险、推送、交易、定时及容量。原生回归扩充授权、混合原日及非法日期反例，完整 CI 和真实 HTTP/浏览器验收仍待准确新头执行。未部署或增加费用。

## 独立深审：队列到研究证据真实消费契约

基线 `d0095c8fde20ea10f7dc9d0699893ca16b7b2b8d`：原 `stock-observation-monitor.js` 将原池观察传入 worker 的 origin，字段为 `kind/intentId/publishedAt/publication/signalRefs/messageHash`；原 `stock-observation-research.js` 原样把 origin 交给 `freezeResearchEvidenceBundle`。原封存器白名单缺少 publishedAt/publication，七个原池的合法 origin 均被拒绝；仅验证入队或替代 worker 的成功状态不足以证明研究封存。

本修复复用队列原发布校验器（唯一池名与来源日规则），在原证据封存器严格区分 pool 和 push：固定原意图哈希、发布时间、来源交易日、采集决策时间；拒绝未知池、缺失/未来时钟、混入推送字段和篡改元数据。原旧 push/手工研究合同不变。扩展原监控测试让真实 downstream freeze/readback 承接 monitor 原 origin，仅隔离外部采集/worker 运输；另外加入七池持久冻结/重启回读及14个拒绝场景。

在隔离 V8 中直接执行准确基线与候选的原校验函数：38/38 断言通过（七池旧队列兼容、旧封存器7个真实合同拒绝、新封存器7个接受、14个负例及3种旧合同等价）；四个修改后的 JS 通过语法编译。未声称已执行原生磁盘/全量CI或浏览器；提交后须按准确新头核验。该修改只为原 L23，不增加任务编号、费用、权限、生产写入或调度。

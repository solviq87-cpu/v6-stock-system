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

只有原扫描器本轮成功形成的榜单行，且交易日有效并与原行来源日期一致，才具有候选入队资格。缺原日、未来交易日、非法日期、其他日期的行不借用本机日期；保留原显示和原失败回执，不把历史K线价格当作实时价。

## 不变门禁

- 原 `V6_AUTO_STOCK_OBSERVATIONS=1` 显式 opt-in、主实例、非副本、原请求真实编辑身份与授权 epoch；撤权/角色切换期间重审
- 原 `stock-observation-queue.js` 私有耐久哈希链、容量限制和同证券/来源日跨池去重，三池仅扩展原 `publication.pool` 白名单
- 不更改原自选、排名、研究分数、行情、风险、交易、通知、调度和外部服务；原工作器采集时间独立于原榜单来源日
- 不把合成输入、测试回执或原HTTP 200当作真实生产接入；新增费用0

## 已编入代码的原生回归（尚待CI实际执行）

`V6_BO/tests/stock-observation-pool-publication.test.js` 追加三个扫描器发布位置、调用前固定权限、有效日期与逐行筛选、未知/错误日期、紧凑原日期兼容、三池耐久入队/跨池幂等，以及失权后的延期入队阻断。全部先运行原语法和原本地回归，再取PR最终准确头CI/浏览器/覆盖的实际执行结果；不能引用 #839 或旧版成功头冒充本候选。

## 合并纪律

#839 必须先完整通过并正常同树合入 `dev`；本候选随后只保留上述三个原文件与该说明的差异，在当前 `dev` 重新核准完整测试/审查/准确受测树。原 L23 是否变绿，以原全范围（包括自然日现场条件与旧数据保全）最终裁决为准，**创建PR不是结案**。无生产部署、重启、飞书实发、真实交易、授权变更或新增收费。

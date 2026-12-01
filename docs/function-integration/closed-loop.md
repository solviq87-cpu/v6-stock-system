# E1 决策中心补证、封存与重新分析

在组合基线 `02ce5c224efb3b01786da337dada0d27d066034a` 上，财报采集工作器返回内存摘要后，后台会立即登记成功。正式决策读取器此时仍可能在排队；若库内原始响应已经损坏，决策中心会拒绝给分，健康中心却仍显示正常。组合候选已让后台复用原决策读取器，只有两份原始响应、股票身份、版本和接收时间均与当前任务的封存回执一致，才登记本次补证成功。 [后台源码](../../V6_BO/src/server/decision-center-background.js) · [健康投影](../../V6_BO/src/core/system-readiness.js)

## 同一应用进程的业务回执

隔离服务按北京时间 2026-12-01 盘中时钟运行，经原编辑身份登录。测试驱动一次原后台调度，股票观察工作线程取得供应商形状的合成行情与财报，写入私有工作区及原始响应档，独立校验工作线程检查原字节并重建财务数据。随后连读 `GET /api/system/readiness`、`GET /api/decision-center`。第二只证券在观察工作器封存完成后，测试主动损坏该证券的一份原始响应文件，工作器仍持有完整的内存摘要。下列均为实跑业务结果。

| 输入与读取时点 | 基线后台 / 健康 / 四项评分 | 修后后台 / 健康 / 四项评分 |
|---|---|---|
| 600000，两份档案完整，采集回调结束后首次读取 | collected / normal / 空，缺 4 项 | collected / normal / 100，缺 0 项 |
| 600001，累计报告原始字节损坏，单季保留 | collected / normal / 空，缺 4 项 | incomplete / failed（FINANCIAL_ARCHIVE_REJECTED）/ 空，缺 4 项 |

第一行基线的异步校验尚未完成，后续访问可以得到结果；第二行构成可持续的假成功。100 为合成输入满足四项基本面规则的分数。真实上游接通、实时报价、授权交易、模型收益与生产部署须另行验收。 [原始基线 TAP](validation/closed-loop-baseline.tap.gz) · [修复后 TAP](validation/closed-loop-after.tap.gz)

## 原链路与资源边界

1. `server.js` 的 `decisionBackground()` 提供候选、主实例角色、授权版本、交易日及时段，原 `readExistingFinancials` 执行小批量归档查找。显示页读取不会派发供应商任务。
2. 财务采集工作器在原 `observeStock` 路径调用适配器，保存行情与财报原始字节、哈希、接收时间和带版本的研究包。后台完成单票采集后，通过原 `readReady` 等待既有缓存校验通道，检查双数据集和决策读回结果的规范化指纹。档案校验期间仍核查派发时授权与时段，接收或校验时钟倒退使回执失效。
3. 后续原定时器以每批至多 10 个代码检查可知的原回执，队列总上限和每分钟至多一次供应商任务保留。每个已派发回执只在当日已有重试表保存一个摘要。当校验由排队转为就绪、档案损坏或恢复时，当前任务的状态随之更新，保留原派发时间。回归复现了待校验→正常→档案损坏→修复，仅 1 次供应商调用。
4. 原收盘历史任务仍优先，继续执行分批游标、单码封顶、持久化退避、原始时点及独立来源回执核验。原 E1 满页测试曾以缺少证券、日期、采集时点及指纹的 `admitted` 作为成功，组合后因旧夹具不合格而失败。本次补齐该夹具，保留两组的分页与严格成功门禁。

## 故障定位与可见范围

| 位置 | 原事实 | 健康结果及处理 |
|---|---|---|
| 授权与交易时间 | 原工作器明确拒绝授权，或在校验中授权代次、时段或时钟失效 | 未核验，沿用原审批与下次派发。单独的授权拒绝与上下文变化各有原因码 |
| 工作者队列 | 采集未获原工作器名额；校验名额已满；原校验仍在进行 | 未核验；各类排队单列。采集前的工作器繁忙保留原供应商次数 |
| 来源与采集 | 回调缺必需的来源、期间、字段或采集时点 | 回执不完整；根因未知时不指定某供应商故障 |
| 本地封存与校验 | 回调已完成，但私有决策档案无可读记录；原字节或封存链未通过；校验器无有效回执 | 按无档、拒绝或校验器暂不可用区分，保留原诊断。不因损坏而反复打上游 |
| 修订与接线 | 两个同刻归档版本冲突；已验证原档与本次工作器返回版本不同 | 保留冲突或不匹配。另一票、另一任务、陈旧结果和私有错误文字不能占用当前任务的原因码 |

原因来自当前匹配的原任务及受限代码表。健康读口沿用原编辑权限与 E1 的缺口台账，不暴露本机路径、原文或内部异常。状态的总体口径是最近一次任务；各股票的分项得分仍取该股票自己的证据。 [原生隔离服务回归](../../V6_BO/tests/function-integration-closed-loop.test.js) · [隔离供应商输入](../../V6_BO/tests/helpers/function-integration-fixture.cjs)

## 验证与回退

相同 3 组新增闭环回归在基线 0/3，候选 3/3。加上 E1 原分页等 4 组后为 3/7 → 7/7，其中一项修复了组合前的夹具口径。组合运行 14 个测试文件共 98 项，98 项通过，跳过 0 项。原验证工作线程、磁盘权限/原字节、历史回执、缓存重入、授权撤销后恢复、原工作台 HTTP 与决策业务均在组合范围。源码和 TAP 的 SHA-256 在清单可复核。 [组合 TAP](validation/closed-loop-combined.tap.gz) · [指纹、运行环境与提取结果](validation/closed-loop-manifest.json)

从仓库根目录可复跑定向及组合验收。

```bash
node --test --test-concurrency=2 --test-reporter=tap V6_BO/tests/{function-integration-closed-loop,e1-background-replenishment}.test.js
node --test --test-concurrency=2 --test-reporter=tap V6_BO/tests/{function-integration-closed-loop,cloud-background-lifecycle,decision-center-background,decision-financial-cache,e1-financial-cache-await,e1-financial-raw-binding,e1-background-replenishment,e1-system-readiness-gap-integration,e1-evidence-gap-ledger,system-readiness,center-history,stock-observation-research,e1-workspace-evidence-http,decision-center}.test.js
```

回退按增量还原后台读回逻辑及健康原因投影。回执指纹只保存在当日内存中，数据库及原始归档格式没有迁移。完整档已有的原字节和版本在回退后可继续用原读取器验证。

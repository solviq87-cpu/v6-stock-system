# E1 统一证据契约 v1：首轮候选（未发布）

基线 c958da0c151255dc72abd762726e884cc3a3aadd，Git tree a2d617c56fd5911f1fe18ccb8d1c759806c68e64，6639 个 blob、276695339 bytes，完整清单已取回且未截断；未完成逐文件逻辑审查。根 AGENTS / V6_BO/AGENTS / DEPLOYMENT / HANDOFF 已读取；本环境 git ls-remote DNS 失败，无法执行完整检出及 context:resume。通过原 GitHub 连接器读取精确 blob。#661 为原主动补证工作（36个文件），#660 为总管（18个文件）；不覆盖源适配器或原业务代码。E1 分支独立基于 dev，不替代 #661。

## 既有模块与本轮发现
- 原 data-source-lineage：已存在 122 个注册路由及上游分组；旧 resolveUpstream 允许公开报价入口声明别名和未知源使用自身 ID，仅是兼容研究身份，不是独立认证。新 strict API resolveEvidenceUpstream 不允许上游改名、未知和多路不明包装源，旧接口保留。
- 原 signal-evidence-chain / research-evidence-bundle / news-evidence-journal：保留原证据归档、版本和原时点，不建第二数据库。
- 原 decision-evidence / recommendation-evidence-review / market-evidence-quality：保留原用途特定门禁；新契约不是风险门禁的替代。
- 原 /api/research/evidence-workbench 双端共用，后续扩展原入口，不增新并行服务。
- 原 decision-evidence-runtime / market-source-cadence / market-recovery：已有采集和重试职责；调度后续接回原 owner、权限和预算。
- #661 正在修改 multi-source-price-consensus / market-recovery / decision-center / intelligence-history / news 等，不改这些路径。本轮共享 HANDOFF / DEPLOYMENT 仅追加记录，与 #660 合并时保留两方。

## 给 E2、E3 的契约
JS 模块 V6_BO/src/core/evidence-contract.js；schemaVersion=1。调用只能在受信服务端完成，非公开上传或授权接口。
- demand: market (CN/HK/US/KR/JP/GLOBAL), dataClass (原注册表的精确类别), subject (稳定证券/主体 ID), factKey (事实指标 ID), scope (同一日期、窗口、统计范围和口径的规范 ID), unit, maxAgeMs (按业务明确设定，不得宽松替代旧门禁), minimumGroups (2 至32)。上述字段不得缺失，日期和单位不允许混用。
- observed record: schemaVersion=1, recordType='observed', 上述六个身份/口径字段, sourceId (原目录精确路由), sourceGroup (可省略；如提供须与目录一致), value (有限 number / boolean / 非空有界 string；null 不作0), rawSha256 (原始字节散列), receiptId (全局稳定回执 ID), revision, observedAt, knownAt, receivedAt, validUntil (UTC epoch 毫秒整数)。禁止接收时点刷原时点。test / fixture 必须明确标记；未获真实字节及规范事实绑定，不能投入真实证据。
- assessEvidence(demand,records,{asOf,verifyReceipt})：verifyReceipt 仅由受信既有档案读取者提供，核对精确原始字节、回执、证券、事实、来源、版本和时点；只能同步返回布尔 true 才接纳，不能使用记录自报 verified。E2/E3 不必另造归档或网络入口。
- matchEvidenceSupply(demand) 复用登记源筛选；所有候选 dispatchAllowed=false、permissionVerified=false，必须由既有权限/调度流程核验，未启用新源。若某供应商覆盖多个口径，先通过总管协调现有注册表类别，不伪造范围。
- 状态：missing / expired / insufficient-independent-groups / conflict / catalogue-corroborated；catalogue-corroborated 只是目录分组与回执的一致性，不是实际独立认证。任一有效反证使当前 value=null、保留所有 ref；不同归一值即保守冲突，不由多数票消除。相同原字节散列或回执跨路由合并（传递闭包）。所有权限字段恒 false。当前反证搜索仍未接入，counterSearchStatus=unknown，不能将缺乏反证解释为已经搜索。
- 最大单批5000记录，拒绝超限不截断。暂不引入持久化、异步调度、HTTP、模型升级或实时交易。原业务消费者尚未接入，原有行为不改。

## 台账
|原任务|当前增量|仍待验证|
|---|---|---|
|1|完整文件树、重点模块阅读|逐文件逻辑及原调用路径|
|2–3|首轮发现、统一 gapReasons|全系统真实缺口归集及台账运行|
|4|现有血缘、登记表复用|修复具体生产消费者、原证据未使用情况|
|5|v1 契约代码与测试样例|E2/E3 共同验收与原接口兼容|
|6|登记供需精确匹配|实际授权、成本、健康与调度消费|
|7|候选供给与缺口输出|主动采集、补证执行、失败恢复|
|8–10|时点、原回执回调、严格上游及伪多源合并；研究状态|真实独立核验、证据分级制度、生产消费|
|11–12|反证未搜索明确 unknown；有效冲突不投票|主动反证检索、独立裁决与归档|
|13–17|确认现有基础设施复用边界|健康管理、历史版本血缘、检索、调度、评估及自主学习|
|18–21|未改变现有业务|原分析重算、撤回更正、各消费者接入、双端同源 HTTP|
|22|11/11 隔离 V8 逻辑测试通过，使用精确注册表和实际模块源码；assert/node:test 以最小同步替身实现；未运行原生 Node 测试或完整回归|精确提交 CI/原生 Node/反向测试/性能对比/总管整体验收|

未部署、未通知、未交易、未改变权重、账户及生产风险规则。回滚只撤销本轮代码、测试和追加说明，无数据迁移。不得把隔离测试当真实来源或生产认证。

# 第二份推送任务：本轮实际业务接线交接草稿

<!-- CURRENT_PRODUCER_ROUND -->
## 最新补充 · 原通知入口继续收尾

继续补齐原板块无候选观察、封板事实、学习与回验、旧定时摘要、四条复盘、新闻汇总、空计划/竞价摘要、持仓洗盘观察及浏览器普通复盘通知的实际保存设置消费；严格历史统计由原定时器调用原writer生成，私密发送检查提前到页面提醒之前。

当前源码冻结全量10275项：10271通过、0失败、0取消、4条件跳过；静态与完整后台正常/禁网启动通过。具体新增入口、严格统计生成、全部修前/修后记录及剩余边界见[本轮工程记录](COMPLETION_ROUND.md)。以下原P03/P12/P07与结构化股票章节按原阶段保留，其中“当前”“本轮最终”及旧未接路径描述均指ef7及以前，不代表本轮状态。父ef7双套原生10064/10064但双套完整UI失败；本轮新精确CI/UI回执以原PR #641为准。

<!-- END_CURRENT_PRODUCER_ROUND -->

日期：2026-11-30。本轮代码基于检查点 `28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`；其 [六个原工作流通过记录](REMOTE_FOURTH_RUN.json) 仅证明该检查点。以下生产者、界面标签和共用股票限制均为检查点之后的工作，不能沿用其绿灯作为本轮完成证明。

**本轮已经让盘中快报、即时新闻和模拟账户成交通知消费真实保存设置，并在等待发送期间复查原事实。** 共用结构化股票推送限制已完成本轮接线及回调后原报价／新闻复查，32 项新增 + 250 项原关联共 **282/282**，独立组合复核 **2/2**；本轮最终本地全量为10064项：10060通过、0失败、0取消、4条件跳过，见VALIDATION.json；精确提交 CI/UI 和现场接收另行登记。本文件是交接草稿，不表示第二份全部 36 项已验收。

## 一、用户现在能感受到的变化

| 实际路径 | 关闭、个人范围与等待后的变化 | 保留的原行为 |
|---|---|---|
| **P03 盘中快报**：原 tick／精选与趋势池 → 原合并器 → 私密发送 | 保存后关闭“启用投资助理推送”“盘中监控推送”或股票类别，本条路径停止发送。持仓、自选、行业模式先筛选再排序；出队前再次读取当前设置与名单。无法安全改写的多股预拼正文，整段不合范围就不发送。 | 旧用户从未保存助理设置时保留原路径；原排序信号批次最多 4 条、原预拼段整体格式、15 秒报价、新闻否决、历史观察改写、私密通道、限频及来源 trace 保留。 |
| **P12 即时正向新闻**：原 refreshNews → 最多 8 条原记录 → 原私密队列 | 即使没有自选装饰，每次实际发送尝试仍检查原新闻是否修订、撤回或过期。已保存的关闭、新闻类别、持仓／自选／行业范围真实生效；检查覆盖正文实际写出的直接证券、间接板块证券和行业。 | 沿用原新闻 journal 与 newsDecisionAllowsItem；没有增加抓取或新的新闻真实性判定。原跨刷新去重、私密路由、额度、平台调度及未知结果占位保留。 |
| **P07 模拟账户成交通知**：原 paperBuy／paperSell 提交成功 → 原五分钟合并器 → 私密发送 | 通知绑定实际保存的原成交事件、账户代次、修订和原成交时间。等待时账户被重置、原成交被改动／丢失、账户不可读，或订阅关闭，旧通知停止发送；后续正常的新订单不会使未变的旧成交记录无故失效。 | 通知只读取原账户，不新建、重放或撤销交易。原五分钟合并、私密机器人、编辑者 SSE 范围和原回执处理保持；普通成交不会冒充风险紧急通知。 |

三条路径都区分“从未保存助理配置”和“已经保存过但当前配置消失”。后者不能退回旧用户默认允许。关闭通知不应改变持仓巡检、原交易风控、来源采集或验证码流程。

### 盘中路径的两个具体边界

P03 原信号没有真实的一级机会审核凭证，因此“只接收重要机会”模式明确不纳入这些未经该级别确认的信号；分数高、概率高或调用方填写 `opportunityLevel:1` 均不会生成批准。risk-only、market-summary、ai-research 也不会把这条股票信号路径改名后纳入。

同一股票和类型出现更强的替换项时，保存设置约束与占位句柄分别保留。独立复核发现的“删除配置后，替换项自带新句柄导致约束丢失”已修复。既有“持续大单流入”类型也已接入原正文分组，入选信号不再只出现在来源引用里而在正文中消失。

### 新闻与成交不会因等待而获得新的事实时间

P12 固定本次实际入选的原新闻版本。独立复核证明：撤回正文中入选的第八条会阻止该条消息；撤回没有进入正文的第九条不会错误阻止无关的正文。缺少或不可读取的原来源仍阻断，不能用读取时间刷新发布时间。

P07 保留真实的原成交、报价和接收时间，消息标明是模拟盘成交记录。消息保存的是原调用者正文和原成交引用的绑定，不代表已经获得独立的全文语义审核或新的交易许可。

## 二、与原 36 项的对应

下表沿用 [原 36 项编号与名称](ACCEPTANCE_MATRIX.json)，说明本轮推进了哪些功能，不把局部路径覆盖写成整项签收。

| 原编号与名称 | 本轮实际推进 | 仍需独立完成 |
|---|---|---|
| 07 原判断失效提醒；09 不真实信息拦截；10 过期行情拦截 | P12 在实际发送尝试重查原修订／撤回／时效；P03 保留原报价与新闻门禁；P07 重查原成交是否仍存在且未变化。 | 全类更正／解除／恢复消息、正式来源审批及所有事件生产者。 |
| 12 重复消息去重；13 多策略候选合并 | P03 在原合并器筛选并保留实际入选引用；确定未出网的原句柄才释放，未知结果不因这层适配自动重发。新闻和成交复用原去重／合并。 | 全部生产者的完整归属历史、跨重启统一去重及 H01。 |
| 14 免打扰及频率控制；16 盘中事件推送 | P03 实际消费盘中监控开关；三条路径保留原额度、免打扰及共享平台限流。 | 其余 producer 的逐项接线、实际运行窗口及生产节点验证。 |
| 18 个性化设置；26 双端设置同步 | 既有共享后台保存的开关与范围被真实发送入口读取；等待期间再读取，避免只改界面不改实际行为。 | 本轮最终双端浏览器、完整生产者覆盖和实际设备操作。 |
| 19 公共与私密通道隔离；34 敏感信息保护 | 沿用原私密消息路径；P07 同时保留编辑者 SSE 限制，未知结果不改投公共通道。 | 正式配置、真实网关与现场日志核验。 |
| 27 网络中断及恢复；28 发送失败及未知结果处理 | P03 原队列组合证明撤权停止 I/O、当前新闻仍否决、ETIMEDOUT 保留占位；其余路径合取原最终复查，不增未知结果重放。 | 真实断网／恢复及所有生产者的最终回执迁移。 |
| 31 正常升级后配置保留；35 双端完整 UI 及业务联动 | 不新建配置存储，保留旧用户兼容；标签更准确地说明已接入的推送行为。 | 最终精确版本完整 UI、升级／回退演练与现场业务联动。 |

原 21 飞书真实网关连接、22 用户手机实际接收消息、29 后台重启恢复、30 容器回收及持久化恢复、32 唯一推送主实例检查和 36 全量回归测试，均不能由这些局部用例代替。

## 三、界面四处标签调整

同一份电脑／手机共享组件 `public/nova/investment-assistant-view.mjs` 调整如下；没有改变配置字段或另建设置存储。

| 原标签 | 当前标签 |
|---|---|
| 持仓与账户风险 | 持仓与账户通知 |
| 助理报告开关（冲突字段名称） | 助理推送开关 |
| 启用投资助理报告 | 启用投资助理推送 |
| 盘中监控偏好 | 盘中监控推送 |

[UI 组件相关用例](producer-functional-round/paper/ui-labels.tap) 为 **13/13**。该记录不代表新增浏览器或手机现场验收，最终双端结果仍待总管。

## 四、验证阶段与原始证据

以下数量来自各阶段原始日志，**不能相加当作全量，也不能把先前冻结的通过结果移给后续补丁。** 文档整理阶段只读取日志，没有重复运行测试。

### P03：盘中生产者

| 阶段 | 精确结果 | 证据 |
|---|---:|---|
| 首批实际函数用例，修前 | 20 项：1 过、19 败；通过项为旧用户兼容 | [before.tap](producer-functional-round/intraday/before.tap) |
| 首次实现回验 | 20/20 | [after-first.tap](producer-functional-round/intraday/after-first.tap) |
| 持续大单流入正文遗漏，修前 | 0/1 | [repeat-flow-before.tap](producer-functional-round/intraday/repeat-flow-before.tap) |
| 原关联首次运行 | 184/185；唯一失败为旧裸缓冲夹具未加载新依赖 | [related-first.tap](producer-functional-round/intraday/related-first.tap) |
| **第一次冻结**原关联 | **202/202**；当时 P03 新增 24 项，另有 3 项原真实发送组合反例 | [related-final.tap](producer-functional-round/intraday/related-final.tap) |
| 独立发现的自带句柄替换缺陷，修前 | 0/1 | [managed-replacement-before.tap](producer-functional-round/intraday/managed-replacement-before.tap) |
| **最新单点修复后** P03 专项 | **25/25** | [managed-replacement-after.tap](producer-functional-round/intraday/managed-replacement-after.tap) |

25/25 与 202/202 属于不同源码阶段。该次修复仅修改 P03 替换分支及专项测试；后续共用 pushAll 最终 282/282 定向组包含当前 P03 专项，详见第五节。最终全项目结果待总管。原报价、历史降级、signalRefs、trace 和未知占位断言未删除，旧夹具改从真实 enqueue 进入。具体命令与范围见 [P03 报告](producer-functional-round/intraday/README.md)。

### P12：即时新闻

| 阶段 | 精确结果 | 证据 |
|---|---:|---|
| 固定基线上的原 27 项有效对照 | 27 项：5 过、22 败 | [before-original-27-filtered.tap](producer-functional-round/news/before-original-27-filtered.tap) |
| 初版新增用例回验 | 22/22 | [after-first.tap](producer-functional-round/news/after-first.tap) |
| 配置消失与异步个人回调四边界，修前 | 0/4 | [boundaries-before.tap](producer-functional-round/news/boundaries-before.tap) |
| 最终关联 | **143/143 = 31 项新增 + 112 项原关联** | [after-final.tap](producer-functional-round/news/after-final.tap) |

原 27 项修前对照只采用带 `filtered` 的日志；不使用选例过滤错误的诊断运行作为正式对照。全部中间失败、夹具依赖修复和测试选择说明保留在 [P12 报告](producer-functional-round/news/README.md) 与 [validation.json](producer-functional-round/news/validation.json)。这些测试执行原 server 函数、真实临时新闻 journal 和原私密队列，但使用隔离来源、时钟与网关替身。

### P07：模拟账户成交通知

| 阶段 | 精确结果 | 证据 |
|---|---:|---|
| 最初实际生产者反例，修前 | 0/8 | [before.tap](producer-functional-round/paper/before.tap) |
| 初版专项 | 11/11 | [after.tap](producer-functional-round/paper/after.tap) |
| 初版关联 | 50/50 | [related.tap](producer-functional-round/paper/related.tap) |
| 已保存设置删除后降级兼容，修前 | 0/1 | [settings-removal-before.tap](producer-functional-round/paper/settings-removal-before.tap) |
| 最终专项／关联 | **12 项新增；关联 51/51** | [related-final.tap](producer-functional-round/paper/related-final.tap) |

这些反例读取真实临时的原模拟账户服务，验证原成交绑定、账户重置、读失败、后续正常修订、设置撤销和无配置兼容；不修改实际用户账户，也不认证券商成交。

### 独立复核记录

| 路径 | 原始独立证据 | 证明范围 |
|---|---|---|
| P03 | [修前](producer-functional-round/review/p03-managed-replacement-before.json)／[修后](producer-functional-round/review/p03-managed-replacement-after.json) | 同一实际 enqueue/flush 接口序列，修后 jobs=0，原股票与模块句柄各释放一次；没有声称绕过真实 govTake 或连接实际网关。 |
| P12 | [原入选正文与 journal 复核](producer-functional-round/review/p12-selected-body-journal.json) | 入选第八条撤回时隔离网关 0 次；未入选第九条撤回时保持原允许路径，公共通道均 0 次。 |
| P07 | [原账户通知独立审查](producer-functional-round/review/paper-producer-review.json) | 只读代码审查：未发现新的确定阻塞；逐项核对原账户、代次、不可变绑定、设置、私密及目录边界。此审查本身未重跑测试。 |
| 共用股票入口 | [shared-stock-review.json](producer-functional-round/review/shared-stock-review.json) | **2/2**：原回调撤销新闻后公共／邮箱均不发送；公共 unknown 不重试且保留消息与事件占位。未将原风险／验证码用途归类为普通股票消息。 |

## 五、共用结构化股票 guard：本轮接线与独立复核完成

原 `pushAll` 已消费 `src/server/assistant-stock-producer.js`。适用范围限定为原 delivery 已成功且类型为 `intraday-recommendation`、`historical-trigger-observation` 或 `dated-stock-observation` 的结构化股票消息，并且没有有效 `assistantGrant`；不通过标题猜测消息性质，不将裸风险或安全验证码消息归类为普通股票消息。

该入口使用冻结的原 recommendationRows／newsRows 和实际正文代码、行业资料，合取用户已经保存的助理开关、股票类别以及持仓／自选／行业范围；整个实际正文范围必须符合所选模式。它合取原 `beforeSend`，再读当前设置和名单；在原回调及偏好检查通过后，再执行同一个原 `_newsReviewBeforeSend`，防止回调推进时钟或撤销新闻后绕过原 15 秒报价／新闻门禁。原私密门禁保持。不重排或局部删改已拼正文，不凭偏好或原 delivery 生成一级机会、P0、目录许可或 TTL。

**P06 的 name-only 边界：**若原主行的股票代码没有出现在正文中，只有股票名或同业名称，持仓、自选和行业模式拒绝整条消息，原因是 `rendered-symbol-scope-unavailable`；不能只核验主股票就声称全文均在个人范围内。`custom` 模式仍消费助理开关和股票类别，并保留原发送门禁。该拒发只说明本轮无法证明正文完整范围，不能推广为 P06 已完成全部身份封存或全部生产者已迁移。

| 阶段 | 已有精确结果 | 证据及状态 |
|---|---:|---|
| 首批固定 27 项反例，修前 | 8 过、19 败 | [before-final-27.tap](producer-functional-round/stock/before-final-27.tap) |
| 首版修后 | 27/27 | [after-first.tap](producer-functional-round/stock/after-first.tap) |
| 阶段性新增 30 项后的第一组关联 | 139/139 | [related-first.tap](producer-functional-round/stock/related-first.tap) |
| 同阶段第二组，不与第一组测试文件重叠 | 141/141 | [transport-related-first.tap](producer-functional-round/stock/transport-related-first.tap) |
| 回调后原报价／新闻缺口，修前 | **0/2** | [source-boundaries-before.tap](producer-functional-round/stock/source-boundaries-before.tap)；[真实原函数隔离网关反例](producer-functional-round/stock/final-source-probe-before.json) |
| **最终定向关联** | **32 项新增 + 250 项原关联 = 282/282，0 失败、0 跳过** | [related-final.tap](producer-functional-round/stock/related-final.tap)；[命令与指纹](producer-functional-round/stock/validation.json) |
| **独立复核** | **2/2，审查范围无未解决的确定缺陷** | [shared-stock-review.json](producer-functional-round/review/shared-stock-review.json)；未重跑全量 |

P03 自身原分组、来源和回调继续保留。先前 30 项新增及 139+141=280 是修复前阶段；最终 **32 项新增已包含在 282/282 内**，新增的两个修前失败用例分别证实公共报价在原回调后变为 16 秒、私密新闻在原回调后变为 unknown 的错误发送。修后重用同一原报价／新闻复查。最终组包含当前 P03、P12、paper 专项及原发送关联，不与它们先前阶段的计数相加，也不是全项目回归。具体范围和命令见 [股票入口报告](producer-functional-round/stock/README.md)。

独立两条组合复核分别证明：公共与邮箱的第二次原回调撤销新闻后，两路零发送、额度为 0、原股票与模块句柄各退一次；公共 unknown 回执只进入一次网关、不重试、额度为 1 且原句柄不退。代码及测试在本轮定向结果后冻结，最终全组冻结、全量与提交由总管统一登记。

## 六、未完成边界与本轮最终门禁

当前接线是在原实际生产者上增加偏好和原事实保护。未修改第一份规则，也未建立满足其合同的 source-review、strategy-review、独立 risk-review、model-validation、批准用途 TTL、稳定 user/account/system 身份或 H01 活动预留延续。未知或缺失不能补成 passed/verified。

P03、P12、P07 和共用结构化股票限制并不表示静态清单中的全部 99 个具名调用点已迁移；共用入口只覆盖上述三种原 delivery 类型，不包含所有无结构化身份的消息。P12 仅为即时正向新闻，不包含每日、周末、假期摘要。P03 只覆盖原盘中合并器入口；P07 只覆盖原模拟账户成交后的通知。没有把这三条路径扩入只限五类定时报告的跨日完整性范围。

| 最终交付项目 | 当前状态 |
|---|---|
| 全组源码冻结与最终提交 SHA | **待总管** |
| 本轮精确源码全量回归、静态与启动 | **10064项：10060通过、0失败、0取消、4条件跳过；静态与完整后台正常/禁网启动通过**，见VALIDATION.json |
| 最终精确 SHA 原 CI 与完整双端 UI | **待总管；28ab 的六绿仅为前检查点** |
| 真实飞书、手机接收、唯一主实例、私有卷、升级／恢复 | **未由本轮隔离证据认证，仍待现场** |
| 合并、正式部署、真实外发 | **本交接不构成完成或授权发布回执** |

## 七、切换与回退兼容

本轮三条生产者与共用股票入口的封存都在进程内消费原记录和原队列，**没有新增持久账本、配置正本或另一发送器**。进程内封存不保证重启后自动补发；在途结果未知时仍保留原占位，不能为了切换把它改成失败再重放。

回退会改变用户已保存设置的实际作用：较旧代码可能重新忽略盘中／新闻／成交通知及共用结构化股票消息的助理开关或范围。部署负责人应先暂停相关通知准入，妥善保留在途未知状态，再切换同一唯一实例并确认目标版本对这些设置的消费行为；不能删除保存设置来制造“旧用户默认允许”。原设置、新闻 journal、账户成交、通知与研究记录均保全，不能因回退丢弃新记录。

此前跨日归档的回退限制继续有效：如目标旧写者不维护 `assistantHistory` 与日内 index 的绑定，它可能只更新 index 并破坏一致性。必须停旧／新写者、保留完整同版 pushgov 数据和私有卷，验证兼容后再恢复写入；不能删 archive、重算摘要掩盖缺口或换旧卷覆盖新记录。操作细节继续引用 [跨日原写者交接](SERVER_INTEGRATION.md)，不因本轮没有新增文件格式而取消原约束。

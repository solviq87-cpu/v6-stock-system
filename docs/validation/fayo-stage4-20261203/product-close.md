# 第四阶段 J/K 产品线续接

基线：`51cea27f0ec77ebd28239fee3d8d07f5b7982c5c`。分支：`work/fayo-stage4-product-close-20261203`。本记录仅归属 J01—J08、K06/K07；不替代 120 项主矩阵或最终整机签收。

逐项机器台账：[product-close.json](product-close.json)，绑定代码 `8e05ac4832648caea0ab6d16c3774a643545deca`。10 项一项不缺：9 项已取得本产品线局部真实消费者/浏览器证据，K07 保留送达、跨阶段时钟及成熟目标证据不足的部分状态；最终签收均为 false。此计数不能直接作为 120 项完整验收的分子。

## 第一批：K07 通知历史原始时点

- 缺陷 `PROD-P2-001`：`push-log-readout.mjs:pushLogTimestamp` 将 `2026-02-30` 和 `24:00` 经 `Date.parse` 归一为另一日期，导致历史流水日期、发送时间和通道最近受理时间可被错误解释。原始记录不修改；展示现在将不能证明的民用日期/时间保留为未知。
- 真实消费者：`operations.js:pushHistory` → `projectPushLogReadout` / `projectChannelOverview`；接口 `/api/push-log?n=200`；原正式入口 `#/inbox/push`，PC `/`、手机布局 `/m`。
- 处理：限定显式时区的 ISO 日期、合法月日（含闰年）、小时/分/秒及偏移范围；保留合法数值时间、合法 0 分值和股票代码前导零；网关受理仍不等于设备收到。
- 反例：新增测试在修改前 22 通过、1 失败；修改后 Node 22.16.0 定向 23 通过、0 失败/取消/跳过/TODO。
- 原生 HTTP→原生页面：`scripts/fayo-product-close-browser.cjs` 使用原 `createFixture` 启动完整隔离后台，原生接口保留错误时间原值；查看角色接口仍拒绝返回私密流水（原接口错误合同 HTTP 200、`ok:false`）。两个浏览器视口 1440/390 均实际展开记录、按北京时间日期筛选并点击重新读取；每端至少 2 个完成的原生 GET、无页面异常、无整页横向溢出。未使用替代页面/伪成功响应。
- 原始日志与截图：`/workspace/fayo-resume-evidence/next/product/push-time-{before,after}.tap`、`product-browser.{log,json}`、`invalid-notification-time-{1440,390}.png`、`filtered-notification-history-{1440,390}.png`。私有数据未进入 Git。
- 成本：原生轻量校验，无依赖、无常驻服务、无外部网络请求；本批仅定向验证，静态容量及组合全量由集成线在最终 SHA 重新执行。
- 边界：隔离合成历史、浏览器视口，实际手机与真实送达均未验；外发 **0 条**。本项仅完成通知时点缺陷的代码与双宽度回归，不宣布 K07 用户价值统计或其他九项完整验收。
- 回滚：反向本批 `push-log-readout.mjs` 修改；原历史档案与通道配置未改变。

## 继续事项

核验 J01—J08 与 K06 已有原生雷达、不可变信号、次日结果、五图、字段差异、关注隔离、跨日期与返回状态、研究导出消费者；每项补实际证据和限制。账户线确认的权威持仓批次成本原有数据不展示问题由本产品线独占修复相邻 UI，账户规则仍由账户线维护。

## 第二批：J08 权威账户已有成本的实际展示

- 交叉缺陷 `S4-ACC-002` / `PROD-P2-002`（账户线发现、产品线唯一修复 UI）：原 `operations.js:authority` 只读取不存在的 `costBasis/basis`，忽略权威剩余批次的 `lot.cost`，后台已有数值却显示 `—`。
- 原合同：`lot.cost` 是人民币元的剩余批次总成本，已经包含归属买入费；`lot.fee` 不再重复加。明确 0 成本有效。缺成本、非法小数/溢出、批次股数不符均保持未知，不用 `price*quantity` 估算；兼容已有明确聚合成本字段。
- 原生反例：`scripts/fayo-authority-cost-browser.cjs` 通过 `/api/research/order-account` 原提交/模拟撮合真实生成 100 股成本 1005 元和 100 股成本 1105 元。修复前原表 `000001 / 200 / — / 2`，成本断言失败；修复后两个视口均显示 2110 元，实际点击展开两批成本，保留代码前导零。
- 当前可卖：不采信 `pos.sellable` 跨日旧缓存；本批显示明确未知，后续接账户线的原 `reconcile` 只读日期化回执，不由前端重算 T+1。
- 定向：`tests/fayo-account-readout.test.mjs` 8/8；原 `fayo-operations-browser-check.js` 19 视图、38 窄屏布局及原断言通过。新增原生账户 UI 两端均无页面异常、UI 账户写操作 0、原 revision/事件数不变。全部为隔离模拟账户；真实交易 0、真实外发 0。
- 日志/截图：`next/product/account-readout.tap`、`authority-cost-{before,after}.log`、`authority-cost-browser.json`、`authority-lot-cost-{1440,390}.png`、`operations-browser.log`。
- 成本/回滚：无新依赖；增加可见行的只读批次求和，费用和账本仍由原服务控制。反向该批 `account-readout.mjs`/`operations.js` 改动即可，未迁移或改写账户。

## 第三批：J06 返回状态、K06 原通知身份、J03 次日名单与日期化可卖

- `PROD-P2-003`：原生雷达设置搜索 `600000`、最新排序及历史日期后，经原按钮进入回测并浏览器返回，搜索变为 `''`。原生浏览器反例失败后，`opportunity-radar.js` 就地复用原 `ctx.viewMemory` 保存筛选、排序、历史日和显示数量；不保存证据/价格，历史重新走授权接口读取，原注销会清空全部 view memory。原通知 `signal` 深链优先于普通页面记忆。
- `fayo-opportunity-visual-browser.cjs` 保留原五图、实际日 K 点击、首次发现冻结证据、评分及只读情景断言，追加两个视口真实导航往返、关注切换前后原候选根身份不变、精确 `symbol+signal+day` 冻结依据读取、错误 signal 无机会且不回退最新同股。fixture 没有原来源信号时使用真正写入原 journal 的 `stateEvidenceId`，不把候选 root hash 冒充冻结凭据。
- J03 复用原 `fayo-pick-review-browser.cjs`，保留原乱序、故障、权限和无写入断言，只补“后一交易日有另一代码的名单→切换日期→返回原日”验证。两端均保持原 freezeHash/reviewHash、同日上下同时触达仍先后未知、模拟净收益未知；保留原名单，不用当前名单替换。原三组日后跟踪/HTTP/档案测试 33/33。
- 日期化数量：原 `read` 后调用原 `reconcile` 只读消费者，仅当 account revision、快照/账户双指纹、当日中国交易日期、非未来核验时点和逐股数量合同全部一致才显示当前可卖、批次预留、未完成卖单、扣预留可用。旧服务/失败/错版本/跨日均显示未知，不沿用 `pos.sellable` 缓存；不新增交易权限。
- 该 UI 与账户线 `b2d714d5f824fb0ac978fcf65dd8f2101d7dc634` 在临时 detached 组合目录核验通过，仍需最终集成准确 SHA 重验。本产品分支未复制或重复提交账户线代码。
- 回执：`radar-return-before.log` 真实失败，`radar-return-after.log`、`radar-deeplink-focus.log` 两端通过；`opportunity-neighbours.tap` 25/25；`account-readout-dated.tap` 9/9；`authority-dated-combined.log` 原生两端通过；`operations-dated-browser.log` 原19视图/38窄布局通过；`frozen-next-day-browser.log` 原生两端通过；`frozen-next-day.tap` 33/33。`replay-boundaries.log` 的 320/390/1440 原图表、切股、时点、返回、离线清理、撤权与 30 次原档案读取通过。原进化工作台 `evolution.log` 双端原 HTTP+worker、布局、返回草稿、导出、角色隔离通过。
- 限制：全部为明确合成冻结证据及浏览器视口；真机、自然交易日、真实送达尚未验。未把工程回执视为独立收益认证或全系统签收。无新依赖；回滚对应本批前端/脚本提交，原档案和账本不回滚。

## 第四批：J02 独立候选观测窗口与 J06 图表筛选恢复

- 原 `opportunity-study.readCode` 的同股日档案同时包含公开候选和私密观察，原输出没有各事件根候选身份与完整可知时钟。新增真实 journal/reader 反例在修改前不能区分两个原根，预期两份独立基线 10/20 元而失败；现在兼容附加 `rootSignalId`、被冻结状态原值 `firstDiscovery`、`knownAt=max(recordedAt,capturedAt,observedAt)`。三个必需时钟全部合法才读取，早查询/晚捕获/旧缺字段不提前可用；不重写原记录或推导缺失身份。
- `opportunity-observation-window.mjs` 只接受证券、原根、原交易日和首点一致的事件。按真实可知时点截断，独立根互不拼接；冲突不输出极值，未来/过期/错日/错股/缺身份不补样本，失效或风险后的点不延长该根。单首点明确后续未知；数值溢出保持未知。任何窗口都标记 `continuous:false`。
- 原 `opportunity-stock.mjs` 日 K 旁消费原 API：逐个原根显示首发现、留存报价范围、实际知悉范围、独立时点数和点间未覆盖。多点变化仅称“留存观测最大/最小变动”，明确不是完整路径 MFE/MAE 或全天最高收益；保留原五图与档案标记。
- J06 相邻缺陷 `PROD-P2-004`：原生导航返回后热力图分组从 `market` 变 `sector`、着色/轮动选择丢失。原浏览器反例失败；`opportunity-map.mjs` 复用原 route memory 保存分组、着色、板块、质量分组、归档日期与冻结游标；返回重新授权读取，不缓存行情，不自动恢复播放；同一历史日读回不错误清除既有冻结游标。
- 回执：`observation-identity-before.tap` 0/1；`observation-clock-boundaries.tap` 4/4；`map-window-neighbours.tap` 18/18；`product-final-targeted.tap` 27/27（含账户原合同）；`observation-window-browser.log` 与 `heatmap-return-after.log` 两端新窗口、真实 K 线、原五图、精确冻结通知、关注隔离与筛选恢复通过；`heatmap-return-before.log` 保存真实失败。
- 账户独立复核：账户线只读复核成本/批次及双指纹合同，补提核验时间的中国日期须等于声明交易日；已加约束及前一天核验时间反例。后端明确 `null` 的预留/可用数量保持未知，不伪造 0，也不掩盖同回执其他已知数量。
- 成本：无新依赖/服务；新增只读线性投影，窗口只展示最近 8 个，原记录全保留。最终静态 2 MiB、整机及准确组合 SHA 全量由集成线统一验收。回滚反向本批前端/兼容 reader 修改，原 journal 和账本不回滚。

## 第五批：J07 原授权导出与 J06 首层机会分组

- J07 没有另造导出服务：`fayo-product-export-browser.cjs` 启动原完整隔离后台，在原 `#/lab/records` 实际点击“读取研究档案”及“导出当前证据”。两个视口的下载文件与该页实际授权读回的整份 `selectedRun` 逐字段一致，原 hash、时点、来源版本、人民币单位及 `000001` 前导零保留；原导出为 JSON，公式样式文本 `=1+1` 保持字符串，不进入表格执行。查看角色不能读到私密导出；文件不含隔离令牌/口令/路径，URL 无令牌。源 SHA 仍由最终组合复验绑定。
- J06 首层 `discovery-map` 分组也会在原生返回时丢失，反例 `sector !== risk` 已保存。就地复用原 route memory 只保存分组、所选分组和其交易日，日期改变仍清除旧分组；注销沿原统一清理。双端原生返回后保留首层风险分组和深层热力图市场分组/评分着色/轮动板块，不缓存候选数据。
- 原始回执：`product-export-browser.{log,json}`、`original-research-export-{1440,390}.png`、`research-export-{1440,390}.json`；`primary-map-return-before.log` 失败、`primary-map-return-after.log` 两端原五图/窗口/精确通知/关注/返回全链通过。真实外发和真实交易均 0，实际手机仍待验。

## 第六批：原权威账户消费制度影子说明

- 依赖账户线准确 `36a09edbf54b1dc9e2c930c8b0239caa05856c8c` 的原 `reconcile.result.ruleExplanation`。原读取后消费同次回执，没有新接口/网络采集/写入；本产品分支未复制账户线实现。
- 原权威工作台低优先折叠“制度依据与未验范围”：真实观察日/时点、条款/实施日/审阅范围、官方原件链接与字节 SHA-256、既有消费者、逐证券/盘口/上市阶段/盘后通道未认证。明确影子参考不授予任何审批/通知/交易权限。
- 只接受原明确研究/权限旗标和一致日期；源码链接仅官方 HTTPS 主域/子域且不带凭据或查询串，原字节 hash 与源码/账户指纹分开表达。来源晚于历史时点必须标后验；不能伪装当时已知或逐股制度认证。
- 33 个账户/投递只读合同反例通过，包括恶意链接、日期矛盾、批准旗标、来源晚于核验时间；原运维 19 视图/38 窄布局通过。完整账户 36a09edb 基线 + 本 UI 的 detached 组合原生浏览器双端实际读取账户并展开制度/首条官方依据，11条、历史后验状态、原成本和0账户写均通过；截图 `authority-rule-source-{1440,390}.png`，日志 `authority-rule-combined.log`。
- 另保留一次不完整临时组合的启动失败日志 `authority-rule-incomplete-combination-failed.log`；该组合因未具备完整祖先依赖而失效，没有用作签收，改用完整 36a09edb 源码后通过。最终仍需根集成准确 SHA 重验；未部署、未外发、未交易。

## 第七批：J07/J08 原研究档案的存储范围与遗留结构读回

- 后台依赖库存/存储线 `2676e6a217e3b0a6caa5b22b56888846baa92374`（继承 `748c892a`、`8b98590a`）；产品线唯一修改原 `research-records.js:renderRecords`。没有新增 GET、重复扫盘、下载监听或清理服务。
- 原生最小反例 `PROD-P2-005`：原 HTTP 已 200 保留原 runId 与 `conditions:[null] / evidence:[null] / systems:null`，旧 UI 点击读取却显示 `Cannot read properties of null (reading 'id')` 并丢失视图。现在先消费同次 `readCompatibility`，选中不可数值评估时“封存证据/体系分歧/市场位置”保留原身份、日期、来源和中文缺口，数值判断未知，不构建 AI 工具，不用旧可读结果替换当前原记录。
- 同一原 GET 的 `storageReview` 在低优先折叠显示物理/截点可见/隐藏/选中数量、实际核验文件/JSON字节、可删0/保护范围、外部清单与引用未认证、实际写入日增长及本页原记录血缘。明确完整链核验后逻辑筛选，未称物理分区或历史磁盘容量；0 和未知分别表达。
- 私密持仓原 `research-structure-unavailable` 读回清楚显示“当前研究未知（结构不完整）”与当前原 ID/此前可读 ID，不回退为旧正常判断；保留原反对证据。测试仅在原临时 `paper.json` 开仓夹具经原启动迁入账本，未接触用户账户/配置。
- 原生回执 `records-legacy-before.log` 保存真实前端失败；完整 2676e6a2 + 本 UI 的 `records-storage-after.log/json` 两端实际读取、展开存储/写入日/血缘、切分歧/市场/持仓标签、展开未知持仓、下载原 legacy 字段、切回完整原 run 通过。读取计数绑定本次请求代次并有非零完成回执；本地标签追加 GET **0**，原已提交档案保持原字节/身份，无写入或删除。截图 `records-storage-legacy-{1440,390}.png`、`records-storage-{1440,390}.png`。
- 原 JSON 导出 `product-export-after-compatibility.log` 双端继续通过；原 `fayo-intelligence-browser-check.js` 读回/权限/前向评测邻接流程通过（`intelligence-records-neighbour.log`）。Node 22 语法及 diff 检查通过。没有借此签收后台完整历史/外部对象或最终整机；最终组合准确 SHA 仍须统一重验。


## 第八批：G06/G07 复用原私密工作台接线（交叉 J03/J08）

- 唯一消费文件为 `deep-research.js:renderDeepResearch/covarianceReadout` 和 `daily-pick-review.mjs:createDailyPickReview/observationExecutionReadout`。依赖账户线 `a9ffb2e86d12a7c45f786773a6aead7e3268052f`（G06）与 `c9c0ad08ce992ca191241549b7837aae72dc1e61`（G07）；验证组合基线 `c6c1c17394ea5e202dd4c26b93db00da3cbc9068` 加本批两份消费者，精确消费者 SHA-256 保存在 `risk-execution-browser.json`。不复制后端实现、不扩大原10项产品台账分母。
- 已复现 `PROD-P2-006`：原私密 `GET /api/research/deep` 取得非零小尺度协方差，原通用树保留英文诊断但以六位小数显示成 0（原生浏览器 `actual:0` 反例）。原组合“原历史证据与描述性参照”内部就地增加低优先只读折叠：共同标的、成熟窗口、固定持有周期、原可知时点、来源/样本指纹、收益平方单位、非年化；小尺度科学计数，PSD 与 PD 独立表达。四个预先固定的缩放单位阵收缩强度不是 Ledoit–Wolf 最优强度，不更改权重/执行权限。缺失或合同/截点不匹配保持未知，不补零或拼接不同窗口。
- 原逐股复盘保留旧字段和全部文字，消费同次 `GET /api/decision-center/pick-review` 的 `observationExecution`：原冻结发现价/身份、研究目标、原意图更新时间、交易所申报、原模拟入场和人工录入/往返对账分别呈现。意图原记录 pending 不被重写为到期或认证当前可执行；申报没有原回执就是未知；入场不等于已取得完整模拟往返净收益，人工净 67 元绝不转为模拟或券商净收益。
- 新 `scripts/fayo-risk-execution-evidence-browser.cjs` 启动原完整隔离后台与工作器，读取原带原生字节摘要的短线档案；44 个共同成熟窗口产生真实原算法非零协方差（PSD 是、PD 否）。模拟正例通过原 `saveLegacy` 校验/权威账本、原绑定计划标记和原 `createPaperExecutionReportStore.save` 生成 10 元×100 股入场；人工正例通过原冻结参与计划/人工成交/原对账产生净67、含费成本1027、往返费用11，不手填 paper source 或成交事件。所有资料都是明确合成夹具，绝非真实供应商/券商实测。
- 1440/390 两个原生视口实际点击原读取按钮、主题、所有新增诊断/矩阵折叠及四只股票的执行折叠；窄表可在原表容器横向读取，整页无横向溢出。同一次读取内折叠追加私密 GET 为0；缺第二只股票时原 API 真返回 null，页面未知且不渲染伪0矩阵。通过原 pending→编辑者批准→pending-status 取得真正 role=view 令牌，view/匿名原API与两个视口均无私密诊断/人工收益泄漏。
- 回执：`risk-execution-before.log` 原生数值反例；`risk-execution-after.log/json`、`covariance-private-{1440,390}.png`、`covariance-missing-{1440,390}.png`、`execution-manual-private-{1440,390}.png`。原协方差/执行投影/真实HTTP/冻结复盘四文件定向26/26，0失败/取消/跳过/TODO；原 `fayo-deep-research-browser-check.js` 双宽证据导入/原报告导出/乱序/权限回归通过，`fayo-pick-review-browser.cjs` 双宽原名单/日期/失败隔离/权限回归通过，日志分别 `deep-risk-neighbour.log`、`pick-execution-neighbour.log`。Node22语法及diff检查通过。
- 成本与回滚：无新依赖/服务/HTTP/扫描，最多12标的、60窗口的既有诊断只读呈现；反向本批两消费者即可，账本/档案/配置不回滚。最终静态2MiB、准确组合SHA全量与整机仍由集成线统一重验；真机、自然交易日、实际手机送达、独立在线/生产部署没有本批证据。真实外发0、真实交易0。


### 第八批回执纠正与脚本交叉审查

- `20d2795e` 保存脚本时有一处同步遗漏：原API权限正/负例、双宽正例、数值反例、原模拟/人工生产路径和26项测试确实执行，但“缺股双宽页面”“view/匿名双宽已挂载页面”“折叠GET=0”几组断言没有留在脚本，而输出仍含固定旗标。该旧回执不用于这些项目签收，保留原件 `risk-execution-incomplete-20d2795e.{log,json}`；不删除失败或拼接旧成功。
- 后续脚本补回两端原缺资料页面真正读取/展开并断言未知和0矩阵；view必须等待原深研私密读取按钮禁用及原公开雷达挂载，匿名必须等待原登录门禁，随后才断言无私密字段。各宽原深研1次、原复盘2次完成HTTP200/ok:true是本次非零正见证，再核验展开折叠不新增完成GET。结果列表保留各宽/角色已挂载边界；最终回执由这些原断言通过后生成。
- 已对本产品线5个新增浏览器脚本逐一复核输出旗标：通知未知日期/日期筛选绑定原完成GET与DOM；账户revisionUnchanged绑定末尾原read的revision/事件数；研究导出privateDataOmitted绑定下载逐字段比对/秘密哨兵/权限拒绝；存储legacyRawExportPreserved与tabReads绑定真实下载和非零本次GET代次。它们均有对应执行断言，不因空数组或未挂载页面自行报告结果。本次补遗漏的risk/execution脚本，并加强原通知重读按本次requestId等待完成回执、通知与导出先确认原seed设备真实role=view；未降低原断言或修改消费者。

- 修正后实跑：`risk-execution-after.log/json` 两宽均 deep成功完成1/pick完成2，deep启动2（保留原busy一次重试）/pick启动2，折叠新增启动与完成GET均0；缺股两宽未知，4个已挂载权限/登录负例通过。通知 `product-browser-scope.log` 两端本次重读完成且requestId非零（2/3），导出 `product-export-view-role.log` 两端下载与有效view拒绝通过。


## 第九批：L03 交叉 J07/J08 稳定视图与累计缓冲读耗

- 依赖存储线 `8896488abc9d61f520f28680914d5f4f8ca7f19a`，消费原同次GET新增可选 `readCost.attempts/completeBufferReads/completeBufferBytes`；不引入后台代码、不增加API、卡片、刷新或权限。原 `verifiedFiles/committedJsonBytes` 仅称最后稳定物理视图文件数/提交JSON体积，明确不是累计读量或全部底层I/O；累计完整缓冲读（含有界重读）独立呈现，缺字段保持未知。
- 原生前例 `records-read-cost-before.log` 证明旧文案没有该区分。完整组合 `4a9f2af751a1b33fa4900a0515b27a59e418435d` 加该UI的原HTTP→worker→正式records双宽通过：稳定文件2、提交JSON86222字节、尝试1、完整buffer读2/86222字节逐字段等于本次已完成GET；原legacy/切标签GET0/原导出/完整run切回/无横向溢出及无写删断言全部保留。证据 `records-read-cost-new.log` 和对应目录截图/JSON。
- 完整旧存储基线 `2676e6a217e3b0a6caa5b22b56888846baa92374` 加该UI的原HTTP双宽也通过；三项累计新字段真实缺失，页面分别未知而非0，见 `records-read-cost-old.log`。另保留一次在缺少旧存储后台依赖的本产品源码分支上原HTTP422失败日志 `records-read-cost-old-incomplete.log`，不用于旧版兼容签收。
- 本批仅9行原UI兼容及原浏览器断言，源码/脚本Node22语法及diff检查通过。无新依赖/外发/真实交易；反向本批消费者即可回滚，无账本或档案迁移。最终精确组合全量与实机仍待根统一签收。

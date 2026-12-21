# 绯曜 FAYO #1149 跨账号接续开发总指令

2026-12-21 北京时间午后交接。用户要求保留现有成果、优先消化等待集成、统一公共底层、持续清零自主项，直到原始 1229 项全部完成、接入并真实验证。先交付能运行的候选，再完成长期稳定性和最终验收。此文件是接续入口，正式签收权不转移。

## 2026-12-21 盘后 · FN086 公共研究资金身份与故障隔离

基线 fa54fc4c5c0acf73142ad45983259db429e17f8b。回退用 git revert 本批提交。933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453 不变。

- 公共研究与收盘复核共用资金解析。个股、板块须由响应明确给出对应代码和市场。拒绝数组隐式转换、缺失身份、撤回及冲突，保留原有大盘组合兼容。排队取消保留原错误码，统一中文提示。增量测试覆盖身份隔离、重复日期、研究闭环、收盘及排队取消。
- [600276 原采集器隔离记录](fayo-1149-context-isolation.json)。本次未指定板块。东方财富个股及大盘资金 HTTP 503，涨停和炸板池单独返回同日记录。不能用池日期认定资金有效。FN086 仍需同日真实个股资金行、完整板块来源及研究截点验证。

## 2026-12-21 盘后 · MD23 北交所股本与换手核对

基线 74c96965eacdf70e39e54241f5910df19cbdd4ba 的 CI 14 通过、11 跳过。恢复可在唯一开发分支 revert 本批提交。原始 1229 项仍为 933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453。

- [C02 与 MD23 盘后证据](fayo-1149-bse-turnover.json)。原采集器校验沪深北 5582 只当日名册，本次腾讯样本只取北交所 360 只，报价时间早于批次完成约 4706 秒，不具实时性。按 18 页原始流通股本及每手 100 股，以 Python Decimal 逐股核对 JS 整数复算。350 只两位一致、10 只有异。未认定差异原因，不覆盖原报，不送策略、训练或交易。
- C02 复用 /api/state 原有 bseTurnover 及 szseTurnover，在首页与行情总览现有收盘区核对。同日原名册缺失、页摘要重复、时钟错位、样本不平不显示。1440 编辑与 390 查看分别展开首页、行情总览并对照全部 18 个原始页摘要，无通知。复核用 scripts/verify-exchange-turnover.py 新输出路径 私有名册根目录 腾讯原批次JSON 2026-12-21。
- C06 复用 /api/kline-marks 原 exchangeTurnover 计算，按证券代码区分北交所与深交所。检查原始股数、快照、日线版本和时点。增量测试 86 项通过。北交所 920000 至 920003 的腾讯日线网关 501，个股自然正样本未通过，未替换为其他来源。沪市股本、股本盘中变化以及同批同日 C06 实页仍待核，MD23 不转完成。

## 2026-12-21 盘后 · 复盘资金冲突隔离

基线 4494468d0f55746ce616468fa8c9627f75d6b570 已通过 14 项 CI、跳过 11 项。回退本批用 git revert 对应提交。原号与签收不变，933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收仍 453。

- [FN086、MD08、MD12 分项证据](fayo-1149-close-flow-conflict.json)。600884 两次并发请求合并为一份归档。东财市场及个股资金均未取到。另测新浪超大单口径，响应行无代码，按固定 URL 请求，其价格 9.85、涨幅 2.60417%，与腾讯同日未复权收盘 9.84、2.5% 不符。无法据此判断哪个来源正确，未合并，不补东财缺项。此为独立比对，不表示该股入选涨停复盘池或具有同秒行情。
- close-stock-details 与 market-recovery 补读按原价核对，新浪无行内代码时额外要求已有独立价格。写入前再次比对，价格更正或重启读档时清除不匹配的资金字段，独立技术指标保留。仅有价格而没有资金参考价的旧记录需重新采集。59 项相关测试通过。
- 复核用 V6_BO/scripts/verify-close-flow-conflict.cjs 加私有宽度目录，仅在原始冲突仍存在时产出证据。接下来仍须同日东财原始行、自然盘中样本与完整归档，不调整验收标准。

## 2026-12-21 盘后 · RT071 市场宽度读取

基线 2f36e28202ec4db70c945548fd8e20dcd1769a1b 的 CI 为 14 通过、11 跳过。回滚本批用 git revert 对应提交。RT071 从开发转待集成，合计 1229，验证 933、集成 102、开发 122、盘中 8、外部 64，正式签收 453 不变。

- 仅固定市场范围的 POST /api/research/eastmoney-breadth 共享尚未完成的上游读取，不缓存结果。调用者仍分别鉴权、校验参数和响应前复查权限。与含北交所的研究、定时扫描及私人回执隔离。22 项相关增量测试通过。
- [RT071 回执](fayo-1149-breadth-retry.json)。隔离 HTTP 故障注入验证两个编辑并读、其中一个中途撤权收到 403、另一个收到来源失败并可重试。独立页面验证用 scripts/verify_breadth156.py 新输出路径 --standalone，首次注入浏览器断网，重试请求真实上游，未取得快照，页面清空旧结果。另一次直接适配器探测网关 502。不能以历史收盘替代或将 HTTP 200 计作业务通过。
- 待上游恢复核对原始分页、有效范围和结果展示。FN112、C26 及原交易时段要求不变。

## 2026-12-21 盘后 · 共享个股财报

基线 98406fa5a9c2ef33e8baf2ea1a32d69307885d04，远端 14 项通过、11 跳过。回滚本批可在唯一开发分支 revert 本批提交。开发验证 933、待集成 101、待开发 123、盘中 8、外部 64，合计 1229，签收 453 未变。

- [FN013、C06、C19、C40 真实实页证据](fayo-1149-issuer-period.json)。600884 在 1440 编辑与 390 查看页面读取相同版本，三卡在诊断展开逐段核对。一次公告任务，累计期财报适配器一次。东方财富 2026-09-30 三季报，毛利率同比增加 4.31 个百分点，每股经营现金流同比减少 0.3976 元。原件和模型推断未核，C19 继续外部阻断。
- 原 /api/analyze?view=issuer 的 issuer.financial 可缺省。复用公告队列的并发、过期、事件修订及来源限流。含报告期、披露日、修订日、收到时间、源摘要和人民币数值，只给当前研究使用。日期披露不能推定盘中首次可知时间，禁止倒填历史信号或重算原评分。无有效目录不启动此补充，F10 失败保留目录。仅支持通用企业口径。
- 176 项增量测试通过。一次在线读取未取得财报，保留公告，随后复测成功。复核脚本 V6_BO/scripts/verify-issuer-transcript.py 需传新输出文件与同股真实行情缓存。下一步仍需对照原始报表及有来源的候选、学习与风控资料，不能用当前公开数据替代历史可知凭证。

## 2026-12-21 盘后 · 跨账号接续批次

唯一开发分支 feat/muse-frontend-wiring-20261218。起点 7c0939384e3361c43900a336c5ac60633d89051f 已含交接提交及 #1148 的 561e4121。保留原历史，回退本批用 git revert 对应提交。只在本分支推进。默认主代理独立，受影响测试增量执行。

原号仍 1229，正式签收仍 453。开发验证 933（含签收），等待集成 101，待开发 123，盘中 8，外部 64。RT103 从开发转集成，未签收。证据见 [本批回执](fayo-1149-cross-session.json)，按以下范围解释。

- 600884 双角色实页见 issuer。原队列绑定同股同日期同标题转载段落，原件未核。C06、C19、C40 诊断展开共享一个版本，非全卡验收。历史研究只投影文字，不进入报价、策略、账户或学习。15:10 后当日日线仍提示未认证终值。设备建会话阶段两次通知入口，隔离无通道，研究阶段零次。无模型推断。复核用 V6_BO/scripts/verify-issuer-transcript.py 输出路径 同股原始日线缓存。
- C03 收盘复算与原榜分页隔离，同刻冲突和跨期失效。breadth 只有量价横截面，缺同期历史，不能声称全市场已评估。保留原停采状态。
- FN115、STR05 见 strategy。核对标的、日期和成本口径。12 股历史回放，411 次通过，H5 没有可判样本，缺公司行动声明不能推算收益。Radar 见 radar、sector，11 条原信号及部分路径，行业和概念探测 503。
- risk 用 603659、真实快讯与隔离模拟持仓，非真实账户。RT024、052、075 见 learning，空输入与权限拒绝不算学习成功。C23、C37 撤销证据后不再展示收益。
- RT103 见 privateProbe，隔离历史为构造样本。拒绝与互斥已实测，原始非空回执及恢复仍缺。不得为补证发送真实通知。

下一批先按原路由缺口和未判定字段推进。全量回归、盘中有效信号、财报与外部原件、长期稳定性仍待验证。禁止将候选进度写入正式签收。

## 2026-12-21 · #1149 换手率倍数统一

[STR01 原始条件核对](fayo-1149-turnover234.json)。实时扫描与收盘复盘复用原 quantHistoryConditions。条件 3、4 缺前五日任一有效换手率时不缩短分母。保留当日真实零换手和独立条件，未改阈值。12 月 18 日 5571 份完整同花顺日线前后结果相同。12 月 21 日 239 份腾讯日线缺证，条件 3、4 全部未判定。未改安装、认证、发布链或数据格式，未部署。回退使用独立工作区 54c6269dd4babbcebc2b1c8f22a1dda0e9f2264a，保留原始数据。

上批 54c6269d 的 Windows 安装与验证已通过。GitHub 安装账号 API 限流导致 [原提交覆盖检查](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/50753400728)失败。先核对最新头检查，不盲目重跑或手工改状态。前五日不足用定向 HTTP 测试核对，未取得自然盘中实证。600776 的同花顺单次样本仍止于 12 月 18 日，不重试暂停的腾讯批次。当前分类及正式签收无变化。

## 2026-12-21 · #1149 公司行为与复盘交接

[原始日线核验](fayo-1149-actions233.json)。C37、STR07 和 Radar 共用窗口，区分已声明发生公司行为、缺少声明和已声明无事件。已发生的窗口不再触发重复补价，缺证与受影响窗口不计算表现和止盈止损。真实 26 股 3120 根日线没有公司行为声明，已发生分支只有定向测试。未改安装、认证、权限或部署入口。未部署。回退至独立目录 336aa4938a7d249540eca63da682c16c0fcf6f9e，并保留配套原始档案。

### 接手时先核对这一节

本节优先于下文历史快照。上批 336aa493 的适用检查 15 项通过，11 项跳过。当前完整 SHA 从 PR 头和 git rev-parse HEAD 取得。正式签收 453，保持不变。原始台账仅 docs/validation/fayo-168-20261217/items.csv，候选状态见 fayo-1149-development.json。已验证 933、待集成 100、待开发 124、待盘中 8、外部阻断 64，合计 1229。自主 224。本次无新增候选完成。

1. 公共供数。保留原采集。交接检查时本机 PID 537057 存在，跨账号不可假定进程或目录仍在。腾讯日线批次自行暂停，原日志无法确定原因，不绕过限制。恢复前只运行下文 --inspect。已验证 239 份，符合评估范围还缺 2792 份。换手率条件 3、4 缺前五日口径，禁止估算或拼接。东财同口径资金缺证。
2. 统一接线。按 remainingByModule 消化待集成和开发项，先查 RT024 /api/learn-fused、RT052 /api/reference-strategy-stats、RT075 /api/research/learning-runtime、RT091 /api/risk-workbench 的真实业务输入。64/68 条通过。卡片字段 270/297，27 个缺口如下。正常空账户不报故障，空值不冒充已取得指标。
   - missing　C11/FD017、C23/FD155、C37/FD155、C23/FD156、C37/FD156、C23/FD157、C37/FD157、C23/FD158、C37/FD158、C03/FD182、C03/FD200、C03/FD226、C03/FD229、C03/FD244
   - ok-null　C06/FD031、C01/FD148、C02/FD148、C17/FD148、C38/FD148
   - ok-empty　C03/FD116、C03/FD225、C03/FD243
   - stale　C01/FD137、C02/FD137、C17/FD137、C38/FD137
   - invalid　C03/FD176
3. 研究及复盘。V6_BO/scripts/verify_action233.cjs 经原读取器和 reviewStored 处理 24 只腾讯股票的五个窗口，120 个窗口均缺公司行为声明。另两只新浪仅按公开研究读取。不得用公告目录没有事件代替无公司行为证明。src/core/daily-pick-review.js 和 public/nova/producer-review-contract.mjs 等已接入三态。核对后续同源声明、交易日历及公告正文。原价核对和异步多卡共享详见下文。外部 AI 综合推理仍缺完整实证。
4. 真实验收。FN029、FD137、FD182、FD200、FD229、MD15、MD16、MD36 等待自然盘中回执，先查既定安排，不重复排程。64 项外部条件见逐项台账，不重复探测。冻结 UI、40 卡、全部策略和长期稳定性未全量签收。只跑受影响验证，集中集成后再统一回归。沿用 #1148 已有整合历史，不重新合并。

## 2026-12-21 · #1149 独立发布同源原价

[C37、STR07 三路策略原价回读](fayo-1149-close232.json)。239 份日线隔离执行，趋势 30、连续收涨 2、涨停前 20，共 47 只证券。首次冻结保留独立原价及同源前复权核对，未改策略阈值、历史档案或正式决策。安装、认证、发布入口不变。未部署。回退至独立目录 189c41039f546936013df7f8e714598ff488b28b，保留数据副本。

上批 189c4103 的适用检查 15 通过，11 跳过。server.js 在原三路扫描发布时经 pick-producer-freeze.js 复用 closingBasisReview，仅将同批、同源、同证券、前收与收盘严格相等的独立报价凭据存入私有发布上下文。producer-review-readout.mjs 在原明细回显。scripts/verify_close232.py 使用原数据目录内的股票快照、settled-tx 日线与两份已保存模型，在临时目录执行三条接口并选择当日复盘页。仅核验原价及待收盘，旧档缺证不补写，收盘原报不作即时决策。后续需在自然到期后凭同源未复权日线、公司行为和交易日历回验，不移用本次隔离记录。C37 仍在开发，计数不变。

## 2026-12-21 · #1149 独立发布复盘窗口

[C37、STR07 真实归档双宽度验证](fayo-1149-windows231.json)。235 份发布记录中趋势扫描 275 行，去重后 221 个版本。1105 个窗口中原发布缺证 221，待收盘 442，日历未核实 442，已回验 0。未替代正式决策分母。变更限于回读投影、原页面及缓存版本，安装、认证和发布入口不变。未部署。回退至独立目录 29ab7b1479608bfca24b7797abd97d3042f5a4ff，保留原档。

上批 29ab7b14 适用检查 15 通过、11 跳过。用 FAYO_VERIFY_MATURE=1 与 FAYO_DATA_ROOT 指定原归档父目录执行 scripts/verify_producer139.py，读 12 月 18 日前 344 条原始事件，核对 12 月 21 日到期窗口。全部独立信号共 335 个 T+1 缺证。下一步从新发布时点留存同源原始价和标识，核对交易日历及公司行为证据。不得将原 tx、em 简码或前复权日线改写成未复权原始凭据，不回填旧信号。C37 保留开发状态。

## 2026-12-21 · #1149 收盘归档续采与同批核对

[收盘与页面实证](fayo-1149-close230.json)。MD02、MD18、STR01 复用上批独立运行包 2f13199a05611161da944d010d752a42f1f7700b。市场总览到六条件命中页同批，239 只评估，238 只有评分，97 只命中。尚缺 2792 只符合评估范围的历史。原采集已自行暂停，旧日志无法区分连续缺失与访问限制，不盲目重试。未修改运行服务、安装、认证或发布入口，未部署。回退使用上述独立包并保留原档。

从 V6_BO 执行 `node scripts/prepare-scan-history.js --inspect <收盘目录> 2026-12-21 <腾讯私有目录> tx all`，只核验不联网。5574 只有量，239 份有效，全部范围缺 5335，含规则排除的 2543。下一步确认来源恢复和交易日后再按 eligible 续采，保留各来源独立目录。新采集先检查全部已有档案，限制立即暂停，不绕过治理。新回执只记固定错误类别及有限证券样例。002212 同花顺仍止于 12 月 18 日，前五日换手率未齐，不把估算成交额当实报。候选和正式计数不变。

## 最新进展 · 同股同步、资金取证及收盘门槛

上批 de5a2b7ee8cd30ea10f21de8ad735abfb4a7cade 已推送，15 项适用检查通过，11 项跳过。[本批证据](fayo-1149-refresh229.json)按原编号关联，不改正式签收。

* C06、C19、C40、EV15。public/nova/news-risk-receipt.mjs 合并同一客户端与证券的读取。显示期每分钟向本地复核有效版本，重新可见时复核。已过期、错证券及失效版本不得沿用；原交易日、快照或报价编号不符时只展示目录。scripts/verify_issuer228.py 验证三卡首次和恢复可见各一次共用读取，保留展开状态。服务端对两股各一次目录读取。未验证自然事件发生与公告正文。
* FN086、FN087、RT060。scripts/capture-public-market-context.js 只合并完全相同的在途采集，server.js 拒绝歧义参数。src/research/automatic-research.js 及前端失效处理防止新证据复用旧研究时点。scripts/verify_context229.py 实取600884双请求单归档，两路东财资金源失败。不得混用其他定义资金或更改原历史决策时点。
* MD02、MD18、STR01。scripts/prepare-scan-history.js 复用原日线有效性检查，拒绝未完成、错时或异股档案。scripts/verify_market229.cjs 核对原始快照、三所证券分母和轻筛。核实日线前不得把轻筛计入策略完成。已有采集不重启，延用原来源及日期隔离目录。下一步按已核实收盘日线重放并登记实际评估、缺输入、排除及命中。
* 候选验证933、待集成100、待盘中8、开发124、外部64。接口64/68、字段270/297。正式签收453。外部推理、当日同口径资金与自然盘中核验仍保留缺口。

## 上批 · 联网目录、收盘证据与同版分发

先读[个股深度分析](../requirements/fayo-stock-deep-analysis.md)和[联网联合分析与分发](../requirements/fayo-online-ai-integration.md)。上批 e4ff853a6dd535fd8135c23193d97039d7f2833b 已推送，15 项适用检查通过，11 项跳过。规范随 scripts/export-1149.py 导出的证据包保存。以下为[双端实测](fayo-1149-joint228.json)，未新增任务或改签收。

* C06、FN013。server.js 的 analyzeStock 复用 src/core/stock-measurements.js 对同股连续已完成日线做5、20、60、120日计算，越过前20日上沿也只待确认。两个实测样本各100根，120日保留未判定。688049 同批六条件第3、4、6条命中，原财报四项可回查。600884 不从查看动作推导入选。
* C19、EV15、FN084、FN086。GET /api/analyze?view=issuer&code=600884 经原授权读门禁，src/server/issuer-research-queue.js 异步复用 src/research/issuer-public-facts.js。有效期内共享当前目录和原收盘批次的只读比较，披露日期、查询时间、行情时间分列。每只实测证券只进入一次适配器，最多15条，不证明全文及源覆盖。限并发2、总积压16。停用或失败不阻塞内部结果。临时隔离进程仅在 V6_PUBLIC_ISSUER_READ=1 时允许该项公开目录读取。
* C06、C19、C40。public/nova/news-risk-receipt.mjs 共用，muse-live.html、muse-live.js、market.js、research.js 与 card-audit.mjs 走原位置。scripts/verify_issuer228.py 在隔离副本回放休市显示会话，保留真实查询时间。1440 编辑端600884、390 查看端688049 各核对15条来源。600884 在三张核验卡复用同一版本。未校验所有原卡。RT060、FN087 另在002077自动研究页面核对同输入哈希。定向39项及发布兼容37项通过。
* 下一步优先消化待集成与开发共同缺口。补公告正文与修订、行业政策和主营、估值等证据，核对事件更新时已打开页面的失效、重点名单调度、跨批风险及同类去重，再按原字段核对其余业务位置。尚无合规零费外部模型推理实证，不把规则解释冒充模型。保留8项自然盘中验证，未运行的完整回归、未证明的1229项均不晋级。

## 上批规范基线 · 个股、联网与卡片联合研究

接手先读[完整个股要求与原号映射](../requirements/fayo-stock-deep-analysis.md)和[完整联合研究及分发要求](../requirements/fayo-online-ai-integration.md)。持续目标已更新。任何执行者不得删减、另起系统、重复蒸馏或扩大1229项。下文历史进度按最新小节优先。

* #226 基线 7cfd6a141734a1212d57bcd70ebde0ea5139451d 已推送，15 项适用检查通过，11 项跳过。正式签收453不动。开发验证933、待集成100、待盘中8、实际开发124、外部64。接口64/68、字段270/297，新增规范不作为验收证据。
* C19、FN084、EV15、FN086 已有 V6_BO/src/research/issuer-public-facts.js 和 src/server/issuer-research-queue.js。[实际目录证据](fayo-1149-issuer227.json)含上交所600884与新浪002077。仅确认目录、来源链接、披露日期和查询时间，未核实正文或精确发布时间。队列合并请求、限制积压、失效及失败退避单独验证。
* FN013、C06 的 src/core/stock-measurements.js 新增连续收盘位置与前20日箱体，RT060、FN087 的 src/research/automatic-research.js 和 public/nova/research.js 复用原体系和36规则。只读解释，不授予交易、通知或训练资格。
* 下一步先接共享研究数据到个股、自动研究与新闻原入口，再按原卡业务字段分发。验证同批真实个股、双端页面、切股、断网和修订。目录检索与规则解释不能计作外部AI模型推理。仓库运行边界见 AGENTS.md。未取得合规零费用模型、全部公告正文、行业政策归因及全卡端到端证据前均保留缺口。

## 最新进展 · 第五条归档板块证据

上批 a3fe50813dec14cbba4adcc18cd20f789ce0c1ad 已推送，15 项适用检查通过，11 项跳过。[本批](fayo-1149-groups226.json)沿用[上批](fayo-1149-inputs225.json)同一东财池文件、31 份逐股日线和 28 份缺口。未取得全部策略成熟结果，STR01 仍待集成。未新增签收或盘中回执。

* server.js 在启动恢复时登记涨停池原实例，src/core/live-fourteen-evidence.js 核对证券、板块、归档和接收时点、来源、交易日、同批数量及重复项。仅在原分组为空时为十四条件研究补充第 5 条。未修改 S.ztDayProbed、实时分组或账户，禁止交易、训练及通知。C20 与条件池同时显示原始时点和非实时标识。
* scripts/verify_inputs225.py 已加入逐股独立行业计数及双端归档提示核对。同一个 79 只证券的东财原池，原样本范围 59，评估 31，缺输入 28。按原阈值，24 只可由同板块数量支持，7 只第 5 条仍未判定。研究通过 11 只，未判定 20 只。不得与另一个时点的线上批次直接比较命中数。定向检查 46 项与放行兼容 37 项通过。

## 前批 · 十四条件输入与并发

上批 6e6c5b9895cecafd86480293177992b90f38cd26 已推送，15 项适用检查通过，11 项跳过。[离线原扫描和日线凭据](fayo-1149-inputs225.json)。本批独立回放，不能反推 13:59 批次的缺失原因，不算自然盘中或精选池归属，不改变 STR01、SYS06、RT052 状态。

* server.js 的 computeMyRules 及 src/core/live-fourteen-evidence.js 共用在途执行，拒绝缺失评估行。POST 结束复核编辑身份，未产出新批次不当作成功。保留 60 根门槛、原窗口和报价时效。C20 与十四条件池经 public/nova/fourteen-receipt.mjs 共用缺口校验，重复、重叠或不明原因不通过。旧批次无逐股原因时明确提示。
* scripts/verify_inputs225.py 传入新输出文件与含 readAt 毫秒时点、stocks_snapshot.json、ztPool_snapshot.json 及 .kline_cache 的获准公开行情目录。临时进程回放时钟，阻断 em.fetch 系列并让失败延迟 75 毫秒产生重叠，统计原扫描次数，不造行情。四个重叠编辑请求一次执行。59 只中 26 只仅有保留值、1 只无日线、1 只交易日不符。31 只各用 101 至 109 根腾讯日线，4 只研究通过，27 只未判定。编辑及查看双端逐条对照 434 项原判据。离线与原始盘中两批分开，不能合并样本或据此评价收益。

## 前批 · 十四条件判据与恢复

上批 3fc0f5539101fe1acb978a626dfc9007cbdfcde4 已推送，15 项适用检查通过，11 项跳过。[原始零通过批次](fayo-1149-rule224.json)与[早先的通过批次](fayo-1149-rule215.json)分开核对。SYS06、STR01、RT052 仍保留原状态。原候选池无独立来源标注，禁止按同股补归属。

* src/core/market-display-snapshot.js 接受旧 30 条和新 120 条的完整留存窗口。零通过批次核对原始分母和未判定数，变更后即时持久化。阻止乱序命中回写。42、120 条与重启用定向测试验证。
* src/ui/reference-strategy-stats.js 从原板读取留存未判定证券及缺数条件编号。public/nova/fourteen-receipt.mjs 为 C20 和条件池统一计数。scripts/verify_rule215.py 传入新输出路径与原快照目录，双身份从原卡实点进入条件池，核对 12 月 21 日 13:59:25 的 59 只候选。58 只缺输入，唯一评估的 002583 缺第 6、7、8、12、14 项。通过和排除均为 0，待核 59。原件未说明 58 只逐只缺失原因。未作盘中确认。

## 前批 · C26 已存板块档案与收盘摘录

上批 f27f94e9e16f7d0cc02a31357d7d0cd0e21043db 已推送，15 项适用检查通过，11 项跳过。[双宽实操回执](fayo-1149-sector223.json)承接[原目录回执](fayo-1149-sector153.json)与[权限及重试](fayo-1149-sector-reading.json)。仅 FN081 已存读取转候选。C26 整卡真机、FN082、FN083 与 RT082 保留原状态。

* public/nova/tianshu.html 的 C26 不再对仅 POST 的决策链、宽度和关联任务发送 GET。未选股只读 public-sectors 和 stock-observation-status，原工作台显式操作。public/nova/research.js 共用目录校验、失败原因和收盘行业面板。src/core/public-sector-research.js 从已核事件返回成员批次哈希、归档时刻，与后续目录版本分开。
* scripts/verify_sector223.py 使用 verify_refresh222 的历史目录配置，另需原 check/data/close-review-reports/2026-12-18.json 和 FAYO_SECTOR_ARCHIVE 指向的目录存档。隔离回放 12 月 21 日开盘前，查看端锁定。编辑端双宽实点 C26 及原 lab/sources，行业和概念原回执各 HTTP 503。两端另读 12 月 18 日封板与炸板行业摘录，逐条核对 67 只的代码、名称、行业。未将摘录归为全目录，未运行采集、通知或交易。

## 前批 · 双端行情刷新

上批 7340216b27ca7ff1d95e403985668a43c56a3372 已推送，15 项适用检查通过，11 项跳过。ACT03 转候选完成，[双端回执](fayo-1149-refresh222.json)。入口 public/nova/tianshu.html 的 fetchChan 读取 /api/state，板块和宽度刷新不写共享个股，重点刷新校验时点、来源和交易状态后才注册重点股及雷达。暂停时允许单次读后台，失败保留原时点，不显示自动重试倒计时。手动读取不强制供应商采集。

脚本 scripts/verify_refresh222.py 复用 verify_pages85 的 FAYO_DATA_ROOT 及 V6_CLOSE_HISTORY_DIR（ths1149 与 scan1149），传入不存在的 JSON 输出路径。隔离回放 12 月 18 日腾讯收盘行情与新浪名册，390 触控只读、1440 鼠标编辑，两端实操暂停、断一次请求、单次重读、恢复、详情刷新。宽度时点 16:15，指数时点未核实。暂存隔离另用两条原报价做映射对照，未发布信号。未验证真机及自然盘中，不替代 UI11 或 ACT05。23 项相关检查通过。

## 前批 · 盘中动量与每日选股复盘

上批 8716b7536a68f4cbf0d53737fd8027368c617505 已推送，14 项适用检查通过，逐提交核对受限流影响。本批[五次请求时点、原始名册和中央冻结缺口](fayo-1149-scope221.json)，沿用[上午原批](fayo-1149-momentum200.json)。冻结 UI 及阈值不变，未增加依赖。

* FN005、POOL04。server.js 的 intradayStrongScan 按原版本、名册、范围、时段与期限复用未判定结果，编辑重算重新取数，逐次附加哨兵，不修改共享结果。public/nova/market.js 单列名册缺报与缺原生涨速。13:40 快照 5582 只，范围内 4423，排除 4145，未判定 278。13:50 快照收到 1800，名册中未收到 3782，范围内 797，排除 738，未判定 59。两个原批均有两次主动重算，后续只读未重算。未断言缺报原因或零命中。混合命中和缺项仅定向测试，待合法同口径原始涨速、实际候选和即时核价。
* C23、REVIEW09。src/server/daily-pick-runtime.js 与 src/core/daily-pick-review.js 共用决策缺口去重，空名单新写版本 3。按原 days 核对五期限，重复、缺项不借用其他期限。原日 3 份中央冻结都未取得完整扫描依据，最后一次缺市场宽度、同口径涨跌停家数及封板率，且没有源端策略候选。public/nova/daily-pick-review.mjs 从原哈希回读原因。禁止用独立发布的 5 行替代中央名单。待真实中央入选及到期回执。
* 脚本 verify_momentum221.py 传入新输出路径和含原快照与 data/exchange-roster 的目录，临时进程回放原时间。verify_pick221.py 传入新输出路径及获准使用的 daily-pick-research 目录，仅复制 12 月 21 日前九条至隔离实例，原档不写。请勿重复跑同批历史数据。

## C16、FN061 冻结账户入口

上批 cfcf78524302503df05ad4521a85d749f6d97d73 已推送，14 项适用检查通过，逐提交核对受 GitHub 安装令牌限流。RT091 补充回执指向本次已验证的双账页面，旧档仍见下文。

首页 / 与移动入口 /m → 账户与安全 → C16 → openRecoveryPhone → /nova/ui.js 的 privateChallenge → 原有身份接口 → 换绑 → 重新读取脱敏标识。原相对路径在两个入口均不可靠。初次加载不展示演示号码，只读隐藏，无法核实先禁用。核对[双宽度回执](fayo-1149-phone220.json)、[原设置与登录门](fayo-1149-recovery-ui.json)及[原卡片权限](fayo-1149-masked-read.json)。脚本 scripts/verify_phone220.py 传入新输出文件，正向换绑追加 --change。仅临时身份、虚构号码与禁外连传输，禁止接入真实通知。仅浏览器计时过期，未证明真实设备、号码归属、外部投递。C16、FN061 转为候选完成，正式签收仍独立。继续消化未接线原号。

## RT091 双账恢复核价

上批 d3cf1ce6c371fe4d8816560ef0d397db8a6548af 已推送，GitHub 逐提交核对仍有安装令牌限流。保留[基础风险档案](fayo-1149-risk-archives.json)与[本批只读页面证据](fayo-1149-reader219.json)。scripts/verify_reader219.py 参数为新输出文件和授权快照 stocks_snapshot.json，按摘要核对。临时实例加载后研究风险中心读回 5582 条，全部过期。pool、pre 均无恢复时间，页面明确显示证据不足。未发送真实通知。

src/server/risk-workbench-runtime.js 与账户估值共用 freshMark。只取有效报价时间，发送前复核不接受时间倒退。混入冲突及未来报价、过期、故障与恢复属于定向测试，不能替代真实故障恢复。仍缺授权持仓、有效逐票行情与完整估值等证据，RT091 不升档。接续按台账的待集成组推进，避免重复回放同一快照。

## RT075、C32 研究预检

上批 5ee251210de1919468bad355b54d4cd675f6ae49 适用检查 14 项通过，逐提交覆盖核对遭遇 GitHub 安装令牌限流。待新头覆盖核验后再判断，未豁免。原采集实例不切版、不重启。

src/core/learning-runtime-preflight.js 对已冻结当日的重复计划只核对观察条件，防止当天采集就绪掩盖观察来源冲突。沿用原代理、冻结档案、工作进程准入及日志，不改变控制器指纹。public/nova/learning-readout.mjs 同时供给 C32 和研究页。冻结天数与来源日分开。模型清单摘要不能证明推理或策略有效。

[页面空档案回执](fayo-1149-runtime218.json)由 scripts/verify_runtime218.py 加新输出路径生成。临时配置只有目录定义，未导入个人资料。GET、POST 均需补数据，未写研究档案。匿名及只读均拒绝。[原有学习证据](fayo-1149-learn-workflow.json)继续保留。故障分支由隔离测试覆盖。RT075 仍需真实授权的当日历史、因果选股与因子证据及本地模型核对。禁止伪造输入或付费调用，优先继续 RT091 及待接线模块。

## RT024 融合统计与学习时点

上批 9d930bde782b995570211d4588fb84c39867619d 的适用检查已通过。src/core/learning-outcome-integrity.js 的 outcomeWindow 共用于原始回验、进度、质量审计、经验分档及融合报表。目标日 15:10 前或结果实际到达前不入样，时钟矛盾和错交易日单列。新标签记录原日线接收时间，老标签只有日历和原有证据，不能反推真实收件时间。竞价隔日上午补验走原日线，不借次日价格。保留原启动去重和冲突归档机制。

[实测回执](fayo-1149-fusion217.json)通过 scripts/verify_fusion217.py 在临时目录回放原始市场信号，仅需新输出文件名和授权的同批 signals 快照。编辑身份经学习页面读回，匿名和查看身份拒绝。125 条中历史 32、事后 66、竞价 27。竞价尚待回验且属于当日封板目标，绝不能作为次日最高涨幅至少 3% 的样本。此次该目标无有效样本，频率留空。保留[既有运行和权限证据](fayo-1149-learn-workflow.json)，不改正式签收。待实际产生有原始确认时间与完整结果的同目标记录后复验 RT024。继续处理 RT075 与 RT091 的业务证据，勿重复采集相同档案。

## C07、C25 首开与偏好保存

回滚锚点 f9504193281f7473c94ae181dc81f2f7ade4611e 的 GitHub 适用检查通过。public/nova/tianshu.html 的 bootstrap 先核对身份再调编辑接口，查看端保留公开诊断。配置未读不使用演示偏好。普通通知的开关与通道配置、平台受理、实际投递分开。表单只提交改动及原始版本，未确认、冲突均不自动重试。通知路由仍由原配置管理，表单不承诺切换通道。

[首开和冲突实证](fayo-1149-prefs216.json)由 scripts/verify_start216.py 在临时实例生成。查看端未发起所列 20 条私有请求，编辑端启动读配置一次，无启动写入。另在临时编辑账户提交零上限，独立请求修改上限后旧表单写入返回 409，核对最新配置和未改动项。推送自测只使用本地替代传输，未发送通知。未验实体设备、外部网关与接收端。C07 和 C25 继续待集成。后续沿学习样本和风险原始证据处理剩余接口，勿重复运行首开检查。

## RT052 十四条件原始归属

上批 b557b930db952f806dade5088eb48674bb989db9 已推送，适用检查通过。沿用[原始十四条件档案](fayo-1149-pool198.json)，[本批页面回执](fayo-1149-rule215.json)核对原快照摘要、计算时间、双角色和逐股判据。[原权限和空池回执](fayo-1149-learn-workflow.json)保留。运行 scripts/verify_rule215.py 时依次传入新输出路径及有权使用的三份公开快照所在目录。

marketDisplayState 选择原板 → src/ui/reference-strategy-stats.js 读取 myrules → 与原池共用 public/nova/fourteen-receipt.mjs → /api/reference-strategy-stats 的 rulePublication → C20 与策略研究页 → 十四条件原板。11:25:18 原始研究批次 58 只，缺输入 1，评估 57，未判定 40，原判通过 16，排除 1。留存 30 只明细，16 只通过股各 14 条逐项回读。历史回放不构成盘中实测。独立板通过与精选池来源不同，严禁按同股、八字评分或筛选门槛推断归属。RT052 仍需原精选池明确策略记录。上批运行包不含本次改动。后续推进学习样本与风险证据。

## C26 逐股档案核对

从 870aaf1d4211abdf6a715ebffab81a43433e2c2f 接续。旧运行包不含本批。原卡与诊断共用 public/nova/observation-archive.mjs，回读核对各根价格、量、时间、来源与口径。server.js 限定唯一参数和身份，src/core/stock-observation-research.js 返回空档归属。沿用 FN078 真实采集及 FN117 工作簿预览，未扩大导入权限。

[历史回放与失败对照](fayo-1149-archive214.json)用 scripts/verify_archive214.py 在隔离目录读 FAYO_DATA_ROOT 下 ob36/observations 的原始响应。600519 腾讯 120 根未复权日线，查看身份拒绝、6 种参数冲突拒绝、东方财富空档、混源对照拒绝、原档重读通过。后者只改动浏览器收到的副本。未实发，未验证实体手机。C26 从开发转待集成。后续按下方研究和风险缺口推进，保留盘中计划。

## C22 午休回测

整合后仅在 #1149 继续。整合交接提交 ea60b35c961689ed07af48f416c2e96e896a94e9 的 GitHub 适用检查通过，条件跳过不计实测。[C22 午休回执](fayo-1149-recess213.json)与[原收盘回执](fayo-1149-score-run.json)分开。收盘扫描、历史评分共用 server.js 的 requiredCloseScanDay。午休用启动时同一名册及当时已完成的日线，必须收盘核对的时段仍需同一有效批次。public/nova/research-extensions.js 分列运行和保存的编号、评分版本及失败状态。仅停止本地等待，不能声称后台已取消。

隔离回放原始 5582 股快照及同花顺历史，5563 只进入计算，216957 个样本。桌面停止等待、移动宽度接续，查看端读到同一运行编号，30 条明细对原始下一根日线，错配对照不显示结果，独立进程读回同一编号。未认证历史成分股，未模拟成交，不代表收益。复用 scripts/verify_score63.py，第三参数为自有隔离快照路径，仅在当前市场时段不启用收盘档案时使用。C22 从开发转待集成，尚需实体设备整卡核对。回退到 ea60b35c 可恢复整合后、午休修复前版本。继续研究及风险实证，保持原 1229 项。

## 开发分支统一 · 只在 #1149 继续

整合提交 [6ceda93d0739f6c7fca5789bb3528a0d6af97ae9](https://github.com/solviq87-cpu/v6-stock-system/commit/6ceda93d0739f6c7fca5789bb3528a0d6af97ae9) 在 GitHub 已核对双父，#1148 独有未纳入提交为 0。PR 仍为草稿，已解除原分支冲突。

本次授权仅为 #1148 → #1149 的开发历史及有效成果整合。#1149 是唯一后续候选。#1148 未写入，不另行开发，不关闭 PR，不向其提交，不在 GitHub 点击合并。dev、主分支、生产环境均未变更。无新增授权时禁止后续合并、部署、实发、实盘及新增费用。

[整合逐文件清单、冲突与回归](fayo-1149-integration211.json) · [R10 原行情双端回执](fayo-1149-privacy210.json) · [原仓蒸馏原件](fayo-168-20261217/reuse-20261219/README.md)。两个远端回滚点分别为 #1148 `561e41218c28b1032d0705973b34793f8095f057`、#1149 `8613eb8303f30121cfb0405609116a24facc76c1`。R10 独立提交 `ef7083c8ab840a6adbae6449572902c3603798ba` 为整合第一父提交，#1148 为第二父提交，原提交可从 Git 直接取回。原机另留三条 rollback 本地分支和已验证增量 bundle，跨机无需它们。

```sh
git log --first-parent --merges -1 --format='%H %P' --grep='Unify FAYO'
git merge-base --is-ancestor 561e41218c28b1032d0705973b34793f8095f057 HEAD
git merge-base --is-ancestor ef7083c8ab840a6adbae6449572902c3603798ba HEAD
# 如需回读整合前程序，在仓外独立空目录运行，保留现有分支和数据
git worktree add --detach ../fayo-before-integration ef7083c8ab840a6adbae6449572902c3603798ba
```

* 21 个 #1148 提交在同一历史链中保留。141 路径按最终结果分为 33 同内容、38 保留已融合的新实现、1 测试适配、2 交接重写、64 原件归档、3 原台账不替换。32 个 Git 冲突已消解。保留 #1149 全部现有运行逻辑，避免重复注册服务、任务、路由和重复计算。
* 行情使用 em.js 的核价与故障恢复、monitor-capacity 的派发凭证和二次核对、quote-observation-view 的统一时点、analysis.js 的流式 MACD。研究保留原 36 规则和交易所视图、K 线跨页连续性和历史身份核对。双账沿用 paper-unified-view 已核的冻结资金及账户分离，secure-backup 保留无写入校验与轮转，权限沿用 bindReadRole 的延迟重验。UI 使用当前 nova 控制器与缓存内容哈希。历史材料仅放在 docs 供复核。
* 复核发现旧比对中“用例已覆盖”不足，已在原分页测试补入查看者不得同步副本、会话过期拒绝、缺失日线不得借用报价日、重复和越界参数。Node 22.24.0 整合回归 29 文件 561 通过，发布兼容性 37 通过，其余四份测试复用同一运行源码的 R10 定向结果。开发整合不改变正式签收。原表编号相同，110 行内容不同，40 行状态变化在本候选均已完成。以来源 SHA 查询原表，保留正式记录，14 个仍需证据的差异编号见清单 requiresFurtherEvidence。
* R10 已接线。用 12 月 21 日腾讯原始收包按昨收设置隔离自选条件，603926 同时有公开和个人观察，603900 仅有个人观察。当前及历史双端页编辑 35、查看 34，查看端四个私密标识均不可见。个人条件优先于错误公开标签。属于隔离真实行情回放，不计八项盘中验证。
* 下一步按本页优先级推进。R16 已完成同族去重，跨族增益未验证，保留待集成。研究优先接入可追溯候选、观察成熟样本及风控原始输入。不要把八字排除门当作明确策略来源。

## 交接后增量 · MD07、MD12

首版交接 c754172964e0a685383a311dd19e5e8bcd83facf 之后，修复主源重复时仅保留空标记造成的冲突信息丢失。重复仍不得记为净救回，同时逐条约束较旧、同刻改价、稀疏字段和显式冲突。严格更新且合格的报价可恢复评估。源码和测试仍为下述 market-batch-evidence 两文件。运行 `node scripts/verify_duplicate208.cjs` 可从仓内脱敏数据复核。[14 组顺序、14 组逆序、28 组隔离改价](fayo-1149-duplicate208.json)全部符合预期。腾讯原收包仅注入消费角色测试，未冒充真实主源，保留待集成和五类数字。下一步查新到的真实异源同名册证据，无则直接转研究与风险同批供数。下文 5091de79 包已包含本段增量，提交后工作树干净，无待回收代码。

## 直接交给下一账号

> 请接续绯曜 FAYO #1149。仓库 solviq87-cpu/v6-stock-system，唯一开发分支 feat/muse-frontend-wiring-20261218。先核对远端 PR 头、分支和未提交内容，保留所有现有成果。必读 AGENTS.md、V6_BO/AGENTS.md、docs/validation/fayo-1149-handoff-latest.md、docs/requirements/fayo-stock-deep-analysis.md 和 docs/requirements/fayo-online-ai-integration.md。运行 python V6_BO/scripts/track-1149.py 核对最新台账。按原始编号批量打通真实供数、执行、页面和证据。优先处理待集成和共同根因，兼顾实际开发。不要重做已通过的工作。不得伪造数据、改统计口径、改正式签收、改冻结 UI 或策略规则。不得合并、部署、操作真实证券账户、发送真实通知、增加费用或传递凭证。每批结束更新交接、台账和提交，直到自主任务清零，外部条件逐项登记。

[草稿 PR](https://github.com/solviq87-cpu/v6-stock-system/pull/1149) · [代码与台账锚点 82eba211d1b5cdd8cdbbf8939c70af4a8204df03](https://github.com/solviq87-cpu/v6-stock-system/commit/82eba211d1b5cdd8cdbbf8939c70af4a8204df03) · [上批 f91c10887e05be32b93425b591891b435357466f](https://github.com/solviq87-cpu/v6-stock-system/commit/f91c10887e05be32b93425b591891b435357466f)。上次运行包锚点为 [5091de791c8adde79f4316ec35f054af505dd650](https://github.com/solviq87-cpu/v6-stock-system/commit/5091de791c8adde79f4316ec35f054af505dd650)。最新开发版以本分支第一父链和整合记录为准。完整分支头用下列命令读，避免自引用 SHA。82eba211 推送后工作区干净，之前未提交的行情源码、测试、核验器、回执和台账均已入库。无另存待打补丁。原机临时资料见后文。

已有副本先查状态，脏工作区原样保留。新账号需原仓合法读取与该分支推送权限，使用自身 GitHub 认证。若工作区不同，可在新目录执行下列命令。已有副本跳过前两行。

```sh
git clone --branch feat/muse-frontend-wiring-20261218 https://github.com/solviq87-cpu/v6-stock-system.git fayo1149
cd fayo1149
git status --short --branch
git fetch origin feat/muse-frontend-wiring-20261218
git rev-parse HEAD FETCH_HEAD
git log -1 --format=%H -- docs/validation/fayo-1149-handoff-latest.md
git merge-base --is-ancestor 5091de791c8adde79f4316ec35f054af505dd650 HEAD
cd V6_BO
python scripts/track-1149.py
python scripts/export-1149.py /tmp/fayo1149-export
```

本地版本落后时另建干净 worktree 指向核实过的远端头，先核对新提交，禁止强推、清空旧目录或覆盖他人改动。导出读取已提交树，保留 Git 历史。输出 FAYO-1149.csv 按候选状态筛选全部编号、原要求、证据、复核缺口、外部条件及提交。另有 68-routes、40-cards、297-fields、64-external、126-sources、168-references 各 CSV 及 FAYO-1149-evidence.zip。导出文件留在仓外。

## 进度与证据索引

[原始唯一范围](fayo-168-20261217/items.csv) · [逐项状态及证据](fayo-1149-development.json) · [外部条件和解除路径](fayo-1149-external-conditions.json) · [原始业务核对](fayo-1149-close-audit.json) · [批次记录](../../HANDOFF.md) · [部署边界与回退](../../DEPLOYMENT.md)。末尾列出全部原号。旧报告 307、交叉表和历史分母仅供追溯。测试、提交、字段、分支差异和整改子项不能充抵原号。

|互斥状态|数量|处理|
|---|---:|---|
|1 开发及验证完成|933|正式 453 加候选 480，未受影响不复测|
|2 已开发待集成|100|先接正式调用链和页面|
|3 等盘中验证|8|只认自然交易窗口的独立回执|
|4 仍需开发|124|与同依赖的状态 2 一起处理|
|5 外部条件|64|逐号按条件表解除|
|合计|1229|自主 224，全部未完成 296|

## 下一步，按共同依赖并批推进

1. **公共底层**。MD07、MD12 已修主源缺字段未进预计算时的旧备价误救回、异步字段凭据改写和同刻冲突。入口 `em.js` → `server.js` 的 createMarketBatchEvidence → `src/core/market-batch-evidence.js`，与 stock-measurements、quote-observation-view 协作。onPrimary 留首包，onBatch 复制字段凭据，finish 后 commit 绑定名册、报价和版本。量比 f10、五分钟涨幅 f11 及速度补齐须同刻同价、原价 ID 及双回执，超 15 秒只可进入合格基础池。见 [首次重复](fayo-1149-duplicates160.json)、[乱序](fayo-1149-index-order.json)、[本批](fayo-1149-batch206.json)。5582 条原始快照均进入批次评估，非全部可交易。8 股 14 组同刻多次接收。隔离改价和重复各一，剩 5580。尚缺真实主备切换、同批冲突隔离的最终链路实证。优先查现有同一名册主源与发布回执，确认主源重复时归因、切源不倒退、队列和界面未采纳冲突。无自然样本保留待验，不制造冲突冒充现场。定向测试 `tests/market-batch-evidence.test.js`，核验器 `scripts/verify_batch206.cjs` 依次接公开档案目录和行情目录，切勿反复跑旧对照。
2. **待集成**。按末尾模块号，行情 → 扫描与 Radar → 个股和股票池 → 模拟盘、双账与风控 → 复盘学习和卡片。相同批次、历史输入和账号权限合用一次实测。先处理下表跨卡缺口，验证生产入口、首次空账户、真实有记录两条路径。已完成的 R06、R09、R10、R14、R15 保留。
3. **开发**。124 项中模块 09 有 50 项，先沿研究样本、原发布冻结及合法历史数据解决三条研究接口，再复用同日快照和账户归属核验风险。模块 03 有 16 项、06 有 13 项、07 有 10 项。联动解决 22 池、六形态、十四条件、36 规则和 Radar 输入。检查七周期历史覆盖、同口径主力资金、深市两融原时点、板块、涨速原生值、复权、窗口成熟及样本外缺口。缺项明确返回原因和未判定。不把早期“22只异常”“36条不足”沿用为当前计数。见 [形态](fayo-1149-patterns195.json)、[条件](fayo-1149-fourteen-receipts.json)、[规则](fayo-1149-rule-criteria.json)、[池](fayo-1149-pool198.json)、[策略范围](fayo-1149-strategy-scope.json)、[涨速](fayo-1149-momentum200.json)。
4. **真实运行和验收**。最后集中核对模块 12 及稳定性。完整验收门槛见下文。单项有真实证据就及时转候选，修改 track-1149.py 对应原号的证据断言并用 --write 生成，再无参核对。不得手改通过数、原 CSV 或签收。每批简报增量、五类、接口及字段、公共修复和确切阻断。仅验证受影响路径，遵循仓库提交约定更新根目录两份记录。前端改动同步 `node scripts/sw-cache-version.js --write`，检查差异后集中推送本分支并核对远端 SHA 和 CI。

### 剩余接口与字段

累计读取 64/68，尚未通过下列四项。权限 E 编辑、V 查看依原契约。严禁将 200、空数组或无权限当业务成功。以导出中的原接口、补充证据和实际响应为准。

|原号|入口|接续定位|
|---|---|---|
|RT024|GET /api/learn-fused|[学习模型和成熟样本](fayo-1149-learning155.json)，核对融合分母及有效业务结果|
|RT052|GET /api/reference-strategy-stats|src/ui/reference-strategy-stats.js，原始档案、观察窗口及真实可确认时点|
|RT075|GET、POST /api/research/learning-runtime|src/server/learning-runtime-job.js，[学习流程](fayo-1149-learn-workflow.json)，核对隔离任务、权限、读回|
|RT091|GET /api/risk-workbench|src/server/risk-workbench-runtime.js，[风险原档](fayo-1149-risk-archives.json)，区分空户、持仓和证据缺口|

原卡逐项符合 270/297。下表 27 处，17 个不同原号，不能再次加到任务总数。逐卡原契约、实测及证据见 297-fields.csv。

|卡片|缺口|
|---|---|
|C01、C02、C17、C38|FD137 观察时点过期，FD148 两融原时点为空|
|C03|FD116、225、243 候选为空，FD176 范围完整性无效，FD182、200、229 当次报价缺失，FD226、244 计数缺失|
|C06、C11|分别为 FD031 数据质量报价时点为空、FD017 通知结果缺失，禁止实发|
|C23、C37|FD155–158 原发布证券、冻结哈希、原价、观察窗口缺失|

### 今日盘中及现场状态

2026-12-21 北京时间 12:19 查询“核验 #1149 盘中八项”。原定 10:30，状态 active，last_run_time 为空，可见历史为空，系统提示历史可能省略成功记录。本机 /tmp/1149-intraday-20261221.json 不存在。**可证通过 0/8，无法确认是否实际触发**。FN029 快捷锁仓，FD137 仪表盘，FD182 量化，FD200 竞价，FD229 盘中强势，MD15 同名册净救回，MD16 过期、名册外与冲突，MD36 重点刷新，逐项均无本次有效结果。保留 [原核验器](../../V6_BO/scripts/verify-1149-intraday.py)。原账号自动化不会随 Git 转移，先核对原任务会话和合法回执，禁止重排、重复运行或以历史代替。

原机 /workspace/rc1149/candidate，PID 537057，node ../launch.cjs，端口 3000，旧版 a1a4d6d6，午间仍在运行。保持采集，不重启、不试登录已锁实例，不触碰账户文件。PID 仅供原机定位。无活跃子代理，无待收的子代理分支。构建及隔离浏览器已结束。新账号不要假定继承进程、自动化、临时目录或密钥。原机 /workspace/scratch/real203/data/signal-evidence 为公开档案，real197 下 stocks_snapshot.json 与 data/exchange-roster 为 11:20 批次，早盘快照见 real182、184、184b、187、189、193、194、195 各 real 前缀目录。原始缓存未入 Git，跨机只继承去敏回执。缺原档时等合法采集或授权迁移公开子集，不上传整个运行目录。

## 继承边界和技术来源

* [逐文件裁决](fayo-1149-1148-comparison.json)。#1148 远端核到 [561e41218c28b1032d0705973b34793f8095f057](https://github.com/solviq87-cpu/v6-stock-system/commit/561e41218c28b1032d0705973b34793f8095f057)，共同基线 e9815c2d85f4ea8dd964feb727359515181d9d35。当时 128 独有、12 分歧、1 相同。按原裁决沿用模块差量 61、改写交接 2、适配双方 9、等价 1、用例覆盖 1、保留来源资料 67。12 处为根目录两份交接、V6_BO 的 em.js、server.js、public/nova/{operations,research}.js、public/sw.js、src/core/stock-observation-research.js、src/server/research-workspace-job.js、src/strategy/research36-observation.js、两个分页与研究 HTTP 测试。逐文件看 reviewStatus 与 blob，避免恢复旧文件覆盖后续修复。尚需最终业务等价验证，尤其研究输入、真实资金、风险与双端显示。[早期冲突材料](fayo-1149-conflict-resolution-20261220.md)只作历史索引，现按本页开发整合清单执行。
* [Muse 交接](fayo-muse-handoff-20261215/) · [独立整改](fayo-independent-branchB-reuse-20261219.md) · [盯盘接口](fayo-workbench-market-handoff-20261219.md) · [复用清单](fayo-reuse-inventory-20261219.md) · [专项蒸馏](fayo-open-source-distill-20261219.md) · [重复项裁决](fayo-distill-overlap-adjudication-20261219.md)。已适配正式 nova 与行情链路，接入状态以逐号台账为准。旧候选单测、审查结论不能替代产品验收。
* [原仓 50 文件](https://github.com/solviq87-cpu/v6-stock-system/tree/561e41218c28b1032d0705973b34793f8095f057/docs/validation/fayo-168-20261217/reuse-20261219) · [文件哈希、表格与基准](fayo-1149-reuse.json) · [126 路](fayo-1149-sources170.json)。原目录含 README、tsp-core、策略、新闻、Agent、通知、行情压测、审计及 remaining307 等，按清单取原件。14 表 Excel 为从原 CSV 重建、逐格核对的副本。另交 FAYO-1148-reuse-50.zip 和 FAYO-1148-reuse-14.xlsx。116 项审计和 307 历史余项不追加总数。MACD 原中位 36.693 → 17.608 ms，源码匹配。受控故障探测 8 → 1，128 股补全，20 并发 150 → 129 请求。历史 409 定向及四工作流须依原提交、运行记录引用，不能移作本次通过数。126 登记中原取样返回 14，失败或无返回 6，无匹配回执 100，部分 5，文档 1。非独立性、授权和时效分别核对。
* 直接复用现有成果。明确缺口才读对应源码和调用链。数据治理可参考 daily_stock_analysis、tick-stock-panel、AlphaSift、QUANTAXIS，执行参考 NautilusTrader、Hikyuu、vn.py、LEAN、RQAlpha，研究计算参考 Qlib、vectorbt、TA-Lib、Polars、DuckDB，调度与恢复参考 APScheduler、Tenacity。不能只读 README。其他组件同样先查许可证、版权和费用，已核 pandas BSD-3-Clause、d3-array ISC，保留声明。不得违规引入受非商用限制的 Tivelo。禁止重新蒸馏、推倒重建、双系统、盲增框架、微服务或数据库迁移。

## 总指令和十二层执行契约

以下是持续执行的约束及入口，尚未达标部分继续归原编号。代码均相对 V6_BO。Node 的 server.js 组合已有模块。public/nova 经鉴权 API 获取后端计算结果，不复制核心算法。读写分别追踪版本、账户、批次与时间。沿同一证券和原始记录核实源 → 缓存 → 计算 → 策略 → 证据 → 接口 → 双端 → 操作持久化与回读。

1. **行情**。em.js 与 src/server/market-snapshot-runtime.js 统一名册、主备探测、健康、限频、超时、熔断、退避、请求合并和恢复。腾讯、新浪、东方财富及其他有效源按权限、能力、可用、受限、暂故障、不可用区分。单源失败不拖垮整轮。限流先合法缓存、历史和同口径备用，不重复打源。
2. **数据契约**。src/core/quote-observation-view.js、stock-measurements.js 统一证券、市场、交易日历及 enriched。保留 code、tradeDate、quoteSource、quoteAt、receivedAt、price、priceBasis、volume、volumeUnit、amount、原记录及字段凭据。来源时间不被接收时间刷新。原生、厂商、自算、历史分开。不同主力资金定义不拼接，量额、复权、币种和周期核对后再用。
3. **缓存与持久化**。src/server/market-snapshot-commit.js 和 [缓存链](fayo-1149-cache-chain.json)。快照用 at、snapshotVersion、rows 与交易日名册哈希约束，版本、输入和失效键绑定。瘦存储、共享计算、增量更新、原档不可覆盖，防污染、重复读写和重启丢失。
4. **扫描调度事件**。market-batch-evidence → src/server/opportunity-radar.js → /api/opportunity-radar 与 /receiver → nova。全市场每 10 分钟，重点、持仓、自选、异动每 5–10 秒。变化提高优先级，榜单和异常事件捕捉名单外机会。发现与确认分离，确认重新取单条 15 秒内新报价，基础扫描不能授权即时决策。去重、幂等、限并发、防积压、任务隔离及恢复。见 [队列](fayo-1149-queue194.json)、[事件](fayo-1149-radar202.json)。
5. **指标**。analysis.js、src/strategy/historical-indicators.js、cached-kline-adapter.js 共享七档 K 线和全部原始指标。统一算法、单位、周期、版本、缓存，复用 MACD 优化，按需批量、向量化、增量。卡片、股票池、评分、复盘、回测相同输入同结果。
6. **策略**。src/strategy/strategy-service.js、a-share-patterns.js、research36-observation.js、src/core/radar-rule-execution.js。22 池、六大形态、十四条件、36 规则、Radar 均须真实输入、执行、判断、输出、异常和证据。不可只注册或独立运行。多策略只跨不同类型计票，[同类归并](fayo-1149-family203.json) 已验，同类多标签不增加独立票数。
7. **评分证据**。候选、独立综合评分、命中依据、样本量、成功率、窗口、时间和失效条件回链 src/core/signal-evidence-chain.js。突破压力先待确认，站稳上方或回踩守住再抬起才确认承接。历史收益从系统实际可确认并提示时起算。独立盘中快讯保留，禁止实发。
8. **业务状态**。待核实、未判定、未命中、有效、已失效和外部阻断互斥。缺数据不能判未命中。历史、模拟和自然交易明确隔离。空户、无持仓、无个人记录显示正常空态，不塞占位值，不把没有证据记作通过。
9. **账户风控**。src/server/risk-workbench-runtime.js、advanced-account-risk-job.js，参见[双账](fayo-1149-book-risk.json)、[风险](fayo-1149-risk-workflow.json)。账户归属、权限、持仓、自选、模拟盘、双账、T+1 和原风控规则统一。事务、版本冲突、幂等、审计、防重复记账、越权和重启丢失。只在隔离授权测试身份操作。
10. **回测、复盘与学习**。src/server/close-scan-runtime.js、research-workspace-job.js、learning-runtime-job.js 和 src/strategy 下历史适配。实时与回放同语义，冻结当时名册、可见数据、策略版本和原发布。任务隔离、样本外验证，禁止未来函数、事后选样、污染、重复投票和未成熟样本学习。保留原始阈值和业务定义。
11. **接口与产品**。完整冻结 UI、导航、40 卡、全部原始字段、指标、图表、证据及交互。public/nova/operations.js、research.js 等按原契约接线。逐卡核实真实结果、加载、错误、合法空态、操作与刷新恢复。防日期切换迟到响应和跨用户污染。
12. **日志监控恢复**。关联数据源、任务、模块、调用链、版本、操作日志和失败原因。可体检、定位、恢复，禁止吞错或静默降级。见[缓存恢复](fayo-1149-cache-recovery.json)、[权限](fayo-1149-recovery-access.json)、[离线](fayo-1149-offline-recovery.json)。验证断网、进程重启、损坏、任务续跑和关键状态回读。

主代理统一底层、数据契约、接口、架构与集成。用户允许按需 3–6 个子代理，最多 6 个，先锁原号与文件边界，禁止下级代理、重复领取、覆盖、额外审查层级和调研团队。普通工作用胜任的低成本模型，复杂算法、架构和安全由主代理把关，完成及时释放。一个底层问题一次解决，优先实际可用版本。所有能自主完成的持续推进，不把问题交给主工程。外部逐项尝试合法零额外费用方式，只在条件改变时重查，明确所需授权、数据或环境。

## 运行、验证与回滚

整合后候选包 FAYO-1149-6ceda93d.zip，SHA256 `402b4c4a1ee6869a10b0640411953ab9140a05d8bf328b6c442bcd6cf1ee6bd7`。[整合运行回执](fayo-1149-package211.json)、[前包](fayo-1149-package208.json)与[原源码隔离回执](fayo-1149-scope205.json)。Linux Node v24.22.3，Chromium 156.0.8078.79。2379 个运行文件和 26 个控制文件。跨机没有附件时在仓库 V6_BO 下执行第一行重建并核新摘要。已有附件从第二行起，核验下载包摘要。仅绑定回环，空闲端口，独立目录。

```sh
python scripts/build-windows-host-bundle.py --sha 6ceda93d0739f6c7fca5789bb3528a0d6af97ae9 --output /tmp/fayo-rebuilt.zip
sha256sum -c FAYO-1149-6ceda93d.sha256
unzip FAYO-1149-6ceda93d.zip -d fayo-6ceda93d
cd fayo-6ceda93d/tian-shu-windows-host/payload
TZ=Asia/Shanghai HOST=127.0.0.1 PORT=31149 V6_ISOLATED_BOOT_SMOKE=1 node server.js
```

打开 http://127.0.0.1:31149/nova/index.html 或根目录，按首次流程创建隔离身份。烟测模式不启动常驻采集。包不含市场原档、私有账户或口令。未签发，未做 Windows 安装或生产部署。回滚仅停止自己启动的隔离实例，保留配套数据副本，切回独立旧目录和对应数据。上一已核包 5091de791c8adde79f4316ec35f054af505dd650。禁止清库、覆盖在跑实例或重写历史。

* 测试索引见[整合检查](https://github.com/solviq87-cpu/v6-stock-system/commit/6ceda93d0739f6c7fca5789bb3528a0d6af97ae9/checks)、[前版检查](https://github.com/solviq87-cpu/v6-stock-system/commit/5091de791c8adde79f4316ec35f054af505dd650/checks)、[代码提交检查](https://github.com/solviq87-cpu/v6-stock-system/commit/82eba211d1b5cdd8cdbbf8939c70af4a8204df03/checks)、[历次提交](https://github.com/solviq87-cpu/v6-stock-system/pull/1149/commits)、[回执断言和原号映射](../../V6_BO/scripts/track-1149.py)。5091de79、82eba211 适用的逐提交证据、逐 SHA、静态门禁、quiescence 工作流、select、smoke 检查通过，merge-history 跳过。CI 条件项按实际执行范围，不能推定全天运行。已有本地测试按根记录及导出包索引继承，未存原始日志的项目不补造。
* [双端历史核验](fayo-1149-browser-review.md)、[行情覆盖](fayo-1149-rank197.json)、[竞价跟踪](fayo-1149-followup201.json)、[证据回读](fayo-1149-receiver196.json)。整合后解包再次核对 R10 双端权限、公开与个人档案隔离，见上方实证。此前 5091de79 解包编辑端 1440 和查看端 390，936 条公开原档、34 股、翻页 24 → 34、21 日查档、18 日空、19 日拒绝、迟到响应隔离。早期 check-close-workbench.py 的 measure_wash 在临时 server.js 插桩，版本 37191154dc76。原包未插桩，按 productionSignalVersion 用源码清单及 tick、logSignal、fusedProb 函数独立复算 142c47519ce2，两端一致。除运行版本外回执逐项一致。留档版本不同仅供查阅。
* 最后统一回归全市场读取、实际评估、正常排除、未判定，故障切源、乱序过期、并发和积压，CPU、内存、存储、网络、长稳、断网与重启、权限和资金安全。真实页面从首次安装、查股、行情、扫描、策略、异动、持仓自选、模拟盘和风控到研究、回测、学习，逐卡对齐指标、评分、证据及原号。最终交付运行包、架构与调用链、继承清单、逐项验收、性能稳定性证据、阻断解除条件、推送 SHA 和回滚记录。未满足前不宣称全绿。

## 五类完整原号索引

按整合时的原始顺序分组。括号内为该组条数。后续变更从最新已提交台账导出，保持正式签收独立。

### 1 · 已完成开发及验证（933）

* 原签收保留（401） 01.a、01.b、01.c、01.d、01.e、01.f、01.g、01.h、01.i、01.j、01.k、01.l、01.m、01.n、01.o、01.p、02.a、02.b、02.c、02.d、02.e、02.f、02.g、02.h、03.a、03.b、03.c、03.d、03.e、03.f、03.g、03.h、03.i、03.j、03.k、03.l、03.m、04.c、05.a、05.b、05.c、05.d、05.e、05.f、05.g、05.h、05.i、05.j、05.k、06.a、06.b、06.c、06.d、06.e、06.f、06.g、06.h、06.i、06.j、06.k、06.l、07.a、07.b、07.c、07.d、07.e、08.a、08.b、08.c、08.d、08.e、08.f、08.g、09.b、09.c、09.d、09.e、09.f、09.g、09.h、09.i、09.j、09.k、09.l、09.m、09.n、09.q、09.s、10.a、10.b、12.b、12.c、13.b、14.a、18.b、19.a、22.a、23.b、23.c、24.a、24.b、24.c、24.d、24.e、24.f、24.g、24.h、24.i、24.j、24.k、24.l、25.b、26.a、26.b、27.b、28.b、29.a、29.b、30.a、30.b、30.c、30.e、30.h、31.c、31.d、31.e、32.a、32.b、32.c、32.d、32.e、32.f、32.g、32.h、32.i、33.a、33.b、33.c、33.d、34.a、34.b、34.c、34.d、35.a、35.b、35.c、35.d、35.e、35.f、35.g、36.a、36.b、36.c、36.d、36.e、36.f、36.g、36.h、36.i、37.a、37.b、37.c、37.d、37.e、37.f、38.a、38.b、38.c、38.d、38.e、39.a、39.b、39.c、39.d、39.e、39.f、40.b、41.a、41.b、41.e、41.f、41.g、42.a、43.a、43.b、43.c、43.d、43.e、43.f、43.g、44.b、44.c、44.d、44.e、44.f、44.g、46.a、46.b、46.c、46.d、46.e、47.a、47.b、47.c、47.d、47.e、47.f、47.g、47.h、48.a、48.b、48.d、48.f、49.a、49.c、49.f、49.h、49.i、50.a、50.b、50.c、50.d、50.e、50.f、51.e、51.f、51.g、51.h、51.i、51.j、51.k、52.a、52.b、52.c、52.d、52.e、52.f、53.a、53.b、53.c、53.d、54.a、54.b、55.a、55.b、55.c、55.d、55.e、55.f、55.g、56.a、56.b、56.c、56.d、56.e、56.f、57.a、57.b、57.c、57.d、57.e、57.f、57.g、58.a、58.b、59.a、59.b、59.c、59.d、59.e、59.f、60.a、60.b、60.c、61.a、61.b、61.c、61.d、61.e、61.f、62.a、62.b、62.c、62.d、62.e、62.f、62.g、63.a、63.b、63.c、63.d、63.e、63.f、63.g、64.a、64.b、64.c、64.d、64.e、64.f、64.g、65.a、65.b、65.c、65.d、65.e、66.a、66.b、66.c、66.d、66.e、66.f、66.g、67.a、67.b、67.c、67.d、67.e、67.f、67.g、68.a、68.b、68.c、68.d、68.e、68.f、68.g、69.a、69.b、69.c、69.d、69.e、69.f、69.g、69.h、69.i、70.a、70.b、70.c、71.a、71.b、71.c、71.d、71.e、72.a、72.b、72.c、72.d、72.e、72.f、73.a、73.b、74.a、74.b、74.c、74.d、74.e、75.a、75.b、75.c、75.d、75.e、75.f、76.a、76.b、76.c、76.d、76.e、76.f、76.g、76.h、76.i、76.j、77.a、77.b、77.c、77.d、78.a、78.b、78.c、78.d、78.e、78.f、78.g、78.h、79.a、79.b、80.a、80.b、80.c、80.d、80.e、80.f、80.g、80.h、80.j、80.k、80.l、80.m、80.n、80.o

* 01 行情数据中心及多源治理（37） C01、C12、FN001、FD001、FD002、FD003、FD004、FD005、FD006、FD007、FD132、FD133、FD134、FD135、FD136、FD138、FD139、FD140、FD141、FD142、FD143、FD144、FD145、FD146、FD147、FD149、FD150、FD151、RT014、RT073、RT099、MD04、MD09、MD27、MD32、SYS01、SYS02

* 06 市场雷达、板块分析及涨停复盘（54） C02、C17、C38、FN002、FN010、FN016、FN081、FD096、FD097、FD098、FD099、FD100、FD124、FD125、FD126、FD127、FD128、FD129、FD130、FD131、RT002、RT004、RT008、RT010、RT013、RT040、RT041、RT042、RT050、RT067、RT081、RT090、R01、R02、R03、R04、R05、R06、R07、R08、R09、R10、R11、R12、R13、R14、R15、REVIEW02、REVIEW03、REVIEW05、REVIEW06、REVIEW07、MD28、MD31

* 05 个股分析、K线、量价及判断证据（68） C05、C06、C40、FN012、FN013、FN014、FN015、FN078、FN079、FN080、FN084、FN085、FN087、FD018、FD019、FD020、FD021、FD022、FD023、FD024、FD025、FD026、FD027、FD028、FD029、FD030、FD031、FD032、FD033、FD034、FD035、FD036、FD037、FD038、FD039、FD040、FD041、FD042、FD043、FD044、FD045、FD046、FD047、FD090、FD091、FD092、FD093、FD094、FD095、RT001、RT022、RT023、RT072、RT076、RT077、RT084、RT085、RT086、RT093、RT096、MD19、MD20、MD22、MD33、EV07、EV13、FLOW04、FLOW05

* 07 模拟盘、持仓管理及风险控制（58） C08、C09、C10、C27、C28、FN021、FN022、FN023、FN024、FN025、FN026、FN027、FN028、FN030、FN031、FN032、FN033、FN034、FN035、FN036、FN037、FN040、FN041、FN042、FN043、FN044、FN045、FN046、FN091、FN097、FD101、FD102、FD103、FD104、FD105、FD106、FD107、FD108、FD109、FD110、FD111、FD112、FD113、FD114、FD115、RT011、RT017、RT018、RT043、RT044、RT045、RT046、RT078、RT079、RT092、RT100、SYS29、FLOW06

* 11 系统稳定性、安全权限、备份恢复及部署（101） C13、C14、C16、C33、C34、C35、FD048、FD049、FD050、FD051、FD052、FD053、FD054、FD055、FD056、FD057、FD058、FD059、FD060、FD061、FD062、FD063、FD064、FD065、FD066、FD071、FD072、FD077、FD078、FD079、FD080、FD081、FD082、FD083、FD084、FD085、FD086、FD087、FD088、FD089、FD259、FD260、FD261、FD262、FD263、FD264、FD265、FD266、FD267、FD268、FN047、FN048、FN049、FN051、FN052、FN053、FN054、FN055、FN056、FN057、FN058、FN059、FN060、FN061、FN062、FN064、FN067、FN068、FN069、FN070、FN071、FN072、FN073、FN074、FN075、RT005、RT009、RT029、RT032、RT033、RT035、RT053、RT054、RT055、RT056、RT097、RT098、RT102、SYS07、SYS09、SYS15、SYS17、SYS18、SYS19、SYS20、SYS25、SYS26、SYS27、SYS33、SYS35、SYS36

* 04 技术指标、六大形态、十四条件及36规则（15） C20、C29、FN011、FN018、FN088、FN089、FN090、RT087、RT088、RT101、SYS05、EV01、EV02、EV03、FLOW02

* 09 自动复盘、策略研究及学习进化（43） C24、C30、C31、C32、C39、FN019、FN020、FN076、FN077、FN092、FN094、FN098、FN100、FN102、FN107、FD152、FD153、FD154、RT006、RT007、RT012、RT020、RT021、RT025、RT026、RT051、RT057、RT058、RT059、RT060、RT061、RT062、RT063、RT064、RT066、RT068、RT069、RT070、RT074、RT080、RT083、RT089、REVIEW01

* 10 Muse新版UI及双端交互（21） C36、EV14、UI01、UI02、UI05、UI07、UI08、UI09、UI10、UI14、ACT01、ACT02、ACT03、ACT04、ACT06、ACT07、ACT08、ACT09、ACT10、ACT12、ACT16

* 03 全市场扫描、策略筛选及22个股票池（114） FN003、FN004、FN006、FN007、FN008、FN009、FD117、FD118、FD119、FD120、FD121、FD122、FD123、FD167、FD168、FD169、FD170、FD171、FD172、FD173、FD174、FD175、FD177、FD178、FD179、FD180、FD181、FD183、FD184、FD185、FD186、FD187、FD188、FD189、FD190、FD192、FD193、FD194、FD195、FD196、FD197、FD198、FD199、FD201、FD202、FD203、FD204、FD205、FD206、FD207、FD208、FD210、FD211、FD212、FD213、FD214、FD215、FD216、FD217、FD218、FD219、FD220、FD221、FD222、FD223、FD224、FD227、FD228、FD230、FD231、FD232、FD233、FD236、FD237、FD239、FD240、FD241、FD242、FD245、FD246、FD247、FD248、FD249、FD250、FD253、FD254、FD255、FD256、FD257、FD258、RT003、RT019、RT047、RT049、RT104、RT105、POOL02、POOL03、POOL05、POOL06、POOL07、POOL08、POOL09、POOL11、POOL12、POOL13、POOL14、POOL15、POOL16、POOL19、POOL21、MD29、SYS37、FLOW01

* 08 通知、回执及持续跟踪（6） FN050、FD013、FD014、FD015、FD016、RT048

* 02 实时异动及重点股票监控（10） FD159、FD160、FD161、FD162、FD163、FD164、FD165、FD166、RT015、RT016

* 12 全系统真实业务验收与最终交付（5） OUT01、OUT02、OUT03、OUT04、OUT05

### 2 · 已完成开发、等待集成（100）

* 02 实时异动及重点股票监控（3） 15.a、18.a、EV11

* 08 通知、回执及持续跟踪（8） C07、C11、C25、SYS14、SYS23、SYS24、FLOW07、FLOW08

* 11 系统稳定性、安全权限、备份恢复及部署（11） SYS10、SYS12、SYS16、SYS21、SYS22、SYS28、SYS30、SYS32、SYS34、SYS44、SYS49

* 09 自动复盘、策略研究及学习进化（15） C21、C22、C23、REVIEW10、SYS39、SYS40、STR02、STR07、STR08、STR10、STR11、STR13、EV06、FLOW09、FLOW10

* 01 行情数据中心及多源治理（20） C26、FN112、FD148、MD01、MD02、MD03、MD05、MD06、MD07、MD08、MD10、MD11、MD12、MD13、MD14、MD18、MD26、SYS03、SYS13、SYS38

* 03 全市场扫描、策略筛选及22个股票池（14） FN005、POOL01、POOL04、POOL10、POOL17、POOL18、POOL20、POOL22、MD30、SYS08、SYS42、EV04、EV08、FLOW03

* 06 市场雷达、板块分析及涨停复盘（8） FN017、R16、R19、R23、REVIEW04、REVIEW08、MD25、EV15

* 07 模拟盘、持仓管理及风险控制（6） FN038、FN039、SYS41、STR03、STR06、EV05

* 12 全系统真实业务验收与最终交付（4） REPORT05、REPORT13、REPORT14、SYS50

* 05 个股分析、K线、量价及判断证据（3） MD21、MD23、MD24

* 04 技术指标、六大形态、十四条件及36规则（2） SYS06、STR01

* 10 Muse新版UI及双端交互（6） UI03、UI04、UI11、UI12、UI13、ACT05

### 3 · 已完成开发、等待交易时段验证（8）

* 07 模拟盘、持仓管理及风险控制（1） FN029

* 01 行情数据中心及多源治理（3） FD137、MD15、MD16

* 03 全市场扫描、策略筛选及22个股票池（3） FD182、FD200、FD229

* 02 实时异动及重点股票监控（1） MD36

### 4 · 仍需实际开发（124）

* 09 自动复盘、策略研究及学习进化（50） 09.a、09.o、09.p、09.r、41.c、41.d、42.b、44.a、45.a、45.b、48.c、48.e、49.b、49.e、49.g、51.a、51.b、51.c、51.d、53.e、C37、FN093、FN095、FN096、FN099、FN101、FN103、FN104、FN105、FN106、FN108、FN109、FN111、FN113、FN114、FN116、FN117、FD155、FD156、FD157、FD158、RT024、RT065、RT075、REVIEW09、REVIEW11、REVIEW12、REVIEW13、STR04、STR09

* 07 模拟盘、持仓管理及风险控制（10） 11.a、11.b、12.a、13.a、14.b、30.d、30.f、30.g、40.a、RT091

* 06 市场雷达、板块分析及涨停复盘（13） 16.a、16.b、20.a、21.a、21.b、22.b、25.a、C04、FN082、FN083、RT082、R18、R20

* 04 技术指标、六大形态、十四条件及36规则（9） 17.a、27.a、28.a、31.a、31.b、32.j、FN115、RT052、STR05

* 12 全系统真实业务验收与最终交付（18） 80.i、REPORT01、REPORT02、REPORT03、REPORT04、REPORT07、REPORT09、REPORT11、REPORT12、STATE01、STATE02、STATE03、STATE04、STATE05、STATE06、STATE07、STATE08、SITE05

* 03 全市场扫描、策略筛选及22个股票池（16） C03、FD116、FD176、FD191、FD209、FD225、FD226、FD234、FD235、FD238、FD243、FD244、FD251、FD252、EV09、EV10

* 11 系统稳定性、安全权限、备份恢复及部署（1） SYS11

* 05 个股分析、K线、量价及判断证据（1） FN086

* 01 行情数据中心及多源治理（3） FN110、RT071、MD17

* 08 通知、回执及持续跟踪（2） FD017、RT103

* 10 Muse新版UI及双端交互（1） ACT13

### 5 · 外部条件阻断（64）

* 01 行情数据中心及多源治理（3） 04.a、04.b、SYS04

* 02 实时异动及重点股票监控（3） 15.b、MD34、MD35

* 06 市场雷达、板块分析及涨停复盘（7） 23.a、C18、C19、R17、R21、R22、R24

* 09 自动复盘、策略研究及学习进化（2） 49.d、SYS46

* 12 全系统真实业务验收与最终交付（9） 80.p、REPORT06、REPORT08、REPORT10、SITE01、SITE02、SITE03、SITE04、OUT06

* 11 系统稳定性、安全权限、备份恢复及部署（23） C15、FN065、FN066、FD067、FD068、FD069、FD070、FD073、FD074、FD075、FD076、RT027、RT028、RT030、RT031、RT034、RT036、RT037、RT038、RT039、SYS31、SYS43、SYS45

* 08 通知、回执及持续跟踪（9） FN063、FD008、FD009、FD010、FD011、FD012、RT094、SYS48、STR12

* 03 全市场扫描、策略筛选及22个股票池（2） RT095、EV12

* 10 Muse新版UI及双端交互（6） SYS47、UI06、ACT11、ACT14、ACT15、ACT17

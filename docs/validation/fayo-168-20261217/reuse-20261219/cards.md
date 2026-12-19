# 40 卡、原任务与六条件页面核对

本附录沿用 #168 原编号，只提供核对视图。没有新建任务、调档或签收。记录基于 2026-12-19 拉取的源码快照，正式入口和生产状态保持原状。

## 核对口径与可复跑依据

- 主工程 [#1148 ac685781](https://github.com/solviq87-cpu/v6-stock-system/tree/ac685781c4f1c67c087f2943fe204d590b40b07f/docs/validation/fayo-168-20261217) 的 items.csv 逐编号、验收对象、状态与 [独立审查 44385e08 的 ledger.csv](https://github.com/solviq87-cpu/v6-stock-system/blob/44385e0858f4f8cfafe70c564c28dd4af28994f6/docs/validation/fayo-1149-independent-20261219/ledger.csv) 逐一相符，均为 1,229 个唯一编号。正式验收 453，余 776，按原表分为开发待验 37、处理中 723、等待外部 16。明细和原要求优先于单独 PR 的旧台账。
- [#1149 20e76e24](https://github.com/solviq87-cpu/v6-stock-system/tree/20e76e24f2ebaead6b483861feeb8a4e5e30fd0f) 的分组把同一批 776 项再分成 383 项代码完整候核（362+21）、369 项开发和原 D 组 24 项。开发中的 326 为内部处理，另 43 项划归外部责任。归属由工作分工确定，外部责任不证明已排除所有内部问题。两套分组不能相加。仓库本轮无新签收，326 仍为 326。
- 在 #1149 干净树上，以唯一未签 ID 调用 V6_BO/public/nova/muse-dispatch-truth.mjs 的 dispatchByTruth(id, {}, {})，读取 result.state 或 status，按独立审查 probe.mjs 对照生产者、p3a58For、p3bc15For、p1b82For 和后台十项的隔离标记。326 项均有派发入口，其中 150 可到判定层、176 仅隔离。响应为缺失 144、已分类 69、隔离契约 48、拒绝 34、分母不足 30、部分 1。无一返回 ok:true。对应 326 个状态逐项与独立审查第 91 批一致，后台十项已有隔离 owner。空输入仅测派发，不代表真实完成率。完整 776 项见 [cards-dispatch.csv](cards-dispatch.csv)，按“属326”筛选可得原组逐项缺口。
- [cards-p1a.csv](cards-p1a.csv) 按 muse-p1a-closeout.mjs 的 P1A_CLASSIFICATION 和 dispatchP1a 实跑 116 个业务视图。63 条没有该层提取器，返回 awaiting-real-payload，不能据此推断其它视图无代码。53 条有提取器，空载均缺证，包括 31 条 simple、22 条 complex。仅 17 条也在内部 326 中，94 条归 383，5 条归外部责任。未找到单独名为“116 项审计”的逐号原表，不能仅凭数量认定这一组就是用户所指的审计。
- 原交接 fayo-muse-handoff-20261215/INDEX.md 中“18项门禁”对应早期 #1129 已通过记录。未找到同名的当前阻塞清单。候选 18 张无读取字段卡和 A18 待复核组亦不替代这份门禁。#1149 有独立门禁问题，见下方回归边界。

## 40 卡与字段

[逐卡核对](cards-40.csv) 列出原验收动作、供数及时间要求、依赖、路由和字段编号。[字段明细](cards-fields.csv) 对照原表独立验收对象和 muse-wiring-registry.mjs 中 FIELD_BINDINGS 的方法、路径、字段名，逐项一致。含义和单位取 #1149 改前 muse-wiring-field-semantics.mjs 的 fieldSemantic，inferred 列另按服务端补充说明，未更改字段注册表，最后三列为本次按方法、路由、字段逐一绑定后的说明。原登记行号随提交变化，复核以路由和函数为准。即时信号以单条报价原始时点 15 秒为限，注册表的通用时效值不能授权即时使用。FD168–170 的原词典与服务端冲突，以本附录下方的六条件修正为准。

40 卡原状态为 38 处理中、2 开发待验，整卡无正式签收。字段编号 268 个中原范围内已验 23、开发待验 16、处理中 229。105 条路由中 13 条原范围已验。326 内含 10 个卡编号、110 个字段编号和 36 个路由编号，按原验收对象互不替代。

- 注册表中的 268 个唯一字段包含 181 个 GET、87 个 POST。22 卡的 297 个读取字段实例来自 181 个唯一 GET，另 116 次是共享引用。POST 有 118 次卡片引用，本轮未执行这些写操作。原时效、权限、缺值和证据标准不因存在同名字段而免验。
- 剩下 12 卡只有 31 个说明字段名。C14 读视图仅见字段名，写端另有原表契约，不能当作无数据需求。C20、C21、C26、C34、C35 有路径但缺该读取字段契约，C36 仅本机偏好。按 GET 检查无字段路径时，不外推写端无契约。
- 原先的 15 个词典缺失项本轮已补齐。包含 C06 读项 FD020–023、026、029、031、043–045、047，另 4 个是测试推送 POST FD009–012。原服务端 /api/test-push 返回的网关受理无法证明实收。K 线数据质量字段和模拟盘隐藏原因不能补成当前报价或零持仓。
- 行业供数涉及 MD25、MD35、SYS03、C17、FN081、REVIEW06。主工程 server.js 的 GET /api/decision-sector-context 要求唯一 date，src/core/decision-sector-context.js 的 projectSectors 校验板块身份、日、元单位、撤回和冲突。#1149 的 extractC17 需要 sectorDay、indexDay、constituentFrom、constituentTo。原行业读模型给出 sectorsDay 和 rows，未提供完整成分生效区间。其 49 行业历史快照也不能佐证交易日、题材归属或盘中时效。未定位 13 个行业的权威名称、版本和逐行业回执，未用快照前 13 行替代。

## 候选修正、测试与剩余

#1149 候选内部适配既有 FAYO 生产者，无上游代码、依赖或数据授权变化。生产路径不动，补丁仅适用于该候选树。

- C03、RT104、FD168–177。原 V6_BO/src/core/v6-matches-snapshot.js 的 createV6MatchesSnapshotStore 按股票分页，totalScanned 是已扫描股票数、totalStocks 是命中股数、totalSignals 是所有 hit 条数之和。原前端把命中股数当扫描分母，且拿信号总数比较页内股数，造成合法结果被拒。候选修改 muse-p2a-fdget158.mjs、muse-p2a-card-candidate.mjs、muse-p2a-complex52.mjs、muse-p2a52-card-candidate.mjs、muse-p2a-producer-feed.mjs、muse-wiring-field-semantics.mjs，按来源及六条件范围识别协议，复核页偏移、快照游标、来源、报价与接收顺序、合计边界。全页复算信号数，部分页仅核已见信号及其余股票允许范围。未把命中股数作为全市覆盖率分母。历史快照不产生实时许可，缺快照日和扫描回执保留未判定。
- muse-card-tier-verify.mjs、muse-card-evidence-display.mjs 复用候选数组判定。角色跳过、模拟、拒绝的载荷不得贡献有效字段。保留 C14 编辑离线核对字段名的既有要求，值不回显。候选页和 #1149 的 muse-live.html 均导入这两模块。另有 C06 候选页挂载修改。主工程 #1148 是另一入口，不能据此推断其已接入。
- 原生产者生成的测试夹具为 4 只扫描、3 只命中、6 条信号，首页、尾页、完整页原先均判无效，修后 3 页均可读。红方 21 个冲突、缺失和模拟变体均未被当成有效候选。结果只证明协议和反例，不能证明真实行情供数或实盘收益。两份测试为 V6_BO/test/muse-card-tier-verify.test.mjs 和 muse-card-evidence-display.test.mjs。Node 22.24.0 下卡片、P2A、real、batch8*、central、wiring-field 和 fayo-ux-acceptance-group1 专项合计 300/300。无可比生产耗时，不宣称提速。
- 直接运行 #1148 的 src/core/stock-measurements.js 中 chartSeries、kline-read-pagination.js 中 paginateKlineRows、quote-observation-view.js 中 klineObservation、dashboard-view.js 中 dashboardView，以及前述六条件扫描快照生产者，用合成输入生成完整业务对象后序列化为 JSON。#1149 的 dispatchByTruth、verifyCardWithTier、feedP2A52FromProducers 三处均重放。FD024/025 对应 C06，FD138 对应 C01、C02、C17、C38，FD173 对应 C03。逐项派发 consumed，逐卡对应字段 ok，重放判可作为候选，所有卡 responseVerified 仍为 false。
- 重放入口 muse-p2a-producer-feed.mjs 原先要求指数具备旧版 key、prevClose 和 date，忽略原生 indexObservedAt。K 线投影丢失证券代码及 dataQuality，误把原生数量和金额判为未供。六条件页的拒绝、模拟标记也会在投影中丢失。已在投影前校验原始信封，保留证券、单位、时点、来源、撤回和质量字段。测试见 test/muse-p2a-producer-feed.test.mjs、muse-kline-field-contract.test.mjs、muse-fd138-dashboard.test.mjs。仍须用实际授权回包及页面复验，完整业务对象不代表已取到真实盘中行情。
- 全套测试序号 1180、1184 的失败在干净 #1149 复现。muse-live-entry.test.mjs 和 muse-live-formal-entry.test.mjs 的浏览器桩没有 location.origin，fetch 仅匹配字符串路径，主工程 client.js 传 URL 时无法识别 /api/state，角色和股票名册缺失。已补同源校验、URL 解析和 22 池派生完成断言，保留原错名、权限、40 卡、过期及拒绝断言。与 D2D6 合跑 13/13 通过，使用的是合成回包。
- 扩展测试 377 项曾出现 373 通过、1 失败、3 取消。对照纯净 #1149 及候选，muse-candidate-entry-d2d6.test.mjs、muse-batch70-server-write.test.mjs 两文件均复现同一 1 失败、3 取消。原断言保留。上述计数有交集。没有以页面导入、空载探测、固定样本、字段非空或专项通过替代逐卡真实回包、真机和通知验收。
- 最后在 #1149 工作树用 Node 22.24.0 跑卡片、P2A、候选/正式挂载、字段语义、指数和日线契约合计 103/103 通过，无取消或跳过。另对 #1148 生产者的日线样例逐一改变顶层、质量声明、行内的 canTrade、canNotify、verifiedLive 三个布尔值，两个量额字段的 36 次重放结果均符合预期。声明为 true 时不接受这类历史档案作为行情证据，声明为 false 不会使页面获得交易或通知权限。各组用例有重叠，不相加统计。

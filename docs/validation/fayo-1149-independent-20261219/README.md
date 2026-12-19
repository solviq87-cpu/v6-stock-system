# 绯曜 FAYO · PR #1149 独立审查与整改交接

截至北京时间 2026-12-19 21:52，建议继续整改，禁止直接发布。没有合并、部署、操作真实证券账户、发送真实通知、变动正式台账或签收。按用户要求提前收口。以下结论只涵盖已核证据。

## 版本与范围

- 起审基线 ed6a923e9c00a7f30fa313dea23fc9da5246e68d，目标分支快照 ac685781c4f1c67c087f2943fe204d590b40b07f，共祖 e9815c2d85f4ea8dd964feb727359515181d9d35。最初 142 笔、777 文件。追加核对第 90 批 cd2a47832461f40bff3d986f994627bc7cb4a13e 和第 91 批 8d86162edcb3006daeaef12a09535b298475f37c，后者为收口前最后核实的 PR 头。
- 全分支清单见 [commits.tsv](commits.tsv) 和 [pr-diff.tsv](pr-diff.tsv)，北京时间 18 日 50 笔至 9031d24c，148 文件新增 24549 行，已有注册表、只读预览、写操作计划。19 日追加 94 笔，含供数、执行、候选与正式页替换。累计 853 文件，新增 160288 行、删除 871 行。源码和测试成果真实存在。差异全量盘点、原编号逐条对照、静态依赖加重点路径运行，未逐行人工复核全部代码。
- [起审调用图](imports.tsv) 与 [第91批调用图](imports91.tsv) 覆盖 PR 变更的非测试 mjs/html 210→230 件，正式页静态可达 0→159、候选 141→159、预览 34→34、隔离服务端 32→33。四入口之外均有 60 件，其中 56 件能从测试到达。另四件为 muse-source-asia-linkage、bondcb、efunds-indexhub、wave7。只查静态导入、转导出与字面量动态导入。可达不能证明执行，未达不能断言全仓死代码。复算在相应原快照根目录用 Node 22 跑本目录 imports.cjs 与 probe.mjs，前者需 V6_BO 已安装 TypeScript。
- [逐号结果](ledger.csv) 和 [统计复核](ledger.md) 对照 4686ba0b 原表，共 1229 唯一编号。453 继承原签，PR 内旧表仅 413。未签 776 项拆为 362、后加 21、内部 326、外部责任 43、原 D 类 24。362 中 258 能到候选判定、63 无提取器仍等待、12 隔离、29 无统一入口。326 中 150 候选、176 隔离，第 91 批新增 10 项隔离 owner。空输入返回 missing 144、classified 69、classified-isolated-contract 48、rejected 34、incomplete-denominator 30、partial 1。具体依赖和验收标准见 CSV。43+24 是责任分组，未证实均仅受外部阻断。不能把空载结果推断为完全没做或已做完，无法可靠统计真实完工数。新增签收 0。

## 缺陷与复现

按独立根因分组，重复症状不重计。致命 0、高 33、中 10、低 0，共 43 组，其中 36 组有隔离修复，7 组仍需主工程处理。统计覆盖本轮证实的问题和集成缺口，未覆盖风险不计。修复指至少一条分支具备对应补丁，A 的候选页修复未移植到 B 的新版双入口。

[行情报告](quotes.md) 前表八组高 6 中 2，[前端报告](frontend.md) 前表六组高 6，[台账报告](ledger.md) 前两组高 2。以下补充 20 组。除注明外行号按起审版本，路径前缀 V6_BO/public/nova/。复现见两分支 test/muse-source-audit-1149.test.mjs、tests/fayo-1149-*.test.mjs、B 的 test/muse-kline-business.test.mjs 和 [运行摘要](checks.txt)。

|风险|原编号及文件行|反例与修复|
|---|---|---|
|高|MD30 muse-core-chain.mjs 585、1112|慢取数跨午休仍用起始时钟。即时重取时钟，回拨拒绝，入口需注入。|
|高|MD16 muse-pipeline.mjs 86、154|无效新价替旧价续期。按采纳价核收紧时限。|
|中|SYS02 takeover-01.mjs 134|非法月抛错。非法日期或时间戳拒绝。|
|高|EV01–03 muse-pipeline.mjs 53、534|重复、空白编号或超额形态抬升候选。按有效编号检查。|
|高|R08 同文件 553|同股同刻冲突 Radar 计新鲜。冲突隔离。|
|高|SYS24 同文件 700|错股、跨日、未来通知回执冒认确认。校验身份与时点。|
|高|STR08、STR12 同文件 735|未来特征、异股或明显未成熟样本推动学习。拒绝晋级，仍需真实交易日历。|
|高|36.a、SYS29 同文件 624，takeover-04.mjs 80、184|可卖为零仍按持仓卖出。核可卖与双账别名。|
|高|STR06 同文件 652，muse-core-order.mjs 28、75|金额、费用、日期、限价或版本冲突放行。补交叉校验。|
|高|SYS15、25 ../.. 目录下 server/muse-server-handler.mjs 167、muse-server-write.mjs 902、956|读取、写入及回读异常回显私有标记。对外脱敏，重放同样处理。|
|中|SYS22 server/muse-server-write.mjs 257、601、740、784、1187，muse-closure-batch3.mjs 225、muse-wiring-runtime.mjs 291、muse-wiring-write.mjs 1180|等待超时期间进程可提前结束。保留等待定时器至终态。|
|中|EV13、MD30 muse-minute-series.mjs 56、71|腾讯 267 行整批作废。校验收盘锚、同价和量额，分离盘后 25 行。|
|中|SYS24 push-log-readout.mjs 59、311|拒绝信封带 log 数组仍报可用。两条读取路径共用校验。|
|中|EV13 muse-multitimeframe-kline.mjs 206|缺压力显示突破否，趋势未知进入分母。七档保留未判定。|
|高|STR02 同文件 132|无首次提示凭据仍宣称剔除提示前涨幅。保留算术，禁计正式统计。|
|高|EV13、STR01 第91批 muse-kline-business.mjs 208–247|改动汇总档位或同族票仍可挂载。逐档复算比对。|
|高|SYS08、MD30 第91批 muse-market-scheduling.mjs 128–165|20 秒分片、60 秒旧价触发全市降级。轮次按 10 分钟，重点按 5–10 秒刷新，单条即时报价上限 15 秒。|
|高|MD16 第91批同文件 222，muse-source-supply.mjs 117|未来 1 毫秒、冲突时点或模拟行获资格。拒绝并保留未判定。|
|高|MD13 第91批同调度文件 128、191|拒绝行或模拟行算作分片实收。统一实收过滤。|
|中|SYS25、UI05 第90批 test/muse-candidate-entry-d2d6、muse-live-entry、muse-live-formal-entry 测试文件，client.js 77、104|模拟浏览器缺 origin、忽略 URL 对象。改夹具保留断言。|

## 仍阻断交付的七组问题

1. 高，UI05、C01–C40。第90批 muse-live.html 16–83、181–209 替换冻结页，旧 13 个 DOM ID 无交集。390 和 1440 像素均失去原搜索与卡目录，全屏和年线入口丢失。新版诊断行不能替代原操作。见 [浏览器实录](browser.txt)。保留原正式入口，择取候选数据能力，禁止整页替换。
2. 高，MD01–04、MD30、MD34–36。第91批 muse-live.html 1016–1075 手动单股 focus 直取腾讯新浪，本地星期判断且未传决定时钟。与交接书 53、59 行冲突。muse-market-scheduling、workbench-market、kline-business、selfcalc-signal 仍只从测试可达。基础扫描、重点实收、异动重取、即时确认尚未贯通。
3. 高，EV01–03、STR01–03。muse-core-chain.mjs 192–228 的形态名缺完整时点证据，研究候选不等于 36 规则命中。muse-selfcalc-signal.mjs 257–379 单项算法要求站稳后再回踩抬起，不能替代原站稳或回踩确认规则。保留原阈值，复用 src/core/participation-plan.js 288–335、radar-next-session-review.js 14–48 的计划和首次观察证据，另核首次可提示时点、历史样本、观察周期、失效与独立快讯验证。普通异动不升级买入，七档同族最多一票。
4. 高，FN011、C12、POOL01 等。muse-p1a-closeout.mjs 1018–1027 有 63 项无提取器仍标 wired，另有 29 项无统一 owner。先按原编号补有数据正例与缺数据反例。
5. 高，R01、R10、SYS22、25、29。server/README.md 1–5 明确隔离，muse-integration-hub.mjs 809–831 与 muse-live.html 413 未证明持久执行。回环 HTTP 实证 401、只读及错账户 403、同键仅执行一次、回读不符拒绝。未证明生产鉴权、重启恢复、跨端双账或通知实收。
6. 中，SYS50、OUT03。muse-dispatch-truth.mjs 101、210 存在 206 个遮蔽键和 144 个建议双跑键，rolePermission 共用 103 绑定。禁止按注册量累加，实测口径见逐号表。
7. 中，SYS50。test/muse-architecture-convergence.test.mjs 36、47 扫描全目录，最终命中 tianshu.html 和 account-readout.mjs。未增加豁免、改 CI 或引入空导入。须由主工程复核旧入口语义和全目录依赖边界。

## 运行、复用与复验

- 13 个只读请求取 sh600000，12 个 HTTP 200，东方财富分钟资金 502。12 月 18 日新浪 15:34:58、腾讯 16:14:49 均 10.41，股与手、元与万元分别核对。12 月 19 日周六回放 stale、blocked，同价 verified 只表同日价格一致。腾讯盘口五档、120 根未复权日线、242 个盘中点。新浪七档各 240 根，12 月月线未完成，最后可计算到 11 月 30 日。新浪日级主力净额 25520048 元为厂商计算，趋势、涨速为系统计算。native 只说明接口原字段，交易所首发与授权未证。见 [修前](quotes-before.json)、[A](quotes.json)、[B](quotes91.json) 的响应摘要与哈希。未分发原始回包。
- 可直接复用既有 fast-stock-watch、fast-stock-moves、quote-observation-view、market-request-governor 的记录、限频和隔离逻辑。调整后复用腾讯批量、新浪校验及七档、东方财富分字段资金和异动、隔离执行器。第91批 26 条注册源含 ready 7、带风险 2、日级 5、待本人 11、待盘中 1。41 个非测试 muse-source 模块有 27 个无非测试直接静态引用。弃用浏览器重复直取、假签收占位和同指标重复投票做法，保留局部能力。
- 40 卡、105 路径、268 字段是注册量，32 路径有字段契约。预览实测 235 个字段视图，查看和编辑分别 9、22 条合成 GET 路径，40 卡无现场核实。22 池、117 功能映射未逐项真实操作。九种屏宽为 Chromium 模拟。真机、自然盘中全市场、长期收益、生产权限、外部许可和灾后恢复未验。
- Node 22.24.0。审查中 A 的 npm test 共 17093，通过 17088、跳过 5，默认脚本未覆盖 PR 的 test 目录。发布兼容 37/37。A 专项阶段通过 2310、失败 2、跳过 1，末轮影响面 100/100。B 最终专项 2478，通过 2475、失败 2、跳过 LIVE 1。相同 27 个反例在未改第91批全部失败，在 A 和 B 均 27/27 通过。各批有交集不能相加。PR 头 8d86162e 的 V6 CI、UI Browser Geometry、PR Commit Coverage、Release Gate Quiescence 均成功，前一批 cd2a4783 的逐提交覆盖曾失败。草稿检查与本地结果分列。
- 在 B 的 V6_BO 下运行 `env -u LIVE node --test --test-concurrency=4 --test-timeout=60000 test/*.test.mjs public/nova/muse-source-cloud.test.mjs tests/fayo-1149-*.test.mjs`。对照只取 test/muse-source-audit-1149.test.mjs 和 tests/fayo-1149-{handler,decision}.test.mjs 三文件到对应未改快照。
- A 分支 review/fayo-1149-independent-audit-20261219，代码 52be98fc6dda09ed5d4df8bbba6bc17eafe09a37、8bf792294e173c7877daf7f8c8d7c664f44ef892，[35 文件](changes-a.tsv)。另含本目录、HANDOFF.md、DEPLOYMENT.md。
- B 分支 review/fayo-1149-followup-20261219，65ab6b2b8fa4d8e1f75384410dfa6c20a2bc0a7c、3708107bddb9130913bea0c4db2452b07a3830d8、189fbc888fb061b00772425e4eaaebe3944e94d9，[41 文件](changes-b.tsv)，加两份交接记录后 8ac82ec002dd3e13958f3370334abebe5c512176。优先选 B 的兼容补丁，保留新版指数例外、资金口径和隔离 owner。B 未改新版两份入口 HTML，A 的候选页修复与交互测试需逐段适配，勿叠加两套补丁。

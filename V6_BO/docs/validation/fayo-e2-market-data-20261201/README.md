# FAYO E2 · 行情证据专项第1批交接（2026-12-01）

基线 dev `c958da0c151255dc72abd762726e884cc3a3aadd`；分支 `work/fayo-evidence-market-data`。本批是局部修复候选，非22项专项完工。E1统一契约尚未确认，复用现有 data-source-lineage、public-market、public-quote-probe、multi-source-price-consensus 及请求治理器，不引入第二套证据库或全局裁决。

## 已定位并修复
`V6_BO/src/core/quote-cross-check.js` 原 compare() 在 projectProbe 后直接把 projected.sources 传给 fuseMultiSourcePrices，丢失原 capture.sources[].snapshot.observedAt。结果两家真实接收时点缺失，receiptCoverage 低估，后续无法检查各来源实际接收时间。新代码仅在原成功快照按确切来源 ID 取 observedAt；失败或无原快照保持 null；不改 quoteAt、不以批次结束/缓存命中时间代替、不改15秒门禁、不提高来源授权/独立性/交易权限。仅修已有诊断适配层；生产入口、配置、账户、策略、数据库、UI不变。

新增原有 fixture 定向回归：两家原报价同一时点但接收时点相差2秒；单家HTTP403无回执；15秒与15001ms缓存边界；回执未认证且交易/通知始终禁止。仓库代码经GitHub API读取；当前容器GitHub DNS失败、没有全量检出，未执行本精确提交的真实专项/全量测试、未调用行情供应商，不能宣称CI成功。测试命令：cd V6_BO && node --test tests/quote-cross-check.test.js；总管还需按原门禁完整 npm run check / npm test。需要E1与总管审核后才可合并。正式部署未做，原版本、发布入口、私有卷不变；如拒绝候选可关闭草稿PR，合并后用正常Git revert，不覆盖原私有数据。

## 原目录真实清点
基线 config/data-source-registry-2026.json 122路线：guarded-research 2、permission-review 41、registered-only 50、credentials-required 27、client-required 2。这是原登记而非实测成功数。本批真实供应商采集次数0；当前可用/失效/长期成功率/原始字段实测均为 unknown，历史记录不能冒充今日数据。历史许可和本次HTTP失败也不混淆；不启用任何收费服务。

## 候选项目元数据（GitHub API核验，UTC推送日期，不等于最新发行或数据正常）
| 项目 | GitHub登记许可证 | 最后推送UTC日 | 本批处置 |
|---|---|---|---|
| rootSunc/CNEquity | Apache-2.0 | 2026-11-30 | 已有 cnequity-em/official 登记；优先研究历史股票池、退市、复权、PIT及行级来源，禁止新建独立数据湖 |
| akfamily/akshare | MIT | 2026-11-25 | 已登记东财/新浪/腾讯多路线，按确切接口和上游分开核验 |
| valueflowever/stock-data-hub | 未检测到许可证 | 2026-11-26 | 根目录无LICENSE；不复制代码、不安装接入，先明确许可证 |
| mootdx/mootdx | MIT | 2024-07-16 | TDX路线；维护与实际连通待核 |
| microsoft/qlib | MIT | 2026-11-04 | 研究框架，不视为独立报价供应商 |
| OpenBB-finance/OpenBB | 旧链接未解析出正常仓库元数据 | 未确认 | 查到承接仓库 openbq-org/OpenBB；版本许可证与供应商授权需逐一确认 |
| Micro-sheep/efinance | MIT | 2026-07-17 | 东财上游，不算独立东财票 |
| shidenggui/easyquotation | MIT | 2026-02-28 | 新浪/腾讯路线分别核验 |
| waditu/tushare | BSD-3-Clause | 2024-03-13 | 代码许可不代表Tushare Pro接口权限，需凭据/积分核查 |
| rainx/pytdx | 未检测到许可证 | 2020-04-15 | archived=true；避免默认生产依赖 |
| vnpy/vnpy | MIT | 2026-11-11 | 框架，网关及行情授权另计 |
| Ashare / BaoStock | 尚未完成核验 | 未确认 | 原已登记来源；保留研究门禁 |

所有日期为GitHub pushed_at，不是代码最新维护质量/数据许可证。未逐仓阅读全部源码、未安装依赖、未实际发出接口请求。开源许可证不等于上游数据商业使用、转载、抓取或交易授权。东财、efinance、AKShare东财、CNEquity东财与stock-data-hub包装东财不得计为多个独立上游；mootdx/pytdx同为TDX路线；Ashare多上游未明确单次来源时不投独立票。量化框架不是行情源。

## 剩余22项台账
1-3：已初步审计目录和局部消费链路；待全域调用点、失效接口与字段变更真实核查；本批仅修1处证据消费。
4-7：待合法环境逐源、逐字段验证实时价、量、额、盘口、分时、1/5/15/30/60分钟及日周月、停复牌/涨跌停；保留各周期不得替代。
8-10：待资金统计口径、龙虎榜/大宗/融资融券、板块宽度与轮动；估算资金不是实际主体行为。
11-12：待港美股、外汇/A50、黄金原油、期货、国债；明确时区、延迟、币种、场所及合约。
13-15：待历史证券身份、退市股、历史股票池、复权、真实交易日历、历史首次可知时间与修订；禁止用今日名录替代历史。
16-17：待四策略与涨停概率/高位抱团/市场环境逐字段消费验证和无未来污染测试。
18-19：初步列出同源关系；待源代码逐接口核实口径、转换单位、授权与独立性。
20-21：原健康探测、限流缓存及故障恢复代码存在，本批复用；待真实健康探测、历史统计、重试缓存压力与故障验证。
22：已增加定向反例源码；未实跑，真实接口、专项、全量、反向验证均待。
原始字段、交易日期、供应商事件时间、接收时间、首次可用时间、字段单位、上游、采集结果、请求限流、错误分类和质量统计应逐次归档；未知保留 null。

## 协调登记
本轮仅修改 quote-cross-check 诊断适配器及测试，未动公共报价入口、全局契约、核心决策、DB、生产配置与双端UI；下一阶段公共入口与契约扩展先登记E1/总管。真实接口在明确上游使用条件、取得授权且允许访问的环境中低频测试，禁止绕过限流、收费或鉴权。 

## 第二批：修复原 BaoStock 5分钟备份链（同一PR）
原 Python `six-photo-sources.py` 的 `baostock.minute` 请求明确 `frequency='5',adjustflag='3'`，返回 date,time,code,OHLC,volume,amount,adjustflag。原 Node normalize 首取 r.date，导致日期不带分钟、同日重复排序，一条也不能转为有效分钟证据。本批只修 `baostock.minute` 原生字段：独立日期与17位原始bar结束时点核对，严格五分钟收盘网格及交易时段形状、证券身份与未复权标志、非负整数成交量；拒绝重复/逆序、未来bar不入库，未知成交额保留null。仍仅为既有研究备用，既不验证交易日历/授权/连续性，也不冒充1分钟或实时价格，不修改Python请求、不新增轮询/存储。
新增 `tests/fayo-e2-baostock-minute-backup.test.js`，命令 `cd V6_BO && node --test tests/fayo-e2-baostock-minute-backup.test.js tests/six-photo-backups.test.js tests/six-photo-akshare-compatibility.test.js`。本轮未实跑真实SDK及完整仓库测试，待精确候选CI。字段格式参照第三方BaoStock接口文档镜像 https://github.com/simplerjiang/baostock.NET/blob/main/docs/api/history-k-data.md （不是上游正式授权、实时回执）；官方接口文档与真实样本另验。
候选元数据补核：Ashare 确切仓库 https://github.com/mpquant/Ashare ，GitHub登记license=null，pushed_at 2025-12-24 UTC，未归档；OpenBB承接仓库 https://github.com/openbq-org/OpenBB，GitHub登记NOASSERTION，pushed_at 2026-11-29 UTC，未归档；其 develop/openbb_platform/pyproject.toml V5 声明 Apache-2.0，原V4版本许可与具体上游数据权限必须另核。均未引入依赖或复制第三方代码。

## 两批集中续作：第一批（行情、资金、披露和来源核查）
已在 E1 #663 与总管 #660 留下协调评论（7311992350 / 7311993432）。E1候选 daab22ce 提供严格契约，原公开入口 em.js 和正式消费接线待协调回复，不直接改生产入口。
- 新增 e2-public-market-adapters.js：新浪板块/成分股原生缺值、融资融券（SSE、SZSE）和大宗交易（东财）四类只读投影。原新浪缺失数值经 +x 或 ||0 会变0；候选解析器区分零/空、剔除冲突重复、无时点不声称实时。SSE按公开说明保留股票元/股与原行信用交易日期；SZSE SDK 丢失原日期/单位，明确保留 null。大宗保留明细、重复可见行和未知单位，不计算总额、不使用未来涨跌字段、不推断最终投资者。此模块已写入但尚未与线上或SDK真实调用接线；三个新来源ID仅候选标识，并未加入生产目录。
- 原 fund-history-cache 拒绝撤回、失效、过期、冲突、测试或自称交易/实时授权的供应商资金回执，仍保留真实0和负值。
- 原 lhb-evidence 对当天收盘前拒绝发起日级龙虎榜查询，保留原分页、限频和席位门禁。该限制不是对供应商正式发布时间的证明。
- 原始代码研究（非仅README）：CNEquity instruments/baostock.py blob ecd2b3be0bbf65323f09196dc9b780bee3927abf、daily_bars/baostock_delisted.py aae5deab4e0f9471e5f82eef4b0b9132285d1708、compliance/source_policy.py 757599d700d336f150f6277399fa9bb53745752e；Stock Data Hub providers/akshare.py 364cdffb07ae5af227406a405a09281c5adcdc3b；AKShare stock_margin_sse.py 052aa22802bce2b31f081d50a675a726d800f62f、stock_margin_szse.py dabbee6529599eda027a17b07adbee329571b34d、stock_dzjy_em.py dd993107819ff42eb56bd8094830e75b470aaaf9、stock_fund_em.py 734d64019e8a0e8e805c2baa5026a4706bcb5db0；Qlib data/pit.py 740fd7b19a4a7d16ce34233d730cdace25e812c1；mootdx quotes.py 84d15f0c6155112389aaa24a9851063e014e3cba；OpenBB fetcher.py c876c2dbfc690387bd16ef31f9a451be782cc262。仅研究、未复制第三方代码或安装SDK。上游公开参考 https://www.sse.com.cn/market/othersdata/margin/detail/ 和 https://www.szse.cn/disclosure/margin/margin/ 。ECB官方页面 https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.ff.html 明确日度参考汇率非交易价；原ECB/EIA研究适配不擅自升级为实时。
- 新增 tests/e2-market-adapters.test.js 及 e2-market-boundaries.test.js。未获取真实供应商原始HTTP字节，接入、权限、实时性和长期成功率未知；源SDK全仓及全部调用未审完。原有功能/数据库/核心决策/双端UI/发布目标不变。

## 两批集中续作：第二批（历史证券、研究证据与 E1 对接）
- 新增 e2-baostock-security-basic：参考 CNEquity 的真实 BaoStock 股票基础资料字段，保留上市/退市及原身份，过滤非沪深A股、错误市场、非法时间、冲突重复。现时名录不能补写旧日可知事实；历史决策早于原接收时刻直接 unknown，证券更名/迁移不猜测。不把名录当逐日股票池；须另获原始名单、交易日与公司行为回执。未请求 BaoStock 新接口、未扩大原许可。
- 原 live-fourteen-evidence 的 usableKline 只核末条日期，允许59条同一天重复数据凑60条。修复逐行日期、序列、收盘价和明确撤回/模拟标志验证；仅既有输入适配门禁，不改十四条规则阈值、选股排名、策略权重、核心账户或执行风险规则。现有正例使用真实有序日期形状取代重复日期夹具，保留原断言并新增七类反例。其它三个策略/高位抱团/概率等逐调用点接线待总管及原负责人验证。
- 只读 e2-market-evidence-coverage 使用 E1 契约候选 044212028a28879d7f485e70ac754c3f15888158 的 matchEvidenceSupply，复用原 auditRegisteredSourceReadiness；没有E1时明确 contract-unavailable，不实现备用全局 matcher。31类事实需求覆盖原22项台账中的数据供给项；相同类别只是候选，不证明字段、频率、授权、独立性或真实连通。缺注册类别的资金/LHB/大宗/融资/证券主数据等是待E1确认的类缺口，不把其它类充当匹配。CLI `cd V6_BO && node scripts/e2-market-evidence-audit.js` 只读stdout，不发网络、不建立数据库、不派发。全量122路逐路状态仅复用原精确健康回执；成功率未知保持null。
- 修正第一批空融资行过滤，全部资金数值缺失的行不再视为有效候选。
- 定向测试命令 `cd V6_BO && node --test tests/e2-market-adapters.test.js tests/e2-market-boundaries.test.js tests/e2-market-research-evidence.test.js tests/phase4-live-fourteen-evidence.test.js`。精确候选CI及原全量、真实接口、实际 E1 合并后入口待核。真实源请求0次，网络无法检出或连接供应商，不以隔离桩当真实数据。公共入口、生产配置、数据库、双端UI未改，不新增收费依赖。

## 两批续作补充修复：资金分类净额矛盾及证券状态原始响应
基于两批集中续作后的最新头 6af30a724f345e43962ecdd114d67867667ee8f0 追加，保留其13个文件增量和全部原成果。
- 原 `fund-history-cache.js` 缺少供应商资金净额算术一致性校验，新增主力净额≈大单+超大单、四档净额和≈0；沿用原flowBalance的2%相对容差并保留1元舍入余量。仅在必要各项均存在时核对，不从其它项填造未知净额。拒绝矛盾回执，不覆盖原缓存，保留上一批撤回/冲突门禁、原15分钟预算、研究用途及交易门禁。新增3组测试，V8隔离执行原模块与测试源码，修复前1/3、修复后3/3（无Node完整运行、无真实供应商）。
- 原 `public-stock-status-evidence.js` 使用通用2xx响应与宽松解码，新增完整HTTP 200、声明长度与精确字节一致、严格UTF-8/GB18030解码门禁；拒绝异常字节仍保留原始回执；不新增请求次数，不改变状态公告和盘前限价的研究属性。旧离线注入桩缺HTTP元数据保持兼容，生产默认必须有完整200。新增反例源码，V8编译检查通过，待原生CI；并非正式测试通过。
- 本次发现先前提交5619025的逐提交覆盖检查失败原因为 missing-smoke-status，实际失败日志 job 142653774576；新候选须核对各真实SHA，不能降低或绕过CI门禁。
- 真实行情请求仍0；未改共享em.js、核心决策、账户、数据库、UI或正式配置，未部署，未新增收费。22项仍未全部验收。

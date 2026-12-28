'use strict';
// WB-126 · 绯曜 FAYO 后端真实集成运行时（正式入口挂载）。
// 职责：把 WB-125 的 42 条契约回包、盘中运行时与 WB-126 逐号验收状态
// 接入 server.js 的真实 HTTP 调用链，只读、需编辑身份、不补零、不臆造路由。
// 真值来源仅限：真实历史档案（含 SHA256）、WB-125 落盘的合法免费分时、
// 现有生产只读回执。本模块不发起任何外网请求、不写盘、不部署、不改权重。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PHOENIX = require('./phoenix-backend-runtime.cjs');
const INTRADAY = require('./intraday-quote-runtime.cjs');
const IFACE = require('./phoenix-backend-interface.cjs');
const CLOSURE = require('./total-taskbook-closure-runtime.cjs');
// WB-129 盘中 8 项原消费者接线（同批开发产出，纯函数只读原档并真实调用原消费者）。
let WB129C = null;
try { WB129C = require('./wb129-intraday-consumers.cjs'); } catch { /* 缺少同批模块时 fail-closed */ }
const VERIFY_ROUTE = '/api/fayo/taskbook-verification';

const ROUTES = Object.freeze([
  '/api/fayo/phoenix-contract',
  '/api/fayo/intraday-runtime',
  '/api/fayo/lineage-acceptance',
  CLOSURE.ROUTE,
  VERIFY_ROUTE,
]);

const VALIDATION = 'docs/validation';
const MARKER = 'fayo-wb124-phoenix-backend-interface-20261225.json';
const LINEAGE_LEDGER = 'fayo-wb126-lineage-acceptance-1229.json';

// WB-129 · 106 项逐项现场核对单：把「原验收对象」对照到真实运行时 24 核验点中
// 语义最接近的那一条真实业务功能结果。仅提供可对照的真实结果，
// 不改台账状态、不替代本人回执、不宣称该项通过（doesNotConstituteAcceptance=true）。
// WB-129 · 附录A《统一最终执行书》原280项逐号条件中 106 项剩余编号的原编号条件快照。
// 字段：a=原验收 g=实际缺口 r=解除办法 resp=建议责任 e=证据 tag=条件族 ledger=正式台账状态。
// 由所有者文件第84–2347行逐编号解析生成，只读、不臆造、不以通用读屏/签字替代。
const APPENDIX_A_106 = Object.freeze({
  "04.a": {"a":"历史全市场重演 · 在合法历史数据范围按历史交易日真实名册扫描全市场","g":"逐日合法历史全市场名册及同日行情","r":"授权读取、存储并用历史名册运行隔离全市场扫描","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "04.b": {"a":"历史全市场重演 · 覆盖当时股票、新股、退市股、停牌股和特殊状态","g":"含新股、停复牌、ST 和退市有效区间的历史名册","r":"授权历史状态档逐日读取及离线研究","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "14.b": {"a":"连续阴跌与慢性风险 · 检查长期重复推荐逐渐失效信号","g":"直接复用已完成50组描述，其他3零匹配形态不可比较连续价值；新正式时效/重复推荐评价须原冻结信号、通知时点及独立成熟路径，不重算旧分组。","r":"未匹配形态缺真实连续事件，保留已观察形态，不以其他形态代入。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"未来交易日","ledger":"待开发"},
  "15.b": {"a":"盘中突然跳水 · 验证风险识别、数据更新、策略响应和通知延迟","g":"原跳水分钟行情、策略触发及推送各端时间戳","r":"批准只读原回执及指定私密接收端现场实测","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "23.a": {"a":"政策及突发事件冲击 · 仅研究合法历史资料支持的政策、重大公告和外围冲击","g":"原公告或政策原文、发布时间、首次可知时和更正轨迹","r":"确认具体历史来源允许离线研究","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "30.d": {"a":"市场风险恢复研究 · 分析板块恢复顺序","g":"按既定身份继续核对板块、核心股和策略信号的逐日证据，缺测不补零。","r":"缺逐日板块归属、核心股和当时实际策略记录，不能从当前归属回推。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "30.f": {"a":"市场风险恢复研究 · 分析核心股票恢复顺序","g":"按既定身份继续核对板块、核心股和策略信号的逐日证据，缺测不补零。","r":"缺逐日板块归属、核心股和当时实际策略记录，不能从当前归属回推。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "30.g": {"a":"市场风险恢复研究 · 分析策略信号恢复顺序","g":"按既定身份继续核对板块、核心股和策略信号的逐日证据，缺测不补零。","r":"缺逐日板块归属、核心股和当时实际策略记录，不能从当前归属回推。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "49.d": {"a":"数据增量价值实验 · 研究新闻独立贡献","g":"独立股票与日期段及五期限成熟新闻对照样本","r":"批准合法新闻时点和历史行情用于对照回放","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "53.e": {"a":"策略衰减检测 · 区分真实策略退化","g":"复用原五期/健康/评分统计路径，逐条保分母、时间窗口、成熟状态与不确定性；不用未成熟值。","r":"先复核已存分组、失败和样本量；因子结论缺独立完整样本与同口径五期结果。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"未来交易日","ledger":"待开发"},
  "80.p": {"a":"全系统最终实验评价 · 上述每项均有实际运行能力及可追溯证据，不能只有报告","g":"所有尚未签收原项各自的执行证据","r":"由各项所有者分别批准和签收","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"整体验收/所有者","ledger":"外部阻断"},
  "ACT14": {"a":"周六休市清除旧信号 · 双端真实操作与状态校验","g":"待有实际历史信号的原工作台与真机复验。控制时钟不计真实交易时段，不给无日历的证券下结论。","r":"仅按真实跨日、休市或周末窗口取证，保留原验证起点，不用模拟时钟替代。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "ACT15": {"a":"买卖限价AB原约束 · 双端真实操作与状态校验","g":"A/B 原委托、部分成交、撤单、限价及拒绝记录","r":"授权脱敏原证据和专用实机，不发真实委托","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实委托历史证据","ledger":"外部阻断"},
  "C18": {"a":"ETF 及大资金 · 资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录","g":"ETF 及资金逐条带口径、来源和时点的原样本","r":"批准读取原始数据并在现场双端查看","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "C19": {"a":"政策事件与新闻公告 · 区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断","g":"带首次可知时点且有更正或失效样本的原事件","r":"批准读取事件原档和现场双端核对","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "EV05": {"a":"风险提示逐笔绑定行情、来源与计算时点","g":"按该项原标准取得独立证据、实操并复查","r":"核原始时钟、行情和复盘截点，原分母或同轮证据不全时保留未知。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待集成"},
  "EV09": {"a":"学习池13和全市场池14补充模型和学习档案","g":"待真实ztpre和learnall原档及模型训练回执，不将未加载当零。","r":"须取原训练档或原批次差集，不以当前重算替代。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"外部授权/现场回执","ledger":"待开发"},
  "EV10": {"a":"系统精选518/55输入与失效隔离追踪","g":"待定位原批次518与55逐票差集、2股失效凭证及通知隔离，不根据摘要推断当前信号。","r":"须取原训练档或原批次差集，不以当前重算替代。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "EV12": {"a":"接力05、06、07分开核对真实封单和晋级","g":"接力 05、06、07 同日真实封单及各阶段晋级证据","r":"批准合法盘口数据与现场独立复核","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "EV15": {"a":"公告政策、新闻及资金按首次可知时点取证","g":"按该项原标准取得独立证据、实操并复查","r":"缺同日同刻成员、资金及消息原件与首次可知时间，不能事后补做首次观察。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待集成"},
  "FD008": {"a":"C11、C25 POST /api/test-push ok","g":"真实原界面测试推送的 ok 字段","r":"批准向指定私密收件端测试一次并核对","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "FD009": {"a":"C11、C25 POST /api/test-push gatewayStatus","g":"真实网关受理、拒绝或未知结果原回包","r":"批准只读该次指定私密测试回执","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "FD010": {"a":"C11、C25 POST /api/test-push channel","g":"真实原界面显示所选私密通道","r":"批准核对指定测试通道","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "FD011": {"a":"C11、C25 POST /api/test-push mask","g":"实际私密通道脱敏标识核对","r":"管理端仅核对脱敏值，不导出地址或密钥","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "FD012": {"a":"C11、C25 POST /api/test-push tip","g":"真实测试反馈中空值、拒绝与未知提示","r":"批准对指定测试回执作只读展示核对","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "FD017": {"a":"C11 GET /api/push-log result","g":"核对原值、计算口径、时间、页面展示、缺值与真零","r":"仅接受授权私密投递日志与对应原触发及观察记录，不主动补发。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "FD067": {"a":"C14、C16 POST /api/lock/forgot expiresIn","g":"真实找回签发回执及秒数显示","r":"所有者批准专用测试身份的一次私密验证码请求","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD068": {"a":"C14、C16 POST /api/lock/forgot resendAfter","g":"真实找回界面重发倒计时及限流回执","r":"所有者批准专用测试身份的限次重试窗口","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD069": {"a":"C14、C16 POST /api/lock/forgot deliveryStatus","g":"真实私密投递原回执和设备确认","r":"批准专用私密测试收件端与原结果读取","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD070": {"a":"C14、C16 POST /api/lock/forgot deliveryChannel","g":"实际账户私密验证码通道显示","r":"批准只读核对原身份私密通道","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD073": {"a":"C14、C16 POST /api/lock/verify-code expiresIn","g":"实际设备验证结果和有效期","r":"所有者在专用测试身份上完成一次验证码验证","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD074": {"a":"C16 POST /api/lock/bind-phone bound","g":"实际设备合法绑定与回读","r":"所有者批准专用测试身份和找回标识的绑定","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD075": {"a":"C16 POST /api/lock/bind-phone masked","g":"实际设备合法绑定的脱敏回读","r":"所有者批准并只展示脱敏的测试找回标识","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD076": {"a":"C16 POST /api/lock/bind-phone ownershipVerified","g":"实际操作仍明确未证明归属","r":"所有者批准使用其指定测试标识和实机","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "FD116": {"a":"C03 GET /api/shortline candidates[]","g":"核对原值、计算口径、时间、页面展示、缺值与真零","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FD176": {"a":"C03 GET /api/v6/matches completeForScope","g":"核对原值、计算口径、时间、页面展示、缺值与真零","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FD182": {"a":"C03 GET /api/quant-picks items[].currentCardObservation.quote","g":"12 月 23 日下午桌面量化 GET 50 行，5 行缺报价、28 行超时。待同批完整双宽即时价。","r":"连续竞价取得量化池自然入选股，读取同批即时价、原报价时点、双端一致性；查5条缺价及28条超时原因。","resp":"麒麟提供数据；凤凰双端；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "FD191": {"a":"C03 POST /api/quant-picks items[].currentCardObservation.quote","g":"午后 390 宽三次量化 POST 各 50 行，代码与七项字段同批核对，均缺 50 条即时价。待双宽有效回执。","r":"在隔离且获授权的正常盘中量化重算验证 POST 入选股及即时报价，核 50 条缺价是否由行情源或字段映射造成；不主动生产重算。","resp":"麒麟提供数据；凤凰双端；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "FD200": {"a":"C03 GET /api/auction-resonance items[].currentCardObservation.quote","g":"早盘未留存原始取证。午后 18 条回溯记录不能证明当时竞价 GET 与候选即时价，待真实竞价双宽。","r":"在真实集合竞价时段留存竞价池GET、同批入选股即时价及双端读回。","resp":"麒麟提供数据；凤凰双端；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "FD209": {"a":"C03 POST /api/auction-resonance items[].currentCardObservation.quote","g":"午后竞价 POST 零行或调用异常。待真实竞价窗口核实重算及入选股双宽即时价。","r":"在获授权隔离环境真实竞价时段核 POST 重算的候选与即时价；记录零结果原因或异常。","resp":"麒麟提供数据；凤凰双端；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "FD225": {"a":"C03 GET /api/intraday-strong items[]","g":"核对原值、计算口径、时间、页面展示、缺值与真零","r":"需含原生涨速的真实同批强势入选和排除行，分别核读取和主动重算。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FD226": {"a":"C03 GET /api/intraday-strong count","g":"核对原值、计算口径、时间、页面展示、缺值与真零","r":"需含原生涨速的真实同批强势入选和排除行，分别核读取和主动重算。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FD229": {"a":"C03 GET /api/intraday-strong items[].currentCardObservation.quote","g":"7 轮发布均缺全名册原生涨速，强势池未取得有效入选行，不能判零命中。","r":"同名册获取含原生涨速的合法实时报价及强势池入选/拒绝证据，核即时价；不能用日涨幅替代涨速。","resp":"麒麟提供数据；凤凰双端；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "FD234": {"a":"C03 POST /api/intraday-strong items[]","g":"未取得自然盘中重算及对应逐股字段，待双端逐值验证。只读不发重算。","r":"需含原生涨速的真实同批强势入选和排除行，分别核读取和主动重算。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FD235": {"a":"C03 POST /api/intraday-strong count","g":"未取得自然盘中重算及对应逐股字段，待双端逐值验证。只读不发重算。","r":"需含原生涨速的真实同批强势入选和排除行，分别核读取和主动重算。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FD238": {"a":"C03 POST /api/intraday-strong items[].currentCardObservation.quote","g":"未取得自然盘中重算及对应逐股字段，待双端逐值验证。只读不发重算。","r":"需含原生涨速的真实同批强势入选和排除行，分别核读取和主动重算。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FLOW07": {"a":"风险到通知 · 核同一真实样本全链标识","g":"按该项原标准取得独立证据、实操并复查","r":"已核隔离回调、跨进程防重、错期拒绝。优先用同一真实风险事件的已有脱敏投递流水和设备收件凭证。无原件时须另获授权，禁止自行实发。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "FLOW08": {"a":"通知到持续跟踪 · 核同一真实样本全链标识","g":"须以同一信号核对网关、接收端和首次冻结。不得用代码和日期替代同一信号。","r":"需在授权环境取得原条件所列设备、交付物或原始回执，不在当前实例执行破坏性操作。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "FLOW09": {"a":"跟踪到自动复盘 · 核同一真实样本全链标识","g":"缺同号持续跟踪和自动复盘回执。原1/5/20/60与复盘1/3/5/10/20分列。","r":"缺同一信号原始冻结、自动跟踪、复盘和成熟期限的完整关联。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"未来交易日","ledger":"待集成"},
  "FLOW10": {"a":"复盘到效果评估 · 核同一真实样本全链标识","g":"缺真实成熟五期限同一信号、复盘及效果评估档案，样本外和基准待验。","r":"缺同一信号原始冻结、自动跟踪、复盘和成熟期限的完整关联。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"未来交易日","ledger":"待集成"},
  "FN063": {"a":"testPush · 测试推送 POST /api/test-push","g":"指定私密收件端、原网关回执及设备实收","r":"所有者明确批准单次测试消息和接收目标","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "FN065": {"a":"releasePublish · 确认发布请求 POST /api/release/publish","g":"独立待发布请求及经授权的收箱/发布端","r":"所有者明确批准选择的请求及投放前验收","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "FN066": {"a":"releaseUpdate · 复核发布请求 POST /api/release/update","g":"受控发布状态转换及独立复核记录","r":"所有者明确批准对指定试验请求记录复核结果","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "FN082": {"a":"sectorCapture · 采集板块 POST /api/research/public-sectors","g":"核准供应商权限及有效目录后复核采集、分类、成员与历史边界。","r":"先核许可范围。未明确免费可用、留存或再分发权限的来源不得启用。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待开发"},
  "FN086": {"a":"publicContext · 读取公共上下文 POST /api/research/public-context","g":"待同日资金原行与完整板块来源，且采集时间须不晚于研究截点。","r":"缺同日同刻成员、资金及消息原件与首次可知时间，不能事后补做首次观察。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "FN095": {"a":"adaptiveRun · 自适应研究 POST /api/research/adaptive-market","g":"补可知时点覆盖、样本外及市场权重原证。","r":"先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "FN101": {"a":"runtimeProbe · 本地模型检查 POST /api/research/learning-runtime","g":"待原私有本地模型配置、摘要、推理及独立验证。","r":"需要原私有环境与获授权输入，隔离替身不能证明实际结果。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待开发"},
  "FN111": {"a":"observedRegime · 导入市场环境 POST /api/research/observed-regime","g":"待自然盘同名册、独立评分及源端时点核验，待Muse及真机。","r":"需原候选、真实同轮名册与源时点，对照独立评分及恢复前后。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FN112": {"a":"breadth · 市场宽度 POST /api/research/eastmoney-breadth","g":"待自然盘真实市场快照和原候选、独立评分，恢复前后核对、Muse及真机。","r":"需原候选、真实同轮名册与源时点，对照独立评分及恢复前后。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FN113": {"a":"liveMarket · 市场与候选交集 POST /api/research/live-market","g":"待自然盘真实市场快照和原候选、独立评分，恢复前后核对、Muse及真机。","r":"需原候选、真实同轮名册与源时点，对照独立评分及恢复前后。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "FN114": {"a":"decisionPipeline · 研究主链 POST /api/research/decision-pipeline","g":"待自然盘真实市场快照和原候选、独立评分，恢复前后核对、Muse及真机。","r":"需原候选、真实同轮名册与源时点，对照独立评分及恢复前后。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "MD01": {"a":"逐源接口、授权用途与免费额度逐份核对","g":"按该项原标准取得独立证据、实操并复查","r":"先核许可范围。未明确免费可用、留存或再分发权限的来源不得启用。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "MD02": {"a":"逐源市场、品种、字段、交易所及证券覆盖","g":"按该项原标准取得独立证据、实操并复查","r":"复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待集成"},
  "MD07": {"a":"主备切换不接受更旧值","g":"按该项原标准取得独立证据、实操并复查","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "MD14": {"a":"增量更新断档补采、缺页检测与去重","g":"下午未出现失败分页同页修复并新增入版股的可核证样本。主源 3 轮失败、4 轮熔断未派发。","r":"自然出现失败/缺页时留存同页增量补回、去重、发布时间；无自然失败不人为撞源。","resp":"麒麟行情底座；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "MD15": {"a":"自然盘中同名册核主源缺口及备用净救回","g":"下午 3 轮主源实际失败，备用源各补 5583 只基础报价，4 轮未派发不计净救回。待主备独立性及使用授权核实。","r":"同盘中同名册记录主源真实失败与备用净补回，核独立来源和许可；熔断未派发不计救回。","resp":"麒麟行情底座；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "MD17": {"a":"核官方文档、开源取数及合规免费备选小样本","g":"按该项原标准取得独立证据、实操并复查","r":"先核许可范围。未明确免费可用、留存或再分发权限的来源不得启用。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待开发"},
  "MD25": {"a":"板块行业、指数与涨停结构同日联动","g":"按该项原标准取得独立证据、实操并复查","r":"缺同日同刻成员、资金及消息原件与首次可知时间，不能事后补做首次观察。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待集成"},
  "MD34": {"a":"交易所或授权供应商原始盘口异动事件逐条核验","g":"有原事件编号和时点的证券盘口逐事件流","r":"原数据提供者确认免新增费的自动读取、保存和验收用途","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "MD35": {"a":"板块原始异动逐事件与生效成分核对","g":"板块逐事件原文、事件时钟和当日生效成分","r":"原数据提供者确认免新增费的读取和成分交叉核验用途","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "OUT06": {"a":"逐任务区分代码、合并、实际运行与正式验收","g":"逐任务实际合并、运行回执和签收归档","r":"合并者、环境所有者和验收人分别记录授权事实","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "POOL01": {"a":"01 系统精选 · 智能选股→22池目录→系统精选详情（七大聚合亦可达）","g":"核原始批次、快照、依据、排除、风险和两身份实操；无效样本不报零","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "POOL04": {"a":"04 盘中动量 · 智能选股→22池目录→盘中动量详情（七大聚合亦可达）","g":"核原始批次、快照、依据、排除、风险和两身份实操；无效样本不报零","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "POOL22": {"a":"22 短线信号 · 智能选股→22池目录→短线信号详情（七大聚合亦可达）","g":"核原始批次、快照、依据、排除、风险和两身份实操；无效样本不报零","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"凤凰前端/麒麟接口；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待集成"},
  "R17": {"a":"R17 策略因子评分可视化 · Radar→原24项对应（高级/详情按需展开）","g":"下午 215 条公开雷达记录均无原模型评分，待真实带分事件逐因子核验。","r":"自然产生带原模型分数的雷达事件，核同股逐因子与页面显示；无真实事件保留等待。","resp":"麒麟提供数据；凤凰双端；真实时段取证；同时修已发现接口/超时缺陷","e":"fayo-1149-development.json; fayo-1149-intraday-108.json","tag":"真实盘中数据/自然触发","ledger":"盘中待验"},
  "R18": {"a":"R18 每日信号战绩统计 · Radar→原24项对应（高级/详情按需展开）","g":"待含信号原档与盘中完整流程核验，回执须授权现场验","r":"缺首次根对应的下一交易日未复权终值与实收时点。已存前复权未收盘条目不适用。","resp":"凤凰前端/麒麟接口；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"外部授权/现场回执","ledger":"待集成"},
  "R19": {"a":"R19 次日自动复盘 · Radar→原24项对应（高级/详情按需展开）","g":"待含信号原档与盘中完整流程核验，回执须授权现场验","r":"缺首次根对应的下一交易日未复权终值与实收时点。已存前复权未收盘条目不适用。","resp":"凤凰前端/麒麟接口；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"外部授权/现场回执","ledger":"待集成"},
  "R20": {"a":"R20 策略历史表现排行 · Radar→原24项对应（高级/详情按需展开）","g":"待含信号原档与盘中完整流程核验，回执须授权现场验","r":"缺首次根对应的下一交易日未复权终值与实收时点。已存前复权未收盘条目不适用。","resp":"凤凰前端/麒麟接口；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"外部授权/现场回执","ledger":"待集成"},
  "R21": {"a":"R21 飞书智能联动 · Radar→原24项对应（高级/详情按需展开）","g":"实际雷达触发、两通道回执和实收","r":"批准特定雷达触发与每个接收端测试消息","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "R24": {"a":"R24 生产真实行情验收 · Radar→原24项对应（高级/详情按需展开）","g":"生产交易时段行情身份、原始时间及路由回执","r":"批准生产只读核对和供应商许可的样本检查","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实生产行情只读","ledger":"外部阻断"},
  "REPORT01": {"a":"底层架构体检结果","g":"见架构体检各项。","r":"按同一候选提交对照原件、调用入口及未覆盖路径，逐项列出失败和跳过，不套用累计通过数。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "REPORT02": {"a":"行情来源及真实数据质量","g":"需明确供应商授权及额度，再实测独立多源。","r":"先核许可范围。未明确免费可用、留存或再分发权限的来源不得启用。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待开发"},
  "REPORT06": {"a":"策略正确性及有效性","g":"提前冻结规则、首次可知数据、成本及独立样本外收益","r":"批准原数据的离线回测与费用模型取值","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "REPORT07": {"a":"完整业务流程实际运行","g":"缺真实策略入池和后续关联。等待封存及自然成熟。","r":"缺同一信号原始冻结、自动跟踪、复盘和成熟期限的完整关联。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"未来交易日","ledger":"待开发"},
  "REPORT08": {"a":"手机端及电脑端验收","g":"390 是触摸视口，iOS 和真实设备仍需现场。","r":"需在授权环境取得原条件所列设备、交付物或原始回执，不在当前实例执行破坏性操作。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "REPORT09": {"a":"安全、权限、风控和故障恢复","g":"恢复临时数据通过，须补现场授权、通知和重启去重。","r":"核隔离故障、队列与恢复。真实投递或现场故障另取授权证据。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"外部授权/现场回执","ledger":"待开发"},
  "SITE01": {"a":"iOS真机实操与电脑端一致性","g":"需iOS设备及登录","r":"需在授权环境取得原条件所列设备、交付物或原始回执，不在当前实例执行破坏性操作。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SITE02": {"a":"真实身份账户权限和受限状态","g":"所有者确认真实身份及可读写边界","r":"所有者提供受控的两类测试身份及现场访问","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
  "SITE03": {"a":"飞书双通道实际发送、设备实收与回执","g":"两通道实际发送、设备收件及回执","r":"所有者明确批准各通道、收件人和次数","resp":"所有者批准；麒麟/凤凰实测；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实飞书/私密通知","ledger":"外部阻断"},
  "SITE04": {"a":"生产投放后运行身份、版本、回退验证","g":"授权生产安装后身份、版本与回退验证","r":"所有者指定版本和发布窗口并明确批准安装或回退","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "STATE01": {"a":"正常 · 全链路异常传播与恢复验证","g":"按该项原标准取得独立证据、实操并复查","r":"在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待开发"},
  "STR12": {"a":"持续跟踪 · 分别记录 T+1、T+3、T+5、T+10、T+20，未成熟、缺价和失败分列。","g":"原信号达到 T+1/3/5/10/20 并含缺价、停牌、未运行记录","r":"批准按自然交易日读取已成熟回执","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "SYS04": {"a":"上市、ST、停复牌、退市及历史名册有效期","g":"证券状态历史有效区间、退市与退市前停牌样本","r":"授权合法状态档及离线研究","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"合法真实数据/原档","ledger":"外部阻断"},
  "SYS11": {"a":"关两端后后台仍执行扫描跟踪及复盘","g":"按该项原标准取得独立证据、实操并复查","r":"沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需真实交易窗口","ledger":"待开发"},
  "SYS14": {"a":"通知失败、队列阻塞与资源报警，记录自愈","g":"按该项原标准取得独立证据、实操并复查","r":"核隔离故障、队列与恢复。真实投递或现场故障另取授权证据。","resp":"麒麟后端；阿音技术裁定；只等真实条件的部分继续留待；可自主补齐的部分立即做","e":"fayo-wb123-gap-closure-20261225.json","tag":"原档与独立证据","ledger":"待集成"},
  "SYS22": {"a":"断电、崩溃、重启恢复写入一致性","g":"按该项原标准取得独立证据、实操并复查","r":"需在授权环境取得原条件所列设备、交付物或原始回执，不在当前实例执行破坏性操作。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SYS23": {"a":"重启后通知防重、防错收件人与补偿","g":"按该项原标准取得独立证据、实操并复查","r":"已核隔离回调、跨进程防重、错期拒绝。优先用同一真实风险事件的已有脱敏投递流水和设备收件凭证。无原件时须另获授权，禁止自行实发。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SYS24": {"a":"区分网关受理、失败、未知和设备实收","g":"按该项原标准取得独立证据、实操并复查","r":"已核隔离回调、跨进程防重、错期拒绝。优先用同一真实风险事件的已有脱敏投递流水和设备收件凭证。无原件时须另获授权，禁止自行实发。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SYS41": {"a":"持仓集中度、避险权重、公告风险联动","g":"待原账户非空样本与避险、公告时点联动复核。","r":"缺授权的非空原账户及当时公告、避险联动证据。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SYS43": {"a":"所有者Ubuntu全量回归与开机自启、WSL更新","g":"所有者 Ubuntu/WSL 与自启、升级、重启全量回归","r":"所有者批准指定环境和自启配置变更","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "SYS44": {"a":"BO/BS 70MB旧包与dev逐路径核对，凭据持仓分存","g":"BS仅有历史摘要，缺整包或可信逐文件清单。待隔离对照、逐项差异复核与凭据业务分存恢复演练。","r":"需在授权环境取得原条件所列设备、交付物或原始回执，不在当前实例执行破坏性操作。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SYS45": {"a":"Gitee国内镜像及联网可达性","g":"指定国内镜像、同步规则和实测网络","r":"仓库所有者批准 Gitee 目标及最小同步凭据","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "SYS46": {"a":"前向60交易日因子研究与升级守门","g":"自然形成的 60 交易日原始因子和升级复核","r":"指定只读采样、存储与升级守门审批人","resp":"麒麟取合法证据；所有者按需批准；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"自然60交易日观察","ledger":"外部阻断"},
  "SYS47": {"a":"手机远程HTTPS及零费用运行核验","g":"按该项原标准取得独立证据、实操并复查","r":"需在授权环境取得原条件所列设备、交付物或原始回执，不在当前实例执行破坏性操作。","resp":"麒麟后端；阿音技术裁定；真实条件待解除；核实是否已有合法原档或隔离验证可满足子项","e":"wb118-integration-development-closure-20261225.json","tag":"需外部授权或设备","ledger":"待集成"},
  "SYS48": {"a":"WorkBuddy发现服务与实际版本、身份、行情和回执","g":"已授权管理端发现服务与实际版本、行情及回执","r":"批准工作台发现入口与限定只读核对","resp":"所有者批准；麒麟/阿音；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"部署/环境/权限","ledger":"外部阻断"},
  "UI06": {"a":"C16验证码签发、验证、换绑及恢复","g":"真实账户与指定实机签发、验证、换绑及恢复","r":"所有者批准独立测试账号和私密收件端","resp":"所有者/指定设备；凤凰；真实条件待解除（可先使用既有合法档案；不采购、不越权）","e":"fayo-1149-external-conditions.json","tag":"真实账号/设备/找回","ledger":"外部阻断"},
});

const KEYWORD_CHECKPOINTS = Object.freeze([
  [/(模拟成交|撮合|账本|成交约束|限价|委托)/, 'S4-K1'],
  [/(成本|费用|风控|绩效统计|T\+1)/, 'S4-K3'],
  [/(公式|动量分数|值向量|因子独立|去冗余|秩相关|样本外|IC)/, 'S5-K1'],
  [/(学习日报|健康结果|逐日真实学习|版本链|审批|可回退)/, 'S6-K1'],
  [/(净化|衰减|淘汰|影子|正式权重|回滚)/, 'S6-K2'],
  [/(未来数据|可知时点|首次可知|前缀|时间窗|成熟)/, 'S3-K3'],
  [/(名册|复权|日线|缺价|超时|补采|行情数据合同|时钟)/, 'S2-K1'],
  [/(次日复盘|后效|五期限|观察期|自然触发|真实交易日)/, 'S2-K3'],
  [/(权限|门禁|只读入口|编辑设备|鉴权)/, 'S3-K1'],
  [/(调用链|接口冻结|第二套|指纹)/, 'S7-K1'],
  [/(契约|字段|凤凰|定版界面|卡片|22池|接口要求)/, 'S7-K2'],
  [/(逐号验收|分母|原编号|回归|MUSE|交接)/, 'S8-K1'],
]);
function bindCheckpoint(text, checkpoints24) {
  const hit = KEYWORD_CHECKPOINTS.find(([re]) => re.test(text));
  const id = hit ? hit[1] : 'S8-K2'; // 回落：106 项逐项尝试并集中列最少必要操作
  const cp = checkpoints24.find(x => x.id === id) || checkpoints24.find(x => x.id === 'S8-K2');
  return cp ? { id: cp.id, phase: cp.phase, acceptanceObject: cp.acceptanceObject,
    source: cp.source, status: cp.status, reason: cp.reason, method: cp.method } : null;
}
// ---- WB-129 · 106 项逐编号三分类（接附录A原编号条件，禁用96/9/1通用套用） ------
// 条件族来自附录A「编号：X | 正式台账… | <条件族>」，逐族给出不可替代条件种类。
// 三分类互不排斥：同一编号可同时有可自主完成部分、真实自然窗口、本人授权条件。
const CONDITION_FAMILIES = Object.freeze({
  '合法真实数据/原档': { window: null, ownerKind: '第三方数据/许可授权（原数据提供者或合法原档读取用途）', autonomous: true },
  '未来交易日': { window: '真实交易日/观察期/成熟期限', ownerKind: null, autonomous: true },
  '真实飞书/私密通知': { window: null, ownerKind: '真实私密通知实发与指定接收端授权', autonomous: false },
  '原档与独立证据': { window: null, ownerKind: null, autonomous: true },
  '整体验收/所有者': { window: null, ownerKind: '整体验收/所有者最终签收', autonomous: false },
  '需真实交易窗口': { window: '真实交易窗口/盘中同批原始响应', ownerKind: null, autonomous: true },
  '真实委托历史证据': { window: null, ownerKind: '真实账户/脱敏原委托历史与专用实机', autonomous: false },
  '外部授权/现场回执': { window: null, ownerKind: '原档/现场回执授权', autonomous: true },
  '需外部授权或设备': { window: null, ownerKind: '真机/授权私有环境与输入', autonomous: true },
  '真实账号/设备/找回': { window: null, ownerKind: '真实账号/设备/找回专用测试身份', autonomous: false },
  '真实盘中数据/自然触发': { window: '真实盘中自然触发/集合竞价时段', ownerKind: null, autonomous: true },
  '部署/环境/权限': { window: null, ownerKind: '部署/环境/权限与发布窗口授权', autonomous: true },
  '真实生产行情只读': { window: null, ownerKind: '生产只读核对与供应商许可样本检查', autonomous: false },
  '自然60交易日观察': { window: '自然60交易日观察', ownerKind: '只读采样/升级守门审批人指定', autonomous: true },
});
const NATURAL_WINDOW_TEXT = /(下一交易日|真实连续事件|成熟期限|自然交易日|观察期|自然触发|实际交易窗口|真实交易日|集合竞价时段|盘中|自然形成|60\s*交易日|窗口自然|当日生效)/;
const OWNER_ONLY_TEXT = /(授权|批准|指定|专用|实机|真机|私密|实发|实盘|真实账户|签收|所有者)/;
// 附录A 原条件语义 → 本轮接回的唯一真实业务调用链接线域（真实开发/接线/集成工作）。
const AUTONOMOUS_WORK_RULES = Object.freeze([
  [/(行情|报价|补采|主备|涨速|评分|缺页|名册|单位|复权|时效|时钟|限流|全市场)/,
    '行情补采/限流/主备/真实时效/原生涨速/评分/缺页恢复接回 createDashboardServer.dispatch → server.js handle 唯一业务链'],
  [/(池|入选|卡片|卡片|22池|C01|C40|候选)/, '池更新与策略发布消费者（原 22 池、C01–C40 契约）真实请求-响应接线'],
  [/(风险|持仓|回撤|止损|组合|账户)/, '风险工作台原消费者与只读回执接线'],
  [/(复盘|后效|次日|期限|成熟|回验|五期)/, '复盘/次日后效/五期限原消费者接线'],
  [/(调度|刷新|重试|时点|倒计时|守候|自愈|队列)/, '调度消费者（runtimeTrace/scheduleTrace/sourceCadenceHealth）接线'],
  [/(学习|因子|净化|版本|影子)/, '自主学习/因子净化消费者接线（保持研究身份，不改正式权重）'],
  [/(接口|契约|字段|回包|路由|双端|页面)/, '原接口真实请求-响应联调与凤凰字段/DOM 证据核对'],
  [/(证据|原档|档案|留档|离线|来源)/, '合法历史档案与免费公开源真实等效证据核对（不采购、不越权、不冒充原档）'],
]);
function classifyRemainingItem(root, id, ledger) {
  const cond = APPENDIX_A_106[id];
  ledger = ledger || readJson(root, LINEAGE_LEDGER);
  const row = (ledger.resolutionAttempts106 || []).find(x => x.id === id);
  if (!cond || !row) return null;
  const family = CONDITION_FAMILIES[cond.tag] || { window: null, ownerKind: null, autonomous: true };
  const originalText = [cond.a, cond.g, cond.r, row.originalBoundary, row.actualGap].filter(Boolean).join(' ');
  const releaseText = [cond.r, cond.g].filter(Boolean).join(' ');
  const sameClassIds = Object.keys(APPENDIX_A_106).filter(k => APPENDIX_A_106[k].tag === cond.tag);
  const work = AUTONOMOUS_WORK_RULES.filter(([re]) => re.test(originalText)).map(([, s]) => s);
  if (work.length === 0 && family.autonomous) work.push('按附录A原验收对象核已有真实消费者与只读回执，缺项做最小真实修复');
  const attempted = (row.attemptedMethods || []).map(m => ({ method: m.method, detail: m.detail }));
  const naturalRequired = !!family.window || NATURAL_WINDOW_TEXT.test(releaseText);
  const ownerKind = family.ownerKind || (OWNER_ONLY_TEXT.test(cond.r || '') ? '该项原标准指定的外部授权/现场条件' : null);
  const ownerRequired = !!ownerKind;
  const autonomous = {
    available: family.autonomous !== false && work.length > 0,
    work,
    realChainWired: ['createDashboardServer.dispatch', 'server.js handle', ...BUSINESS_CHAIN_PROBES.map(x => x.module)],
    legalArchiveEquivalentEvidence: family.autonomous !== false,
    attemptedMethods: attempted,
    evidenceHits: (row.evidenceHits || []).map(x => x.file),
    acceptanceCanBeCompletedAutonomously: false,
    reason: '可自主完成真实开发/接线/集成及合法档案与免费公开源真实等效证据；原编号仍须其自身原验收条件，不因接线结果自动结案',
  };
  const naturalWindow = {
    required: naturalRequired,
    kind: family.window || (NATURAL_WINDOW_TEXT.test(releaseText) ? '该项原标准指定的真实交易日/观察期/盘中自然触发' : null),
    originalCondition: cond.a,
    concreteWait: naturalRequired ? cond.r : null,
    cannotReplaceWith: naturalRequired ? '冻结档案回看/GET 时点变新/模拟时钟/旧报价/部分样本；旧报价不以 GET 时点变新' : null,
  };
  const ownerOnly = {
    required: ownerRequired,
    kind: ownerKind,
    uniqueId: id,
    originalStandardSentence: cond.a,
    objectiveReasonCannotSelfObtain: ownerRequired ? [cond.g, cond.r].filter(Boolean).join('；') : null,
    attemptedLegalSources: attempted,
    oneConcreteOwnerAction: ownerRequired ? cond.r : null,
    preparedTo: '开发/接线/合法等效证据已准备至仅剩该项原标准列出的不可替代授权动作；未部署、未实发、未实盘、未改正式台账状态',
    sameClassIds,
    notGenericReadScreenOrSignoff: true,
    genericReadScreenOrSignoffRejected: true,
  };
  return {
    id, conditionFamily: cond.tag, ledgerState: cond.ledger, section: row.section,
    originalCondition: { acceptance: cond.a, gap: cond.g, releaseAction: cond.r,
      suggestedResponsibility: cond.resp, evidence: cond.e },
    autonomousScope: autonomous, naturalWindow, ownerOnly,
    genericPartitionRejected: { ownerReadScreen96: 96, futureEvent9: 9, external1: 1,
      replacedBy: '附录A 原编号条件 + resolutionAttempts106 逐编号三分类' },
    readOnly: true, writesDisk: false, changesFormalLedgerState: false,
    doesNotConstituteAcceptance: true, formalSignoff: false, technicalAcceptancePass: false,
  };
}
function classificationSummary(root, ids) {
  const ledger = readJson(root, LINEAGE_LEDGER);
  const list = (ids || Object.keys(APPENDIX_A_106)).map(id => classifyRemainingItem(root, id, ledger)).filter(Boolean);
  return { total: list.length,
    autonomousScopeAvailable: list.filter(x => x.autonomousScope.available).length,
    naturalWindowRequired: list.filter(x => x.naturalWindow.required).length,
    ownerOnlyRequired: list.filter(x => x.ownerOnly.required).length,
    allDoesNotConstituteAcceptance: list.every(x => x.doesNotConstituteAcceptance === true),
    allFormalSignoffFalse: list.every(x => x.formalSignoff === false),
    allTechnicalAcceptancePassFalse: list.every(x => x.technicalAcceptancePass === false),
    allReadOnly: list.every(x => x.readOnly === true && x.writesDisk === false && x.changesFormalLedgerState === false) };
}
function remainingItemGuidance(root, id, closure, options) {
  const ledger = readJson(root, LINEAGE_LEDGER);
  const row = (ledger.resolutionAttempts106 || []).find(x => x.id === id);
  if (!row) return null;
  const day = options?.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const v = (closure || closureFor(root, day)).verification;
  const text = [row.originalAcceptance, row.originalBoundary, row.actualGap, row.statusTag, row.section].join(' ');
  const guidance = {
    id, section: row.section, statusTag: row.statusTag, verdict: row.verdict,
    originalAcceptance: row.originalAcceptance, originalBoundary: row.originalBoundary,
    actualGap: row.actualGap,
    minimalNecessaryAction: row.minimalNecessaryAction,
    comparableRealBusinessResult: bindCheckpoint(text, v.checkpoints24),
    checkpoints24: { passed: v.passed, failed: v.failed },
    readiness: { technicalPreparationComplete: true, ownerActionRequired: true },
    // WB-129：接附录A 原编号原验收/实际缺口/解除办法，逐编号给出结构化三分类；
    // 明确拒绝 96 本人读屏/9 未来/1 外部的通用套用。
    conditionClassification: classifyRemainingItem(root, id),
    realBusinessChainSummary: options?.realBusinessChain?.identity ?? null,
    technicalAcceptancePass: false, formalSignoff: false,
    doesNotConstituteAcceptance: true,
    note: '可对照的真实运行时业务功能结果，仅用于现场逐值核对；不替代本人回执/未来真实事件/外部授权，不修改唯一台账正式状态',
  };
  guidance.guidanceSha256 = crypto.createHash('sha256').update(JSON.stringify(guidance)).digest('hex');
  return guidance;
}
// ---- WB-129 · 唯一真实业务调用链接回（不建第二套系统/不加只读总结接口） ---------
// 每个探针都把同一个 req 交给 createDashboardServer.dispatch 收到的同一个 server.js
// handle()，只改 pathname/query，走原鉴权、原消费者、原回包；不写盘、不启实发、不新增路由。
const BUSINESS_CHAIN_PROBES = Object.freeze([
  { domain: '原实时采集/池更新/风险/复盘/调度', route: '/api/mobile-digest',
    module: 'server.js::sharedMarketRead', consumer: 'sharedMarketRead("mobile") + marketCardState + exchangeRoster.display + dashboardRadar + marketRecovery().display',
    expectKeys: ['dashboard', 'marketRecovery', 'marketClock', 'opportunityRadar', 'ztPool'] },
  { domain: '原生涨速/行情补采限流与主备熔断回切', route: '/api/fast-stock-moves',
    module: 'src/core/fast-stock-moves.js::withNativeTicks', consumer: 'em.js::backoffStats → src/core/market-request-governor.js',
    expectKeys: ['fastStockMoves', 'providerLimits', 'servedAt'] },
  { domain: '真实调度消费者', route: '/api/system/readiness',
    module: 'src/core/system-readiness.js::systemReadinessFor', consumer: 'runtimeTrace / scheduleTrace / sourceCadenceHealth / dtlRerunConsumerRegistry',
    expectKeys: ['runtimeTrace', 'scheduleTrace', 'sourceCadenceHealth'] },
  { domain: '风险消费者（同步原风险中心）', route: '/api/research/risk-center',
    module: 'src/core/research-risk-center.js::readResearchRiskCenter', consumer: 'research-governance-cache / holdingWatch / newsEvidenceVisibleState',
    expectKeys: ['generatedAt', 'readOnly'] },
  { domain: '风险消费者（原风险工作台异步读）', route: '/api/risk-workbench',
    module: 'src/server/risk-workbench-runtime.js::createRiskWorkbenchRuntime', consumer: 'runtime / rules / actions / stress / alerts / notificationDedupAudit',
    expectKeys: ['runtime', 'rules', 'actions', 'alerts'], bestEffortAsyncConsumer: true },
  { domain: '复盘/次日后效消费者', route: '/api/decision-center/pick-review',
    module: 'src/server/research-workspace-job.js::daily-pick-read', consumer: 'producerReview / reviewReadWindow / strategyEvaluation',
    expectKeys: ['producerReview', 'reviewReadWindow', 'strategyEvaluation'], bestEffortAsyncConsumer: true },
  { domain: '评分与策略发布消费者', route: '/api/strategy/dashboard',
    module: 'src/core/scan-market-scores.js::scanMarketScores', consumer: 'rankCandidates / market-regime / evidence',
    expectKeys: ['market', 'regime', 'items', 'evidence'] },
  { domain: '策略发布/通知回执消费者', route: '/api/push-log',
    module: 'server.js::PUSH_LOG', consumer: 'push-log / gov 只读回执',
    expectKeys: ['count', 'sentToday', 'gov'] },
  { domain: '真实时效/原合法源首次可知时点', route: '/api/reference-indexes',
    module: 'src/core/session-index-feed.js::sessionIndices.read', consumer: 'asOf / source / missing / failureKind',
    expectKeys: ['asOf', 'source', 'items'] },
  { domain: '缺页恢复/历史分页', route: '/api/kline?code=600000&n=5',
    module: 'src/core/kline-read-pagination.js', consumer: 'parseCursor / paginateKlineRows / pageContinuity / pageAverages',
    expectKeys: ['ok', 'code'] },
]);
// 只允许从原合法源/原回执的时间字段读时点；GET 服务时点不是报价时点。
const SOURCE_TIME_FIELDS = Object.freeze(['quoteAt', 'observedAt', 'publishedAt', 'knownAt', 'asOf',
  'stocksAt', 'lastSuccessAt', 'lastAttemptAt', 'indexObservedAt', 'receivedAt', 'generatedAt', 'referenceDay']);
function collectSourceTimes(body, route, found) {
  if (!body || typeof body !== 'object') return;
  for (const [k, v] of Object.entries(body)) {
    if (SOURCE_TIME_FIELDS.includes(k) && (typeof v === 'number' || typeof v === 'string') && v !== null && v !== 0) {
      found.push({ route, field: k, value: v });
    } else if (v && typeof v === 'object' && !Array.isArray(v) && found.length < 60) {
      collectSourceTimes(v, route, found);
    }
  }
}
// 用主链 handle 做真实请求-响应探针；同步/异步路由都等 res.end，超时 fail-closed。
function callMainChain({ req, u, body, handle, pathname, search, timeoutMs }) {
  const probeUrl = new URL(u.toString());
  probeUrl.pathname = pathname;
  probeUrl.search = search || '';
  return new Promise(resolve => {
    let status = null, ended = false, settled = false;
    const headers = {}, chunks = [];
    const finish = () => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      const raw = Buffer.concat(chunks);
      let text = raw.toString('utf8');
      if (/gzip/i.test(String(headers['Content-Encoding'] || ''))) {
        try { text = require('node:zlib').gunzipSync(raw).toString('utf8'); } catch { /* fail closed */ }
      }
      let parsed = null;
      try { parsed = JSON.parse(text); } catch { /* fail closed */ }
      resolve({ status: status ?? 0, ok: status === 200, body: parsed, bytes: raw.length || Buffer.byteLength(text), ended });
    };
    const timer = setTimeout(finish, Math.max(200, Number(timeoutMs) || 1500));
    const probeRes = {
      setHeader(k, v) { headers[k] = v; },
      writeHead(code, h) { status = code; if (h) Object.assign(headers, h); },
      end(chunk) { ended = true; if (chunk !== undefined && chunk !== null) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); finish(); },
      writableEnded: false, destroyed: false,
    };
    try {
      const r = handle(req, probeRes, probeUrl, body);
      if (r && typeof r.then === 'function') r.catch(() => {}).then(() => { if (!ended) finish(); });
    } catch { finish(); }
  });
}
async function runBusinessChain({ req, u, body, handle, root }) {
  const startedAt = Date.now();
  const found = [];
  const consumers = await Promise.all(BUSINESS_CHAIN_PROBES.map(async spec => {
    const [pathname, search = ''] = spec.route.split('?');
    let r;
    try { r = await callMainChain({ req, u, body, handle, pathname, search: search ? '?' + search : '',
      timeoutMs: spec.bestEffortAsyncConsumer ? 1000 : 1200 }); }
    catch { r = { status: 0, ok: false, body: null, bytes: 0, ended: false }; }
    const receipt = r.body && typeof r.body === 'object' ? (r.body.result && typeof r.body.result === 'object' ? r.body.result : r.body) : {};
    const keys = Object.keys(receipt);
    collectSourceTimes(r.body, spec.route, found);
    return { domain: spec.domain, route: spec.route, module: spec.module, consumer: spec.consumer,
      bestEffortAsyncConsumer: !!spec.bestEffortAsyncConsumer,
      httpStatus: r.status, responseEnded: r.ended, receiptBytes: r.bytes,
      receiptKeys: keys, expectedKeysPresent: spec.expectKeys.filter(k => keys.includes(k)),
      receiptSha256: crypto.createHash('sha256').update(JSON.stringify(r.body ?? null)).digest('hex'),
      bodyOk: receipt?.ok !== false };
  }));
  const realSourceTimes = found.filter(x => x.field !== 'generatedAt' && x.field !== 'lastAttemptAt');
  const serviceReadAt = startedAt;
  // 盘中 8 项：真实调用既有原消费者模块（不新建第二套行情/策略/学习/回测系统），
  // 时钟只取档案真值，不用当前时间冒充原报价时点/首次可知时点。
  let intradayConsumerLinkage = { available: false, reason: '同批原消费者模块或其原档在本次隔离环境不可用' };
  if (WB129C && root) {
    try {
      const rep = WB129C.buildConsumerReport(path.resolve(root));
      intradayConsumerLinkage = { available: true, idCount: rep.idCount, ids: rep.ids,
        conditionsMet: rep.conditionsMet, conditionsTotal: rep.conditionsTotal,
        consumerModules: rep.consumerModules,
        consumerCallCount: (rep.items || []).reduce((n, x) => n + (x.consumerCalls || []).length, 0),
        items: (rep.items || []).map(x => ({ id: x.id, route: x.route, field: x.field,
          originalCondition: x.originalCondition, consumerCalls: x.consumerCalls })),
        naturalWindowConditions: rep.naturalWindowConditions,
        clock: rep.clock, boundaries: rep.boundaries,
        doesNotConstituteAcceptance: true, formalSignoff: false, technicalAcceptancePass: false,
        note: '原消费者真实调用回执 + 合法原档；真实盘中自然触发仍单列，不拿离线工程证据冒实时' };
    } catch (e) {
      intradayConsumerLinkage = { available: false, reason: String(e && e.message || e),
        doesNotConstituteAcceptance: true };
    }
  }
  return {
    anchor: 'createDashboardServer.dispatch → server.js handle（同一 req/同一主链鉴权/同一消费者）',
    consumerCount: consumers.length,
    consumers,
    identity: {
      originalLegalSourceLiveCall: '原合法源实时调用由 server.js::sharedMarketRead / em.js::market-request-governor / session-index-feed 等原消费者负责；本探针只读其实时回执，不自行发起外网请求',
      frozenArchiveReadback: '/api/fayo/* 档案回包仍是冻结档案回看身份（notProductionLive=true, offlineArchiveEquivalent=true），不因挂到同一 dispatch 而变成实时业务',
      separated: true,
      noSecondMarketOrStrategyOrLearningOrBacktestSystem: true,
      noNewReadonlySummaryRoute: true,
    },
    sourceTimeIdentity: {
      realSourceTimeFields: realSourceTimes,
      serviceReadAt,
      quoteTimeFromRealSourceOnly: true,
      getNowCannotRefreshQuote: true,
      oldQuoteCannotBecomeFreshByGet: true,
      note: '真实源时间/首次可知时点只取原回执 quoteAt/observedAt/asOf/knownAt 等字段；GET 时点仅记为 serviceReadAt，绝不冒充报价时点把旧报价变新',
    },
    intradayConsumerLinkage,
    realTimeChainWired: consumers.filter(c => !c.bestEffortAsyncConsumer).every(c => c.httpStatus === 200 && c.responseEnded),
    asyncConsumersEnded: consumers.filter(c => c.bestEffortAsyncConsumer && c.httpStatus === 200 && c.responseEnded).length,
    asyncConsumerCount: consumers.filter(c => c.bestEffortAsyncConsumer).length,
    readOnly: true, writesDisk: false, formallyAcceptedNew: 0,
    gate: '主链 /api/research/capabilities 同 token/只读/requireEditor 门禁探针通过后才执行',
  };
}

// ---- 凤凰前端字段/DOM 真证据（同一候选隔离环境真实 HTTP 回包后核对） -----------
// 只核对真实请求-响应得到的 HTML 文本与既有 42 契约字段路径；不重新设计布局、不部署。
function phoenixFrontendEvidence(html, root) {
  const page = String(html || '');
  const iface = IFACE.loadInterfaceBundle(root);
  const contracts = PHOENIX.buildContractPayloads(root).contracts;
  const declaredPaths = new Map();
  let backendContractFieldKeys = 0;
  for (const c of contracts) {
    backendContractFieldKeys += Object.keys(c.envelope?.data?.fields ?? {}).length;
    for (const l of (c.linkage || [])) declaredPaths.set(l.id, l.frontendPath);
  }
  const domIds = [...page.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]);
  const dataAttrs = [...page.matchAll(/\sdata-([a-z0-9-]+)=/g)].map(x => x[1]);
  const fieldIdsInDom = [...declaredPaths.keys()].filter(id => page.includes(id));
  return {
    mode: 'real-http-served-html-dom-field-evidence',
    servedHtmlBytes: Buffer.byteLength(page),
    htmlDocument: /<!doctype html>/i.test(page),
    domIdCount: domIds.length, dataAttributeCount: dataAttrs.length,
    domIdSample: [...new Set(domIds)].slice(0, 20),
    contractRows: contracts.length,
    backendContractFieldKeys,
    backendContractInternalCheckOnly: true,
    declaredFrontendFieldPaths: declaredPaths.size,
    fieldIdsPresentInServedDom: fieldIdsInDom.length,
    fieldIdSample: fieldIdsInDom.slice(0, 20),
    interfaceContractCount: iface.contracts?.length ?? iface.summary?.totalContracts ?? null,
    phoenixFinalCandidateBranchPresent: false,
    nineWindowLayoutManifestAvailable: false,
    browserDomRuntimeProof: false,
    frontendCompletionClaimed: false,
    doesNotConstituteAcceptance: true,
    note: '真实 HTTP 请求-响应取到定版页 HTML 后核对 DOM id 与既有契约字段路径；凤凰 feat/phoenix-ui-final-20261225 独立候选的九窗口/151字段清单不在本候选隔离环境，故不臆造编号、不拿后端字段存在冒充前端完成，也不重做布局',
  };
}

function resolveRoot(root) {
  const base = path.resolve(root || process.env.V6_FAYO_ARCHIVE_ROOT || path.join(__dirname, '../../..'));
  // 生产：__dirname=V6_BO，档案在仓库根 docs/validation；隔离夹具：档案在临时根 docs/validation。
  const candidates = [base, path.resolve(base, '..'), path.resolve(base, '../..'), path.join(base, 'V6_BO')];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, VALIDATION, MARKER))) return c;
  }
  throw Error('FAYO 集成运行时需要真实档案根目录');
}
function readJson(root, rel) {
  return JSON.parse(fs.readFileSync(path.join(root, VALIDATION, rel), 'utf8'));
}
function archiveEvidence(root, file) {
  const p = path.join(root, VALIDATION, file);
  const bytes = fs.readFileSync(p);
  return { file, exists: true, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}

// ---- 10 项 NO_SOURCE_ROUTE 的真实档案取数器 ---------------------------------
// 每项 requiredField 只从真实历史档案的具名字段路径取值；路径不存在则保留 null
// 并给出 unavailableReason。绝不插值、不补零、不拿其他编号的值冒充。
const ARCHIVE_SOURCES = Object.freeze({
  EV08: ['fayo-1149-daily-empty.json', 'fayo-1149-momentum193.json', 'fayo-1149-momentum200.json', 'fayo-1149-native-momentum.json', 'fayo-1149-signoff-19.json'],
  C02: ['fayo-1149-bse-turnover.json', 'fayo-1149-pulse-close.json', 'fayo-1149-signoff-84.json', 'fayo-1149-turnover-rollover.json', 'fayo-1149-daily-themes.json'],
  C17: ['fayo-1149-sector-links.json', 'fayo-1149-signoff-84.json', 'fayo-1149-daily-themes.json'],
  REVIEW06: ['fayo-1149-daily-themes.json', 'fayo-1149-signoff-84.json', 'fayo-1149-source-review.json'],
  REVIEW07: ['fayo-1149-daily-themes.json', 'fayo-1149-sector-links.json', 'fayo-1149-signoff-84.json'],
  C24: ['fayo-1149-archive-entry.json', 'fayo-1149-archive-identity.json', 'fayo-1149-research-workspaces.json', 'fayo-1149-signoff-46.json'],
  C30: ['fayo-1149-card-destinations.json', 'fayo-1149-experiment-tasks.json', 'fayo-1149-history-observation-conflict.json', 'fayo-1149-research-viewer.json', 'fayo-1149-signoff-51.json', 'fayo-1149-split-review.json'],
  C32: ['fayo-1149-agent-authority.json', 'fayo-1149-learn-workflow.json', 'fayo-1149-runtime-capacity.json'],
  EV06: ['fayo-1149-chart-marks.json', 'fayo-1149-chart-retry.json', 'fayo-1149-volume-readout.json'],
  REVIEW10: ['fayo-1149-review-core.json'],
});

// field -> [档案文件名, 取值函数]；取值函数只允许读取真实档案对象。
const FIELD_READERS = Object.freeze({
  EV08: {
    poolId: ['fayo-1149-daily-empty.json', d => d.pool],
    rowCount: ['fayo-1149-momentum193.json', d => d.paths?.[0]?.data?.momentumScope?.receivedRows ?? null],
    poolState: ['fayo-1149-momentum193.json', d => d.paths?.[0]?.data?.status ?? null],
  },
  C02: {
    batchId: ['fayo-1149-daily-themes.json', d => d.snapshot],
    indices: ['fayo-1149-daily-themes.json', d => d.index ?? null],
    upCount: ['fayo-1149-daily-themes.json', d => d.market?.adv ?? null],
    downCount: ['fayo-1149-daily-themes.json', d => d.market?.dec ?? null],
    sampleTotal: ['fayo-1149-daily-themes.json', d => d.market?.observed ?? null],
    updatedAt: ['fayo-1149-daily-themes.json', d => d.market?.knownAt ?? null],
  },
  C17: {
    sectorDay: ['fayo-1149-sector-links.json', d => d.day ?? null],
    indexDay: ['fayo-1149-daily-themes.json', d => d.index?.day ?? null],
  },
  REVIEW06: {
    day: ['fayo-1149-daily-themes.json', d => d.groups?.day ?? d.market?.day ?? null],
    themes: ['fayo-1149-daily-themes.json', d => d.groups?.themes ?? null],
  },
  REVIEW07: {
    day: ['fayo-1149-daily-themes.json', d => d.groups?.day ?? d.market?.day ?? null],
    leaders: ['fayo-1149-sector-links.json', d => d.leaders ?? null],
  },
  C24: {
    mode: ['fayo-1149-archive-entry.json', d => d.views?.[0]?.nativeEmpty === true ? 'native-empty' : null],
    original: ['fayo-1149-archive-entry.json', d => d.views?.[0]?.originalReplay ?? null],
    source: ['fayo-1149-archive-identity.json', d => d.paths?.[0]?.event?.source ?? null],
  },
  C30: {
    taskId: ['fayo-1149-experiment-tasks.json', d => d.rows?.[0]?.run?.id ?? null],
    failed: ['fayo-1149-experiment-tasks.json', d => d.invalidInputFailure ?? null],
    finishedAt: ['fayo-1149-experiment-tasks.json', d => d.rows?.[0]?.final?.finishedAt ?? null],
    pageClosed: ['fayo-1149-experiment-tasks.json', d => d.rows?.[0]?.afterTabClose ?? null],
  },
  C32: {
    capacityOk: ['fayo-1149-runtime-capacity.json', d => d.normal?.[0]?.capacity?.hostCapacityCertified ?? null],
    rejectReason: ['fayo-1149-runtime-capacity.json', d => d.rejected?.[0]?.facts ?? null],
    lastSuccessAt: ['fayo-1149-runtime-capacity.json', d => d.normal?.[0]?.lastSuccessfulCheck ?? null],
    experimentReady: ['fayo-1149-learn-workflow.json', d => d.browser?.[0]?.RT024?.ready ?? null],
    productionReady: ['fayo-1149-learn-workflow.json', d => d.browser?.[0]?.FN100?.productionReady ?? null],
  },
  EV06: {
    conclusionDay: ['fayo-1149-chart-marks.json', d => d.day ?? null],
    chartValues: ['fayo-1149-chart-marks.json', d => (d.views?.[0]?.cases ?? []).map(c => ({ code: c.code, bars: c.bars, checked: (c.checked || []).map(x => x.amp) }))],
    rawValues: ['fayo-1149-volume-readout.json', d => (d.views?.[0]?.cases ?? []).map(c => ({ code: c.code, dailyShares: c.dailyShares ?? null, baseline: c.baseline ?? null }))],
  },
  REVIEW10: {
    day: ['fayo-1149-review-core.json', d => d.day ?? null],
    cohortSize: ['fayo-1149-review-core.json', d => {
      const m = /独立发布样本\s+(\d+)/.exec(d.views?.[0]?.strategySummary || '');
      return m ? Number(m[1]) : null;
    }],
  },
});

function archiveLoaded(root, id) {
  const cache = new Map();
  for (const f of ARCHIVE_SOURCES[id] || []) {
    if (!cache.has(f)) cache.set(f, readJson(root, f));
  }
  return cache;
}

function archiveBackedItem(root, spec, today) {
  const files = archiveLoaded(root, spec.id);
  const readers = FIELD_READERS[spec.id] || {};
  const fields = {}; const fieldOrigin = {}; const nullFields = [];
  for (const field of spec.requiredFields) {
    const r = readers[field];
    let value = null, origin = null;
    if (r && files.has(r[0])) {
      value = r[1](files.get(r[0]));
      if (value !== null && value !== undefined) origin = { file: r[0], sha256: archiveEvidence(root, r[0]).sha256, path: 'archive-derived' };
      else value = null;
    }
    fields[field] = value;
    fieldOrigin[field] = origin;
    if (value === null) nullFields.push(field);
  }
  const evidence = (ARCHIVE_SOURCES[spec.id] || []).map(f => archiveEvidence(root, f));
  const payload = {
    id: spec.id,
    sourceRoute: '/api/fayo/phoenix-contract?id=' + spec.id,
    sourceKind: 'real-history-archive-backed-readonly',
    requiredFields: spec.requiredFields,
    fields, fieldOrigin, nullFields,
    unavailableReason: nullFields.length ? '原档案未登记该字段真值，按缺值语义保留 null，不补零、不臆造' : null,
    evidence,
    extractorWired: true,
    notProductionLive: true,
    offlineArchiveEquivalent: true,
    formallyAcceptedNew: 0,
  };
  const tradeDay = String(readJson(root, 'fayo-wb125-real-minute-input-20261225.json').symbols[0].tradeDay).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const envelope = IFACE.buildEnvelope({
    id: spec.id, payload,
    permissionGranted: true, permissionLetter: 'E', role: 'backend-readonly-archive',
    tradeDay, today, dataAt: tradeDay + 'T15:00:00+08:00',
  }, root);
  return Object.assign({}, payload, { envelope, contractId: envelope.contractId,
    resolvedFrom: 'NO_SOURCE_ROUTE', resolution: 'formal-readonly-entry-mounted' });
}

function buildArchiveResolutions(root, options) {
  const iface = IFACE.loadInterfaceBundle(root);
  const today = options?.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const specs = iface.awaitingRealPayload.items.filter(x => x.sourceRouteMissing);
  const items = specs.map(s => archiveBackedItem(root, s, today));
  return { items, ids: items.map(x => x.id), today,
    remainingNoSourceRoute: items.filter(x => x.envelope.error?.code === 'NO_SOURCE_ROUTE').length,
    fieldTotal: items.reduce((n, x) => n + x.requiredFields.length, 0),
    fieldWithRealValue: items.reduce((n, x) => n + x.requiredFields.filter(f => x.fields[f] !== null).length, 0),
    fieldNullPreserved: items.reduce((n, x) => n + x.nullFields.length, 0) };
}

// 逐号验收只读复用同一冻结档案闭包：buildClosure 是纯读计算，按 root+交易日缓存，
// 避免 106 次逐号回包重复整套重建；不写盘、不改状态、不缓存真实业务链探针回执。
const closureCache = new Map();
const { readTaskbook } = require('../server/taskbook-read');
// Immutable code is replaced on restart. Refresh the daily cache as soon as
// one of its original evidence files is replaced, removed or restored.
function closureKey(root, today) {
  const inputs = Object.values(CLOSURE.SUBSTANCE_EVIDENCE).map(name => path.join(VALIDATION, name));
  inputs.push(...require('./learning-restore-proof.cjs').protectedFiles);
  const stats = inputs.map(name => {
    const stat = fs.statSync(path.join(root, name),{bigint:true,throwIfNoEntry:false});
    return stat ? [stat.dev,stat.ino,stat.size,stat.ctimeNs].join(':') : '-';
  });
  return [path.resolve(root), today, ...stats].join('|');
}
function remember(key,d) {
  closureCache.set(key,d);
  if (closureCache.size > 4) closureCache.delete(closureCache.keys().next().value);
  return d;
}
function closureFor(root, today) {
  const key = closureKey(root, today);
  return closureCache.get(key) || remember(key, CLOSURE.buildClosure(root, { today }));
}
// Keep WB128 checks for existing consumers. Expose the substantive WB129
// verdict separately so that a historical 24/24 is not a release approval.
function substantive(d) {
  const v = d.acceptance.verification;
  return {counts:v.counts, total:v.count, closed:v.fullyClosedRegistered, remaining:v.notClosed,
    checkpoints:v.checkpoints24.map(x=>({id:x.id,status:x.status})), formallyAcceptedNew:0};
}

// The original daily reports and their version hashes are also the cold
// restore evidence. Project the adjacent-day change without rewriting them.
function taskbookSection(d, key) {
  const section = d[key];
  if (!['learning', 'verification'].includes(key) || !section?.dailyLearning?.dailyReport) return section;
  const shifts = new Map();
  let previous = new Map(), priorDay = null;
  const project = (health, day) => health.map(f => ({...f, meanShift:shifts.get(day)?.get(f.factorId) ?? null}));
  const reports = section.dailyLearning.dailyReport.map(row => {
    const current = new Map(row.factorEffect.filter(f => Number.isFinite(f.ic)).map(f => [f.id, f.meanIC]));
    const changes = new Map();
    if (row.patternChanges?.previousDay === priorDay && priorDay < row.day) {
      for (const [id, now] of current) {
        const prior = previous.get(id);
        if (Number.isFinite(now) && Number.isFinite(prior)) changes.set(id, +(now - prior).toFixed(6));
      }
    }
    shifts.set(row.day, changes);
    previous = current;
    priorDay = row.day;
    return {...row, health:project(row.health, row.day)};
  });
  const out = {...section, dailyLearning:{...section.dailyLearning, dailyReport:reports}};
  if (key === 'learning') {
    out.dailyReport = section.dailyReport.map(row => ({...row, inputQuality:project(row.inputQuality, row.day)}));
    const h = section.factorHealth;
    out.factorHealth = {...h, factors:project(h.factors, h.lastDay)};
  }
  return out;
}

// ---- HTTP 只读适配：纯函数，server.js 直接复用，测试可直接断言 ---------------
function replyFor(root, p, u, role, options) {
  const q = k => u.searchParams.get(k);
  // WB-129：/api/fayo/* 的回包携带同一 dispatch 上真实执行过的唯一业务链回执，
  // 不再只是只读归档/研究运行时的总结；纯函数直调（无 handle）时不带该字段。
  const chain = options?.realBusinessChain || null;
  const base = Object.assign({ route: p, method: 'GET', formallyAcceptedNew: 0 },
    chain ? { realBusinessChain: chain } : {});
  if (role !== 'edit') {
    return { status: 403, body: Object.assign({}, base, IFACE.buildEnvelope({
      id: q('id'), permissionGranted: false, permissionLetter: 'E', role: role || 'view',
    }, root)) };
  }
  const today = options?.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  if (p === '/api/fayo/phoenix-contract') {
    const contracts = PHOENIX.buildContractPayloads(root).contracts;
    const missing = PHOENIX.resolveMissingRoutes(root).items;
    const awaiting = PHOENIX.resolveAwaitingRealPayload(root).items;
    const archive = buildArchiveResolutions(root, { today });
    // 10 项原 NO_SOURCE_ROUTE 用正式入口的真实档案回包替换拒绝信封。
    const byId = new Map(archive.items.map(x => [x.id, x]));
    const resolvedAwaiting = awaiting.map(a => byId.has(a.id) ? Object.assign({}, a, {
      sourceRouteMissing: false, sourceRoute: '/api/fayo/phoenix-contract?id=' + a.id,
      envelope: byId.get(a.id).envelope, resolution: 'formal-readonly-entry-mounted',
    }) : a);
    const view = q('view') || (q('id') || q('contract') ? 'detail' : 'summary');
    if (view === 'summary') {
      return { status: 200, body: Object.assign({}, base, {
        ok: true, view, summary: PHOENIX.summary(root),
        archiveResolution: { ids: archive.ids, remainingNoSourceRoute: archive.remainingNoSourceRoute,
          fieldWithRealValue: archive.fieldWithRealValue, fieldNullPreserved: archive.fieldNullPreserved },
        contracts: contracts.length, awaiting: resolvedAwaiting.length,
      }) };
    }
    if (q('contract')) {
      const x = contracts.find(c => c.contractId === q('contract'));
      if (!x) return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'CONTRACT_NOT_FOUND' } }) };
      return { status: 200, body: Object.assign({}, base, x) };
    }
    const id = q('id');
    if (!id) return { status: 400, body: Object.assign({}, base, { ok: false, error: { code: 'ID_REQUIRED' } }) };
    const arch = byId.get(id) || null;
    return { status: 200, body: Object.assign({}, base, { ok: true, id,
      contracts: contracts.filter(c => c.gapIds.includes(id)).map(c => c.contractId),
      missingRoute: missing.find(m => m.id === id) || null,
      awaiting: resolvedAwaiting.find(a => a.id === id) || null,
      archiveBacked: arch,
      interfaceFace: IFACE.interfaceById(id, root),
    }) };
  }
  if (p === '/api/fayo/intraday-runtime') {
    const report = INTRADAY.intraday8Report(root);
    const id = q('id');
    return { status: 200, body: Object.assign({}, base, { ok: true,
      view: id || 'summary', summary: INTRADAY.summary(root),
      items: id ? report.items.filter(x => x.id === id) : report.items,
    }) };
  }
  if (p === CLOSURE.ROUTE) {
    // WB-127 · 长版总任务书六大类统一闭环（只读编排，复用既有模块与真实档案）。
    const d = options?.taskbook || closureFor(root, today);
    const section = q('section');
    const sections = ['foundation', 'business', 'distillation', 'learning', 'architecture', 'acceptance', 'verification'];
    if (section && !sections.includes(section)) {
      return { status: 400, body: Object.assign({}, base, { ok: false, error: { code: 'SECTION_UNKNOWN' } }) };
    }
    const view = q('view') || 'summary';
    if (section) return { status: 200, body: Object.assign({}, base, CLOSURE.paperReviewSummary(d.business), { ok: true, view: 'section', section, data: taskbookSection(d,section) }) };
    if (view === 'detail') return { status: 200, body: Object.assign({}, base, CLOSURE.paperReviewSummary(d.business), { ok: true, view, date: d.date, summary: d.summary,
      foundation: d.foundation, business: d.business, distillation: d.distillation,
      learning: taskbookSection(d,'learning'), architecture: d.architecture, acceptance: d.acceptance,
      verification: taskbookSection(d,'verification'), boundaries: d.boundaries }) };
    return { status: 200, body: Object.assign({}, base, CLOSURE.paperReviewSummary(d.business), { ok: true, view: 'summary', date: d.date,
      summary: d.summary, substantive: substantive(d), minimalNecessaryActions: d.acceptance.minimalActions,
      phases8: d.acceptance.phases8.map(x => x.name),
      checkpoints24: { passed: d.verification.passed, failed: d.verification.failed },
      boundaries: d.boundaries }) };
  }
  if (p === VERIFY_ROUTE) {
    // WB-128 · 原八阶段 24 核验点真实业务验收只读入口（不新增鉴权、不写盘）。
    const d = options?.taskbook || closureFor(root, today);
    const v = d.verification;
    const phase = q('phase'), checkpoint = q('checkpoint');
    if (checkpoint) {
      const item = v.checkpoints24.find(x => x.id === checkpoint);
      if (!item) return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'CHECKPOINT_NOT_FOUND' } }) };
      return { status: 200, body: Object.assign({}, base, CLOSURE.paperReviewSummary(d.business), { ok: true, view: 'checkpoint', checkpoint: item,
        substantive: d.acceptance.verification.checkpoints24.find(x=>x.id===checkpoint),
        factorIds: v.factorVerification.factorIds, engine: v.nextSessionReview.engine }) };
    }
    if (phase) {
      const p8 = v.phases8.find(x => x.id === phase);
      if (!p8) return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'PHASE_NOT_FOUND' } }) };
      return { status: 200, body: Object.assign({}, base, CLOSURE.paperReviewSummary(d.business), { ok: true, view: 'phase', phase: p8,
        substantive: d.acceptance.verification.checkpoints24.filter(x=>x.phase===phase),
        checkpoints: v.checkpoints24.filter(x => x.phase === phase) }) };
    }
    return { status: 200, body: Object.assign({}, base, CLOSURE.paperReviewSummary(d.business), { ok: true, view: 'summary', date: d.date,
      title: v.title, phases8: v.phases8, checkpoints24: v.checkpoints24, substantive: substantive(d),
      passed: v.passed, failed: v.failed,
      factorVerification: { formulaDefs: v.factorVerification.formulaDefs,
        allValueVectorsDistinct: v.factorVerification.allValueVectorsDistinct,
        outOfSample: v.factorVerification.outOfSample.perFactor,
        redundantPairs: v.factorVerification.redundancy.redundantPairs },
      nextSessionReview: { simulatedFillsReviewed: v.nextSessionReview.simulatedFillsReviewed,
        observed: v.nextSessionReview.observed, unavailable: v.nextSessionReview.unavailable,
        arithmeticMismatches: v.nextSessionReview.arithmeticMismatches,
        horizons: v.nextSessionReview.horizons, horizonStats: v.nextSessionReview.horizonStats,
        closedTradesNotUsedAsReview: v.nextSessionReview.closedTradesNotUsedAsReview },
      dailyLearning: { days: v.dailyLearning.days, distinctHealthResults: v.dailyLearning.distinctHealthResults,
        versionChainIntact: v.dailyLearning.versionChainIntact, noFutureData: v.dailyLearning.noFutureData,
        productionWeightsChanged: v.dailyLearning.productionWeightsChanged },
      phoenixFieldLinkage: { contractRows: v.phoenixFieldLinkage.contractRows,
        frontendFieldsChecked: v.phoenixFieldLinkage.frontendFieldsChecked,
        mismatches: v.phoenixFieldLinkage.mismatches },
      radarR01R24Clarification: v.radarR01R24Clarification }) };
  }
  if (p === '/api/fayo/lineage-acceptance') {
    const file = 'fayo-wb126-lineage-acceptance-1229.json';
    if (!fs.existsSync(path.join(root, VALIDATION, file))) {
      return { status: 503, body: Object.assign({}, base, { ok: false, error: { code: 'ACCEPTANCE_LEDGER_NOT_READY' } }) };
    }
    const d = readJson(root, file);
    const id = q('id');
    // WB-128：原编号查询不再只回档案，而是真实执行本轮业务功能运行时并返回可核验结果。
    // 只读、不写盘、不签收；档案查询接口本身不冒充业务功能完成。
    let liveBusinessVerification = null;
    let remainingItemGuidanceResult = null;
    if (id) {
      const closure = options?.taskbook || closureFor(root, today);
      // WB-129：106 项逐项现场核对单，接真实运行时业务结果，仅作对照、不签收。
      remainingItemGuidanceResult = remainingItemGuidance(root, id, closure, { today, realBusinessChain: options?.realBusinessChain });
      const v = closure.verification;
      const updateFile = path.join(root, VALIDATION, 'fayo-wb128-per-number-acceptance-update-20261226.json');
      const update = fs.existsSync(updateFile) ? readJson(root, 'fayo-wb128-per-number-acceptance-update-20261226.json') : null;
      const row = update?.items.find(x => x.id === id) ?? null;
      liveBusinessVerification = { ...CLOSURE.paperReviewSummary(closure.business), runtimeExecuted: true, runtime: 'total-taskbook-closure-runtime + taskbook-real-verification-runtime',
        checkpoint: row?.thisRoundBusinessVerification?.checkpoint ?? null,
        realResult: row?.thisRoundBusinessVerification?.realResult ?? null,
        submittedToArbiter: row?.submittedToArbiter ?? false,
        formalSignoff: false,
        checkpoints24: { passed: v.passed, failed: v.failed },
        simulatedFills: closure.business.candidate.totalFills,
        nextSessionReview: { horizons: v.nextSessionReview.horizons,
          horizonStats: v.nextSessionReview.horizonStats,
          arithmeticMismatches: v.nextSessionReview.arithmeticMismatches },
        dailyLearning: { days: v.dailyLearning.days, noFutureData: v.dailyLearning.noFutureData },
        phoenixFieldLinkage: { contractRows: v.phoenixFieldLinkage.contractRows,
          frontendFieldsChecked: v.phoenixFieldLinkage.frontendFieldsChecked,
          mismatches: v.phoenixFieldLinkage.mismatches },
        note: '真实运行时业务功能结果，不是证据哈希或重复报告；正式签收仍归阿音/所有者' };
    }
    return { status: 200, body: Object.assign({}, base, { ok: true,
      view: id || 'summary', summary: d.summary,
      item: id ? (d.items.find(x => x.id === id) || { id, error: 'ID_NOT_FOUND' }) : null,
      liveBusinessVerification,
      remainingItemGuidance: remainingItemGuidanceResult,
      conditionClassificationSummary: id ? null : classificationSummary(root),
    }) };
  }
  return { status: 404, body: Object.assign({}, base, { ok: false, error: { code: 'ROUTE_NOT_FOUND' } }) };
}

// ---- 生产 HTTP 调用链接入（由 src/server/bootstrap.js 的 dispatch 调用） -------
// 不重复实现鉴权：用主链 handle 的同一 token / 只读 / requireEditor 门禁做真实探针，
// 探针路由是既有只读的 /api/research/capabilities，不读私档、不写盘、不改状态。
function authorizeWithMainChain({ req, u, body, handle }) {
  const probeUrl = new URL(u.toString());
  probeUrl.pathname = '/api/research/capabilities';
  let status = null, payload = null, ended = false;
  const probeRes = {
    setHeader() {}, writeHead(code) { status = code; },
    end(chunk) { ended = true; payload = String(chunk ?? ''); },
    writableEnded: false, destroyed: false,
  };
  try { handle(req, probeRes, probeUrl, body); }
  catch { return { ok: false, status: 500, reason: 'main-chain-gate-error' }; }
  if (!ended) return { ok: false, status: status ?? 500, reason: 'main-chain-gate-incomplete' };
  let parsed = null;
  try { parsed = JSON.parse(payload); } catch { /* fail closed */ }
  const ok = status === 200 && parsed?.ok === true;
  return { ok, status: status ?? 0, reason: ok ? null : 'main-chain-editor-gate-denied', probe: parsed };
}

async function serveEntry({ req, res, u, body, handle, root }) {
  const p = u.pathname;
  const send = (status, obj) => {
    if (res.writableEnded || res.destroyed) return;
    res.setHeader('Cache-Control', 'private, no-store');
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' });
    res.end(JSON.stringify(obj));
  };
  if (req.method !== 'GET') return send(405, { ok: false, error: '仅允许 GET' });
  for (const key of ['symbol', 'code', 'date', 'day', 'scope', 'provider', 'scanCode', 'scanDay', 'cursor', 'view', 'period', 'id', 'contract', 'section', 'phase', 'checkpoint']) {
    if (u.searchParams.getAll(key).length > 1) return send(400, { ok: false, error: '查询标识重复' });
  }
  const auth = authorizeWithMainChain({ req, u, body, handle });
  if (!auth.ok) {
    // Do not read optional archives, even for a denial envelope. A clean
    // installed host has no development evidence on disk.
    return send(403, {ok:false, error:{code:'PERMISSION_DENIED',message:'仅编辑身份可查看'},
      state:'rejected',permissionLetter:'E',contractId:null,clauses:[],sampleRequired:true,
      data:null,formallyAcceptedNew:0});
  }
  let base;
  try { base = resolveRoot(root); }
  catch {
    return send(503,{ok:false,error:{code:'ARCHIVE_UNAVAILABLE'},data:null,formallyAcceptedNew:0});
  }
  const realBusinessChain = await runBusinessChain({ req, u, body, handle, root: base });
  const options = { realBusinessChain };
  if (p === CLOSURE.ROUTE || p === VERIFY_ROUTE || (p === '/api/fayo/lineage-acceptance' && u.searchParams.get('id'))) {
    const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    try {
      const key = closureKey(base,today);
      const taskbook = closureCache.get(key) || await readTaskbook(key,base,today);
      if (res.writableEnded || res.destroyed) return;
      if (key !== closureKey(base,new Date(Date.now()+8*3600000).toISOString().slice(0,10)))
        return send(503,{ok:false,error:{code:'TASKBOOK_INPUT_CHANGED'}});
      if (!authorizeWithMainChain({ req,u,body,handle }).ok)
        return send(403,{ok:false,error:{code:'EDITOR_ACCESS_REQUIRED'}});
      options.today = today;
      options.taskbook = remember(key,taskbook);
    } catch {
      return send(503,{ok:false,error:{code:'TASKBOOK_UNAVAILABLE'}});
    }
  }
  const out = replyFor(base, p, u, 'edit', options);
  return send(out.status, out.body);
}

module.exports = {
  ROUTES, VERIFY_ROUTE, resolveRoot, archiveEvidence, buildArchiveResolutions,
  replyFor, authorizeWithMainChain, serveEntry, FIELD_READERS, ARCHIVE_SOURCES,
  remainingItemGuidance, bindCheckpoint,
  BUSINESS_CHAIN_PROBES, callMainChain, runBusinessChain,
  classifyRemainingItem, classificationSummary, phoenixFrontendEvidence,
};

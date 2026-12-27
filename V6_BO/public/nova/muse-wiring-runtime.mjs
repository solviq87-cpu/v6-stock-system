// 统一运行时：权限真源/请求层/持久化/写回读/takeover绑定分发（五级否决整改）
import * as T1 from './takeover-01.mjs';import * as T2 from './takeover-02.mjs';import * as T3 from './takeover-03.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import * as T4 from './takeover-04.mjs';import * as T5 from './takeover-05.mjs';import * as T6 from './takeover-06.mjs';
import {retiredOwnerItem,permissionFor,normalizeRole,EDIT_ONLY_ROUTES,READ_ONLY_ROUTES,WRITE_ROUTES} from './muse-wiring-permissions.mjs';
import {stripSensitive,redactText} from './muse-wiring-sensitive.mjs';
import {semanticHandlerFor,semanticDistribution329,levelFor329,handlerCountsOf,audit1229,HIGH_RISK_MODULES} from './muse-wiring-semantics.mjs';
import {validateEnvelope,semanticsEntryGate,executorSessionGate,createSessionTrustAuthority,idempotencyScope,retainIdempotencyKey,settleIdempotencyKey,isValidIdempotencyKey,classifyServerWriteState,UNKNOWN_WRITE_NOTE} from './muse-wiring-envelope.mjs';
export {validateEnvelope,semanticsEntryGate,executorSessionGate,createSessionTrustAuthority};
export {semanticDistribution329,audit1229,HIGH_RISK_MODULES};
export {permissionFor,normalizeRole,EDIT_ONLY_ROUTES,READ_ONLY_ROUTES,WRITE_ROUTES,stripSensitive};
export const TAKEOVER_MODULES={'takeover-01':T1,'takeover-02':T2,'takeover-03':T3,'takeover-04':T4,'takeover-05':T5,'takeover-06':T6};
export const C329_BINDINGS=[{"id": "04.a", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "历史全市场重演 · 在合法历史数据范围按历史交易日真实名册扫描全市场"}, {"id": "04.b", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "历史全市场重演 · 覆盖当时股票、新股、退市股、停牌股和特殊状态"}, {"id": "FN110", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "historyRefresh · 刷新历史 POST /api/research/history-refresh"}, {"id": "FN112", "module": "01", "file": "takeover-03", "handler": "sectorMove", "title": "breadth · 市场宽度 POST /api/research/eastmoney-breadth"}, {"id": "RT071", "module": "01", "file": "takeover-03", "handler": "sectorMove", "title": "/api/research/eastmoney-breadth 路由权限及异常边界 POST E"}, {"id": "RT073", "module": "01", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/history-refresh 路由权限及异常边界 POST E"}, {"id": "MD01", "module": "01", "file": "takeover-01", "handler": "quotaGate", "title": "逐源接口、授权用途与免费额度逐份核对"}, {"id": "MD02", "module": "01", "file": "takeover-03", "handler": "screenSources", "title": "逐源市场、品种、字段、交易所及证券覆盖"}, {"id": "MD03", "module": "01", "file": "takeover-03", "handler": "screenSources", "title": "逐源频率、成功率及连续故障"}, {"id": "MD04", "module": "01", "file": "takeover-01", "handler": "splitLatency", "title": "拆分请求等待与网络耗时"}, {"id": "MD05", "module": "01", "file": "takeover-01", "handler": "qualityRates", "title": "统计过期率及冲突率"}, {"id": "MD06", "module": "01", "file": "takeover-01", "handler": "rankSources", "title": "按滚动质量动态调整优先级并留痕"}, {"id": "MD07", "module": "01", "file": "takeover-01", "handler": "pickFresher", "title": "主备切换不接受更旧值"}, {"id": "MD08", "module": "01", "file": "takeover-03", "handler": "fuseQuotes", "title": "独立校验源确认价格，隔离同上游"}, {"id": "MD09", "module": "01", "file": "takeover-01", "handler": "circuitStep", "title": "连续失败熔断、半开探测与恢复实操"}, {"id": "MD10", "module": "01", "file": "takeover-01", "handler": "quotaGate", "title": "依照额度限频及退避，禁止重复撞源"}, {"id": "MD11", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "同证券时点口径快照跨模块及设备共享"}, {"id": "MD12", "module": "01", "file": "takeover-01", "handler": "dedupeBatch", "title": "同批重复、冲突隔离，不平均"}, {"id": "MD13", "module": "01", "file": "takeover-03", "handler": "scheduleDue", "title": "全市场每10分钟完成一轮采集及扫描，同轮名册逐股核验原报价10分钟覆盖、字段完整性与时效"}, {"id": "MD14", "module": "01", "file": "takeover-01", "handler": "pageGaps", "title": "增量更新断档补采、缺页检测与去重"}, {"id": "MD17", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "核官方文档、开源取数及合规免费备选小样本"}, {"id": "MD18", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "全市场历史日线补齐及交易日连续性"}, {"id": "MD26", "module": "01", "file": "takeover-06", "handler": "rolePermission", "title": "零值、缺失、冲突、过期、未知、权限、未运行及失败分态"}, {"id": "MD27", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "逐指标依赖、接口、计算及异常影响反查"}, {"id": "SYS01", "module": "01", "file": "takeover-01", "handler": "sessionPhase", "title": "交易日历、盘前中后及节假日切换"}, {"id": "SYS02", "module": "01", "file": "takeover-01", "handler": "crossDayGuard", "title": "禁止跨日污染、休市误扫与旧值回写"}, {"id": "SYS03", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "市场证券标识与同名消歧，板块行业历史归属"}, {"id": "SYS04", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "上市、ST、停复牌、退市及历史名册有效期"}, {"id": "SYS13", "module": "01", "file": "takeover-01", "handler": "classifyState", "title": "行情、接口、指标及策略异常检测与隔离"}, {"id": "SYS38", "module": "01", "file": "takeover-03", "handler": "cacheGet", "title": "来源异常、缓存重用及后台版本变化复查"}, {"id": "15.a", "module": "02", "file": "takeover-03", "handler": "calcSpeed", "title": "盘中突然跳水 · 研究指数、板块、个股快速下跌"}, {"id": "15.b", "module": "02", "file": "takeover-03", "handler": "calcSpeed", "title": "盘中突然跳水 · 验证风险识别、数据更新、策略响应和通知延迟"}, {"id": "18.a", "module": "02", "file": "takeover-02", "handler": "uiState", "title": "天地板与地天板 · 研究极端日内反转、信号状态快速变化"}, {"id": "RT016", "module": "02", "file": "takeover-06", "handler": "rolePermission", "title": "/api/fast-stock-moves/watch 路由权限及异常边界 GET E、POST E"}, {"id": "RT003", "module": "03", "file": "takeover-06", "handler": "rolePermission", "title": "/api/auction-resonance 路由权限及异常边界 GET M、POST E"}, {"id": "RT019", "module": "03", "file": "takeover-06", "handler": "rolePermission", "title": "/api/intraday-strong 路由权限及异常边界 GET M、POST E"}, {"id": "RT049", "module": "03", "file": "takeover-06", "handler": "rolePermission", "title": "/api/quant-picks 路由权限及异常边界 GET M、POST E"}, {"id": "RT105", "module": "03", "file": "takeover-06", "handler": "rolePermission", "title": "/api/wash-trend 路由权限及异常边界 GET E、POST E"}, {"id": "MD29", "module": "03", "file": "takeover-02", "handler": "poolState", "title": "盘中量化先拦过期或无时钟输入"}, {"id": "MD30", "module": "03", "file": "takeover-03", "handler": "cacheGet", "title": "排名及基础初筛缓存从原报价起10分钟且同交易段。即时信号定向复取，发布前重核15秒及时段"}, {"id": "SYS08", "module": "03", "file": "takeover-01", "handler": "rankSources", "title": "扫描优先级、排队与并发预算"}, {"id": "SYS37", "module": "03", "file": "takeover-02", "handler": "poolState", "title": "只读洗盘路径禁止触发扫描或通知"}, {"id": "SYS42", "module": "03", "file": "takeover-01", "handler": "crossDayGuard", "title": "统一命中库跨日全策略游标与跨快照拒绝"}, {"id": "EV04", "module": "03", "file": "takeover-02", "handler": "poolState", "title": "全策略选股清单独立重算，抽核遗漏及排除"}, {"id": "FLOW01", "module": "03", "file": "takeover-02", "handler": "poolState", "title": "市场分析到全市场扫描 · 核同一真实样本全链标识"}, {"id": "FLOW03", "module": "03", "file": "takeover-02", "handler": "poolState", "title": "判断到入池 · 核同一真实样本全链标识"}, {"id": "17.a", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "冲高回落与突破失败 · 研究放量冲高回落、假突破、诱多、价格资金背离"}, {"id": "27.a", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "全策略市场适配矩阵 · 全部现有策略按环境建立历史表现矩阵"}, {"id": "28.a", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "策略生存能力 · 研究极端下仍有统计优势和明显退化的策略"}, {"id": "31.a", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "全策略独立实验 · 全部现有正式策略独立历史验证"}, {"id": "31.b", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "全策略独立实验 · 全部现有研究策略独立历史验证"}, {"id": "32.j", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "六大形态专项验证 · 分析实际可成交表现"}, {"id": "FN090", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "strategy36Observe · 36规则采集评估 POST /api/research/strategy36/observe"}, {"id": "FN115", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "ruleComparison · 四体系对照 POST /api/research/rule-comparison"}, {"id": "RT088", "module": "04", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/strategy36/observe 路由权限及异常边界 POST E"}, {"id": "SYS05", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "策略参数及版本绑定，同输入复现"}, {"id": "SYS06", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "逐次冻结信号命中、排除、风险及通知原始判据"}, {"id": "STR01", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "命中准确性 · 按原条件独立复算命中及排除，核对误判漏判。"}, {"id": "STR05", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "多策略共振 · 用同一可比样本对照单策略，共振是否带来真实增益。"}, {"id": "EV01", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "六大形态与量化六条件分开核验"}, {"id": "FLOW02", "module": "04", "file": "takeover-02", "handler": "judgeEvidence", "title": "扫描到策略判断 · 核同一真实样本全链标识"}, {"id": "RT072", "module": "05", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/evidence-workbench 路由权限及异常边界 GET E、POST E"}, {"id": "RT077", "module": "05", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/observe-stock 路由权限及异常边界 POST E"}, {"id": "MD19", "module": "05", "file": "takeover-02", "handler": "validateBars", "title": "前收、除权除息及复权基准一致"}, {"id": "MD20", "module": "05", "file": "takeover-03", "handler": "cacheGet", "title": "旧缓存及新源日涨跌额、涨幅、振幅按同口径前收计算"}, {"id": "MD21", "module": "05", "file": "takeover-02", "handler": "validateBars", "title": "股手单位及科创板原始成交量精度"}, {"id": "MD23", "module": "05", "file": "takeover-03", "handler": "turnover", "title": "流通盘时点与换手率独立复算"}, {"id": "MD24", "module": "05", "file": "takeover-03", "handler": "volumeRatio", "title": "分时量比复算并排除换手率倍数混用"}, {"id": "MD33", "module": "05", "file": "takeover-02", "handler": "validateBars", "title": "公开最近有效收盘及日线，带来源日期及未知提示"}, {"id": "FLOW04", "module": "05", "file": "takeover-02", "handler": "poolState", "title": "入池到详情 · 核同一真实样本全链标识"}, {"id": "FLOW05", "module": "05", "file": "takeover-02", "handler": "validateBars", "title": "详情到证据 · 核同一真实样本全链标识"}, {"id": "16.a", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "高开低走与竞价失效 · 研究强竞价后开盘快速转弱"}, {"id": "16.b", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "高开低走与竞价失效 · 分析竞价信号有效窗口和失败特征"}, {"id": "20.a", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "热点快速轮动 · 研究板块频繁切换、资金迁移、热点持续缩短和策略滞后"}, {"id": "21.a", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "大小盘严重分化 · 研究权重、小盘、成长、价值分化"}, {"id": "21.b", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "大小盘严重分化 · 评价各策略适配范围"}, {"id": "22.b", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "缩量反弹与放量暴跌 · 区分弱反弹、趋势修复、风险释放和真实反转"}, {"id": "23.a", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "政策及突发事件冲击 · 仅研究合法历史资料支持的政策、重大公告和外围冲击"}, {"id": "25.a", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "市场状态分类 · 研究牛、熊、震荡、弱修复、强加速、退潮、流动收缩及其他适用状态"}, {"id": "RT041", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "/api/opportunity-radar 路由权限及异常边界 GET M、POST E"}, {"id": "RT042", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "/api/opportunity-radar/receiver 路由权限及异常边界 GET V、POST V"}, {"id": "RT081", "module": "06", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/public-sectors 路由权限及异常边界 GET E、POST E"}, {"id": "RT082", "module": "06", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/sector-capture-relations 路由权限及异常边界 POST E"}, {"id": "R01", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R01 原行情中心复用 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R02", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R02 原机会雷达复用 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R03", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R03 真实扫描队列 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R06", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R06 跨交易日数据隔离 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R07", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R07 进度真实性门禁 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R08", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R08 策略命中去重 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R09", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R09 策略版本区分 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R10", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R10 私密证据隔离 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R11", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R11 原雷达后台集成 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R12", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R12 全市场扫描覆盖率 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R13", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R13 六大策略完整识别 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R16", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R16 多策略共振增强 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R19", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R19 次日自动复盘 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R21", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R21 飞书智能联动 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R23", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "R23 全系统回归 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "MD25", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "板块行业、指数与涨停结构同日联动"}, {"id": "MD31", "module": "06", "file": "takeover-01", "handler": "dedupeBatch", "title": "四指数身份及同代码冲突隔离"}, {"id": "EV15", "module": "06", "file": "takeover-03", "handler": "radarEvents", "title": "公告政策、新闻及资金按首次可知时点取证"}, {"id": "11.a", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "全市场大面积下跌 · 研究普跌、恐慌抛售、风险扩散、策略集体退化"}, {"id": "11.b", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "全市场大面积下跌 · 分析不同策略风险暴露、错误入选比例、风险过滤价值"}, {"id": "12.a", "module": "07", "file": "takeover-04", "handler": "limitFill", "title": "千股跌停及流动性枯竭 · 研究大量跌停、连续跌停、成交不足、无法合理退出"}, {"id": "13.a", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "千股涨停及极端普涨 · 研究普涨、大量同时命中、涨停排队和买不进"}, {"id": "14.b", "module": "07", "file": "takeover-01", "handler": "dedupeBatch", "title": "连续阴跌与慢性风险 · 检查长期重复推荐逐渐失效信号"}, {"id": "30.d", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "市场风险恢复研究 · 分析板块恢复顺序"}, {"id": "30.f", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "市场风险恢复研究 · 分析核心股票恢复顺序"}, {"id": "30.g", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "市场风险恢复研究 · 分析策略信号恢复顺序"}, {"id": "40.a", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "机会容量与可成交性 · 研究不同成交量、股票规模和市场流动性下的策略可执行程度"}, {"id": "C09", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "风控巡检 · 静音按 muted 布尔值回读，风险证据缺失时不报安全，巡检与通知分别核对"}, {"id": "C27", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "权威账本 · 以各自权威账本为准，模拟、申报和正式账户不可拼接或互写"}, {"id": "C28", "module": "07", "file": "takeover-01", "handler": "dedupeBatch", "title": "风险证据导入 · 导入校验、拒绝和重复提交给出实际结果，未接入能力不生成成功提示"}, {"id": "FN022", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.add · 新增持仓 POST /api/holdings"}, {"id": "FN023", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.update · 编辑持仓 POST /api/holdings"}, {"id": "FN024", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.remove · 删除持仓 POST /api/holdings"}, {"id": "FN025", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.removeMany · 批量删除持仓 POST /api/holdings"}, {"id": "FN026", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.clear · 清空持仓 POST /api/holdings"}, {"id": "FN027", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.mute · 持仓静默 POST /api/holdings"}, {"id": "FN028", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.setlocked · 持仓锁定 POST /api/holdings"}, {"id": "FN029", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.lock · 快捷锁仓 POST /api/holdings"}, {"id": "FN030", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.capital · 总资金 POST /api/holdings"}, {"id": "FN031", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.cfg · 风控参数 POST /api/holdings"}, {"id": "FN032", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "holdings.check · 巡检并提醒 POST /api/holdings"}, {"id": "FN035", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "paper.reset · 重置账户 POST /api/paper"}, {"id": "FN036", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "paper.setInitial · 改本金并清空 POST /api/paper"}, {"id": "FN037", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "paper.setInitialKeep · 只改本金 POST /api/paper"}, {"id": "FN038", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "paper.repairPositions · 修复持仓账实 POST /api/paper"}, {"id": "FN039", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "paper.archivePhantomTrades · 归档虚假交易 POST /api/paper"}, {"id": "FN040", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "authority.read · 读取权威账本 POST /api/research/order-account"}, {"id": "FN041", "module": "07", "file": "takeover-06", "handler": "auditRecord", "title": "authority.audit · 审计账本 POST /api/research/order-account"}, {"id": "FN042", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "authority.configure · 保存风控上限 POST /api/research/order-account"}, {"id": "FN043", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "authority.settle · 导入权益结算 POST /api/research/order-account"}, {"id": "FN044", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "authority.preview-risk-evidence-import · 预检风险证据 POST /api/research/order-account"}, {"id": "FN045", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "authority.import-risk-evidence-batch · 提交已预检证据 POST /api/research/order-account"}, {"id": "FN046", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "authority.risk-evidence-status · 核对证据齐备 POST /api/research/order-account"}, {"id": "FN097", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "historicalPaper · 历史研究账户 POST /api/research/paper-account"}, {"id": "RT011", "module": "07", "file": "takeover-03", "handler": "decisionFresh", "title": "/api/decision-center/account-summary 路由权限及异常边界 GET E"}, {"id": "RT017", "module": "07", "file": "takeover-06", "handler": "rolePermission", "title": "/api/holdings 路由权限及异常边界 GET E、POST E"}, {"id": "RT018", "module": "07", "file": "takeover-06", "handler": "rolePermission", "title": "/api/holdings/ops 路由权限及异常边界 GET E"}, {"id": "RT078", "module": "07", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/order-account 路由权限及异常边界 POST E"}, {"id": "RT079", "module": "07", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/paper-account 路由权限及异常边界 GET E、POST E"}, {"id": "RT091", "module": "07", "file": "takeover-06", "handler": "rolePermission", "title": "/api/risk-workbench 路由权限及异常边界 GET E"}, {"id": "RT092", "module": "07", "file": "takeover-06", "handler": "rolePermission", "title": "/api/risk-workbench/alerts 路由权限及异常边界 POST E"}, {"id": "SYS29", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "模拟盘仓位、风控、成交限制及资金守恒"}, {"id": "SYS41", "module": "07", "file": "takeover-04", "handler": "concentration", "title": "持仓集中度、避险权重、公告风险联动"}, {"id": "STR03", "module": "07", "file": "takeover-04", "handler": "drawdown", "title": "最大回撤及失败案例 · 重建净值路径、峰谷及失败原因。"}, {"id": "STR06", "module": "07", "file": "takeover-04", "handler": "sellableQty", "title": "交易成本与限制 · 扣除适用费用和滑点，核实停牌、涨跌停、流动性、T+1 等可成交约束。"}, {"id": "EV05", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "风险提示逐笔绑定行情、来源与计算时点"}, {"id": "FLOW06", "module": "07", "file": "takeover-04", "handler": "reconcileLedgers", "title": "证据到风险 · 核同一真实样本全链标识"}, {"id": "C07", "module": "08", "file": "takeover-06", "handler": "configConflict", "title": "自动推送偏好与实发 · 按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发"}, {"id": "C25", "module": "08", "file": "takeover-02", "handler": "receiptTransition", "title": "通知路由与通道 · 公共与私密通道独立。编辑需版本和验证，失败与超时不得自动重发或换通道"}, {"id": "RT094", "module": "08", "file": "takeover-06", "handler": "rolePermission", "title": "/api/settings/feishu 路由权限及异常边界 GET T、POST T"}, {"id": "RT103", "module": "08", "file": "takeover-06", "handler": "rolePermission", "title": "/api/test-push 路由权限及异常边界 POST E"}, {"id": "SYS14", "module": "08", "file": "takeover-02", "handler": "receiptTransition", "title": "通知失败、队列阻塞与资源报警，记录自愈"}, {"id": "SYS23", "module": "08", "file": "takeover-02", "handler": "receiptTransition", "title": "重启后通知防重、防错收件人与补偿"}, {"id": "SYS24", "module": "08", "file": "takeover-02", "handler": "receiptTransition", "title": "区分网关受理、失败、未知和设备实收"}, {"id": "FLOW07", "module": "08", "file": "takeover-02", "handler": "receiptTransition", "title": "风险到通知 · 核同一真实样本全链标识"}, {"id": "FLOW08", "module": "08", "file": "takeover-02", "handler": "receiptTransition", "title": "通知到持续跟踪 · 核同一真实样本全链标识"}, {"id": "09.a", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "近期A股真实行情专项 · 纳入2026年12月以来已发生且有合法完整数据支持的阶段"}, {"id": "09.o", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "近期A股真实行情专项 · 研究正确拒绝的股票"}, {"id": "09.p", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "近期A股真实行情专项 · 研究明显退化策略"}, {"id": "09.r", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "近期A股真实行情专项 · 研究行情异常导致漏选"}, {"id": "41.c", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "四类样本体系 · 研究未选中但后来表现突出的股票"}, {"id": "41.d", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "四类样本体系 · 研究被排除且后来表现不佳的股票"}, {"id": "42.b", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "成功案例研究 · 区分统计优势和偶然市场上涨"}, {"id": "44.a", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "漏选案例研究 · 分析明显上涨股票未选原因"}, {"id": "45.a", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "正确拒绝研究 · 观察风险条件/策略门禁排除后的后效"}, {"id": "45.b", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "正确拒绝研究 · 验证过滤条件真实价值"}, {"id": "48.c", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "因子消融实验 · 识别有效因子"}, {"id": "48.e", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "因子消融实验 · 识别无效因子"}, {"id": "49.b", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "数据增量价值实验 · 研究资金独立贡献"}, {"id": "49.d", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "数据增量价值实验 · 研究新闻独立贡献"}, {"id": "49.e", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "数据增量价值实验 · 研究基本面独立贡献"}, {"id": "49.g", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "数据增量价值实验 · 研究历史经验独立贡献"}, {"id": "51.a", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "公平策略排名 · 全部策略同数据口径"}, {"id": "51.b", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "公平策略排名 · 全部策略同时间范围"}, {"id": "51.c", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "公平策略排名 · 全部策略同基准"}, {"id": "51.d", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "公平策略排名 · 全部策略同可成交条件"}, {"id": "53.e", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "策略衰减检测 · 区分真实策略退化"}, {"id": "FN095", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "adaptiveRun · 自适应研究 POST /api/research/adaptive-market"}, {"id": "FN096", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "complete · 完整历史研究 POST /api/research/complete-run"}, {"id": "FN099", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "learnRun · 更新学习 POST /api/learn-status"}, {"id": "FN103", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "scan · 导入历史扫描 POST /api/research/scan"}, {"id": "FN104", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "ledger · 导入历史账本 POST /api/research/ledger"}, {"id": "FN106", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "cacheLedger · 内存回测 POST /api/research/cache-ledger"}, {"id": "FN107", "module": "09", "file": "takeover-03", "handler": "cacheGet", "title": "diskSave · 保存K线缓存 POST /api/research/disk-save"}, {"id": "FN109", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "diskLedger · 磁盘回测 POST /api/research/disk-ledger"}, {"id": "FN111", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "observedRegime · 导入市场环境 POST /api/research/observed-regime"}, {"id": "FN113", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "liveMarket · 市场与候选交集 POST /api/research/live-market"}, {"id": "FN114", "module": "09", "file": "takeover-03", "handler": "decisionFresh", "title": "decisionPipeline · 研究主链 POST /api/research/decision-pipeline"}, {"id": "FN116", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "nativeDaily · 原生四体系逐日研究 POST /api/reference-strategy-research"}, {"id": "FN117", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "workbook · 表格导入 POST /api/research/import-workbook"}, {"id": "RT025", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/learn-status 路由权限及异常边界 GET E、POST E"}, {"id": "RT051", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/reference-strategy-research 路由权限及异常边界 POST E"}, {"id": "RT058", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/adaptive-market 路由权限及异常边界 POST E"}, {"id": "RT061", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/cache-ledger 路由权限及异常边界 POST E"}, {"id": "RT062", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/cache-scan 路由权限及异常边界 POST E"}, {"id": "RT064", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/complete-run 路由权限及异常边界 POST E"}, {"id": "RT065", "module": "09", "file": "takeover-03", "handler": "decisionFresh", "title": "/api/research/decision-pipeline 路由权限及异常边界 POST E"}, {"id": "RT068", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/disk-ledger 路由权限及异常边界 POST E"}, {"id": "RT069", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/disk-save 路由权限及异常边界 POST E"}, {"id": "RT070", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/disk-scan 路由权限及异常边界 POST E"}, {"id": "RT074", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/import-workbook 路由权限及异常边界 POST E"}, {"id": "RT075", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/learning-runtime 路由权限及异常边界 GET E、POST E"}, {"id": "RT080", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/public-factors 路由权限及异常边界 POST E"}, {"id": "RT083", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/shortline 路由权限及异常边界 GET E、POST E"}, {"id": "RT089", "module": "09", "file": "takeover-06", "handler": "rolePermission", "title": "/api/research/workspace 路由权限及异常边界 GET E、POST E"}, {"id": "SYS39", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "实盘外影子因子及学习进化不得自动改策略"}, {"id": "SYS40", "module": "09", "file": "takeover-06", "handler": "auditRecord", "title": "预注册与历史样本首次可知时间独立审计"}, {"id": "STR02", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "后续上涨概率与收益分布 · 按持有期统计完整分母、上涨比例、收益分位数及未成熟样本。"}, {"id": "STR04", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "市场分层 · 分别核对不同市场环境的样本、收益及风险。"}, {"id": "STR07", "module": "09", "file": "takeover-01", "handler": "dedupeBatch", "title": "统计可靠性 · 样本量、缺失、重复、相关性与不确定性独立报告。"}, {"id": "STR08", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "未来数据泄漏 · 只用当时可得的行情、财报、公告及版本。"}, {"id": "STR09", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "幸存者偏差 · 使用当时真实名册，包含后来退市、停牌证券。"}, {"id": "STR10", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "参数过拟合 · 冻结参数版本，记录试验与选择过程，禁止为历史成绩改阈值。"}, {"id": "STR11", "module": "09", "file": "takeover-05", "handler": "timeSplit", "title": "样本外验证 · 按时间隔离训练与验证，防持有窗口重叠泄漏。"}, {"id": "STR13", "module": "09", "file": "takeover-04", "handler": "riskAlert", "title": "失效与预警 · 检验绩效衰减和风险预警，真实历史独立验证前不得自动晋级或改策略。"}, {"id": "FLOW09", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "跟踪到自动复盘 · 核同一真实样本全链标识"}, {"id": "FLOW10", "module": "09", "file": "takeover-05", "handler": "strategyHealth", "title": "复盘到效果评估 · 核同一真实样本全链标识"}, {"id": "UI06", "module": "10", "file": "takeover-02", "handler": "acceptResponse", "title": "C16验证码签发、验证、换绑及恢复"}, {"id": "UI12", "module": "10", "file": "takeover-02", "handler": "receiptTransition", "title": "C07到C11、C25设置及风险巡检写入回执迁移"}, {"id": "UI13", "module": "10", "file": "takeover-06", "handler": "idempotency", "title": "剩余编辑写链逐项迁移及幂等核验"}, {"id": "ACT14", "module": "10", "file": "takeover-02", "handler": "acceptResponse", "title": "周六休市清除旧信号 · 双端真实操作与状态校验"}, {"id": "ACT15", "module": "10", "file": "takeover-02", "handler": "acceptResponse", "title": "买卖限价AB原约束 · 双端真实操作与状态校验"}, {"id": "C13", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "身份与访问 · 退出或失效时立即清除受保护状态，旧请求返回不得恢复旧身份数据"}, {"id": "C14", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "口令安全（修改密码） · 校验原操作步骤和权限，未完成验证前不得提示修改成功。使用隔离身份"}, {"id": "C15", "module": "11", "file": "takeover-03", "handler": "screenSources", "title": "设备授权与管理 · 批准、拒绝及撤销按真实动作二次确认，核对目标唯一性、返回计数并回读"}, {"id": "C16", "module": "11", "file": "takeover-06", "handler": "maskSensitive", "title": "找回手机 · 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发"}, {"id": "C34", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "受控源码 · 核对授权显示与受限状态，不抓取受控源码作为页面示例，不在附件保留内容"}, {"id": "C35", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "发布收件箱 · 本阶段只对照权限与流程，不入发布队列或触发命令。正式部署仅限 WorkBuddy"}, {"id": "FN051", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "source · 读取源码 GET /api/source"}, {"id": "FN052", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "sourceAll · 完整源码 GET /api/source-all"}, {"id": "FN054", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "devicePrune · 清理旧设备 POST /api/lock/devices"}, {"id": "FN056", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "pendingApprove · 批准/拒绝设备 POST /api/lock/pending-approve"}, {"id": "FN057", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "revoke · 撤销设备 POST /api/lock/revoke"}, {"id": "FN058", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "authCode · 生成设备授权码 POST /api/auth/code"}, {"id": "FN059", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "password · 修改密码 POST /api/lock/change"}, {"id": "FN060", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "viewPassword · 设置观看密码 POST /api/lock/change"}, {"id": "FN061", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "bindPhone · 绑定找回手机 POST /api/lock/bind-phone"}, {"id": "FN062", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "config · 保存通道/策略配置 POST /api/config"}, {"id": "FN064", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "sourceSave · 保存源码 POST /api/source"}, {"id": "FN068", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "unlock · 密码登录 POST /api/lock/unlock"}, {"id": "FN069", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "trust · 信任本设备 POST /api/lock/trust"}, {"id": "FN070", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "setup · 首次配置 POST /api/lock/setup"}, {"id": "FN071", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "redeem · 授权码登录 POST /api/auth/redeem"}, {"id": "FN073", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "forgot · 发送找回验证码 POST /api/lock/forgot"}, {"id": "FN074", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "verifyCode · 核对找回验证码 POST /api/lock/verify-code"}, {"id": "FN075", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "resetPassword · 重置密码 POST /api/lock/reset-pwd"}, {"id": "FD057", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "C14 POST /api/lock/change token"}, {"id": "FD066", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "C14、C16 POST /api/lock/forgot ticket"}, {"id": "FD071", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "C14、C16 POST /api/lock/verify-code otpToken"}, {"id": "FD072", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "C14、C16 POST /api/lock/verify-code resetToken"}, {"id": "FD087", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "C15 POST /api/auth/code code"}, {"id": "RT005", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/auth/code 路由权限及异常边界 POST E"}, {"id": "RT009", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/config 路由权限及异常边界 GET E、POST E"}, {"id": "RT027", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/bind-phone 路由权限及异常边界 POST T"}, {"id": "RT028", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/change 路由权限及异常边界 POST T"}, {"id": "RT029", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/devices 路由权限及异常边界 GET E、POST E"}, {"id": "RT030", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/forgot 路由权限及异常边界 POST A"}, {"id": "RT031", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/otp-delivery 路由权限及异常边界 POST A"}, {"id": "RT032", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/pending-approve 路由权限及异常边界 POST E"}, {"id": "RT033", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/pending-list 路由权限及异常边界 POST E"}, {"id": "RT034", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/phone 路由权限及异常边界 GET A"}, {"id": "RT035", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/revoke 路由权限及异常边界 POST E"}, {"id": "RT036", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/status 路由权限及异常边界 GET A"}, {"id": "RT037", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/trust 路由权限及异常边界 POST A"}, {"id": "RT038", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/unlock 路由权限及异常边界 POST A"}, {"id": "RT039", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/lock/verify-code 路由权限及异常边界 POST A"}, {"id": "RT053", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/release/command 路由权限及异常边界 GET E"}, {"id": "RT054", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/release/publish 路由权限及异常边界 POST E"}, {"id": "RT055", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/release/requests 路由权限及异常边界 GET E"}, {"id": "RT056", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/release/update 路由权限及异常边界 POST E"}, {"id": "RT097", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/source 路由权限及异常边界 GET E、POST E"}, {"id": "RT098", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/source-all 路由权限及异常边界 GET E"}, {"id": "RT102", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "/api/system/readiness 路由权限及异常边界 GET E"}, {"id": "SYS07", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "历史记录不可覆盖、版本及首次可知时点复原"}, {"id": "SYS09", "module": "11", "file": "takeover-01", "handler": "dedupeBatch", "title": "超时重试、取消、任务合并及防重复"}, {"id": "SYS10", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "中断断点续跑及状态一致性"}, {"id": "SYS11", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "关两端后后台仍执行扫描跟踪及复盘"}, {"id": "SYS12", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "研究积压时度量盘中扫描延迟与饥饿"}, {"id": "SYS15", "module": "11", "file": "takeover-06", "handler": "maskSensitive", "title": "日志脱敏、留存及故障上下文"}, {"id": "SYS16", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "数据库结构、索引与慢查询剖析"}, {"id": "SYS17", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "历史归档、多版本、去重及容量上限"}, {"id": "SYS18", "module": "11", "file": "takeover-06", "handler": "backupManifest", "title": "自动备份加密、校验及轮换"}, {"id": "SYS19", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "空目录实际恢复账户配置、权限和设备"}, {"id": "SYS20", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "空目录恢复历史判断、证券及策略记录"}, {"id": "SYS21", "module": "11", "file": "takeover-06", "handler": "idempotency", "title": "空目录恢复通知流水并核对幂等键"}, {"id": "SYS22", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "断电、崩溃、重启恢复写入一致性"}, {"id": "SYS25", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "编辑与只读角色隔离及失效会话"}, {"id": "SYS26", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "同出口设备隔离及审批缺决策拒绝"}, {"id": "SYS27", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "禁止短前缀跨设备撤销、异常身份签码"}, {"id": "SYS28", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "真实账户、模拟盘、通知与生产权限隔离"}, {"id": "SYS30", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "持续运行CPU、内存、磁盘及资源释放"}, {"id": "SYS31", "module": "11", "file": "takeover-03", "handler": "cacheGet", "title": "长稳网络、数据库、缓存、队列及历史增长"}, {"id": "SYS32", "module": "11", "file": "takeover-04", "handler": "regressionVerdict", "title": "升级时自动回归功能、字段、策略及接口"}, {"id": "SYS33", "module": "11", "file": "takeover-04", "handler": "regressionVerdict", "title": "自动回归页面、权限和业务流程"}, {"id": "SYS34", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "连续更新、版本记录、异常回退与数据连续性"}, {"id": "SYS35", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "恢复DTL历史绑定及模板回读边界"}, {"id": "SYS36", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "归档并发读忙、首页五秒预算与重试"}, {"id": "SYS44", "module": "11", "file": "takeover-06", "handler": "rolePermission", "title": "BO/BS 70MB旧包与dev逐路径核对，凭据持仓分存"}, {"id": "SYS49", "module": "11", "file": "takeover-04", "handler": "regressionVerdict", "title": "完整回归隔离重跑与超时归因"}, {"id": "80.i", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "全系统最终实验评价 · 形成四类样本研究"}, {"id": "80.p", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "全系统最终实验评价 · 上述每项均有实际运行能力及可追溯证据，不能只有报告"}, {"id": "REPORT01", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "底层架构体检结果"}, {"id": "REPORT02", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "行情来源及真实数据质量"}, {"id": "REPORT05", "module": "12", "file": "takeover-03", "handler": "decisionFresh", "title": "全市场扫描覆盖率及真实时效"}, {"id": "REPORT06", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "策略正确性及有效性"}, {"id": "REPORT07", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "完整业务流程实际运行"}, {"id": "REPORT09", "module": "12", "file": "takeover-06", "handler": "rolePermission", "title": "安全、权限、风控和故障恢复"}, {"id": "REPORT10", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "长期运行与性能"}, {"id": "REPORT12", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "问题、根因、修复及验证"}, {"id": "REPORT13", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "未通过与未完成及解决方案"}, {"id": "REPORT14", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "受测版本、提交记录和测试证据"}, {"id": "STATE01", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "正常 · 全链路异常传播与恢复验证"}, {"id": "STATE02", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "缺失 · 全链路异常传播与恢复验证"}, {"id": "STATE03", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "过期 · 全链路异常传播与恢复验证"}, {"id": "STATE04", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "冲突 · 全链路异常传播与恢复验证"}, {"id": "STATE05", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "断网 · 全链路异常传播与恢复验证"}, {"id": "STATE06", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "接口异常 · 全链路异常传播与恢复验证"}, {"id": "STATE07", "module": "12", "file": "takeover-06", "handler": "rolePermission", "title": "权限受限 · 全链路异常传播与恢复验证"}, {"id": "STATE08", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "恢复 · 全链路异常传播与恢复验证"}, {"id": "SITE05", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "交付可直达隔离入口并走通首版关键路径"}, {"id": "OUT01", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "交付有版本、哈希、受测步骤及回退说明的可部署包"}, {"id": "OUT02", "module": "12", "file": "takeover-03", "handler": "screenSources", "title": "逐源质量对比、覆盖率、剩余缺口及解决方案"}, {"id": "OUT03", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "#168去重统计、编号映射、状态及证据"}, {"id": "OUT04", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "分批记录实际结果、依赖与下一复验窗口"}, {"id": "OUT06", "module": "12", "file": "takeover-04", "handler": "signoffGate", "title": "逐任务区分代码、合并、实际运行与正式验收"}, {"id": "SYS50", "module": "12", "file": "takeover-01", "handler": "dedupeBatch", "title": "逐模块核对历史、原实现、调用路径和测试，判别复用、接线、缺陷、重复及确缺"}];
// 请求层：代次/abort超时/去重(含role+gen)/401精确判定清代次/GET仅网络与5xx退避重试(429不重试)
const errStatus=e=>{const s=e?.status??e?.response?.status;return Number.isInteger(s)?s:null;};
const isNetworkError=e=>e instanceof TypeError||['NETWORK','ECONNRESET','ECONNREFUSED','ENOTFOUND','EAI_AGAIN','FETCH_FAILED'].includes(String(e?.code??'').toUpperCase());
export function createRequestLayer(client,{timeoutMs=8000,onUnauthorized,maxRetries=2,backoffMs=200,sleep}={}){
 // batch25b：超时钳制防 setTimeout 溢出(>2^31-1 变 1ms 误超时)；
 // maxRetries/backoffMs 有限校验，Infinity 重试死循环不放行。
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0)timeoutMs=8000;
 timeoutMs=Math.min(timeoutMs,2147483647);
 if(!Number.isSafeInteger(maxRetries)||maxRetries<0)maxRetries=2;
 maxRetries=Math.min(maxRetries,10);
 if(!Number.isFinite(backoffMs)||backoffMs<0)backoffMs=200;
 backoffMs=Math.min(backoffMs,60000);
 let gen=0;const inflight=new Map();const waiters=new Set();let unauthorizedGen=-1;
 const wake=()=>{for(const w of [...waiters])w();waiters.clear();};
 const invalidate=()=>{gen++;inflight.clear();wake();return gen;};
 const waitBackoff=ms=>new Promise(resolve=>{
   // batch27b：注入 sleep 永不 resolve 曾让重试永久挂起且 invalidate
   // 唤不醒（waiters 只登记定时器路径）；sleep/定时器/invalidate 三路
   // 竞速，退避等待恒有 ms 上限且可被代次失效唤醒。
   let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);waiters.delete(finish);resolve();};
   const timer=setTimeout(finish,ms);waiters.add(finish);
   if(typeof sleep==='function'){try{Promise.resolve(sleep(ms)).then(finish,finish);}catch{finish();}}
 });
 async function api(route,opts={}){
  // batch70：route 只认原始字符串——数组/String 对象/toString 对象
  // 不强转放行（与 permissionFor 同口径），非字符串直接拒绝不发。
  if(typeof route!=='string'){const e=new Error('permission-denied:unknown-route');e.code='PERMISSION';e.reason='unknown-route';throw e;}
  // batch24b：opts 单次快照（getter 翻转只读一次）+ 深克隆隔离，
  // 调用方在 client 微任务前改写 body/headers 不得让去重键与实发
  // 内容分叉串户；克隆失败不去重（实发仍用浅快照）。
  const snap=(opts&&typeof opts==='object')?{...opts}:{};
  const cloneHeaders=h=>{if(h==null)return h;
   try{
    if(typeof h.forEach==='function'&&typeof h.get==='function'&&typeof Headers==='function')return new Headers(h);
    if(h instanceof Map)return new Map(h);
    if(Array.isArray(h))return h.map(pr=>Array.isArray(pr)?[...pr]:pr);
    if(typeof h==='object')return {...h};
   }catch{/* 落回原引用且不去重 */}
   return h;};
  let pristine=null,cloneOk=true;
  try{const{signal:_s,headers:_h,...rest}=snap;
   pristine={...structuredClone(rest),headers:cloneHeaders(snap.headers)};
   if(snap.headers!=null&&pristine.headers===snap.headers&&
      typeof snap.headers==='object')cloneOk=false;
  }catch{cloneOk=false;pristine={...snap};}
  const freshOpts=()=>{try{const{headers,...rest}=pristine;
    return{...structuredClone(rest),headers:cloneHeaders(headers)};}
   catch{return{...pristine};}};
  // batch70：method 只认原始字符串（undefined 缺省 GET），出口统一
  // trim+大写——' get '/'post' 不原样上送 client 与 handler 405 分叉。
  if(snap.method!==undefined&&typeof snap.method!=='string'){const e=new Error('permission-denied:unknown-method');e.code='PERMISSION';e.reason='unknown-method';throw e;}
  const method=(snap.method===undefined?'GET':snap.method.trim().toUpperCase());
  const perm=permissionFor(snap.role,method,route);
  if(!perm.allow){const e=new Error('permission-denied:'+perm.reason);e.code='PERMISSION';e.reason=perm.reason;throw e;}
  // batch70 L09-F3：runtime.api 不得绕过写闭环直发 POST 写路由——
  // 至少要求 confirm===true 且合法幂等键（opts/body/头任一来源，
  // 多来源须一致），否则拒绝不发；正式写应走 executeWrite/writeReadback
  // 做规格门+回读核对，本守卫只堵无确认无键的裸发。
  if(method==='POST'){
   const writePath=route.split('?')[0].split('#')[0];
   if(WRITE_ROUTES.includes(writePath)||writePath==='/local/pref'){
    const headerKeyOf=(()=>{const h=pristine.headers;if(h==null)return undefined;
     try{
      if(typeof h.get==='function')return h.get('x-idempotency-key')??undefined;
      if(h instanceof Map){for(const [k,v] of h)if(typeof k==='string'&&k.toLowerCase()==='x-idempotency-key')return v;return undefined;}
      if(Array.isArray(h)){for(const pr of h)if(Array.isArray(pr)&&typeof pr[0]==='string'&&pr[0].toLowerCase()==='x-idempotency-key')return pr[1];return undefined;}
      if(typeof h==='object')for(const k of Object.keys(h))if(k.toLowerCase()==='x-idempotency-key')return h[k];
     }catch{return null;}
     return undefined;})();
    const candidates=[pristine.idempotencyKey,
     (pristine.body&&typeof pristine.body==='object'&&!Array.isArray(pristine.body))?pristine.body.idempotencyKey:undefined,
     headerKeyOf].filter(v=>v!==undefined&&v!==null&&v!=='');
    const guardOk=snap.confirm===true&&candidates.length>0&&
     candidates.every(v=>isValidIdempotencyKey(v))&&
     new Set(candidates).size===1;
    if(!guardOk){const e=new Error('write-guard:POST 写路由须 confirm===true 且合法幂等键（头/体一致），拒绝直发；请走 executeWrite/writeReadback');e.code='WRITE_GUARD';e.reason='write-guard';throw e;}
   }
  }
  if(!client||typeof client.api!=='function')throw new TypeError('client.api必须为函数');
  const myGen=snap.generation??gen;
  if(myGen!==gen){const e=new Error('stale-generation');e.code='STALE';throw e;}
  // H2 去重键：Headers 实例/数组对/Map 头同口径归一（Object.entries 对
  // Headers 为空曾致不同 Authorization 串户）；opts.accountId 等身份字段
  // 入键；body 规范编码区分 Map/Set/Date/-0；头形态不可归一则不去重。
  // batch24b：头值只认 string——数组/数字/null 经 String() 强转曾与
  // 逗号串/数字串同键串户，非 string 一律不去重。
  const headerKey=(()=>{const h=pristine.headers;if(h==null)return '';
   const pair=(k,v)=>(typeof k==='string'&&typeof v==='string')
    ?[k.toLowerCase(),v]:null;
   try{
    let pairs=null;
    if(typeof h.forEach==='function'&&typeof h.get==='function'){pairs=[];h.forEach((v,k)=>pairs.push(pair(k,v)));}
    else if(h instanceof Map)pairs=[...h.entries()].map(([k,v])=>pair(k,v));
    else if(Array.isArray(h))pairs=h.map(pr=>Array.isArray(pr)?pair(pr[0],pr[1]):null);
    else if(typeof h==='object'&&(Object.getPrototypeOf(h)===Object.prototype||Object.getPrototypeOf(h)===null))
     pairs=Object.entries(h).map(([k,v])=>pair(k,v));
    if(!pairs||pairs.some(p=>p===null))return null;
    return JSON.stringify(pairs.sort());
   }catch{return null;}})();
  // batch21 A-H1：去重键覆盖全部透传 opts（token/account/session.token/
  // baseUrl/user/auth 等），含不可规范化值（函数/类实例）则不去重。
  const optsKey=(()=>{try{
   const seen=new WeakSet();
   const check=v=>{if(v==null)return true;
    if(typeof v==='function'||typeof v==='symbol')return false;
    if(typeof v!=='object')return true;
    if(seen.has(v))return true;seen.add(v);
    if(Array.isArray(v)||v instanceof Map||v instanceof Set||v instanceof Date||
       v instanceof RegExp||v instanceof Error)
      return [...(v instanceof Map?v.entries():v instanceof Set?v.values():Array.isArray(v)?v:[])]
        .every(x=>Array.isArray(x)?x.every(check):check(x));
    const proto=Object.getPrototypeOf(v);
    if(proto!==Object.prototype&&proto!==null)return false;
    return Object.values(v).every(check);};
   const {signal:_sig,headers:_hdr,...rest}=pristine;
   if(!check(rest))return null;
   return idempotencyScope('opts','',rest);
  }catch{return null;}})();
  const key=(!cloneOk||headerKey===null||optsKey===null)?null:JSON.stringify([method,route,myGen,
   optsKey,headerKey]);
  const cloneValue=v=>{try{return structuredClone(v);}
   catch{try{return JSON.parse(JSON.stringify(v));}catch{return v;}}};
  if(method==='GET'&&!snap.signal&&key!==null&&inflight.has(key))
   return inflight.get(key).then(cloneValue);
  const staleError=()=>Object.assign(new Error('stale-generation'),{code:'STALE'});
  const run=(async()=>{let last;
   const attempts=method==='GET'?Math.max(0,maxRetries)+1:1;
   for(let attempt=0;attempt<attempts;attempt++){
    if(myGen!==gen)throw staleError();
    const controller=typeof AbortController==='function'?new AbortController():null;
    let timer=null;
    try{
     if(snap.signal?.aborted)throw Object.assign(new Error('aborted'),{code:'ABORTED'});
     // batch25b：调用方 abort 竞速拒绝，client 忽略 signal 也不等满超时/不报成功
     let rejectAbort=null;
     const abortP=snap.signal?new Promise((_,rej)=>{rejectAbort=rej;}):null;
     abortP?.catch(()=>{});
     const onCallerAbort=()=>{try{controller?.abort();}catch{}
       rejectAbort?.(Object.assign(new Error('aborted'),{code:'ABORTED'}));};
     snap.signal?.addEventListener?.('abort',onCallerAbort,{once:true});
     // batch26b：派发微任务前复核 abort——调用方在派发前取消时
     // 绝不调用 client（旧口径 POST 仍发出，仅结果被 abort 竞速丢弃）。
     const call=Promise.resolve().then(()=>{
       if(snap.signal?.aborted)throw Object.assign(new Error('aborted'),{code:'ABORTED'});
       if(controller?.signal?.aborted)throw Object.assign(new Error('timeout'),{code:'TIMEOUT'});
       const request=freshOpts();
       if(method==='POST'&&['/api/lock/revoke','/api/lock/devices'].includes(route.split(/[?#]/)[0])){
         if(request.confirm!==true||!request.body||typeof request.body!=='object'||Array.isArray(request.body))
           throw new Error('缺少设备操作确认');
         request.body={...request.body,confirm:true};
       }
       return client.api(route,{...request,method,signal:controller?.signal});})
       .finally(()=>snap.signal?.removeEventListener?.('abort',onCallerAbort));
     const timeout=new Promise((_,rej)=>{timer=setTimeout(()=>{
       try{controller?.abort();}catch{}
       rej(Object.assign(new Error('timeout'),{code:'TIMEOUT'}));
     },timeoutMs);});
     const v=await Promise.race(abortP?[call,timeout,abortP]:[call,timeout]);
     if(myGen!==gen)throw staleError();
     return v;
    }catch(e){
     last=e;
     if(e?.code==='STALE'||myGen!==gen)throw staleError();
     // 401 精确判定：只认 HTTP 状态码，不认消息文本里的 401/unauthorized，403 不清身份
     if(errStatus(e)===401){
       if(unauthorizedGen!==myGen){unauthorizedGen=myGen;invalidate();try{onUnauthorized?.();}catch{}}
       throw e;
     }
     const status=errStatus(e);
     const retryable=method==='GET'&&attempt<attempts-1&&status!==429&&(isNetworkError(e)||(status>=500&&status<=599));
     if(!retryable)throw e;
     await waitBackoff(backoffMs*(2**attempt));
     if(myGen!==gen)throw staleError();
    }finally{if(timer!==null)clearTimeout(timer);}
   }throw last;})();
  if(method==='GET'&&!snap.signal&&key!==null){inflight.set(key,run);
    run.then(()=>{if(inflight.get(key)===run)inflight.delete(key);},
             ()=>{if(inflight.get(key)===run)inflight.delete(key);});
    return run.then(cloneValue);}
  return run;
 }
 return{api,invalidate,generation:()=>gen};
}
// 持久化：版本化、敏感剥离、配额失败不抛
export function createStore(storage,key='fayo-wiring-v1'){
 let mem=null;const backend=storage||{getItem:()=>mem,setItem:(k,v)=>{mem=v;},removeItem:()=>{mem=null;}};
 return{
  save(state){try{backend.setItem(key,JSON.stringify({v:1,at:Date.now(),state:stripSensitive(state)}));return true;}catch{return false;}},
  load(){try{const raw=backend.getItem(key);if(!raw)return null;const d=JSON.parse(raw);return d?.v===1?stripSensitive(d.state):null;}catch{return null;}},
  clear(){try{backend.removeItem(key);}catch{mem=null;}}
 };
}
// 业务拒绝判定：HTTP 成功但 ok/allowed/success=false 或 error 非空，一律失败不报成功
export function businessRejection(res){
 if(Object.is(res, false))return 'rejected';
 if(!res||typeof res!=='object')return null;
 return payloadRejection(res) ? 'rejected' : null;
}
// 默认严格回读核对：写入的每个标量字段须在回读结构中同键同值出现；无标量时须回读为非空对象且业务未拒绝
export function strictReadbackMatch(body,back){
 // batch25b：回读毒化值(BigInt/循环/getter)只判不匹配，绝不抛穿
 // (apply 已落库后抛错致无终态/丢幂等键)。
 try{return strictReadbackMatchInner(body,back);}catch{return false;}
}
function strictReadbackMatchInner(body,back){
 if(back==null||typeof back!=='object')return false;
 // batch27b：回读对象数迭代预扫描上限——旧口径 businessRejection/
 // simulatedMarker 对每节点整树重扫，2 万行 1.9s、20 万行 >50s
 // （服务端 executor 实测 5 万行回读 46s）。超限 fail-closed 判不
 // 匹配（写回读集合远小于此；全市场名册不走写回读核对）。
 {
   let objects=0;const seen=new WeakSet();const stack=[back];
   while(stack.length){
     const v=stack.pop();
     if(!v||typeof v!=='object'||seen.has(v))continue;
     seen.add(v);
     if(++objects>5000)return false;
     for(const val of Object.values(v))stack.push(val);
   }
 }
 if(businessRejection(back))return false;
 // batch21 M8：按路径核对——写入标量须在同路径（或权威集合行同字段）
 // 出现，嵌套 prefs.enabled 不被无关节点 enabled 拼凑。
 const scalars=[];let tooDeep=false;
 const collect=(v,path,depth)=>{if(!v||typeof v!=='object')return;
   if(depth>12){tooDeep=true;return;}
   for(const[k,val]of Object.entries(v)){
     if(k==='idempotencyKey')continue;
     if(val==null||typeof val==='object')collect(val,[...path,k],depth+1);
     else scalars.push({path:[...path,k],key:k,val});}};
 collect(body,[],0);
 if(tooDeep||!scalars.length)return false;
 // batch22 H9 历史类节点词干跳过（cachedRows/historyData/oldValue/
 // previousState 等不冒充当前回读）
 const isHistoryKey=k=>{const nk=k.toLowerCase().replace(/[^a-z]/g,'');
   return /^(history|cached|cache|archive|snapshot|backup|previous|prev|old|stale|trash|deleted|echo|request|audit)/.test(nk)||
     /(history|cache|archive|snapshot|backup)$/.test(nk)||
     ['ops','log','logs'].includes(nk);};
 const nodes=[];
 const walk=(v,path,depth)=>{if(depth>12||!v||typeof v!=='object')return;
   if(simulatedMarker(v))return;
   if(!Array.isArray(v))nodes.push({node:v,path});
   for(const[k,val]of Object.entries(v)){
     if(isHistoryKey(k))continue;
     walk(val,[...path,k],depth+1);}};
 walk(back,[],0);
 const eq=(a,b)=>{if(Object.is(a,b))return true;
   if(typeof a!==typeof b)return false; // NaN 不与 null 同串误判
   try{return JSON.stringify(a)===JSON.stringify(b);}catch{return false;}};
 // 单节点全标量（原口径）且路径后缀一致：节点路径+标量相对路径须能
 // 对齐——顶层标量在任意权威节点同键，嵌套标量须父路径后缀匹配。
 return nodes.some(({node,path})=>scalars.every(({path:sp,key,val})=>{
   if(sp.length===1)
     return Object.prototype.hasOwnProperty.call(node,key)&&eq(node[key],val);
   // 嵌套：从节点按相对路径取值，或节点路径已含父路径后缀时取末键
   let cur=node;
   for(const seg of sp){if(!cur||typeof cur!=='object'||!(seg in cur)){cur=undefined;break;}cur=cur[seg];}
   if(cur!==undefined&&eq(cur,val))return true;
   const parent=sp.slice(0,-1);
   const suffixOk=parent.every((seg,i)=>path[path.length-parent.length+i]===seg);
   return suffixOk&&Object.prototype.hasOwnProperty.call(node,key)&&eq(node[key],val);
 }));
}
// 写回读闭环：确认→幂等POST→业务拒绝判定→回读严格核对，不一致不报成功
export async function writeReadback(layer,{route,readRoute,body,role,confirm,verify,session,sessionAuthority,allowUntrusted,timeoutMs=30000}={}){
 // batch70 L10-06：route/readRoute 只认原始字符串，数组/String 对象/
 // toString 对象不强转放行（旧口径数组路由可达服务端并执行）。
 if(typeof route!=='string'||!route)
  return{ok:false,state:'invalid',reason:'route 必须是原始字符串，拒绝强转路由'};
 if(readRoute!=null&&typeof readRoute!=='string')
  return{ok:false,state:'invalid',reason:'readRoute 必须是原始字符串，拒绝强转路由'};
 // batch70：本地路由仅精确 /local/pref；/local/../api/*、编码穿越
 // （%2e/%2f/反斜杠）、/local/其它前缀一律不走本地免检口径，
 // 落入 planWrite 规格门被拒（不在写白名单），不发 POST。
 const localRoute=route==='/local/pref';
 if(!localRoute&&(route.startsWith('/local/')||route.startsWith('/local%')||
     /%2e|%2f|%5c|\\/i.test(route)||route.split('/').includes('..')||
     route.split('/').includes('.')))
  return{ok:false,state:'invalid',reason:'本地/穿越路由拒绝：仅精确 /local/pref 为本地偏好，点段与编码穿越不发 POST'};
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0)timeoutMs=30000;
 timeoutMs=Math.min(timeoutMs,2147483647); // batch25b 防 setTimeout 溢出
 const timed=async(fn,label)=>{const ctrl=new AbortController();let timer=null;
  try{return await Promise.race([Promise.resolve().then(()=>fn(ctrl.signal)),
   new Promise((_,rej)=>{timer=setTimeout(()=>{ctrl.abort();rej(new Error(label+'-timeout'));},timeoutMs);})]);}
  finally{if(timer)clearTimeout(timer);}};
 if(confirm!==true)return{ok:false,state:'unconfirmed'};
 const gate=executorSessionGate({role,session,authority:sessionAuthority,allowUntrusted:allowUntrusted===true||localRoute});
 if(!gate.ok)return{ok:false,state:'unauthorized',reason:gate.reason};
 role=gate.role;
 if(!body||typeof body!=='object'||Array.isArray(body))return{ok:false,state:'invalid',reason:'body必须是对象'};
 // batch24b：先深克隆再校验（嵌套 getter 翻转不让 plan 与实发分叉）
 try{body=JSON.parse(JSON.stringify(body,(k,v)=>{
   if(typeof v==='bigint'||(typeof v==='number'&&!Number.isFinite(v)))
    throw new TypeError('正文含非有限数值/BigInt');return v;}));}
 catch{return{ok:false,state:'invalid',reason:'body不可序列化'};}
 // batch70：显式幂等键格式预检（与服务端同一正则），非法不发 POST、
 // 不静默换自动键。
 if(body.idempotencyKey!=null&&body.idempotencyKey!==''&&
    !isValidIdempotencyKey(body.idempotencyKey))
  return{ok:false,state:'invalid',reason:'显式幂等键格式非法（须 8–128 字符字母/数字/点/下划线/连字符），POST 前拒绝'};
 // batch24b：POST 后/settle 前复核会话，写期间吊销/降级不报 verified
 const regate=()=>session==null?true:
  executorSessionGate({role,session,authority:sessionAuthority}).ok;
 const revokedMidWrite=(idem,res,back)=>({ok:false,state:'error-unknown',
  reason:'session-revoked-mid-write',idempotencyKey:idem,
  result:stripSensitive(res),readback:back===undefined?undefined:stripSensitive(back),
  note:'apply 已执行但会话中途吊销/降级，结果未知；保留幂等键同键重试，禁止换键重写'});
 // H4：与 executeWrite 同口径 planWrite 规格门（未知写路由/夹带敏感字段/
 // paper 无 accountId 一律拒绝，不靠 layer 契约）；精确 /local/pref 除外。
 // batch70：expandedTooLarge 亦从 write 模块取，本地路由同样预扫描。
 const {planWrite,writeVerification,WRITE_READBACK_ROUTES,expandedTooLarge}=
  await import('./muse-wiring-write.mjs');
 let writeVerificationFn=null;let defaultReadRoute=route;
 if(!localRoute){
   defaultReadRoute=WRITE_READBACK_ROUTES[route]||route;
  writeVerificationFn=writeVerification;
  const {idempotencyKey:_ik,...specBody}=body;
  const plan=planWrite({route,role,body:specBody});
  if(!plan.ok)return{ok:false,state:'invalid',reason:redactText(plan.reason)};
  // H1 receiver read 不是写：不发 POST、不 verified（与 executeWrite 同口径）
  if(route==='/api/opportunity-radar/receiver'&&plan.body.action==='read')
   return{ok:false,state:'read-not-write',reason:'receiver read 是只读动作，不走写闭环'};
  if(route==='/api/paper'&&plan.body.accountId==null)
   return{ok:false,state:'invalid',reason:'paper 动作缺少 accountId，归属无从核定'};
  body=isValidIdempotencyKey(body.idempotencyKey)
   ?{...plan.body,idempotencyKey:body.idempotencyKey}:plan.body;
 }
 // batch21 A-H3/M5：深克隆冻结核对基准 + readRoute 权限门 + 在途去重
 const deepFreeze=v=>{if(v&&typeof v==='object'){for(const x of Object.values(v))deepFreeze(x);Object.freeze(v);}return v;};
 const verifyBody=deepFreeze(Object.fromEntries(Object.entries(
  JSON.parse(JSON.stringify(body))).filter(([k])=>k!=='idempotencyKey')));
 const effReadRoute=readRoute||defaultReadRoute;
 // batch70：回读路由本地豁免仅精确 /local/pref，穿越/编码形态拒绝。
 if(effReadRoute!=='/local/pref'&&
    (String(effReadRoute).startsWith('/local/')||
     /%2e|%2f|%5c|\\/i.test(String(effReadRoute))||
     String(effReadRoute).split('/').includes('..')||
     !permissionFor(role,'GET',effReadRoute).allow))
  return{ok:false,state:'readback-failed',reason:'回读路由无权限或形态非法，不报成功'};
 const flightKey=(gate.sub||role)+'|'+route+'|'+idempotencyScope('flight','',verifyBody);
 if(writeReadbackInFlight.has(flightKey))
  return{ok:false,state:'duplicate-in-flight',reason:'相同写操作在途，拒绝重复提交'};
 writeReadbackInFlight.add(flightKey);
 try{return await writeReadbackInner();}finally{writeReadbackInFlight.delete(flightKey);}
 async function writeReadbackInner(){
 const idemScope=idempotencyScope(gate.sub||role,route,Object.fromEntries(Object.entries(verifyBody).filter(([k])=>k!=='idempotencyKey')));
 const idem=retainIdempotencyKey(idemScope,isValidIdempotencyKey(body.idempotencyKey)?body.idempotencyKey:null);
 let res;
 // batch70：POST 头/体同键 + confirm:true（与 executeWrite 对齐，
 // runtime 请求层写守卫可核对；handler 头体不一致拒绝不误触发）。
 try{res=await timed((signal)=>layer.api(route,{method:'POST',role,confirm:true,
   headers:{'x-idempotency-key':idem},
   body:{...JSON.parse(JSON.stringify(verifyBody)),idempotencyKey:idem},signal}),'write');}
 catch(e){// batch70 L10-01：POST 已发出后一切传输异常（超时/断链/
  // stale-generation/abort）默认 error-unknown+禁止换键，不报普通 error。
  return{ok:false,state:'error-unknown',reason:redactText(e?.message||e),idempotencyKey:idem,
   note:UNKNOWN_WRITE_NOTE};}
 // batch70：ack 展开量预扫描先于信封/脱敏（与 executeWrite 同口径），
 // DAG 回包不展开爆炸。
 if(res&&typeof res==='object'&&expandedTooLarge(res,
     {maxNodes:5000,maxChars:1024*1024,maxDepth:64}))
  return{ok:false,state:'invalid-ack',reason:'写确认展开量超上限，不报成功',
   idempotencyKey:idem,note:UNKNOWN_WRITE_NOTE};
 // batch70 L10-04：服务端终态透传（error-unknown/in-progress/conflict/
 // readback-*），未知 state fail-closed error-unknown，不压 rejected。
 const serverState=classifyServerWriteState(res);
 if(serverState)return{ok:false,state:serverState.state,idempotencyKey:idem,
  result:stripSensitive(res),
  reason:serverState.unknownState
   ?'服务端写终态 '+serverState.unknownState+' 未知，fail-closed 按结果未知处理'
   :redactText(res?.reason??res?.error?.message??res?.error??
     ('服务端写终态 '+serverState.state)),
  note:serverState.state==='in-progress'
   ?'服务端写在途；保留幂等键同键等待/轮询查终态，禁止换键或新建提交'
   :serverState.state==='conflict'
    ?'同幂等键载荷冲突；停手核对载荷，禁止换键绕过去重重提'
    :UNKNOWN_WRITE_NOTE};
 const ackEnv=validateEnvelope(res,{kind:'ack'});
 if(!ackEnv.ok)return{ok:false,state:ackEnv.state==='rejected'?'rejected':'invalid-ack',reason:ackEnv.reason,idempotencyKey:idem,result:stripSensitive(res),
  ...(ackEnv.state==='rejected'?{}:{note:UNKNOWN_WRITE_NOTE})};
 if(businessRejection(res))return{ok:false,state:'rejected',idempotencyKey:idem,result:stripSensitive(res)};
 if(!regate())return revokedMidWrite(idem,res);
 let back;
 // batch70：回读显式 GET，不靠下层默认方法。
 try{back=await timed((signal)=>layer.api(effReadRoute,{method:'GET',role,signal}),'readback');}
 catch(e){return{ok:false,state:'readback-failed',reason:redactText(e?.message||e),idempotencyKey:idem,result:stripSensitive(res),note:'apply 已执行但回读失败/超时，结果未知；保留幂等键同键重试，禁止换键重写'};}
 // batch70：回读展开量预扫描先于业务判定/脱敏。
 if(back&&typeof back==='object'&&expandedTooLarge(back,
     {maxNodes:5000,maxChars:1024*1024,maxDepth:64}))
  return{ok:false,state:'readback-failed',reason:'回读展开量超上限，未核对不报成功',
   idempotencyKey:idem,result:stripSensitive(res),note:UNKNOWN_WRITE_NOTE};
 if(businessRejection(back))return{ok:false,state:'readback-failed',reason:'回读业务拒绝',idempotencyKey:idem,result:stripSensitive(res),readback:stripSensitive(back)};
 // H1 统一 overlay：writeReadback 与 executeWrite/服务端 executor 共用
 // writeVerification（ack 绑定/缺席证明/prune 清单/toggle 结果状态/
 // receiver read/backtest 绑定），不再直用基础层 writePostcondition
 // 绕过（paper toggle/prune/remove/ack/revoke/approve 曾假 verified）。
 // 精确 /local/pref 本地偏好无写规格，仍以 strict/verify 核对。
 const post=localRoute?{ok:true,sufficient:false}
   :writeVerificationFn(route,verifyBody,back,res);
 if(!post.ok)return{ok:false,state:'postcondition-failed',reason:post.reason,idempotencyKey:idem,result:stripSensitive(res),readback:stripSensitive(back)};
 let ok;
 const strictOk=strictReadbackMatch(verifyBody,back);try{ok=typeof verify==='function'?verify(JSON.parse(JSON.stringify(back??null)),JSON.parse(JSON.stringify(res??null)))===true:(strictOk||post.sufficient===true);}
 catch{ok=false;}
 const localOnly=localRoute;
 if(ok&&!gate.registered&&!localOnly)return{ok:false,state:'done-unverified',trusted:false,
   idempotencyKey:idem,result:stripSensitive(res),readback:stripSensitive(back),
   note:'身份未经服务端会话验证，回读一致也不作成功签收'};
 if(ok&&!regate())return revokedMidWrite(idem,res,back);
 if(ok)settleIdempotencyKey(idemScope,true);
 return{ok,state:ok?'verified':'readback-mismatch',trusted:false,localOnly,
   authorityRegistered:gate.registered===true,idempotencyKey:idem,
   result:stripSensitive(res),readback:stripSensitive(back)};
 }
}

const writeReadbackInFlight=new Set();
// 329编号绑定分发：12类通用判定覆盖329编号未逐条验收。
// 判定口径：抛错=error；false/ok:false/allowed:false/success:false/error非空=rejected；
// 'missing'/'unknown'/null/undefined/kind:missing/state:unknown等=missing；
// 数组全unknown=missing、部分unknown=partial；其余才算executed。输出脱敏。
export const BINDING_COVERAGE_NOTE='329编号按原文标题语义映射到具体handler（路由类按路由+方法核权限），未逐条正式验收';
function judgeOutput(out){
 if(Object.is(out, false))return'rejected';
 if(out==null)return'missing';
 if(typeof out==='string'){
   const s=out.trim().toLowerCase();
   if(['missing','unknown','not-run','not_run','unjudged','unavailable',''].includes(s))return'missing';
   if(['error','failed','failure','rejected','denied','forbidden','permission','nopermission','no-permission'].includes(s))return'rejected';
   if(s==='conflict')return'partial';
   return'executed';
 }
 if(Array.isArray(out)){
   if(!out.length)return'missing';
   const statuses=out.map(x=>String(x?.status??x?.state??'').toLowerCase());
   if(statuses.every(s=>s==='unknown'||s==='missing'))return'missing';
   if(statuses.some(s=>s==='unknown'||s==='missing'))return'partial';
   return'executed';
 }
 if(typeof out==='object'){
   if(businessRejection(out))return'rejected';
   if(Object.is(out.allow, false)||Object.is(out.allowed, false)||Object.is(out.valid, false)||Object.is(out.recoverable, false)||Object.is(out.pass, false)||Object.is(out.fillable, false)||out.conflict===true||out.decision==='reject')return'rejected';
   if('value' in out&&out.value==null)return'missing';
   if(Array.isArray(out.accepted)&&!out.accepted.length&&out.total===0)return'missing';
   if(out.judged===0&&out.staleRate==null)return'missing';
   if(Array.isArray(out.kept)&&!out.kept.length&&!out.isolated?.length)return'missing';
   if(out.missingPages===null)return'missing';
   const kind=String(out.kind??'').toLowerCase();
   const state=String(out.state??out.status??out.health??'').toLowerCase();
   if(kind==='missing')return'missing';
   if(['missing','unknown','not-run','not_run','notrun','unjudged','unavailable'].includes(state))return'missing';
   return'executed';
 }
 return'executed';
}
export function dispatchBinding(id,payload,args){
 if(retiredOwnerItem(id))return{id,ok:false,state:'retired',executed:false,signoffDelta:0,
  acceptance:'not-formally-accepted',reason:'原共享条件已撤销，不执行，不计通过'};
 const b=C329_BINDINGS.find(x=>x.id===id);
 if(!b)return{ok:false,state:'unbound',id,note:BINDING_COVERAGE_NOTE};
 if(payload&&typeof payload==='object'){
  const gate=semanticsEntryGate(id,payload);
  if(!gate.ok)return{ok:false,state:gate.state==='invalid'?'rejected':gate.state,...b,reason:gate.reason,acceptance:'not-formally-accepted',note:BINDING_COVERAGE_NOTE};
 }
 // 高风险模块(01/04/07/11)逐条语义handler优先：参数域/计算复核/状态判定，串项拒绝
 const sem=semanticHandlerFor(b);
 if(sem){ // batch69: args不得绕过逐项语义直达通用handler
  const empty=!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length===0;
  const out=sem(empty?{}:payload);
  return{ok:!empty&&out.ok,state:empty?'missing':out.state,...b,semanticLevel:out.level,semanticKind:out.kind,
   reason:out.reason,output:out.computed,checks:out.checks,acceptance:out.acceptance,note:BINDING_COVERAGE_NOTE};
 }
 const fn=TAKEOVER_MODULES[b.file]?.[b.handler];
 if(typeof fn!=='function')return{ok:false,state:'handler-missing',...b,note:BINDING_COVERAGE_NOTE};
 try{
  const unpack=(p2)=>{if(!p2||typeof p2!=='object'||Array.isArray(p2))return[p2];
   const M={validateBars:[p2.bars,p2.code],reconcileLedgers:[p2.a??p2.ledgerA,p2.b??p2.ledgerB],
    receiptTransition:[p2.current,p2.next],acceptResponse:[p2.request,p2.response],
    rolePermission:[p2.role,p2.action],signoffGate:[p2.stats,p2.evidence,p2.baselineTotal],
    splitLatency:[p2],qualityRates:[p2.rows],rankSources:[p2.sources],pickFresher:[p2.primary,p2.backup,p2.now],
    circuitStep:[p2.state,p2.event,p2.now],quotaGate:[p2],dedupeBatch:[p2.rows],pageGaps:[p2.pages,p2.expectedTotal],
    crossDayGuard:[p2],sessionPhase:[p2],screenSources:[p2.sources],fuseQuotes:[p2.quotes,p2.now,p2.tolPct,p2.code],
    calcSpeed:[p2.series,p2.windowMs,p2.now],mainFundFlow:[p2.trades,p2.threshold],orderBook:[p2.book,p2.now],
    sectorMove:[p2.members],volumeRatio:[p2.curPerMin,p2.basePerMin],turnover:[p2.volShares,p2.floatShares],
    cacheGet:[p2.entry,p2.now],radarEvents:[p2.events,p2.now],scheduleDue:[p2.lastAt,p2.now,p2.kind],
    decisionFresh:[p2.at,p2.now],dedupeMoves:[p2.rows],poolState:[p2.pool??p2],judgeEvidence:[p2.items],
    concentration:[p2.positions,p2.netAssets],drawdown:[p2.peak,p2.current,p2.thresholdPct],
    sellableQty:[p2.position??p2,p2.today],limitFill:[p2.side,p2.price,p2.limitUp,p2.limitDown,p2.volume],
    tradeCost:[p2.amount,p2.side,p2.rates],positionPnL:[p2.position??p2],riskAlert:[p2.state,p2.level],
    canTradeView:[p2.account??p2],regressionVerdict:[p2.current,p2.baseline],acceptanceStats:[p2.items],
    evidenceComplete:[p2.evidence??p2],signOnce:[p2.record,p2.id,p2.revision],
    reviewWindows:[p2.prices,p2.t,p2.windows,p2.costPct],hitRate:[p2.returns,p2.thresholdPct],
    payoff:[p2.returns],noLookahead:[p2.features,p2.decisionTime],timeSplit:[p2.samples,p2.ratios,p2.purge],
    updateWeight:[p2.current,p2.gradient,p2.opts],normalizeWeights:[p2.weights],
    learningState:[p2.state,p2.evidence],strategyHealth:[p2.returns,p2.minSamples],
    rollingHitRate:[p2.returns,p2.window,p2.thresholdPct],reviewEvidence:[p2.evidence??p2],
    backupManifest:[p2.manifest??p2],recoveryPlan:[p2.manifest,p2.deps],auditRecord:[p2.event??p2],
    maskSensitive:[p2.data??p2],sanitizeLog:[p2.data??p2],sessionExpired:[p2.session,p2.now],
    healthSnapshot:[p2.deps],configConflict:[p2.expected,p2.current],
    integrityCheck:[p2.expectedHash,p2.actualHash,p2.algo],idempotency:[p2.seen,p2.key,p2.digest],
    lockLease:[p2.lock,p2.now,p2.requester],classifyError:[p2.error??p2],validateInput:[p2]};
   return M[b.handler]||[p2];};
  let out;
  const routeMatch=(b.title||'').match(/(GET|POST|PUT|DELETE)?\s*(\/api\/[A-Za-z0-9/_-]+)/);
  if(routeMatch&&/路由权限|边界|·.*(GET|POST) \/api/.test(b.title)){
    const method=(payload?.method||routeMatch[1]||'GET').toUpperCase();
    out=permissionFor(payload?.role,method,routeMatch[2]);
  } else out=Array.isArray(args)?fn(...args):fn(...unpack(payload));
  const state=(payload&&typeof payload==='object'&&!Array.isArray(payload)&&Object.keys(payload).length===0&&!Array.isArray(args))?'missing':judgeOutput(out);
  return{ok:state==='executed',state,...b,semanticLevel:levelFor329(b,handlerCountsOf(C329_BINDINGS)),acceptance:'not-formally-accepted',
    reason:(out&&typeof out==='object'&&typeof out.reason==='string')?redactText(out.reason):null,
    output:stripSensitive(out),note:BINDING_COVERAGE_NOTE};
 }catch(e){return{ok:false,state:'error',...b,error:redactText(e?.message||e),note:BINDING_COVERAGE_NOTE};}
}
export const bindingCoverage=()=>({
 semantic:(()=>{const d=semanticDistribution329(C329_BINDINGS);return{dist:d.dist,byModule:d.byModule,note:'full=纯判定可完全决定/partial=结构权限证据复核可判/generic=共享通用handler不冒充完成'};})(),
 total:C329_BINDINGS.length,
 unique:new Set(C329_BINDINGS.map(b=>b.id)).size,
 modules:Object.keys(TAKEOVER_MODULES).length,
 handlerClasses:new Set(C329_BINDINGS.map(b=>b.file+'/'+b.handler)).size,
 note:BINDING_COVERAGE_NOTE,
});
// 真实遍历全部329编号分发并汇总状态分布（空载荷如实分布，不冒充逐条验收）
export function bindingDispatchSummary(payload={}){
 const distribution={};
 for(const b of C329_BINDINGS){
   const r=dispatchBinding(b.id,payload);
   distribution[r.state]=(distribution[r.state]||0)+1;
 }
 return{...bindingCoverage(),distribution};
}

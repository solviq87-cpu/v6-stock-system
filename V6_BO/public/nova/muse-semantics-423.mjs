// 423 逐项语义层第二批：generic148（非FD已完成视图层）+ missing40（待后台12/待验证28）。
// 每条独立规格：身份（路由/池/动作/标题语义）+ 必需入参 + 专属复核（计数/分母/日期/
// 代码/代次/状态机）。缺参=missing，串项/复核不符=rejected，通过=partial
// （真实回包/真机/后端执行未验，不冒充正式签收）。红方反例见测试文件。
import { permissionFor, normalizeRole, retiredOwnerItem } from './muse-wiring-permissions.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';
// 判定真源经 envelope semanticsEntryGate 过闸（死 import 已清，不留门禁通行证）
import { semanticsEntryGate } from './muse-wiring-envelope.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const code6=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const dayOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
  new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const SPECS_423 = [
 {
  "id": "FN011",
  "module": "04",
  "state": "done-view",
  "title": "FN011 strategyStats · 原策略比较统计 GET /api/reference-strategy-stats",
  "kind": "semantic",
  "required": [
   "route",
   "strategyVersion",
   "sampleSize",
   "winCount",
   "claimedWinRate"
  ],
  "checks": [
   "route",
   "denom",
   "rateRecalc"
  ],
  "method": "GET",
  "route": "/api/reference-strategy-stats"
 },
 {
  "id": "C20",
  "module": "04",
  "state": "done-view",
  "title": "C20 策略竞争 · 按策略版本和样本量展示竞争结果，未校准分值不称为胜率",
  "kind": "semantic",
  "required": [
   "strategyVersion",
   "sampleSize",
   "score",
   "calibrated"
  ],
  "checks": [
   "denom"
  ]
 },
 {
  "id": "C29",
  "module": "04",
  "state": "done-view",
  "title": "C29 36 规则 · 各规则观察记录与正式选股分列，未运行、无证据和零命中分列",
  "kind": "semantic",
  "required": [
   "day",
   "rules",
   "ranCount",
   "zeroHitCount",
   "noEvidenceCount"
  ],
  "checks": [
   "sumParts:ranCount,zeroHitCount,noEvidenceCount=36"
  ]
 },
 {
  "id": "EV02",
  "module": "04",
  "state": "done-view",
  "title": "EV02 十四条件逐条准入与排除证据",
  "kind": "semantic",
  "required": [
   "code",
   "day",
   "conditions"
  ],
  "checks": [
   "codeMatch",
   "dayMatch",
   "lenEq:conditions=14"
  ]
 },
 {
  "id": "EV03",
  "module": "04",
  "state": "done-view",
  "title": "EV03 36规则逐条展示与独立判据",
  "kind": "semantic",
  "required": [
   "code",
   "day",
   "rules"
  ],
  "checks": [
   "codeMatch",
   "dayMatch",
   "lenEq:rules=36"
  ]
 },
 {
  "id": "FN018",
  "module": "04",
  "state": "done-view",
  "title": "FN018 strategyDashboard · 策略仪表盘 GET /api/strategy/dashboard",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "strategies"
  ],
  "checks": [
   "route",
   "rowsDay"
  ],
  "method": "GET",
  "route": "/api/strategy/dashboard"
 },
 {
  "id": "RT052",
  "module": "04",
  "state": "done-view",
  "title": "RT052 /api/reference-strategy-stats 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/reference-strategy-stats",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT101",
  "module": "04",
  "state": "done-view",
  "title": "RT101 /api/strategy/dashboard 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/strategy/dashboard",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "FN085",
  "module": "05",
  "state": "done-view",
  "title": "FN085 stockMemory · 个股研究记忆 GET /api/research/stock-memory",
  "kind": "semantic",
  "required": [
   "route",
   "code",
   "memoryDay",
   "source"
  ],
  "checks": [
   "route",
   "codeMatch"
  ],
  "method": "GET",
  "route": "/api/research/stock-memory"
 },
 {
  "id": "C05",
  "module": "05",
  "state": "done-view",
  "title": "C05 全局搜索 · 保留六位代码前导零，快速连搜只显示最后一次的结果",
  "kind": "semantic",
  "required": [
   "query",
   "generation",
   "displayedGeneration",
   "items"
  ],
  "checks": [
   "generation",
   "lenMax:items=15",
   "leadingZero"
  ]
 },
 {
  "id": "C06",
  "module": "05",
  "state": "done-view",
  "title": "C06 个股详情 · 日线与标注按所选日期对齐。无成交量或资金流保持未知，只读不展示私有成交",
  "kind": "semantic",
  "required": [
   "code",
   "day",
   "bars",
   "volumeKnown",
   "fundFlowKnown"
  ],
  "checks": [
   "codeMatch",
   "barsDay",
   "unknownNotZero"
  ]
 },
 {
  "id": "C40",
  "module": "05",
  "state": "done-view",
  "title": "C40 证据工作台与深度研究 · 提供代码、日期和实际模式，区分长任务超时和查无证据，确认回包归属后展示",
  "kind": "semantic",
  "required": [
   "code",
   "day",
   "mode",
   "outcome"
  ],
  "checks": [
   "codeMatch",
   "dayMatch",
   "stateIn:outcome=evidence|no-evidence|timeout|error"
  ]
 },
 {
  "id": "EV07",
  "module": "05",
  "state": "done-view",
  "title": "EV07 策略证据工作台切股清空，按股、日、场景匹配",
  "kind": "semantic",
  "required": [
   "code",
   "day",
   "scene",
   "evidenceCode",
   "evidenceDay",
   "evidenceScene"
  ],
  "checks": [
   "evidenceMatch"
  ]
 },
 {
  "id": "EV13",
  "module": "05",
  "state": "done-view",
  "title": "EV13 分时与历史图表逐点取值及来源追踪",
  "kind": "semantic",
  "required": [
   "code",
   "points",
   "source"
  ],
  "checks": [
   "codeMatch",
   "pointsSorted"
  ]
 },
 {
  "id": "FN015",
  "module": "05",
  "state": "done-view",
  "title": "FN015 marks · K线策略标记/指定日解释 GET /api/kline-marks",
  "kind": "semantic",
  "required": [
   "route",
   "code",
   "day",
   "marks"
  ],
  "checks": [
   "route",
   "codeMatch",
   "marksDay"
  ],
  "method": "GET",
  "route": "/api/kline-marks"
 },
 {
  "id": "FN079",
  "module": "05",
  "state": "done-view",
  "title": "FN079 captureRead · 读取同股历史 GET /api/research/stock-observations",
  "kind": "semantic",
  "required": [
   "route",
   "code",
   "rows"
  ],
  "checks": [
   "route",
   "codeMatch",
   "rowsCode"
  ],
  "method": "GET",
  "route": "/api/research/stock-observations"
 },
 {
  "id": "FN080",
  "module": "05",
  "state": "done-view",
  "title": "FN080 captureStatus · 采集队列状态 GET /api/research/stock-observation-status",
  "kind": "semantic",
  "required": [
   "route",
   "queued",
   "running",
   "failed",
   "done"
  ],
  "checks": [
   "route",
   "nonNeg"
  ],
  "method": "GET",
  "route": "/api/research/stock-observation-status"
 },
 {
  "id": "FN084",
  "module": "05",
  "state": "done-view",
  "title": "FN084 newsEvidence · 新闻证据 GET /api/research/news-evidence",
  "kind": "semantic",
  "required": [
   "route",
   "code",
   "publishedAt",
   "knownAt",
   "source"
  ],
  "checks": [
   "route",
   "codeMatch",
   "dateOrder:publishedAt<=knownAt"
  ],
  "method": "GET",
  "route": "/api/research/news-evidence"
 },
 {
  "id": "RT022",
  "module": "05",
  "state": "done-view",
  "title": "RT022 /api/kline 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/kline",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT076",
  "module": "05",
  "state": "done-view",
  "title": "RT076 /api/research/news-evidence 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/news-evidence",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT084",
  "module": "05",
  "state": "done-view",
  "title": "RT084 /api/research/stock-memory 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/stock-memory",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT085",
  "module": "05",
  "state": "done-view",
  "title": "RT085 /api/research/stock-observation-status 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/stock-observation-status",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT086",
  "module": "05",
  "state": "done-view",
  "title": "RT086 /api/research/stock-observations 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/stock-observations",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT096",
  "module": "05",
  "state": "done-view",
  "title": "RT096 /api/signals/evidence 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/signals/evidence",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "POOL19",
  "module": "03",
  "state": "done-view",
  "title": "POOL19 19 涨停图谱 · 智能选股→22池目录→涨停图谱详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 19,
  "poolName": "涨停图谱",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "C03",
  "module": "03",
  "state": "done-view",
  "title": "C03 机会池（七池） · 七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分",
  "kind": "semantic",
  "required": [
   "day",
   "pools"
  ],
  "checks": [
   "pools7",
   "dayMatch"
  ]
 },
 {
  "id": "EV08",
  "module": "03",
  "state": "done-view",
  "title": "EV08 无行池区分没运行、未判及有效零命中",
  "kind": "semantic",
  "required": [
   "poolId",
   "rowCount",
   "poolState"
  ],
  "checks": [
   "stateIn:poolState=not-run|unjudged|zero-hit|has-rows",
   "zeroConsistent"
  ]
 },
 {
  "id": "EV09",
  "module": "03",
  "state": "done-view",
  "title": "EV09 学习池13和全市场池14补充模型和学习档案",
  "kind": "semantic",
  "required": [
   "poolId",
   "modelVersion",
   "learningProfileDay"
  ],
  "checks": [
   "poolIn:13|14"
  ]
 },
 {
  "id": "EV10",
  "module": "03",
  "state": "done-view",
  "title": "EV10 系统精选518/55输入与失效隔离追踪",
  "kind": "semantic",
  "required": [
   "inputCount",
   "keptCount",
   "invalidatedCount"
  ],
  "checks": [
   "sumParts:keptCount,invalidatedCount=inputCount"
  ]
 },
 {
  "id": "EV12",
  "module": "03",
  "state": "done-view",
  "title": "EV12 接力05、06、07分开核对真实封单和晋级",
  "kind": "semantic",
  "required": [
   "poolId",
   "sealedAmount",
   "promoted",
   "sealVerified"
  ],
  "checks": [
   "poolIn:05|06|07",
   "promotionNeedsSeal"
  ]
 },
 {
  "id": "FN003",
  "module": "03",
  "state": "done-view",
  "title": "FN003 quant · 量化候选 GET /api/quant-picks",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows",
   "dedupCodes",
   "rowsDay"
  ],
  "method": "GET",
  "route": "/api/quant-picks"
 },
 {
  "id": "FN004",
  "module": "03",
  "state": "done-view",
  "title": "FN004 auction · 竞价共振 GET /api/auction-resonance",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows",
   "dedupCodes",
   "rowsDay"
  ],
  "method": "GET",
  "route": "/api/auction-resonance"
 },
 {
  "id": "FN005",
  "module": "03",
  "state": "done-view",
  "title": "FN005 intraday · 盘中强势 GET /api/intraday-strong",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows",
   "dedupCodes",
   "rowsDay"
  ],
  "method": "GET",
  "route": "/api/intraday-strong"
 },
 {
  "id": "FN006",
  "module": "03",
  "state": "done-view",
  "title": "FN006 wash · 洗盘趋势 GET /api/wash-trend",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items",
   "snapshotDay"
  ],
  "checks": [
   "route",
   "countRows",
   "dedupCodes",
   "snapshotNotAfterDay"
  ],
  "method": "GET",
  "route": "/api/wash-trend"
 },
 {
  "id": "FN007",
  "module": "03",
  "state": "done-view",
  "title": "FN007 preseal · 封板前哨 GET /api/preseal",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows",
   "dedupCodes",
   "rowsDay"
  ],
  "method": "GET",
  "route": "/api/preseal"
 },
 {
  "id": "FN008",
  "module": "03",
  "state": "done-view",
  "title": "FN008 shortline · 短线速览 GET /api/shortline",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "candidates",
   "snapshotDay",
   "marketFrozen"
  ],
  "checks": [
   "route",
   "dedupCodes",
   "snapshotNotAfterDay",
   "frozenNotLive"
  ],
  "method": "GET",
  "route": "/api/shortline"
 },
 {
  "id": "FN009",
  "module": "03",
  "state": "done-view",
  "title": "FN009 matches · 全部命中分页 GET /api/v6/matches",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items",
   "page",
   "pageSize"
  ],
  "checks": [
   "route",
   "countRows",
   "dedupCodes",
   "pageBounds"
  ],
  "method": "GET",
  "route": "/api/v6/matches"
 },
 {
  "id": "POOL01",
  "module": "03",
  "state": "done-view",
  "title": "POOL01 01 系统精选 · 智能选股→22池目录→系统精选详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 1,
  "poolName": "系统精选",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL02",
  "module": "03",
  "state": "done-view",
  "title": "POOL02 02 量化发现 · 智能选股→22池目录→量化发现详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 2,
  "poolName": "量化发现",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL03",
  "module": "03",
  "state": "done-view",
  "title": "POOL03 03 竞价引力 · 智能选股→22池目录→竞价引力详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 3,
  "poolName": "竞价引力",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL04",
  "module": "03",
  "state": "done-view",
  "title": "POOL04 04 盘中动量 · 智能选股→22池目录→盘中动量详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 4,
  "poolName": "盘中动量",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL05",
  "module": "03",
  "state": "done-view",
  "title": "POOL05 05 一进二 · 智能选股→22池目录→一进二详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 5,
  "poolName": "一进二",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL06",
  "module": "03",
  "state": "done-view",
  "title": "POOL06 06 二进三 · 智能选股→22池目录→二进三详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 6,
  "poolName": "二进三",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL07",
  "module": "03",
  "state": "done-view",
  "title": "POOL07 07 连板接力 · 智能选股→22池目录→连板接力详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 7,
  "poolName": "连板接力",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL08",
  "module": "03",
  "state": "done-view",
  "title": "POOL08 08 异动轨迹 · 智能选股→22池目录→异动轨迹详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 8,
  "poolName": "异动轨迹",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL09",
  "module": "03",
  "state": "done-view",
  "title": "POOL09 09 十四条件 · 智能选股→22池目录→十四条件详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 9,
  "poolName": "十四条件",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL10",
  "module": "03",
  "state": "done-view",
  "title": "POOL10 10 重点跟踪 · 智能选股→22池目录→重点跟踪详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 10,
  "poolName": "重点跟踪",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL11",
  "module": "03",
  "state": "done-view",
  "title": "POOL11 11 全部命中 · 智能选股→22池目录→全部命中详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 11,
  "poolName": "全部命中",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL12",
  "module": "03",
  "state": "done-view",
  "title": "POOL12 12 趋势轨道 · 智能选股→22池目录→趋势轨道详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 12,
  "poolName": "趋势轨道",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL13",
  "module": "03",
  "state": "done-view",
  "title": "POOL13 13 形态前沿 · 智能选股→22池目录→形态前沿详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 13,
  "poolName": "形态前沿",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL14",
  "module": "03",
  "state": "done-view",
  "title": "POOL14 14 全市场扫描 · 智能选股→22池目录→全市场扫描详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 14,
  "poolName": "全市场扫描",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL15",
  "module": "03",
  "state": "done-view",
  "title": "POOL15 15 稳态上行 · 智能选股→22池目录→稳态上行详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 15,
  "poolName": "稳态上行",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL16",
  "module": "03",
  "state": "done-view",
  "title": "POOL16 16 小阳线 · 智能选股→22池目录→小阳线详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 16,
  "poolName": "小阳线",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL17",
  "module": "03",
  "state": "done-view",
  "title": "POOL17 17 蓄势池 · 智能选股→22池目录→蓄势池详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 17,
  "poolName": "蓄势池",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL18",
  "module": "03",
  "state": "done-view",
  "title": "POOL18 18 补涨链 · 智能选股→22池目录→补涨链详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 18,
  "poolName": "补涨链",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL20",
  "module": "03",
  "state": "done-view",
  "title": "POOL20 20 洗盘观察 · 智能选股→22池目录→洗盘观察详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 20,
  "poolName": "洗盘观察",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL21",
  "module": "03",
  "state": "done-view",
  "title": "POOL21 21 封板前哨 · 智能选股→22池目录→封板前哨详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 21,
  "poolName": "封板前哨",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "POOL22",
  "module": "03",
  "state": "done-view",
  "title": "POOL22 22 短线信号 · 智能选股→22池目录→短线信号详情（七大聚合亦可达）",
  "kind": "pool",
  "poolNo": 22,
  "poolName": "短线信号",
  "required": [
   "poolId",
   "poolName",
   "day",
   "denominator",
   "count",
   "items",
   "poolState"
  ],
  "checks": [
   "poolIdentity",
   "countRows",
   "dedupCodes",
   "rowsDay",
   "denom2:count<=denominator",
   "poolStateConsistent"
  ]
 },
 {
  "id": "RT047",
  "module": "03",
  "state": "done-view",
  "title": "RT047 /api/preseal 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/preseal",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT095",
  "module": "03",
  "state": "done-view",
  "title": "RT095 /api/shortline 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/shortline",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT104",
  "module": "03",
  "state": "done-view",
  "title": "RT104 /api/v6/matches 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/v6/matches",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "C01",
  "module": "01",
  "state": "done-view",
  "title": "C01 刷新与时点状态胶囊 · 交易日、行情时点、收件时间分列，切后台再返回不能刷新旧时点",
  "kind": "semantic",
  "required": [
   "tradingDay",
   "quoteAt",
   "receivedAt",
   "returnedFromBackground"
  ],
  "checks": [
   "dateOrder:quoteAt<=receivedAt",
   "backgroundNoRefresh"
  ]
 },
 {
  "id": "C12",
  "module": "01",
  "state": "done-view",
  "title": "C12 检测中心 · 采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致",
  "kind": "semantic",
  "required": [
   "coverageNumerator",
   "coverageDenominator",
   "archiveState",
   "lastSuccessAt",
   "rawResponseAt"
  ],
  "checks": [
   "denom",
   "dateOrder:lastSuccessAt<=rawResponseAt"
  ]
 },
 {
  "id": "C26",
  "module": "01",
  "state": "done-view",
  "title": "C26 数据采集与研究证据 · 股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响",
  "kind": "semantic",
  "required": [
   "code",
   "provider",
   "mode",
   "impactChecked"
  ],
  "checks": [
   "codeMatch",
   "stateIn:mode=read-archive|capture|import"
  ]
 },
 {
  "id": "EV11",
  "module": "02",
  "state": "done-view",
  "title": "EV11 异动3006候选的批次与汇总时效核对",
  "kind": "semantic",
  "required": [
   "batchId",
   "candidateCount",
   "summaryAt",
   "batchAt"
  ],
  "checks": [
   "dateOrder:batchAt<=summaryAt",
   "nonNeg"
  ]
 },
 {
  "id": "RT015",
  "module": "02",
  "state": "done-view",
  "title": "RT015 /api/fast-stock-moves 路由权限及异常边界 GET M",
  "kind": "route-permission",
  "route": "/api/fast-stock-moves",
  "method": "GET",
  "letter": "M",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "FN010",
  "module": "06",
  "state": "done-view",
  "title": "FN010 indices · 指数雷达 GET /api/reference-indexes",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "indices"
  ],
  "checks": [
   "route",
   "indicesDay"
  ],
  "method": "GET",
  "route": "/api/reference-indexes"
 },
 {
  "id": "C02",
  "module": "06",
  "state": "done-view",
  "title": "C02 市场脉冲 · 同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定",
  "kind": "semantic",
  "required": [
   "batchId",
   "indices",
   "upCount",
   "downCount",
   "sampleTotal",
   "updatedAt"
  ],
  "checks": [
   "sumParts:upCount,downCount<=sampleTotal"
  ]
 },
 {
  "id": "C04",
  "module": "06",
  "state": "done-view",
  "title": "C04 竞价复盘 · 同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因",
  "kind": "semantic",
  "required": [
   "code",
   "auctionDay",
   "frozenSignal",
   "nextTradingDay"
  ],
  "checks": [
   "codeMatch",
   "dateOrder:auctionDay<nextTradingDay"
  ]
 },
 {
  "id": "C17",
  "module": "06",
  "state": "done-view",
  "title": "C17 板块主线与指数 · 板块日期只传一次，与成分生效范围、个股、指数交易日匹配",
  "kind": "semantic",
  "required": [
   "sectorDay",
   "constituentFrom",
   "constituentTo",
   "indexDay"
  ],
  "checks": [
   "dateOrder:constituentFrom<=sectorDay",
   "dateOrder:sectorDay<=constituentTo",
   "dayEq:sectorDay=indexDay"
  ]
 },
 {
  "id": "C18",
  "module": "06",
  "state": "done-view",
  "title": "C18 ETF 及大资金 · 资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录",
  "kind": "semantic",
  "required": [
   "amount",
   "unit",
   "source",
   "clockAt",
   "isEstimate",
   "claimedAsTrade"
  ],
  "checks": [
   "estimateNotTrade"
  ]
 },
 {
  "id": "C19",
  "module": "06",
  "state": "done-view",
  "title": "C19 政策事件与新闻公告 · 区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断",
  "kind": "semantic",
  "required": [
   "publishedAt",
   "knownAt",
   "source",
   "withdrawn",
   "conclusion"
  ],
  "checks": [
   "dateOrder:publishedAt<=knownAt",
   "withdrawnNoConclusion"
  ]
 },
 {
  "id": "C38",
  "module": "06",
  "state": "done-view",
  "title": "C38 机会雷达与异动盯盘 · 雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读",
  "kind": "semantic",
  "required": [
   "receiverId",
   "enabled",
   "triggers",
   "subscriptionId"
  ],
  "checks": [
   "distinctIds"
  ]
 },
 {
  "id": "FN016",
  "module": "06",
  "state": "done-view",
  "title": "FN016 auctionLog · 竞价复盘列表 GET /api/auction-log",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows",
   "rowsDay"
  ],
  "method": "GET",
  "route": "/api/auction-log"
 },
 {
  "id": "FN017",
  "module": "06",
  "state": "done-view",
  "title": "FN017 auctionReview · 竞价原分时与次日表现 GET /api/auction-review",
  "kind": "semantic",
  "required": [
   "route",
   "code",
   "auctionDay",
   "nextDayReturnPct"
  ],
  "checks": [
   "route",
   "codeMatch",
   "pctRange"
  ],
  "method": "GET",
  "route": "/api/auction-review"
 },
 {
  "id": "FN081",
  "module": "06",
  "state": "done-view",
  "title": "FN081 sectorSaved · 读取板块档案 GET /api/research/public-sectors",
  "kind": "semantic",
  "required": [
   "route",
   "sectorId",
   "archiveDay",
   "source"
  ],
  "checks": [
   "route"
  ],
  "method": "GET",
  "route": "/api/research/public-sectors"
 },
 {
  "id": "R04",
  "module": "06",
  "state": "done-view",
  "title": "R04 R04 公开扫描批次统计 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "batchId",
   "scanned",
   "total",
   "batchAt"
  ],
  "checks": [
   "denom2:scanned<=total"
  ]
 },
 {
  "id": "R05",
  "module": "06",
  "state": "done-view",
  "title": "R05 R05 过期状态识别 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "generatedAt",
   "nowAt",
   "staleThresholdSec",
   "claimedStale"
  ],
  "checks": [
   "staleRecalc"
  ]
 },
 {
  "id": "R14",
  "module": "06",
  "state": "done-view",
  "title": "R14 R14 实时运行日志 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "runId",
   "logLines",
   "lastLineAt",
   "startedAt"
  ],
  "checks": [
   "dateOrder:startedAt<=lastLineAt"
  ]
 },
 {
  "id": "R15",
  "module": "06",
  "state": "done-view",
  "title": "R15 R15 动态策略扫描界面 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "strategyId",
   "params",
   "scanning",
   "lastScanAt"
  ],
  "checks": [
   "scanState"
  ]
 },
 {
  "id": "R17",
  "module": "06",
  "state": "done-view",
  "title": "R17 R17 策略因子评分可视化 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "strategyId",
   "factors",
   "totalScore"
  ],
  "checks": [
   "factorSum"
  ]
 },
 {
  "id": "R18",
  "module": "06",
  "state": "done-view",
  "title": "R18 R18 每日信号战绩统计 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "day",
   "signalCount",
   "hitCount",
   "claimedHitRate"
  ],
  "checks": [
   "denom",
   "rateRecalc"
  ]
 },
 {
  "id": "R20",
  "module": "06",
  "state": "done-view",
  "title": "R20 R20 策略历史表现排行 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "rows",
   "rankedBy"
  ],
  "checks": [
   "rankSorted"
  ]
 },
 {
  "id": "R22",
  "module": "06",
  "state": "done-view",
  "title": "R22 R22 手机与电脑双端 · Radar→原24项对应（高级/详情按需展开）",
  "kind": "semantic",
  "required": [
   "desktopOk",
   "mobileOk",
   "sameDataDay",
   "desktopDay",
   "mobileDay"
  ],
  "checks": [
   "dayEq:desktopDay=mobileDay"
  ]
 },
 {
  "id": "REVIEW02",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW02 02 涨停池 · 复盘绩效→13项目录→涨停池",
  "kind": "semantic",
  "required": [
   "day",
   "count",
   "items"
  ],
  "checks": [
   "countRows",
   "rowsDay",
   "limitUpOnly"
  ]
 },
 {
  "id": "REVIEW03",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW03 03 炸板池 · 复盘绩效→13项目录→炸板池",
  "kind": "semantic",
  "required": [
   "day",
   "count",
   "items"
  ],
  "checks": [
   "countRows",
   "rowsDay",
   "brokenOnly"
  ]
 },
 {
  "id": "REVIEW04",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW04 04 跌停分析 · 复盘绩效→13项目录→跌停分析",
  "kind": "semantic",
  "required": [
   "day",
   "count",
   "items"
  ],
  "checks": [
   "countRows",
   "rowsDay",
   "limitDownOnly"
  ]
 },
 {
  "id": "REVIEW05",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW05 05 连板梯队 · 复盘绩效→13项目录→连板梯队",
  "kind": "semantic",
  "required": [
   "day",
   "tiers"
  ],
  "checks": [
   "tiersSorted"
  ]
 },
 {
  "id": "REVIEW06",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW06 06 题材主线 · 复盘绩效→13项目录→题材主线",
  "kind": "semantic",
  "required": [
   "day",
   "themes"
  ],
  "checks": [
   "themesRanked"
  ]
 },
 {
  "id": "REVIEW07",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW07 07 龙头榜 · 复盘绩效→13项目录→龙头榜",
  "kind": "semantic",
  "required": [
   "day",
   "leaders"
  ],
  "checks": [
   "leadersRanked"
  ]
 },
 {
  "id": "REVIEW08",
  "module": "06",
  "state": "done-view",
  "title": "REVIEW08 08 集合竞价复盘 · 复盘绩效→13项目录→集合竞价复盘",
  "kind": "semantic",
  "required": [
   "day",
   "count",
   "items"
  ],
  "checks": [
   "countRows",
   "rowsDay",
   "auctionOnly"
  ]
 },
 {
  "id": "RT002",
  "module": "06",
  "state": "done-view",
  "title": "RT002 /api/auction-log 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/auction-log",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT004",
  "module": "06",
  "state": "done-view",
  "title": "RT004 /api/auction-review 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/auction-review",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT008",
  "module": "06",
  "state": "done-view",
  "title": "RT008 /api/close-review-evidence 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/close-review-evidence",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT010",
  "module": "06",
  "state": "done-view",
  "title": "RT010 /api/decision-center 路由权限及异常边界 GET M",
  "kind": "route-permission",
  "route": "/api/decision-center",
  "method": "GET",
  "letter": "M",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT013",
  "module": "06",
  "state": "done-view",
  "title": "RT013 /api/decision-sector-context 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/decision-sector-context",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT050",
  "module": "06",
  "state": "done-view",
  "title": "RT050 /api/reference-indexes 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/reference-indexes",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT067",
  "module": "06",
  "state": "done-view",
  "title": "RT067 /api/research/deep/capital-policy 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/deep/capital-policy",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT090",
  "module": "06",
  "state": "done-view",
  "title": "RT090 /api/review-detail 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/review-detail",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "C08",
  "module": "07",
  "state": "done-view",
  "title": "C08 持仓资产簿 · 持仓申报与其他账户分开。资本、仓位与缺价状态一致，修改受权限与回读保护",
  "kind": "semantic",
  "required": [
   "accountId",
   "capital",
   "positionValue",
   "claimedPositionPct",
   "missingPriceCount",
   "claimedPnl"
  ],
  "checks": [
   "pctRecalc",
   "missingPriceNoPnl"
  ]
 },
 {
  "id": "C10",
  "module": "07",
  "state": "done-view",
  "title": "C10 模拟盘 · 按独立模拟账户及原始交易日核委托、成交和拒绝。杜绝切换后显示上一账户结果",
  "kind": "semantic",
  "required": [
   "accountId",
   "day",
   "orders",
   "displayedAccountId"
  ],
  "checks": [
   "accountMatch",
   "rowsDay"
  ]
 },
 {
  "id": "FN021",
  "module": "07",
  "state": "done-view",
  "title": "FN021 holdings.read · 读取持仓 GET /api/holdings",
  "kind": "semantic",
  "required": [
   "route",
   "accountId",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows"
  ],
  "method": "GET",
  "route": "/api/holdings"
 },
 {
  "id": "FN091",
  "module": "07",
  "state": "done-view",
  "title": "FN091 riskCenter · 风险研究中心 GET /api/research/risk-center",
  "kind": "semantic",
  "required": [
   "route",
   "day",
   "riskLevel",
   "evidenceCount"
  ],
  "checks": [
   "route",
   "stateIn:riskLevel=low|medium|high|unknown",
   "unknownIfNoEvidence"
  ],
  "method": "GET",
  "route": "/api/research/risk-center"
 },
 {
  "id": "RT100",
  "module": "07",
  "state": "done-view",
  "title": "RT100 /api/stock-news-risk 路由权限及异常边界 GET V",
  "kind": "route-permission",
  "route": "/api/stock-news-risk",
  "method": "GET",
  "letter": "V",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "C36",
  "module": "10",
  "state": "done-view",
  "title": "C36 外观与本机偏好 · 只核本机偏好与不同屏幕适配，保留定版设计，不声称云端同步",
  "kind": "semantic",
  "required": [
   "theme",
   "density",
   "cloudSyncClaimed"
  ],
  "checks": [
   "noCloudClaim"
  ]
 },
 {
  "id": "EV14",
  "module": "10",
  "state": "done-view",
  "title": "EV14 缺项、错误、原因、影响和复验条件页面呈现",
  "kind": "semantic",
  "required": [
   "missingItems",
   "errorText",
   "cause",
   "impact",
   "recheckCondition"
  ],
  "checks": [
   "allPresent"
  ]
 },
 {
  "id": "C11",
  "module": "08",
  "state": "done-view",
  "title": "C11 推送记录与回执 · 以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列",
  "kind": "semantic",
  "required": [
   "logId",
   "receipts"
  ],
  "checks": [
   "receiptStates"
  ]
 },
 {
  "id": "FN050",
  "module": "08",
  "state": "done-view",
  "title": "FN050 pushLog · 推送记录 GET /api/push-log",
  "kind": "semantic",
  "required": [
   "route",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows",
   "receiptStates"
  ],
  "method": "GET",
  "route": "/api/push-log"
 },
 {
  "id": "RT048",
  "module": "08",
  "state": "done-view",
  "title": "RT048 /api/push-log 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/push-log",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "C21",
  "module": "09",
  "state": "done-view",
  "title": "C21 AI 研究与因子 · 当前模型、样本外验证、缺失因子与未启用功能分别列示",
  "kind": "semantic",
  "required": [
   "modelVersion",
   "outOfSample",
   "missingFactors",
   "disabledFeatures"
  ],
  "checks": [
   "listsDistinct"
  ]
 },
 {
  "id": "C22",
  "module": "09",
  "state": "done-view",
  "title": "C22 历史回测 · 核对任务身份和结果归属，查询取消不能显示已停止后台作业",
  "kind": "semantic",
  "required": [
   "taskId",
   "resultTaskId",
   "cancelQueried",
   "claimedStopped"
  ],
  "checks": [
   "taskMatch",
   "cancelNotStopped"
  ]
 },
 {
  "id": "C23",
  "module": "09",
  "state": "done-view",
  "title": "C23 复盘进化与学习 · 按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列",
  "kind": "semantic",
  "required": [
   "originDay",
   "days",
   "windows"
  ],
  "checks": [
   "windows5"
  ]
 },
 {
  "id": "C24",
  "module": "09",
  "state": "done-view",
  "title": "C24 研究档案 · 指定工作台 mode 后再读，标明原件、来源与不可用原因",
  "kind": "semantic",
  "required": [
   "mode",
   "original",
   "source",
   "unavailableReason"
  ],
  "checks": [
   "modeFirst"
  ]
 },
 {
  "id": "C30",
  "module": "09",
  "state": "done-view",
  "title": "C30 自适应与完整实验 · 验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务",
  "kind": "semantic",
  "required": [
   "taskId",
   "progressPct",
   "failed",
   "finishedAt",
   "pageClosed",
   "claimedTerminated"
  ],
  "checks": [
   "pctRange",
   "closeNotTerminate"
  ]
 },
 {
  "id": "C31",
  "module": "09",
  "state": "done-view",
  "title": "C31 缓存磁盘实验 · 区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态",
  "kind": "semantic",
  "required": [
   "scanState",
   "cacheState",
   "persisted",
   "writeConfirmed",
   "readbackOk",
   "priorStateKept"
  ],
  "checks": [
   "writeNeedsReadback"
  ]
 },
 {
  "id": "C32",
  "module": "09",
  "state": "done-view",
  "title": "C32 模型运行与容量检测 · 资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列",
  "kind": "semantic",
  "required": [
   "capacityOk",
   "rejectReason",
   "lastSuccessAt",
   "experimentReady",
   "productionReady"
  ],
  "checks": [
   "capacityStates"
  ]
 },
 {
  "id": "C37",
  "module": "09",
  "state": "done-view",
  "title": "C37 决策中心与每日选股复盘 · 按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母",
  "kind": "semantic",
  "required": [
   "decisionId",
   "batchId",
   "version",
   "denominator",
   "selected",
   "rejected",
   "pending",
   "arrived"
  ],
  "checks": [
   "sumParts:selected,rejected,pending=denominator"
  ]
 },
 {
  "id": "C39",
  "module": "09",
  "state": "done-view",
  "title": "C39 投资助手 · 只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达",
  "kind": "semantic",
  "required": [
   "mode",
   "historyAvailable",
   "historyShownEmpty",
   "deliveredClaimed"
  ],
  "checks": [
   "assistantStates"
  ]
 },
 {
  "id": "EV06",
  "module": "09",
  "state": "done-view",
  "title": "EV06 复盘结论和图表逐值回查当时原始记录",
  "kind": "semantic",
  "required": [
   "conclusionDay",
   "chartValues",
   "rawValues"
  ],
  "checks": [
   "valuesMatch"
  ]
 },
 {
  "id": "FN076",
  "module": "09",
  "state": "done-view",
  "title": "FN076 workspaceRead · 研究档案分页/回放/导出 GET /api/research/workspace",
  "kind": "semantic",
  "required": [
   "route",
   "page",
   "pageSize",
   "total",
   "items"
  ],
  "checks": [
   "route",
   "pageBounds",
   "countRows"
  ],
  "method": "GET",
  "route": "/api/research/workspace"
 },
 {
  "id": "FN092",
  "module": "09",
  "state": "done-view",
  "title": "FN092 agentStatus · 研究代理状态 GET /api/research/agent-status",
  "kind": "semantic",
  "required": [
   "route",
   "agentState",
   "heartbeatAt",
   "nowAt"
  ],
  "checks": [
   "route",
   "heartbeatFresh"
  ],
  "method": "GET",
  "route": "/api/research/agent-status"
 },
 {
  "id": "FN094",
  "module": "09",
  "state": "done-view",
  "title": "FN094 adaptiveLatest · 最近自适应研究 GET /api/research/adaptive-latest",
  "kind": "semantic",
  "required": [
   "route",
   "runId",
   "finishedAt",
   "status"
  ],
  "checks": [
   "route",
   "stateIn:status=done|running|failed|none"
  ],
  "method": "GET",
  "route": "/api/research/adaptive-latest"
 },
 {
  "id": "FN098",
  "module": "09",
  "state": "done-view",
  "title": "FN098 learnRead · 学习状态 GET /api/learn-status",
  "kind": "semantic",
  "required": [
   "route",
   "learnState",
   "updatedAt",
   "sampleCount"
  ],
  "checks": [
   "route",
   "nonNeg"
  ],
  "method": "GET",
  "route": "/api/learn-status"
 },
 {
  "id": "FN100",
  "module": "09",
  "state": "done-view",
  "title": "FN100 runtimeRead · 研究运行条件 GET /api/research/learning-runtime",
  "kind": "semantic",
  "required": [
   "route",
   "runtimeReady",
   "conditions"
  ],
  "checks": [
   "route"
  ],
  "method": "GET",
  "route": "/api/research/learning-runtime"
 },
 {
  "id": "FN102",
  "module": "09",
  "state": "done-view",
  "title": "FN102 capabilities · 研究容量 GET /api/research/capabilities",
  "kind": "semantic",
  "required": [
   "route",
   "capacity",
   "used",
   "unit"
  ],
  "checks": [
   "route",
   "denom2:used<=capacity"
  ],
  "method": "GET",
  "route": "/api/research/capabilities"
 },
 {
  "id": "REVIEW01",
  "module": "09",
  "state": "done-view",
  "title": "REVIEW01 01 每日市场复盘 · 复盘绩效→13项目录→每日市场复盘",
  "kind": "semantic",
  "required": [
   "day",
   "upCount",
   "downCount",
   "sampleTotal"
  ],
  "checks": [
   "sumParts:upCount,downCount<=sampleTotal"
  ]
 },
 {
  "id": "REVIEW09",
  "module": "09",
  "state": "done-view",
  "title": "REVIEW09 09 每日选股复盘 · 复盘绩效→13项目录→每日选股复盘",
  "kind": "semantic",
  "required": [
   "day",
   "denominator",
   "selected",
   "hitCount"
  ],
  "checks": [
   "denom",
   "hitLeSelected"
  ]
 },
 {
  "id": "REVIEW10",
  "module": "09",
  "state": "done-view",
  "title": "REVIEW10 10 持续性复盘 · 复盘绩效→13项目录→持续性复盘",
  "kind": "semantic",
  "required": [
   "day",
   "cohortSize",
   "stillValid",
   "claimedRate"
  ],
  "checks": [
   "denom",
   "rateRecalc2"
  ]
 },
 {
  "id": "REVIEW11",
  "module": "09",
  "state": "done-view",
  "title": "REVIEW11 11 策略复盘 · 复盘绩效→13项目录→策略复盘",
  "kind": "semantic",
  "required": [
   "day",
   "strategyId",
   "sampleSize",
   "winCount",
   "claimedWinRate"
  ],
  "checks": [
   "denom",
   "rateRecalc"
  ]
 },
 {
  "id": "REVIEW12",
  "module": "09",
  "state": "done-view",
  "title": "REVIEW12 12 明日观察计划 · 复盘绩效→13项目录→明日观察计划",
  "kind": "semantic",
  "required": [
   "day",
   "planDay",
   "watchCodes"
  ],
  "checks": [
   "dateOrder:day<planDay",
   "dedupList"
  ]
 },
 {
  "id": "REVIEW13",
  "module": "09",
  "state": "done-view",
  "title": "REVIEW13 13 历史复盘 · 复盘绩效→13项目录→历史复盘",
  "kind": "semantic",
  "required": [
   "day",
   "archiveDay",
   "source"
  ],
  "checks": [
   "dateOrder:archiveDay<=day"
  ]
 },
 {
  "id": "RT012",
  "module": "09",
  "state": "done-view",
  "title": "RT012 /api/decision-center/pick-review 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/decision-center/pick-review",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT020",
  "module": "09",
  "state": "done-view",
  "title": "RT020 /api/investment-assistant 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/investment-assistant",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT021",
  "module": "09",
  "state": "done-view",
  "title": "RT021 /api/investment-assistant/history 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/investment-assistant/history",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT024",
  "module": "09",
  "state": "done-view",
  "title": "RT024 /api/learn-fused 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/learn-fused",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT026",
  "module": "09",
  "state": "done-view",
  "title": "RT026 /api/learnall-status 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/learnall-status",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT057",
  "module": "09",
  "state": "done-view",
  "title": "RT057 /api/research/adaptive-latest 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/adaptive-latest",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT059",
  "module": "09",
  "state": "done-view",
  "title": "RT059 /api/research/agent-status 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/agent-status",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT060",
  "module": "09",
  "state": "done-view",
  "title": "RT060 /api/research/automatic-evidence 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/automatic-evidence",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT063",
  "module": "09",
  "state": "done-view",
  "title": "RT063 /api/research/capabilities 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/capabilities",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "RT066",
  "module": "09",
  "state": "done-view",
  "title": "RT066 /api/research/deep 路由权限及异常边界 GET E",
  "kind": "route-permission",
  "route": "/api/research/deep",
  "method": "GET",
  "letter": "E",
  "required": [
   "route",
   "role"
  ],
  "checks": [
   "route",
   "routeMatrix"
  ]
 },
 {
  "id": "FN072",
  "module": "11",
  "state": "done-view",
  "title": "FN072 pendingStatus · 等待批准 GET /api/lock/pending-status",
  "kind": "semantic",
  "required": [
   "route",
   "pendingCount",
   "oldestPendingAt",
   "nowAt"
  ],
  "checks": [
   "route",
   "nonNeg"
  ],
  "method": "GET",
  "route": "/api/lock/pending-status"
 },
 {
  "id": "C33",
  "module": "11",
  "state": "done-view",
  "title": "C33 系统就绪与版本 · 页面版本、服务运行版本、部署提交独立显示。未知版本不能标为已更新",
  "kind": "semantic",
  "required": [
   "pageVersion",
   "serviceVersion",
   "deployCommit",
   "claimedUpdated"
  ],
  "checks": [
   "versionStates"
  ]
 },
 {
  "id": "FN047",
  "module": "11",
  "state": "done-view",
  "title": "FN047 devices · 受信设备 GET /api/lock/devices",
  "kind": "semantic",
  "required": [
   "route",
   "count",
   "devices"
  ],
  "checks": [
   "route",
   "countDevices",
   "noSensitive"
  ],
  "method": "GET",
  "route": "/api/lock/devices"
 },
 {
  "id": "FN048",
  "module": "11",
  "state": "done-view",
  "title": "FN048 online · 在线设备 GET /api/devices",
  "kind": "semantic",
  "required": [
   "route",
   "count",
   "devices"
  ],
  "checks": [
   "route",
   "countDevices",
   "onlineOnly"
  ],
  "method": "GET",
  "route": "/api/devices"
 },
 {
  "id": "FN049",
  "module": "11",
  "state": "done-view",
  "title": "FN049 phone · 找回手机状态 GET /api/lock/phone",
  "kind": "semantic",
  "required": [
   "route",
   "phoneMasked",
   "findState"
  ],
  "checks": [
   "route",
   "maskedOnly"
  ],
  "method": "GET",
  "route": "/api/lock/phone"
 },
 {
  "id": "FN053",
  "module": "11",
  "state": "done-view",
  "title": "FN053 releaseRequests · 发布请求 GET /api/release/requests",
  "kind": "semantic",
  "required": [
   "route",
   "count",
   "items"
  ],
  "checks": [
   "route",
   "countRows"
  ],
  "method": "GET",
  "route": "/api/release/requests"
 },
 {
  "id": "FN067",
  "module": "11",
  "state": "done-view",
  "title": "FN067 authStatus · 身份状态 GET /api/lock/status",
  "kind": "semantic",
  "required": [
   "route",
   "authenticated",
   "role",
   "expiresAt",
   "nowAt"
  ],
  "checks": [
   "route",
   "authStates"
  ],
  "method": "GET",
  "route": "/api/lock/status"
 },
 {
  "id": "FN078",
  "module": "05",
  "state": "pending-backend",
  "title": "FN078 capture · 采集同股历史 POST /api/research/observe-stock",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "code",
   "confirmed",
   "idempotencyKey",
   "readbackCode"
  ],
  "checks": [
   "action",
   "route",
   "codeMatch",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/observe-stock",
  "action": "capture"
 },
 {
  "id": "FN086",
  "module": "05",
  "state": "pending-backend",
  "title": "FN086 publicContext · 读取公共上下文 POST /api/research/public-context",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "code",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "codeMatch",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/public-context",
  "action": "publicContext"
 },
 {
  "id": "FN087",
  "module": "05",
  "state": "pending-backend",
  "title": "FN087 linkedIntelligence · 联动研究 POST /api/research/linked-intelligence",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "code",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "codeMatch",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/linked-intelligence",
  "action": "linkedIntelligence"
 },
 {
  "id": "FN082",
  "module": "06",
  "state": "pending-backend",
  "title": "FN082 sectorCapture · 采集板块 POST /api/research/public-sectors",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "sectorId",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/public-sectors",
  "action": "sectorCapture"
 },
 {
  "id": "FN083",
  "module": "06",
  "state": "pending-backend",
  "title": "FN083 sectorRelations · 板块关联采集 POST /api/research/sector-capture-relations",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "sectorId",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/sector-capture-relations",
  "action": "sectorRelations"
 },
 {
  "id": "ACT01",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT01 搜索 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "query",
   "generation",
   "displayedGeneration",
   "items"
  ],
  "checks": [
   "generation",
   "leadingZero"
  ]
 },
 {
  "id": "ACT02",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT02 筛选 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "filters",
   "beforeCount",
   "afterCount",
   "items"
  ],
  "checks": [
   "filterNarrows",
   "countRows2"
  ]
 },
 {
  "id": "ACT06",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT06 跳转 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "from",
   "to",
   "stack"
  ],
  "checks": [
   "navStack"
  ]
 },
 {
  "id": "ACT07",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT07 返回 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "stack",
   "restoredState",
   "savedState"
  ],
  "checks": [
   "backRestores"
  ]
 },
 {
  "id": "ACT08",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT08 日期切换 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "selectedDay",
   "displayedDay",
   "generation",
   "displayedGeneration"
  ],
  "checks": [
   "dayEq:selectedDay=displayedDay",
   "generation"
  ]
 },
 {
  "id": "ACT09",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT09 历史回看 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "historyDay",
   "today",
   "isHistoricalLabel"
  ],
  "checks": [
   "dateOrder:historyDay<=today",
   "historyLabel"
  ]
 },
 {
  "id": "ACT10",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT10 K线周期切换 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "code",
   "period",
   "barPeriod",
   "bars"
  ],
  "checks": [
   "codeMatch",
   "periodMatch"
  ]
 },
 {
  "id": "ACT11",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT11 横屏K线 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "orientation",
   "width",
   "height",
   "closeVisible"
  ],
  "checks": [
   "landscape"
  ]
 },
 {
  "id": "ACT12",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT12 模式切换 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "mode",
   "displayedMode",
   "dataDay",
   "displayedDay"
  ],
  "checks": [
   "modeMatch"
  ]
 },
 {
  "id": "ACT13",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT13 连切医药科技半导体不串股 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "sequence",
   "displayedCode",
   "lastCode",
   "staleShown"
  ],
  "checks": [
   "antiCrossStock"
  ]
 },
 {
  "id": "ACT17",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT17 原生日期控件 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "inputType",
   "value",
   "displayedDay"
  ],
  "checks": [
   "nativeDate"
  ]
 },
 {
  "id": "UI11",
  "module": "10",
  "state": "pending-verify",
  "title": "UI11 C03归档分页、跳转、返回、旧请求隔离",
  "kind": "interaction",
  "required": [
   "page",
   "pageSize",
   "total",
   "items",
   "count",
   "generation",
   "displayedGeneration",
   "returnedPage"
  ],
  "checks": [
   "pageBounds",
   "countRows",
   "generation",
   "backRestoresPage"
  ]
 },
 {
  "id": "ACT03",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT03 刷新 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "quoteAtBefore",
   "quoteAtAfter",
   "receivedAt",
   "claimedRefreshed"
  ],
  "checks": [
   "refreshHonest"
  ]
 },
 {
  "id": "ACT04",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT04 展开 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "expanded",
   "contentVisible",
   "collapsedHeight",
   "expandedHeight"
  ],
  "checks": [
   "expandWorks"
  ]
 },
 {
  "id": "ACT05",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT05 分页 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "page",
   "pageSize",
   "total",
   "items",
   "count",
   "hasMore"
  ],
  "checks": [
   "pageBounds",
   "countRows",
   "hasMoreRecalc"
  ]
 },
 {
  "id": "ACT16",
  "module": "10",
  "state": "pending-verify",
  "title": "ACT16 375宽失败重试 · 双端真实操作与状态校验",
  "kind": "interaction",
  "required": [
   "width",
   "failed",
   "retryVisible",
   "retryCount",
   "succeededAfterRetry"
  ],
  "checks": [
   "retry375"
  ]
 },
 {
  "id": "UI02",
  "module": "10",
  "state": "pending-verify",
  "title": "UI02 核仓库原型字节及预览哈希、PR最终检查",
  "kind": "interaction",
  "required": [
   "prototypeHash",
   "previewHash",
   "checksPassed",
   "checksTotal"
  ],
  "checks": [
   "hashMatch",
   "denom2:checksPassed<=checksTotal"
  ]
 },
 {
  "id": "UI03",
  "module": "10",
  "state": "pending-verify",
  "title": "UI03 保持Muse结构、交互、图表与自适应，逐页比对",
  "kind": "interaction",
  "required": [
   "pagesCompared",
   "pagesTotal",
   "mismatches"
  ],
  "checks": [
   "denom2:pagesCompared<=pagesTotal",
   "pagesComplete"
  ]
 },
 {
  "id": "UI04",
  "module": "10",
  "state": "pending-verify",
  "title": "UI04 逐模块退出演示数据，缺项不回填",
  "kind": "interaction",
  "required": [
   "modules",
   "demoDataRemaining",
   "missingFilled"
  ],
  "checks": [
   "noDemo",
   "noFill"
  ]
 },
 {
  "id": "UI05",
  "module": "10",
  "state": "pending-verify",
  "title": "UI05 市场到股票池、个股与K线真实接线",
  "kind": "interaction",
  "required": [
   "marketDay",
   "poolDay",
   "stockCode",
   "klineCode",
   "klineDay"
  ],
  "checks": [
   "wiringChain"
  ]
 },
 {
  "id": "UI07",
  "module": "10",
  "state": "pending-verify",
  "title": "UI07 C27/C28模拟盘账本与拒单分页",
  "kind": "interaction",
  "required": [
   "accountId",
   "ledgerRows",
   "rejectedRows",
   "page",
   "pageSize",
   "total"
  ],
  "checks": [
   "accountRows",
   "pageBounds"
  ]
 },
 {
  "id": "UI08",
  "module": "10",
  "state": "pending-verify",
  "title": "UI08 C23/C30研究收据及任务取消",
  "kind": "interaction",
  "required": [
   "receiptId",
   "taskId",
   "cancelState",
   "claimedStopped"
  ],
  "checks": [
   "cancelNotStopped"
  ]
 },
 {
  "id": "UI09",
  "module": "10",
  "state": "pending-verify",
  "title": "UI09 C38雷达归档及接收配置拒绝异常",
  "kind": "interaction",
  "required": [
   "archiveDay",
   "receiverId",
   "configRejected",
   "rejectReason"
  ],
  "checks": [
   "rejectReasoned"
  ]
 },
 {
  "id": "UI10",
  "module": "10",
  "state": "pending-verify",
  "title": "UI10 C24/C40模板读回、版本冲突与删除重放",
  "kind": "interaction",
  "required": [
   "templateId",
   "version",
   "readbackVersion",
   "deleted",
   "replayed",
   "replayRejected"
  ],
  "checks": [
   "templateStates"
  ]
 },
 {
  "id": "FN019",
  "module": "09",
  "state": "pending-backend",
  "title": "FN019 backtestStart · 启动原历史回测 POST /api/backtest",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "strategyId",
   "fromDay",
   "toDay",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "dateOrder:fromDay<=toDay",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/backtest",
  "action": "backtestStart"
 },
 {
  "id": "FN077",
  "module": "09",
  "state": "pending-backend",
  "title": "FN077 workspaceWrite · 研究复核/偏好/模板/预测封存 POST /api/research/workspace",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "workspaceId",
   "kind",
   "confirmed",
   "idempotencyKey",
   "readbackRevision",
   "expectedRevision"
  ],
  "checks": [
   "action",
   "route",
   "stateIn:kind=review|preference|template|seal",
   "writePlan",
   "revisionMatch"
  ],
  "method": "POST",
  "route": "/api/research/workspace",
  "action": "workspaceWrite"
 },
 {
  "id": "FN093",
  "module": "09",
  "state": "pending-backend",
  "title": "FN093 publicFactors · 因子计算 POST /api/research/public-factors",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "factorIds",
   "day",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "dedupList:factorIds",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/public-factors",
  "action": "publicFactors"
 },
 {
  "id": "FN108",
  "module": "09",
  "state": "pending-backend",
  "title": "FN108 diskScan · 磁盘扫描 POST /api/research/disk-scan",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "confirmed",
   "idempotencyKey",
   "scannedFiles",
   "totalFiles"
  ],
  "checks": [
   "action",
   "route",
   "denom2:scannedFiles<=totalFiles",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/disk-scan",
  "action": "diskScan"
 },
 {
  "id": "FN101",
  "module": "09",
  "state": "pending-backend",
  "title": "FN101 runtimeProbe · 本地模型检查 POST /api/research/learning-runtime",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "modelId",
   "confirmed",
   "idempotencyKey",
   "probeOk"
  ],
  "checks": [
   "action",
   "route",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/learning-runtime",
  "action": "runtimeProbe"
 },
 {
  "id": "FN105",
  "module": "09",
  "state": "pending-backend",
  "title": "FN105 cacheScan · 内存扫描 POST /api/research/cache-scan",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "confirmed",
   "idempotencyKey",
   "scannedEntries",
   "totalEntries"
  ],
  "checks": [
   "action",
   "route",
   "denom2:scannedEntries<=totalEntries",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/research/cache-scan",
  "action": "cacheScan"
 },
 {
  "id": "FN055",
  "module": "11",
  "state": "pending-backend",
  "title": "FN055 pendingList · 读取待批准设备 POST /api/lock/pending-list",
  "kind": "write-plan",
  "required": [
   "action",
   "route",
   "role",
   "confirmed",
   "idempotencyKey"
  ],
  "checks": [
   "action",
   "route",
   "editOnlyPlan",
   "writePlan"
  ],
  "method": "POST",
  "route": "/api/lock/pending-list",
  "action": "pendingList"
 },
 {
  "id": "REPORT03",
  "module": "12",
  "state": "pending-verify",
  "title": "REPORT03 全部卡片逐项验收清单",
  "kind": "interaction",
  "required": [
   "cardsTotal",
   "cardsChecked",
   "unchecked"
  ],
  "checks": [
   "sumParts:cardsChecked,unchecked=cardsTotal"
  ]
 },
 {
  "id": "REPORT04",
  "module": "12",
  "state": "pending-verify",
  "title": "REPORT04 全部应展示指标与证据核对",
  "kind": "interaction",
  "required": [
   "indicatorsTotal",
   "indicatorsChecked",
   "evidenceMissing"
  ],
  "checks": [
   "denom2:indicatorsChecked<=indicatorsTotal",
   "evidenceComplete423"
  ]
 },
 {
  "id": "REPORT08",
  "module": "12",
  "state": "pending-verify",
  "title": "REPORT08 手机端及电脑端验收",
  "kind": "interaction",
  "required": [
   "desktopChecked",
   "mobileChecked",
   "realDevice"
  ],
  "checks": [
   "dualEnd"
  ]
 },
 {
  "id": "REPORT11",
  "module": "12",
  "state": "pending-verify",
  "title": "REPORT11 原有功能保留与迁移",
  "kind": "interaction",
  "required": [
   "featuresBefore",
   "featuresAfter",
   "removed"
  ],
  "checks": [
   "noRegression"
  ]
 }
];

function res(spec,state,reason,computed=null){
  return {ok:state==='executed',state,level:'partial',kind:spec.kind,id:spec.id,module:spec.module,
    title:spec.title,reason,computed:stripSensitive(computed),acceptance:'not-formally-accepted'};
}
const rowsOf=p=>Array.isArray(p.items)?p.items:null;
const rowCodes=rows=>rows.map(r=>isObj(r)?r.code:r).filter(x=>x!==undefined);

// 每项检查返回 null=通过，字符串=拒绝原因。参数化检查以 spec 自身字段为准，兄弟编号不可互换。
// REPORT11 retains the full FN001..FN117 roster. The owner-only transition
// removed three pending-device actions and the viewing password. The private
// password route remains in service. An aggregate count cannot prove this.
const originalFeatures=Array.from({length:117},(_,i)=>'FN'+String(i+1).padStart(3,'0'));
const retiredFeatures=['FN055','FN056','FN060','FN072'];
const sameIds=(a,b)=>Array.isArray(a)&&a.length===b.length&&
  new Set(a).size===b.length&&b.every(id=>a.includes(id));
export function featureRetentionIssue(p,authority){
  const before=p.featuresBeforeList,after=p.featuresAfterList;
  const fn=ids=>Array.isArray(ids)&&ids.some(id=>typeof id==='string'&&/^FN\d+$/i.test(id));
  if(!Number.isSafeInteger(p.featuresBefore)||p.featuresBefore<=0||
     !Number.isSafeInteger(p.featuresAfter)||p.featuresAfter<0||!Array.isArray(p.removed))
    return '功能名册、分母或移除记录无效';
  if(!fn(before)&&!fn(after)&&!fn(authority)&&p.removed.length===0){
    // Older non-owner audits keep the original no-loss rule.
    if(before!=null||after!=null){
      if(!Array.isArray(before)||!Array.isArray(after)||before.length!==p.featuresBefore||
         after.length!==p.featuresAfter||new Set(before).size!==before.length||new Set(after).size!==after.length||
         before.some(id=>!after.includes(id)))return '原功能名册未逐项保留';
    }
    return p.featuresAfter>=p.featuresBefore?null:'原有功能减少，迁移回归';
  }
  if(!sameIds(originalFeatures.filter(retiredOwnerItem),retiredFeatures)||
     !sameIds(before,originalFeatures)||authority!==undefined&&!sameIds(authority,originalFeatures)||
     p.featuresBefore!==originalFeatures.length||!sameIds(p.removed,retiredFeatures))
    return '原始功能名册或已批准的四项退役不符';
  const active=originalFeatures.filter(id=>!retiredOwnerItem(id));
  return p.featuresAfter===active.length&&sameIds(after,active)?null:'在用功能缺失、重复或已退役功能重现';
}

const CHECKS={
  route:(s,p)=>p.route===s.route?null:`路由串项：本条 ${s.route}，入参 ${p.route}`,
  action:(s,p)=>p.action===s.action?null:`动作串项：本条 ${s.action}，入参 ${p.action}`,
  routeMatrix:(s,p)=>{
    const view=permissionFor('view',s.method,s.route).allow;
    const edit=permissionFor('edit',s.method,s.route).allow;
    const unknown=permissionFor('unknown',s.method,s.route).allow;
    if(unknown)return '未知角色可达：默认拒绝失效';
    if(s.letter==='E'&&view)return `期望仅编辑(E)但查看角色可达：${s.route} 越权泄漏`;
    if(s.letter==='V'&&!view)return `原查看条件已取消，历史结论不计通过（${s.route}）`;
    if(!edit)return `编辑角色不可达：${s.route}`;
    const role=normalizeRole(p.role);
    if(role==='unknown')return '入参角色未知，默认拒绝';
    if(s.letter==='E'&&role!=='edit')return '查看角色请求编辑路由，拒绝';
    return null;},
  codeMatch:(s,p)=>code6(p.code)?null:'代码须为六位字符串（保留前导零）',
  dayMatch:(s,p)=>dayOk(p.day)?null:'交易日须为有效 YYYY-MM-DD',
  countRows:(s,p)=>{const r=rowsOf(p);if(!r)return 'items 须为数组';
    return p.count===r.length?null:`count=${p.count} 与 items 行数 ${r.length} 不一致`;},
  countRows2:(s,p)=>{const r=rowsOf(p);if(!r)return 'items 须为数组';
    return p.afterCount===r.length?null:'afterCount 与 items 行数不一致';},
  countDevices:(s,p)=>Array.isArray(p.devices)&&p.count===p.devices.length?null:'count 与 devices 行数不一致',
  dedupCodes:(s,p)=>{const c=rowCodes(rowsOf(p)||[]);
    if(c.some(x=>!code6(x)))return '行代码须为六位字符串';
    return new Set(c).size===c.length?null:'行代码重复：未去重';},
  dedupList:(s,p)=>{const v=p.watchCodes||p.factorIds||[];
    return Array.isArray(v)&&new Set(v).size===v.length?null:'列表重复未去重';},
  rowsDay:(s,p)=>{const r=rowsOf(p)||[];
    return r.every(x=>!isObj(x)||x.day===undefined||x.day===p.day)?null:'行日期与所选交易日不一致：串日';},
  rowsCode:(s,p)=>{const r=rowsOf(p)||[];
    return r.every(x=>!isObj(x)||x.code===undefined||x.code===p.code)?null:'行代码与所选股票不一致：串股';},
  // R18 分母即 signalCount 全集（提取器同口径），非 denominator 字段
  denom:(s,p)=>{const d=p.denominator??p.sampleSize??p.signalCount;
    if(!Number.isSafeInteger(d)||d<=0)return '分母/样本量须为正整数';
    const n=p.numerator??p.winCount??p.hitCount;
    return Number.isSafeInteger(n)&&n>=0&&n<=d?null:'分子须在 0–分母之间';},
  rateRecalc:(s,p)=>{const d=p.denominator??p.sampleSize??p.signalCount,n=p.winCount??p.hitCount??p.numerator;
    const claimed=p.claimedWinRate??p.claimedHitRate;
    if(!fin(claimed))return '声称率值须为数值';
    return Math.abs(claimed-n/d*100)<=0.11?null:`声称率 ${claimed} 与复算 ${n}/${d} 不符`;},
  rateRecalc2:(s,p)=>fin(p.claimedRate)&&Math.abs(p.claimedRate-p.stillValid/p.cohortSize*100)<=0.11?null:'持续率复算不符',
  pctRange:(s,p)=>{const v=p.nextDayReturnPct??p.progressPct;
    return fin(v)&&v>=-100&&v<=1000?null:'百分比超出合理值域';},
  nonNeg:(s,p)=>Object.entries(p).every(([k,v])=>!/Count$|queued|running|failed|done|sampleCount/.test(k)||(Number.isSafeInteger(v)&&v>=0))?null:'计数须为非负整数',
  generation:(s,p)=>Number.isSafeInteger(p.generation)&&p.displayedGeneration===p.generation?null:'显示的不是最后一次请求结果：旧请求覆盖',
  leadingZero:(s,p)=>{const r=rowsOf(p)||[];
    return r.every(x=>code6(isObj(x)?x.code:x))?null:'搜索结果代码丢失前导零或非六位';},
  unknownNotZero:(s,p)=>(Object.is(p.volumeKnown, false)&&p.volume===0)||(Object.is(p.fundFlowKnown, false)&&p.fundFlow===0)?'未知量被填零冒充':null,
  barsDay:(s,p)=>Array.isArray(p.bars)&&p.bars.every(b=>isObj(b)&&dayOk(b.day)&&b.day<=p.day)?null:'K线日期晚于所选日期或无效',
  marksDay:(s,p)=>Array.isArray(p.marks)&&p.marks.every(m=>isObj(m)&&m.day===p.day)?null:'标记日期与所选日期不对齐',
  evidenceMatch:(s,p)=>p.evidenceCode===p.code&&p.evidenceDay===p.day&&p.evidenceScene===p.scene?null:'证据股/日/场景不匹配：串用',
  pointsSorted:(s,p)=>Array.isArray(p.points)&&p.points.every((x,i,a)=>i===0||x.t>=a[i-1].t)?null:'分时点未按时间排序',
  snapshotNotAfterDay:(s,p)=>p.snapshotDay==null||(dayOk(p.snapshotDay)&&p.snapshotDay<=p.day)?null:'快照日晚于交易日',
  frozenNotLive:(s,p)=>p.marketFrozen===true&&p.claimedLive===true?'冻结行情冒充实时':null,
  pageBounds:(s,p)=>Number.isSafeInteger(p.page)&&p.page>=1&&Number.isSafeInteger(p.pageSize)&&p.pageSize>0&&
    (p.total===undefined||(p.page-1)*p.pageSize<=Math.max(p.total,0))?null:'分页参数越界',
  hasMoreRecalc:(s,p)=>p.hasMore===(p.page*p.pageSize<p.total)?null:'hasMore 与分页复算不符',
  poolIdentity:(s,p)=>p.poolId===s.id&&p.poolName===s.poolName?null:`池串项：本条 ${s.id} ${s.poolName}`,
  poolStateConsistent:(s,p)=>{
    if(!['locked','unpublished','snapshot','zero-hit','has-rows','not-run','unjudged'].includes(p.poolState))return '池状态不在枚举内';
    if(p.poolState==='zero-hit'&&p.count!==0)return '零命中状态但行数非零';
    if(p.poolState==='has-rows'&&p.count===0)return '有行状态但零行';
    if(['locked','unpublished','not-run','unjudged'].includes(p.poolState)&&p.claimedZeroHit===true)return '未运行/锁定冒充扫描后零命中';
    return null;},
  pools7:(s,p)=>Array.isArray(p.pools)&&p.pools.length===7&&new Set(p.pools.map(x=>x.poolId)).size===7?null:'七池须恰为 7 个不重复池',
  zeroConsistent:(s,p)=>(((p.poolState==='zero-hit')===(p.rowCount===0))&&!(p.poolState==='has-rows'&&p.rowCount===0))?null:'无行池状态与行数矛盾',
  poolIn:(s,p,arg)=>arg.split('|').includes(String(p.poolId).replace(/^POOL/,''))?null:`池编号不在本条范围 ${arg}`,
  promotionNeedsSeal:(s,p)=>p.promoted===true&&p.sealVerified!==true?'未核封单不得称晋级':null,
  backgroundNoRefresh:(s,p)=>p.returnedFromBackground===true&&p.quoteAtRefreshed===true?'切后台返回刷新了旧行情时点':null,
  indicesDay:(s,p)=>Array.isArray(p.indices)&&p.indices.length>0&&p.indices.every(x=>isObj(x)&&x.day===p.day&&fin(x.value))?null:'指数行日期/数值无效',
  estimateNotTrade:(s,p)=>p.isEstimate===true&&p.claimedAsTrade===true?'估计值冒充成交记录':!p.unit||!p.source?'金额须带单位与来源':null,
  withdrawnNoConclusion:(s,p)=>(p.withdrawn===true||!p.source)&&p.conclusion?'撤回/缺源事件生成了确定判断':null,
  distinctIds:(s,p)=>p.receiverId&&p.subscriptionId&&p.receiverId!==p.subscriptionId?null:'雷达接收与异动订阅身份混同',
  staleRecalc:(s,p)=>{const stale=(p.nowAt-p.generatedAt)/1000>p.staleThresholdSec;
    return p.claimedStale===stale?null:'过期判定与时点复算不符';},
  scanState:(s,p)=>p.scanning===true&&!p.lastScanAt?'扫描中但无扫描时点':null,
  factorSum:(s,p)=>Array.isArray(p.factors)&&fin(p.totalScore)&&
    Math.abs(p.factors.reduce((a,f)=>a+(fin(f.score)?f.score:NaN),0)-p.totalScore)<=0.11?null:'因子分合计与总分不符',
  rankSorted:(s,p)=>Array.isArray(p.rows)&&p.rows.every((x,i,a)=>i===0||a[i-1].value>=x.value)?null:'排行未按指标降序',
  limitUpOnly:(s,p)=>(rowsOf(p)||[]).every(x=>x?.limitUp===true)?null:'涨停池含非涨停行',
  brokenOnly:(s,p)=>(rowsOf(p)||[]).every(x=>x?.broken===true)?null:'炸板池含非炸板行',
  limitDownOnly:(s,p)=>(rowsOf(p)||[]).every(x=>x?.limitDown===true)?null:'跌停分析含非跌停行',
  auctionOnly:(s,p)=>(rowsOf(p)||[]).every(x=>x?.auction===true)?null:'集合竞价复盘含非竞价行',
  tiersSorted:(s,p)=>Array.isArray(p.tiers)&&p.tiers.every((x,i,a)=>Number.isSafeInteger(x?.boards)&&x.boards>0&&(i===0||a[i-1].boards>x.boards))?null:'连板梯队未按板数降序',
  themesRanked:(s,p)=>Array.isArray(p.themes)&&p.themes.every((x,i,a)=>i===0||a[i-1].strength>=x.strength)?null:'题材主线未按强度降序',
  leadersRanked:(s,p)=>Array.isArray(p.leaders)&&p.leaders.every((x,i,a)=>i===0||a[i-1].score>=x.score)?null:'龙头榜未按评分降序',
  pctRecalc:(s,p)=>fin(p.capital)&&p.capital>0&&fin(p.positionValue)&&
    Math.abs(p.claimedPositionPct-p.positionValue/p.capital*100)<=0.11?null:'仓位比例复算不符',
  missingPriceNoPnl:(s,p)=>p.missingPriceCount>0&&fin(p.claimedPnl)?'缺价时不得计算收益':null,
  accountMatch:(s,p)=>p.displayedAccountId===p.accountId?null:'切换后显示上一账户结果：串账',
  accountRows:(s,p)=>(p.ledgerRows||[]).every(x=>x.accountId===p.accountId)&&(p.rejectedRows||[]).every(x=>x.accountId===p.accountId)?null:'账本/拒单行串账',
  unknownIfNoEvidence:(s,p)=>p.evidenceCount===0&&p.riskLevel!=='unknown'?'无风险证据不得报确定风险等级':null,
  noCloudClaim:(s,p)=>p.cloudSyncClaimed===true?'本机偏好冒充云端同步':null,
  allPresent:(s,p)=>Array.isArray(p.missingItems)&&p.missingItems.length>0&&typeof p.errorText==='string'&&p.errorText.trim()&&!['none','null','0','false'].includes(p.errorText.trim().toLowerCase())&&p.cause&&p.impact&&p.recheckCondition?null:'缺项呈现五要素不全',
  receiptStates:(s,p)=>{const rows=rowsOf(p)||p.receipts||[];
    return rows.every(x=>['accepted','rejected','timeout','unknown','confirmed'].includes(x.state))?null:'回执状态不在五态枚举内';},
  listsDistinct:(s,p)=>{const a=new Set(p.missingFactors||[]);
    return (p.disabledFeatures||[]).every(x=>!a.has(x))?null:'缺失因子与未启用功能混列';},
  taskMatch:(s,p)=>p.resultTaskId===p.taskId?null:'回测结果归属与任务身份不一致',
  // batch70 UI08：claimedStopped=true 一律不通过（取消请求/查询冒充已停）；
  // taskId 为任意非空字符串业务任务号（不与编号比对，gate 层已豁免身份），
  // receiptId/taskId/cancelState 须非空字符串。
  cancelNotStopped:(s,p)=>typeof p.receiptId!=='string'||!p.receiptId.trim()?'receiptId 须为非空字符串':
    typeof p.taskId!=='string'||!p.taskId.trim()?'taskId 须为非空字符串':
    typeof p.cancelState!=='string'||!p.cancelState.trim()?'cancelState 须为非空字符串':
    typeof p.claimedStopped!=='boolean'?'claimedStopped 须为布尔':
    p.claimedStopped===true?'声称任务已停止（claimedStopped=true）不通过：取消冒充已停，后台停止须独立回读证据':null,
  // batch70 UI03：逐页比对须比完且零不一致，未比完/不一致>0 拒绝
  pagesComplete:(s,p)=>!Number.isSafeInteger(p.pagesTotal)||p.pagesTotal<=0?'pagesTotal 须为正整数':
    !Number.isSafeInteger(p.pagesCompared)||p.pagesCompared<0?'pagesCompared 须为非负整数':
    !Number.isSafeInteger(p.mismatches)||p.mismatches<0?'mismatches 须为非负整数':
    p.pagesCompared<p.pagesTotal?`逐页比对未比完：${p.pagesCompared}/${p.pagesTotal}`:
    p.mismatches>0?`逐页比对存在 ${p.mismatches} 处不一致，未达标`:null,
  // batch70 REPORT04：指标须查完且证据零缺失，证据缺失>0 拒绝
  evidenceComplete423:(s,p)=>!Number.isSafeInteger(p.indicatorsTotal)||p.indicatorsTotal<=0?'indicatorsTotal 须为正整数':
    !Number.isSafeInteger(p.indicatorsChecked)||p.indicatorsChecked<0?'indicatorsChecked 须为非负整数':
    !Number.isSafeInteger(p.evidenceMissing)||p.evidenceMissing<0?'evidenceMissing 须为非负整数':
    p.indicatorsChecked<p.indicatorsTotal?`指标未查完：${p.indicatorsChecked}/${p.indicatorsTotal}`:
    p.evidenceMissing>0?`指标证据缺失 ${p.evidenceMissing} 项，未达标`:null,
  windows5:(s,p)=>Array.isArray(p.windows)&&[1,3,5,10,20].every(d=>p.windows.some(w=>w.days===d&&
    ['pending','unvaluable','observed'].includes(w.state)))?null:'五期限窗口不全或状态未分列',
  modeFirst:(s,p)=>p.mode&&(p.original||p.unavailableReason)?null:'未指定 mode 或原件/不可用原因缺失',
  closeNotTerminate:(s,p)=>p.pageClosed===true&&p.claimedTerminated===true?'关闭页面冒充终止后台任务':null,
  writeNeedsReadback:(s,p)=>p.persisted===true&&(p.writeConfirmed!==true||p.readbackOk!==true)?'持久化写入未经确认+回读':p.persisted!==true&&p.priorStateKept!==true?'写入失败未保留原状态':null,
  capacityStates:(s,p)=>Object.is(p.capacityOk, false)&&!p.rejectReason?'资源不足未展示拒绝原因':
    p.experimentReady===true&&p.productionReady===true&&p.capacityOk!==true?'实验可用冒充生产就绪':null,
  assistantStates:(s,p)=>Object.is(p.historyAvailable, false)&&p.historyShownEmpty===true?'历史不可用显示为空历史':
    p.mode==='preview'&&p.deliveredClaimed===true?'只读预览冒充已送达':null,
  valuesMatch:(s,p)=>Array.isArray(p.chartValues)&&Array.isArray(p.rawValues)&&
    p.chartValues.length===p.rawValues.length&&p.chartValues.every((v,i)=>v===p.rawValues[i])?null:'图表值与原始记录逐值不符',
  heartbeatFresh:(s,p)=>p.agentState==='running'&&(p.nowAt-p.heartbeatAt)>120000?'代理称运行但心跳过期':null,
  hitLeSelected:(s,p)=>p.hitCount<=p.selected&&p.selected<=p.denominator?null:'命中/入选/分母关系不符',
  versionStates:(s,p)=>p.claimedUpdated===true&&(!p.pageVersion||!p.serviceVersion||!p.deployCommit)?'版本未知冒充已更新':null,
  noSensitive:(s,p)=>JSON.stringify(p.devices||[]).match(/1[3-9]\d{9}|token|secret/i)?'设备列表含敏感原值':null,
  onlineOnly:(s,p)=>(p.devices||[]).every(d=>d.online===true)?null:'在线设备含离线行',
  maskedOnly:(s,p)=>typeof p.phoneMasked==='string'&&p.phoneMasked.includes('*')&&!/1[3-9]\d{9}/.test(p.phoneMasked)?null:'手机号未脱敏',
  authStates:(s,p)=>p.authenticated===true&&p.expiresAt<=p.nowAt?'会话已过期仍称已认证':
    p.authenticated===true&&p.role!=='edit'?'已认证但所有者身份无效':null,
  writePlan:(s,p)=>p.confirmed!==true?'写动作未经二次确认':
    !p.idempotencyKey?'写动作缺幂等键':
    p.readbackCode!==undefined&&p.readbackCode!==p.code?'回读代码与写入不一致':null,
  revisionMatch:(s,p)=>p.readbackRevision===p.expectedRevision?null:'回读版本与期望不一致：版本冲突未处理',
  editOnlyPlan:(s,p)=>normalizeRole(p.role)==='edit'?null:'待批准设备列表仅编辑角色可读',
  filterNarrows:(s,p)=>p.afterCount<=p.beforeCount?null:'筛选后行数多于筛选前',
  navStack:(s,p)=>Array.isArray(p.stack)&&p.stack[p.stack.length-1]===p.to&&p.from!==p.to?null:'跳转栈顶与目标不一致',
  backRestores:(s,p)=>JSON.stringify(p.restoredState)===JSON.stringify(p.savedState)?null:'返回后状态未恢复',
  backRestoresPage:(s,p)=>p.returnedPage===p.page?null:'返回后页码未恢复',
  historyLabel:(s,p)=>p.historyDay<p.today&&p.isHistoricalLabel!==true?'历史回看未标注历史':null,
  periodMatch:(s,p)=>p.period===p.barPeriod&&['day','week','month'].includes(p.period)?null:'K线周期与数据周期不一致',
  landscape:(s,p)=>p.orientation==='landscape'&&p.width>p.height&&p.closeVisible===true?null:'横屏K线布局/关闭入口异常',
  modeMatch:(s,p)=>p.mode===p.displayedMode&&p.dataDay===p.displayedDay?null:'模式/日期显示与数据不一致',
  antiCrossStock:(s,p)=>p.displayedCode===p.lastCode&&p.staleShown!==true&&Array.isArray(p.sequence)&&p.sequence.length>=3?null:'连切后显示旧股：串股',
  nativeDate:(s,p)=>p.inputType==='date'&&dayOk(p.value)&&p.displayedDay===p.value?null:'原生日期控件值与显示不一致',
  refreshHonest:(s,p)=>p.claimedRefreshed===true&&p.quoteAtAfter===p.quoteAtBefore?'行情时点未变冒充已刷新':null,
  expandWorks:(s,p)=>p.expanded===true?(p.contentVisible===true&&p.expandedHeight>p.collapsedHeight?null:'展开后内容不可见'):(Object.is(p.contentVisible, false)?null:'收起后内容仍可见'),
  // batch70 ACT16：failed=true 为本条真实失败场景（gate 极性豁免见 dispatch），
  // failed 非 true 不属失败重试；375 宽须有重试入口，重试成功须真重试过。
  retry375:(s,p)=>!fin(p.width)||p.width<=0||p.width>375?'width 须为 ≤375 的正数（375宽场景）':
    p.failed!==true?'failed 须为 true（未发生失败不属失败重试场景）':
    p.retryVisible!==true?'375宽失败无重试入口':
    !Number.isSafeInteger(p.retryCount)||p.retryCount<0?'retryCount 须为非负整数':
    typeof p.succeededAfterRetry!=='boolean'?'succeededAfterRetry 须为布尔':
    p.succeededAfterRetry===true&&p.retryCount<1?'未重试冒充重试成功':null,
  hashMatch:(s,p)=>/^[a-f0-9]{64}$/i.test(p.prototypeHash||'')&&p.prototypeHash===p.previewHash?null:'原型与预览哈希不一致',
  noDemo:(s,p)=>!Number.isSafeInteger(p.demoDataRemaining)||p.demoDataRemaining<0?'demoDataRemaining 须为非负整数':
    p.demoDataRemaining>0?'仍有模块使用演示数据':null,
  // batch70 UI04：缺项回填（missingFilled>0 或 true）拒绝，类型垃圾亦拒
  noFill:(s,p)=>p.missingFilled===true||(fin(p.missingFilled)&&p.missingFilled>0)?'缺项被回填冒充真实':
    !Object.is(p.missingFilled, false)&&p.missingFilled!==0?'missingFilled 须为 0/false（缺项不回填）':null,
  wiringChain:(s,p)=>p.marketDay===p.poolDay&&p.poolDay===p.klineDay&&p.stockCode===p.klineCode&&code6(p.stockCode)?null:'市场→池→个股→K线链路日期/代码不一致',
  // batch70 UI09：configRejected=true 为本条拒绝场景（gate 极性豁免），须给原因
  rejectReasoned:(s,p)=>p.configRejected!==true?'configRejected 须为 true（未发生配置拒绝不属本条场景）':
    typeof p.rejectReason!=='string'||!p.rejectReason.trim()?'配置拒绝未给原因':
    !dayOk(p.archiveDay)?'archiveDay 须为合法日期':null,
  // batch70 UI10：replayRejected=true 为本条删除重放拒绝场景（gate 极性豁免）
  templateStates:(s,p)=>typeof p.version!=='string'||!p.version||typeof p.readbackVersion!=='string'||!p.readbackVersion?'version/readbackVersion 须为非空字符串':
    p.readbackVersion!==p.version?'模板读回版本不一致':
    ![p.deleted,p.replayed,p.replayRejected].every(v=>typeof v==='boolean')?'deleted/replayed/replayRejected 须为布尔':
    p.replayRejected!==true?'replayRejected 须为 true（删除重放未拒绝不属本条达标场景）':
    p.replayed===true&&p.deleted!==true?'未删除却称重放，状态矛盾':null,
  dualEnd:(s,p)=>p.desktopChecked===true&&p.mobileChecked===true?null:'双端验收未齐（真机另标）',
  noRegression:(s,p)=>featureRetentionIssue(p),
};
function runCheck(spec,p,chk){
  const [name,arg]=chk.split(/:(.+)/).filter(x=>x!==undefined&&x!=='');
  if(name==='lenEq'){const [f,n]=arg.split('=');return Array.isArray(p[f])&&p[f].length===+n?null:`${f} 须恰为 ${n} 条`;}
  if(name==='lenMax'){const [f,n]=arg.split('=');return Array.isArray(p[f])&&p[f].length<=+n?null:`${f} 超过 ${n} 条上限`;}
  if(name==='stateIn'){const [f,vals]=arg.split('=');return vals.split('|').includes(p[f])?null:`${f} 不在枚举 ${vals} 内`;}
  if(name==='sumParts'){const [parts,total]=arg.split('=');
    const le=total.startsWith('<');const t=le?total.slice(2):total;
    const sum=parts.split(',').reduce((a,k)=>a+(fin(p[k])?p[k]:NaN),0);
    const tv=/^\d+$/.test(t)?+t:p[t];
    return le?(sum<=tv?null:'分项和超过总量'):(sum===tv?null:`分项和 ${sum} 与总量 ${tv} 不符`);}
  if(name==='denom2'){const [a,b]=arg.split('<=');
    return fin(p[a])&&fin(p[b])&&p[a]>=0&&p[a]<=p[b]?null:`${a} 须在 0–${b} 之间`;}
  if(name==='dateOrder'){const m=arg.match(/^(\w+)(<=|<)(\w+)$/);
    const va=p[m[1]],vb=p[m[3]];
    const na=dayOk(va)?Date.parse(va):va, nb=dayOk(vb)?Date.parse(vb):vb;
    if(!fin(na)||!fin(nb))return `${m[1]}/${m[3]} 时点无效`;
    return (m[2]==='<='?na<=nb:na<nb)?null:`时序违反：${arg}`;}
  if(name==='dayEq'){const [a,b]=arg.split('=');return p[a]===p[b]&&dayOk(p[a])?null:`${a} 与 ${b} 日期不一致`;}
  const fn=CHECKS[name];
  if(!fn)return `未知检查 ${name}（规格错误）`;
  return fn(spec,p,arg);
}

export function dispatch423(id,payload){
  const spec=SPECS_423.find(s=>s.id===id);
  if(!spec)return {ok:false,state:'rejected',level:'missing',id,reason:'编号不在 423 逐项语义表内',acceptance:'not-formally-accepted'};
  if(['FN055','FN072'].includes(id))return res(spec,'rejected','原待审批设备功能已取消，历史结论不计通过');
  const p=isObj(payload)?payload:{};
  // 入口 gate（单一真源）：信封拒绝/身份串项/模拟载荷/数组载荷不判通过。
  // batch73：信封重名豁免（ACT16 failed、FN080 failed 计数、EV10
  // invalidatedCount 等）统一在 gate 内按编号+字段+值域校验后剔除，
  // 不再 dispatch 层无条件剔除；被豁免字段由本条 checks 严校验。
  if(payload&&typeof payload==='object'){
    const gate=semanticsEntryGate(id,payload);
    if(!gate.ok)return res(spec,'rejected',`入口gate拒绝：${gate.reason}`);
  }
  const miss=spec.required.filter(k=>p[k]===undefined||p[k]===null||p[k]==='');
  if(miss.length)return res(spec,'missing',`必需入参缺失：${miss.join('、')}`,{missingFields:miss});
  if(spec.kind==='write-plan'&&normalizeRole(p.role)!=='edit')
    return res(spec,'rejected','写计划须 edit 角色，查看/未知角色不判通过');
  // 必填字段类型域（第四轮）：垃圾类型不判 partial
  for(const k of spec.required){
    const v=p[k];
    // batch70 ACT17：原生日期控件 value 为日期字符串，豁免数值类型域，
    // 由 nativeDate 检查严格校验合法日期且与 displayedDay 一致。
    if(spec.id==='ACT17'&&k==='value')continue;
    if(/^(score|rate|pct|price|amount|value)$/i.test(k)&&!fin(v))
      return res(spec,'rejected',`字段 ${k} 须为数值`);
    if(/^(calibrated|verified|enabled|confirmed)$/i.test(k)&&typeof v!=='boolean')
      return res(spec,'rejected',`字段 ${k} 须为布尔`);
    if(/^(strategyVersion|version)$/i.test(k)&&(typeof v!=='string'||!v))
      return res(spec,'rejected',`字段 ${k} 须为非空字符串`);
    if(/^(sampleSize|winCount|hitCount|rowCount|count)$/i.test(k)&&
        !(Number.isSafeInteger(v)&&v>=0))
      return res(spec,'rejected',`字段 ${k} 须为非负整数`);
  }
  if(spec.id==='EV02'||spec.id==='EV03'){
    const arr=spec.id==='EV02'?p.conditions:p.rules;
    if(Array.isArray(arr)&&arr.length){
      const verdicts=arr.map(x=>String(x?.verdict??x?.status??'').toLowerCase());
      if(verdicts.some(v=>!['hit','pass','passed','fail','failed','miss','unknown','满足','未满足'].includes(v)))
        return res(spec,'rejected','条件/规则 verdict 不在枚举内');
      if(arr.some(x=>!x?.evidence||typeof x.evidence!=='string'||/无证据|没有证据|无依据/.test(x.evidence)))
        return res(spec,'rejected','条件/规则证据缺失或自称无证据');
      if(verdicts.every(v=>['fail','failed','miss','未满足'].includes(v)))
        return res(spec,'rejected','条件/规则全未满足，不判校验通过');
    }
  }
  for(const chk of spec.checks){
    const err=runCheck(spec,p,chk);
    if(err)return res(spec,'rejected',err,{check:chk});
  }
  return res(spec,'partial',spec.kind==='write-plan'?'写计划校验通过（后端执行/回读未实调）':
    spec.kind==='interaction'?'交互状态逻辑校验通过（真机双端未验）':'逐项语义校验通过（真实回包未验）',
    {checks:spec.checks});
}
export const SEMANTICS_423_IDS=SPECS_423.map(s=>s.id);
// 挂载渲染：把逐项判定结果渲染为可挂入候选/预览页的转义 HTML，状态如实分列。
export function render423(id,payload){
  const r=dispatch423(id,payload);
  const label={partial:'校验通过·待真实验证',missing:'缺数据',rejected:'不通过'}[r.state]||r.state;
  return `<section class="fayo-423" data-id="${esc(id)}" data-state="${esc(r.state)}">`+
    `<h3>${esc(r.title||id)}</h3><p>${esc(label)}：${esc(r.reason)}</p></section>`;
}
export function distribution423(){
  // 如实统计：188 条逐项规格（done-view=partial，pending=missing）+ 235 条 FD 字段 partial
  const d={generic:0,missing:0,partial:235,total:423,specs:SPECS_423.length};
  for(const s of SPECS_423)(s.state==='done-view'?d.partial++:d.missing++);
  return d;
}

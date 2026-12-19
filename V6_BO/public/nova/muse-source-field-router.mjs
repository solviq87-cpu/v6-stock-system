// 行情分字段分场景多源互补路由（任务A，2026-12-19）。接线实况
// （2026-12-19 中央集成7核查）：hub 仅 import+re-export 本模块与
// core-bridge，候选页/正式入口无生产调用点，core-chain/pipeline
// 不直接引用本模块——登记/转出口不等于已接通取数，不得计签收。
// 依据：docs/validation/fayo-market-source-wave2/3/4-20261219.md、
// fayo-market-source-matrix-20261219.md 及 muse-source-* 适配器头注口径。
// 本模块不取数、不联网、不保存 Key，只做注册表与路由判定：
// 1) 单项可用纳入：某源只要有一个字段在某场景可用即纳入该字段路由，
//    不因缺主力/缺批量/缺五档等其他字段被整体淘汰。
// 2) 重点股/日级不淘汰：只够重点股（≤50只）或只够日级/盘后的源，
//    在全市场/盘中场景下只标 retainedNotForScenario（保留、非淘汰），
//    在其适用场景仍正常参与路由。
// 3) 同上游通道备份标注：同 upstreamFamily 的备源标
//    backupType='same-upstream-channel'、independent=false，
//    不计入独立备份；上游未披露者 independence='unproven'，同样不计。
// 4) 自算涨速/异动标注 calculated：kind 强制 'calculated' 并带窗口要求，
//    不得冒充厂商/原生涨速异动；厂商涨速窗口未标定者降级补充并警告。
// 5) 主力只接受口径明确源：须同时明确主力定义（如主力=超大+大）、
//    单位、粒度（日级/分钟/实时）；外盘/委差/s_pk/ETF申赎/热度等
//    proxy 一律拒绝冒充主力；口径未公开（如通达信 Zjl_HB）只登记
//    待对账候选，不进可用路由。主力恒为厂商分档计算，非交易所原生。
// 缺失/待验证如实标注：pending（待本人 Key/登录/盘中验）不冒充已接通，
// 无 ready 源时 primary=null，只给 pendingPrimary 候选。

// 中央集成判定真源：源探针回包拒绝信封（ok=false/status=error
// 等）不计 healthy，防拒绝回包被路由当可用源分发。
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

export const ROUTER_FIELDS = Object.freeze({
  quote: {label: '报价', note: '最新价/涨跌幅/量额/时点'},
  orderBook5: {label: '五档', note: '买卖五档价量（量单位须按源标注股/手）'},
  riseSpeed: {label: '涨速', note: '自算须标窗口；厂商值须标窗口是否标定'},
  mainForce: {label: '主力', note: '厂商按单大小分档计算，非交易所原生；口径明确才接受'},
  stockAnomaly: {label: '个股异动', note: '厂商异动事件或自算扫描（calculated）'},
  boardAnomaly: {label: '板块异动', note: '厂商板块异动或快照自算（calculated）'},
  sector: {label: '板块', note: '板块涨跌/领涨/成分数；无时点须降级'},
  batch: {label: '批量', note: '全市场批量能力（分片/分页/额度测算）'},
  daily: {label: '日级', note: '日K/日级资金/盘后披露，防未来函数'},
  focus: {label: '重点股深度', note: '重点股五档/逐笔/订阅/低频备用'},
});

export const ROUTER_SCENARIOS = Object.freeze({
  'full-market-10m': {label: '全市场10分钟一轮', symbolScope: 'full'},
  'focus-5-10s': {label: '重点股5–10秒', symbolScope: 'focus'},
  'decision-15s': {label: '决策15秒新鲜度', symbolScope: 'focus'},
  'sector-watch': {label: '板块盯盘', symbolScope: 'sector'},
  'daily-postclose': {label: '日级/盘后', symbolScope: 'daily'},
  'crosscheck': {label: '交叉校验', symbolScope: 'any'},
});

// capability 简写：role=primary|supplement|focus-only|daily-only|crosscheck-only|
// candidate-pending-caliber|proxy-rejected|locked|unavailable
// kind=native|vendor-calculated|calculated|estimated|proxy
// readiness 在源级：ready|ready-with-risk|pending-owner|pending-intraday|daily-ready
const c = (role, kind, scenarios, extra = {}) =>
  Object.freeze({role, kind, scenarios: Object.freeze([...scenarios]), ...extra});
const FM = 'full-market-10m', FO = 'focus-5-10s', DE = 'decision-15s',
  SW = 'sector-watch', DA = 'daily-postclose', XC = 'crosscheck';

export const FIELD_SOURCE_REGISTRY = Object.freeze([
  {id: 'tencent', label: '腾讯免费链', upstreamFamily: 'tencent',
    channel: 'web.sqt.gtimg.cn/utf8 批量报价+分时/分钟K', independence: 'independent',
    readiness: 'ready', adapter: 'muse-source-tencent-extra.mjs',
    evidence: 'wave2实测:800代码/请求,推荐200/片;北交所报价分时正常,分钟K空',
    capabilities: {
      // SW:板块盯盘须领涨/指数报价,同批量报价通道(pt板块代码同通道)
      quote: c('primary', 'native', [FM, FO, DE, SW, XC], {rank: 1, batchMax: 200}),
      orderBook5: c('primary', 'native', [FO, DE, XC], {rank: 1, note: '量=手'}),
      riseSpeed: c('primary', 'calculated', [FM, FO, DE], {rank: 1,
        window: '1/3/5分钟自算', note: '快照/分时差分,经muse-source-speed-anomaly'}),
      stockAnomaly: c('supplement', 'calculated', [FM, FO, DE], {rank: 3,
        window: '快照差分阈值', note: '发现与15秒确认分离'}),
      sector: c('supplement', 'native', [SW, XC], {rank: 4,
        note: 'pt板块代码同通道报价;排行/成分未验'}),
      batch: c('primary', 'native', [FM, XC], {rank: 1, batchMax: 200}),
      daily: c('supplement', 'native', [DA, XC], {rank: 5}),
      focus: c('primary', 'native', [FO, DE, XC], {rank: 1, note: '五档+分时'}),
      mainForce: c('proxy-rejected', 'proxy', [], {rank: 99,
        note: 'ff_已证伪;外盘/委差/s_pk仅proxy,禁止命名主力'}),
    }},
  {id: 'sina', label: '新浪免费链', upstreamFamily: 'sina',
    channel: 'hq.sinajs.cn 报价+Market_Center榜单+49行业', independence: 'independent',
    readiness: 'ready', adapter: 'muse-source-sina-extra.mjs',
    evidence: 'wave2实测:hq批量600只全量,自设500/片;榜单100/页;分钟主力证伪',
    capabilities: {
      quote: c('primary', 'native', [FM, FO, DE, SW, XC], {rank: 2, batchMax: 500}),
      orderBook5: c('primary', 'native', [FO, DE, XC], {rank: 2, note: '量=股'}),
      riseSpeed: c('supplement', 'calculated', [FO, DE], {rank: 2,
        window: '双快照差分自算', note: '无源涨速字段;sort=speed静默回退假榜单已设防'}),
      stockAnomaly: c('supplement', 'calculated', [FM, FO], {rank: 4,
        window: '双快照差分', note: '无异动字段,只能派生'}),
      sector: c('primary', 'native', [SW, FM, XC], {rank: 2,
        note: '49行业无日期无时刻,须降级;成分ticktime推断时点须标inferred'}),
      batch: c('primary', 'native', [FM], {rank: 2, batchMax: 500,
        note: '榜单分页100/页约56页;报价批量与榜单分页分开'}),
      mainForce: c('daily-only', 'vendor-calculated', [DA, XC], {rank: 2,
        caliberExplicit: true, granularity: 'daily', unit: 'yuan',
        definition: '主力=超大(r0)+大单(派生),日级MoneyFlow;中/小单无此源,分档阈值厂商未公开',
        note: '仅日级;聚合快照无时点且滞后,禁止当分钟/实时主力'}),
      daily: c('supplement', 'native', [DA, XC], {rank: 4, note: '5/30/60日K(背景口径)'}),
      focus: c('supplement', 'native', [FO, DE], {rank: 3}),
    }},
  {id: 'eastmoney', label: '东方财富公开接口', upstreamFamily: 'eastmoney',
    channel: 'push2/push2his/push2ex', independence: 'independent',
    readiness: 'ready-with-risk', adapter: 'muse-source-eastmoney.mjs',
    evidence: 'wave2:push2曾502熔断不绕镜像;push2ex个股/板块异动实测;push2his日主力闭合',
    capabilities: {
      quote: c('supplement', 'native', [FM, XC], {rank: 3,
        note: 'push2 IP风控,不作唯一源;clist分页未实测'}),
      orderBook5: c('supplement', 'native', [FO, XC], {rank: 4, note: 'push2风控'}),
      riseSpeed: c('supplement', 'vendor-calculated', [FM, XC], {rank: 4,
        window: 'f22窗口未标定', windowCalibrated: false,
        note: '窗口未标定强制标注,不进决策主链'}),
      mainForce: c('primary', 'vendor-calculated', [FM, FO, DE, DA, XC], {rank: 1,
        caliberExplicit: true, granularity: 'minute+daily', unit: 'yuan',
        definition: '主力=超大+大,四档厂商分档(超大>=100万/大20-100万/中4-20万/小<4万,厂商口径)',
        note: 'IP风控时熔断如实报不可用,不冒充;分钟/日级粒度严格分离'}),
      stockAnomaly: c('primary', 'vendor-calculated', [FM, FO, DE, XC], {rank: 1,
        note: 'push2ex须ut,无日期字段;未知类型码不臆测'}),
      boardAnomaly: c('primary', 'vendor-calculated', [SW, FM], {rank: 1,
        note: '须分页参数,dt带时点;zjl=万元已对账(2026-12-19与clist f62十二板块吻合,x10000转元,冲突守卫剥离元值)'}),
      sector: c('primary', 'native', [SW, FM, XC], {rank: 1, note: 'clist板块'}),
      batch: c('supplement', 'native', [FM], {rank: 3, note: 'clist分页,风控熔断'}),
      daily: c('supplement', 'vendor-calculated', [DA, XC], {rank: 3,
        note: 'push2his日主力四档;涨停六池落库'}),
      focus: c('supplement', 'native', [FO], {rank: 4}),
    }},
  {id: 'eastmoney-myquant', label: '东财掘金MyQuant免费版', upstreamFamily: 'eastmoney',
    channel: 'Windows终端+token订阅', independence: 'same-upstream',
    readiness: 'pending-owner', adapter: null,
    evidence: 'wave2:免费50标的tick约3秒推;同族上游不算独立,授权版东财备份候选',
    capabilities: {
      quote: c('focus-only', 'native', [FO, DE, XC], {rank: 2, maxSymbols: 50}),
      focus: c('focus-only', 'native', [FO, DE], {rank: 2, maxSymbols: 50,
        note: '重点股授权通道,补push2风控;与东财同上游'}),
      riseSpeed: c('focus-only', 'calculated', [FO, DE], {rank: 2, maxSymbols: 50,
        window: 'tick序列自算'}),
      stockAnomaly: c('focus-only', 'calculated', [FO, DE], {rank: 2, maxSymbols: 50,
        window: 'tick扫描自算'}),
    }},
  {id: 'eastmoney-miaoxiang-mcp', label: '东财妙想MCP', upstreamFamily: 'eastmoney',
    channel: 'MCP(Choice)', independence: 'same-upstream',
    readiness: 'pending-owner', adapter: 'muse-source-mcp.mjs',
    evidence: 'wave4:单次500只,积分扣费,免费额度未公开;同源不算独立',
    capabilities: {
      quote: c('crosscheck-only', 'vendor-calculated', [XC, DA], {rank: 6, batchMax: 500}),
      daily: c('crosscheck-only', 'vendor-calculated', [DA, XC], {rank: 6}),
    }},
  {id: 'akshare-eastmoney-wrapper', label: 'AkShare/efinance等封装', upstreamFamily: 'eastmoney',
    channel: '开源封装层', independence: 'same-upstream',
    readiness: 'ready-with-risk', adapter: null,
    evidence: 'wave2/3:同上游封装非新源,六个封装拿到同一东财数=一票,互证无效',
    capabilities: {
      quote: c('supplement', 'native', [XC], {rank: 7, note: '仅通道备份,不算独立源'}),
      mainForce: c('supplement', 'vendor-calculated', [XC], {rank: 7,
        caliberExplicit: true, granularity: 'minute+daily', unit: 'yuan',
        definition: '同东财四档口径(封装转发)',
        note: '同上游通道备份,不得与东财互证'}),
      sector: c('supplement', 'native', [XC], {rank: 7}),
    }},
  {id: 'fuyao-ths', label: '同花顺扶摇Financial-API', upstreamFamily: 'ths',
    channel: '官方REST+本人Key', independence: 'independent',
    readiness: 'pending-owner', adapter: 'muse-source-fuyao.mjs',
    evidence: 'wave2:官方免费Key,额度/批量上限未公布;主力/分钟/tick锁定code2004;快照无五档',
    capabilities: {
      quote: c('supplement', 'vendor-calculated', [FM, XC], {rank: 4,
        note: '快照延迟/批量待本人Key盘中验'}),
      stockAnomaly: c('primary', 'vendor-calculated', [FM, FO, XC], {rank: 2,
        note: '个股异动可用;涨停池封单额/连板厂商计算'}),
      sector: c('supplement', 'vendor-calculated', [SW, XC], {rank: 3,
        note: '板块快照;无板块异动专用接口'}),
      boardAnomaly: c('supplement', 'calculated', [SW], {rank: 3,
        window: '连续板块快照自算', note: '不得冒充厂商板块异动'}),
      daily: c('supplement', 'vendor-calculated', [DA, XC], {rank: 2,
        note: '日K批量10/批;涨停池每日落库'}),
      batch: c('supplement', 'vendor-calculated', [FM], {rank: 4,
        note: '快照批量上限未公布,待验'}),
      mainForce: c('locked', 'vendor-calculated', [], {rank: 99,
        note: '主力分钟端内锁定code2004,不绕限制'}),
      orderBook5: c('unavailable', 'native', [], {rank: 99, note: '快照无五档'}),
    }},
  {id: 'ifind-mcp', label: '同花顺iFinD MCP试用', upstreamFamily: 'ths',
    channel: 'MCP试用2000次永久', independence: 'same-upstream',
    readiness: 'pending-owner', adapter: 'muse-source-mcp.mjs',
    evidence: 'wave4:试用2000次不刷新,主体<=10只;与扶摇同同花顺家族',
    capabilities: {
      quote: c('focus-only', 'vendor-calculated', [FO, XC], {rank: 5, maxSymbols: 10}),
      focus: c('focus-only', 'vendor-calculated', [FO, XC], {rank: 5, maxSymbols: 10,
        note: '重点股校验,不撑轮询'}),
      daily: c('crosscheck-only', 'vendor-calculated', [DA, XC], {rank: 5}),
    }},
  {id: 'tdx-tqcenter', label: '通达信tqcenter(客户端)', upstreamFamily: 'tdx',
    channel: 'Windows客户端在线登录', independence: 'independent',
    readiness: 'pending-owner', adapter: 'muse-source-tdx.mjs',
    evidence: 'wave2:Zangsu约5分钟窗样本反推+Zjl_HB万元口径未公开+FCAmo封单;批量上限未公布',
    capabilities: {
      quote: c('supplement', 'native', [FM, FO, XC], {rank: 5, batchMax: 200,
        note: 'chunk200为自设保守值非官方上限'}),
      riseSpeed: c('supplement', 'vendor-calculated', [FM, FO, XC], {rank: 3,
        window: 'Zangsu约5分钟窗(样本反推)', windowCalibrated: false,
        note: '厂商计算,窗口待盘中标定'}),
      sector: c('supplement', 'native', [SW, XC], {rank: 5, note: '板块涨停家数'}),
      batch: c('supplement', 'native', [FM], {rank: 5, batchMax: 200,
        note: '上限待验'}),
      focus: c('supplement', 'native', [FO], {rank: 5}),
      mainForce: c('candidate-pending-caliber', 'vendor-calculated', [], {rank: 90,
        caliberExplicit: false, granularity: 'realtime', unit: 'wan-yuan',
        definition: null,
        note: 'Zjl_HB主力口径未公开,无四档分解;对账前不接受为口径明确主力'}),
    }},
  {id: 'tdx-aidata', label: '通达信TdxAiData(积分)', upstreamFamily: 'tdx',
    channel: '商城Key按用量扣积分', independence: 'same-upstream',
    readiness: 'pending-owner', adapter: 'muse-source-tdx.mjs',
    evidence: 'wave2:官方扣费表未公布,第三方约1分/批量次;与tqcenter同上游不同通道',
    capabilities: {
      quote: c('supplement', 'native', [FM, FO, XC], {rank: 6, batchMax: 200}),
      riseSpeed: c('supplement', 'vendor-calculated', [XC], {rank: 5,
        window: 'Zangsu约5分钟窗(样本反推)', windowCalibrated: false}),
      batch: c('supplement', 'native', [FM, XC], {rank: 6, batchMax: 200,
        note: '脱离客户端通道备份,同上游不算独立'}),
      mainForce: c('candidate-pending-caliber', 'vendor-calculated', [], {rank: 91,
        caliberExplicit: false, granularity: 'realtime', unit: 'wan-yuan',
        definition: null, note: '同Zjl_HB口径未公开,不接受'}),
    }},
  {id: 'futu-opend', label: '富途OpenD', upstreamFamily: 'futu',
    channel: '境内IP登录LV1订阅/快照', independence: 'independent',
    readiness: 'pending-owner', adapter: 'muse-source-futu.mjs',
    evidence: 'wave2:境内LV1免费,订阅100额度(三类型仅33股),快照60次/30秒;待家里Windows境内登录验',
    capabilities: {
      quote: c('focus-only', 'native', [FO, DE, XC], {rank: 3, maxSymbols: 100,
        note: '快照批量400未官方核实'}),
      orderBook5: c('focus-only', 'native', [FO, DE, XC], {rank: 3, maxSymbols: 33,
        note: '五档订阅占额度,量=股'}),
      riseSpeed: c('focus-only', 'calculated', [FO, DE], {rank: 3, maxSymbols: 100,
        window: '报价序列自算'}),
      stockAnomaly: c('focus-only', 'calculated', [FO, DE], {rank: 3, maxSymbols: 100,
        window: '逐笔/报价扫描自算', note: '大单阈值调用方给,不自创'}),
      boardAnomaly: c('focus-only', 'calculated', [SW], {rank: 4,
        window: '板块快照涨跌家数自算', note: '无专用异动推送'}),
      sector: c('supplement', 'native', [SW, XC], {rank: 6, note: '成分静态+涨跌家数'}),
      mainForce: c('focus-only', 'vendor-calculated', [FO, DE, XC], {rank: 2,
        caliberExplicit: true, granularity: 'realtime', unit: 'yuan', maxSymbols: 100,
        definition: '主力=特大单+大单(富途厂商分档,阈值未公开),恒等式可复算',
        note: '单只四档;与东财阈值不同不可互换,只比方向量级;待登录实测'}),
      focus: c('focus-only', 'native', [FO, DE], {rank: 3, maxSymbols: 100,
        note: '逐笔+五档订阅,重点股深度'}),
      batch: c('unavailable', 'native', [], {rank: 99,
        note: '订阅额度100撑不起全市场,不淘汰其重点股价值'}),
    }},
  {id: 'efunds-indexhub', label: '易方达指数直通车', upstreamFamily: 'efunds',
    channel: '微信小程序申请Key,500次/日', independence: 'independent',
    readiness: 'pending-owner', adapter: 'muse-source-efunds-indexhub.mjs',
    evidence: 'wave4:批量最新价/涨跌幅/行情时间;50只60秒刷新240次/日可行,15秒超额',
    capabilities: {
      quote: c('focus-only', 'native', [FO, XC], {rank: 4, maxSymbols: 50,
        note: '低频备用,非5-10秒主链'}),
      focus: c('focus-only', 'native', [FO, XC], {rank: 4, maxSymbols: 50}),
      mainForce: c('unavailable', 'native', [], {rank: 99, note: '官方未公开主力/涨速/异动'}),
    }},
  {id: 'openbox-mcp', label: '开合OpenBox MCP', upstreamFamily: 'openbox-undisclosed',
    channel: 'MCP免费1000积分/天,报价200只/次', independence: 'unproven',
    readiness: 'pending-owner', adapter: 'muse-source-mcp.mjs',
    evidence: 'wave4:全市场10分钟测算672积分/天;上游未披露须本人注册实测;主力估算为会员工具',
    capabilities: {
      quote: c('supplement', 'vendor-calculated', [FM, XC], {rank: 6, batchMax: 200,
        note: '上游未披露,不计独立备份'}),
      batch: c('supplement', 'vendor-calculated', [FM, XC], {rank: 6, batchMax: 200}),
      mainForce: c('locked', 'vendor-calculated', [], {rank: 99,
        note: '主力资金估算会员工具,免费档403;估算口径亦不接受冒充'}),
    }},
  {id: 'alltick-itick-focus', label: 'AllTick/iTick免费档', upstreamFamily: 'tick-vendor-undisclosed',
    channel: '注册Key,免费3-5只订阅', independence: 'unproven',
    readiness: 'pending-owner', adapter: null,
    evidence: 'wave3:真实时五档逐笔但免费仅3-5只;无主力/涨速字段,涨速自算',
    capabilities: {
      quote: c('focus-only', 'native', [FO, XC], {rank: 6, maxSymbols: 5}),
      orderBook5: c('focus-only', 'native', [FO, XC], {rank: 5, maxSymbols: 5}),
      riseSpeed: c('focus-only', 'calculated', [FO, XC], {rank: 4, maxSymbols: 5,
        window: 'tick/报价自算'}),
      focus: c('focus-only', 'native', [FO, XC], {rank: 6, maxSymbols: 5,
        note: '重点股独立交叉校验候选,不淘汰'}),
    }},
  {id: 'self-calc-engine', label: '自算涨速异动引擎', upstreamFamily: 'self-calculated',
    channel: '腾讯/新浪序列输入本地自算', independence: 'unproven',
    readiness: 'ready', adapter: 'muse-source-speed-anomaly.mjs',
    evidence: 'wave2:1/3/5分钟涨速/放量/突破,发现与15秒确认分离;输入源决定独立性',
    capabilities: {
      riseSpeed: c('primary', 'calculated', [FM, FO, DE, XC], {rank: 1,
        window: '1/3/5分钟', note: 'calculated,窗口与实际跨度必须标注'}),
      stockAnomaly: c('supplement', 'calculated', [FM, FO, DE, XC], {rank: 3,
        window: '放量/突破/涨速阈值', note: 'calculated,非厂商异动'}),
      boardAnomaly: c('supplement', 'calculated', [SW], {rank: 3,
        window: '板块快照聚合', note: '经muse-source-sector-anomaly,异源冲突不合并'}),
      mainForce: c('proxy-rejected', 'proxy', [], {rank: 99,
        note: '自算引擎不产主力,禁止用涨速/放量冒充主力'}),
    }},
  {id: 'sector-aggregator', label: '板块异动聚合层', upstreamFamily: 'aggregator',
    channel: '新浪/东财/扶摇已归一记录聚合', independence: 'unproven',
    readiness: 'ready', adapter: 'muse-source-sector-anomaly.mjs',
    evidence: 'wave2:异源冲突不合并,无时点降级,冲突指标退出排名',
    capabilities: {
      sector: c('primary', 'calculated', [SW], {rank: 1,
        note: '聚合共识为中位数并附离散度,非新上游'}),
      boardAnomaly: c('primary', 'calculated', [SW], {rank: 2,
        window: '阈值事件(展示口径)', note: 'calculated聚合,冲突不发异动事件'}),
    }},
  {id: 'baostock', label: 'BaoStock', upstreamFamily: 'baostock',
    channel: '自有服务盘后历史', independence: 'independent',
    readiness: 'daily-ready', adapter: null,
    evidence: 'wave1/2:日线/历史5分钟,盘后校验;无盘中报价五档主力涨速',
    capabilities: {
      daily: c('primary', 'native', [DA, XC], {rank: 1, note: '日级不淘汰'}),
      batch: c('daily-only', 'native', [DA], {rank: 2, note: '按日全市场,非盘中批量'}),
    }},
  {id: 'exchange-official-web', label: '交易所/巨潮/中证官网', upstreamFamily: 'exchange-official',
    channel: '官网公开JSON单只/单页', independence: 'independent',
    readiness: 'daily-ready', adapter: 'muse-source-exchange.mjs',
    evidence: 'wave2:无个人免费实时授权;上交所单只快照抽查/深交所日K/中证日级/巨潮公告线索',
    capabilities: {
      quote: c('crosscheck-only', 'native', [XC], {rank: 8, maxSymbols: 1,
        note: '单只抽查,禁止逐只扫全市场'}),
      orderBook5: c('crosscheck-only', 'native', [XC], {rank: 6, maxSymbols: 1,
        note: '上交所snap买五卖五,量单位未标注原样保留'}),
      daily: c('primary', 'native', [DA, XC], {rank: 2}),
    }},
  {id: 'official-daily-disclosure', label: '官方日频披露(两融/龙虎榜等)', upstreamFamily: 'official-disclosure',
    channel: '盘前/盘后披露三时点守卫', independence: 'independent',
    readiness: 'daily-ready', adapter: 'muse-source-official-daily.mjs',
    evidence: 'wave3:tradeDate/disclosureTs/availableTs防未来函数;北向实时净流入已取消拒绝',
    capabilities: {
      daily: c('primary', 'native', [DA], {rank: 1,
        note: '日级资金/风险层;不得提前使用,不得冒充盘中主力'}),
      mainForce: c('proxy-rejected', 'proxy', [], {rank: 99,
        note: '龙虎榜/两融/北向盘后不是盘中主力净流入'}),
    }},
  {id: 'easytick-nokey', label: 'EasyTick免Key体验档', upstreamFamily: 'easytick-undisclosed',
    channel: '整篮子快照10次/天', independence: 'unproven',
    readiness: 'pending-intraday', adapter: 'muse-source-easytick-guard.mjs',
    evidence: 'wave4:全A快照10次/天仅收盘校验,上游未公开;无主力涨速异动',
    capabilities: {
      quote: c('crosscheck-only', 'native', [XC, DA], {rank: 7,
        note: '收盘后交叉校验,不进盘中主链'}),
      daily: c('crosscheck-only', 'native', [DA, XC], {rank: 7}),
      batch: c('daily-only', 'native', [DA, XC], {rank: 7,
        note: '整篮子但10次/天,非盘中批量'}),
    }},
  {id: 'lianban-ccby', label: '连板网复盘(CC BY 4.0)', upstreamFamily: 'lianban-aggregate',
    channel: 'MCP/opendata盘后复盘,只收已取得行不抓取', independence: 'unproven',
    readiness: 'pending-owner', adapter: 'muse-source-wave6.mjs',
    evidence: 'wave6:CC BY 4.0免费商用须署名;涨停复盘/连板梯队/题材/龙虎榜;opendata字段范围与连板口径未验',
    capabilities: {
      daily: c('supplement', 'vendor-calculated', [DA, XC], {rank: 6,
        note: '盘后复盘聚合,展示强制署名数据来源连板网;二次聚合不计独立备份,字段未验前pending不分发'}),
      sector: c('daily-only', 'vendor-calculated', [DA, XC], {rank: 8,
        note: '题材/主线板块盘后口径,非盘中板块行情'}),
    }},
  {id: 'ashareapi-cloud-plugin', label: 'ashareapi云插件免费端点', upstreamFamily: 'ashareapi-undisclosed',
    channel: '云插件匿名端点', independence: 'unproven',
    readiness: 'daily-ready', adapter: 'muse-source-cloud.mjs',
    evidence: 'wave4:实测日级序列非盘中快照,source=multi上游不透明;主力在付费端点不调用',
    capabilities: {
      quote: c('daily-only', 'native', [DA, XC], {rank: 8, note: '日级旁证'}),
      daily: c('supplement', 'native', [DA, XC], {rank: 8}),
      mainForce: c('locked', 'vendor-calculated', [], {rank: 99,
        note: '付费端点不调用;上游不透明口径未明'}),
    }},
  {id: 'etf-index-calculated', label: 'ETF/指数成分自算层', upstreamFamily: 'etf-index',
    channel: '成分权重快照x已有批量行情', independence: 'unproven',
    readiness: 'ready', adapter: 'muse-source-etfindex.mjs',
    evidence: 'wave4:指数贡献/折溢价/PCF复算calculated;份额净申购estimated盘后代理',
    capabilities: {
      sector: c('supplement', 'calculated', [SW, DA], {rank: 7,
        note: '成分贡献/宽度自算,非官方指数'}),
      daily: c('supplement', 'estimated', [DA], {rank: 9,
        note: 'ETF份额净申购盘后代理,标estimated'}),
      mainForce: c('proxy-rejected', 'proxy', [], {rank: 99,
        note: 'ETF净申购是资金代理,严禁归因主力/持有人'}),
    }},
  {id: 'asia-linkage-daily', label: '亚洲联动日终层', upstreamFamily: 'asia-official',
    channel: '台交所OpenAPI/Frankfurter日参考', independence: 'independent',
    readiness: 'daily-ready', adapter: 'muse-source-asia-linkage.mjs',
    evidence: 'wave4:免费仅日终/日参考;港交所延时>=15分需牌照,A50实时收费',
    capabilities: {
      daily: c('crosscheck-only', 'native', [DA, XC], {rank: 10,
        note: 'A股ETF日终/汇率日参考,非CNH实时'}),
    }},
  {id: 'bondcb-reuse', label: '转债/REITs复用报价层', upstreamFamily: 'tencent',
    channel: '复用腾讯/新浪/东财报价+自算溢价', independence: 'same-upstream',
    readiness: 'ready', adapter: 'muse-source-bondcb.mjs',
    evidence: 'wave4:集思录禁止抓取;溢价/双低自算computed,国债曲线官方日频',
    capabilities: {
      quote: c('supplement', 'calculated', [XC, DA], {rank: 9,
        note: '转债/REITs价格复用既有上游,同上游不算新源'}),
      daily: c('supplement', 'native', [DA], {rank: 11, note: '国债收益率日频收盘'}),
    }},
  {id: 'altdata-evidence', label: '另类数据证据层', upstreamFamily: 'altdata',
    channel: 'GDELT/天气/卫星等官方免费+热榜人工导入', independence: 'independent',
    readiness: 'ready', evidenceOnly: true, adapter: 'muse-source-altdata.mjs',
    evidence: 'wave4:只能作证据加权,永不冒充行情/主力/涨速/异动,不单独触发信号',
    capabilities: {
      mainForce: c('proxy-rejected', 'proxy', [], {rank: 99, note: '热度不是主力'}),
      riseSpeed: c('proxy-rejected', 'proxy', [], {rank: 99, note: '另类不产涨速'}),
      stockAnomaly: c('proxy-rejected', 'proxy', [], {rank: 99,
        note: '热榜价格字段剥离,异动回行情源核对'}),
    }},
]);

// 明确排除/不进路由（保留登记防重复挖掘；不因单项字段诱人而破例）
export const EXCLUDED_SOURCES = Object.freeze([
  {id: 'thsdk', reason: '无LICENSE+二进制不可审计+内嵌账号;待批准隔离验证,不运行不进生产'},
  {id: 'iwencai-cookie', reason: '需本人Cookie/绕反爬,无授权不接'},
  {id: 'jisilu', reason: '站方明示禁止抓取'},
  {id: 'xueqiu-token', reason: '需本人token进自动链路,凭证与授权风险不采用'},
  {id: 'tushare-paid', reason: '实时/主力/板块均积分付费,零新增费用排除;免费仅日线已有BaoStock覆盖'},
  {id: 'overseas-delayed', reason: '延时15-30分钟/仅日终,连全市场10分钟档都不达标'},
  {id: 'wudao-mcp-free', reason: '免费50次/天且09:15-10:30暂停,开盘段不可用,排除盘中'},
  {id: 'mootdx-pytdx', reason: '通达信TCP非授权协议,免费服务器多方报告返回空,不进生产主链'},
  {id: 'caixin-cls-unverified', reason: '财联社无官方API文档额度,商务询价候选,未证独立源'},
  {id: 'netease-feed-unverified', reason: '网易feed批量五档需国内出口复测,授权/时点未验'},
]);

const USABLE_ROLES = new Set(['primary', 'supplement', 'focus-only',
  'daily-only', 'crosscheck-only']);
const READY = new Set(['ready', 'ready-with-risk', 'daily-ready']);
const CALC_FIELDS = new Set(['riseSpeed', 'stockAnomaly', 'boardAnomaly']);

export function isUsableCapability(cap) {
  // batch92:畸形 cap 缺 scenarios 数组此前抛错，判不可用。
  return !!cap && USABLE_ROLES.has(cap.role)
    && Array.isArray(cap.scenarios) && cap.scenarios.length > 0;
}

// 主力门禁：口径明确才接受。proxy/锁定/口径未公开一律拒绝并给原因。
export function mainForceGate(cap) {
  if (!cap) return {accepted: false, reason: 'no-main-force-capability'};
  if (cap.kind === 'proxy' || cap.role === 'proxy-rejected')
    return {accepted: false, reason: 'proxy-not-main-force'};
  if (cap.role === 'locked') return {accepted: false, reason: 'main-force-locked-or-paid'};
  if (cap.role === 'candidate-pending-caliber' || cap.caliberExplicit !== true)
    return {accepted: false, reason: 'main-force-caliber-not-explicit'};
  if (!cap.definition || !cap.unit || !cap.granularity)
    return {accepted: false, reason: 'main-force-definition-unit-granularity-incomplete'};
  return {accepted: true, reason: null};
}

// 源保留判定：任一字段任一场景可用即保留（含仅重点股/仅日级/仅校验）。
export function evaluateSourceRetention(rawSource) {
  // batch92:null/非对象源此前读 .capabilities 抛错，降为无可用
  // 字段不保留。
  const source = rawSource && typeof rawSource === 'object'
    && !Array.isArray(rawSource) ? rawSource : {};
  const usableFields = Object.entries(
    source.capabilities && typeof source.capabilities === 'object'
      ? source.capabilities : {})
    .filter(([f, cap]) => isUsableCapability(cap) &&
      (f !== 'mainForce' || mainForceGate(cap).accepted))
    .map(([f]) => f);
  const allScen = usableFields.flatMap(f =>
    Array.isArray(source.capabilities[f].scenarios)
      ? source.capabilities[f].scenarios : []);
  const focusOnly = allScen.includes(FO) &&
    allScen.every(s => s === FO || s === XC);
  const dailyOnly = allScen.includes(DA) &&
    allScen.every(s => s === DA || s === XC);
  const crosscheckOnly = usableFields.length > 0 &&
    allScen.every(s => s === XC);
  const evidenceOnly = source.evidenceOnly === true;
  return {sourceId: source.id,
    retained: usableFields.length > 0 || evidenceOnly,
    usableFields, focusOnly, dailyOnly, crosscheckOnly, evidenceOnly,
    retainReason: usableFields.length ? (focusOnly ? 'focus-only-retained'
      : dailyOnly ? 'daily-only-retained'
      : crosscheckOnly ? 'crosscheck-only-retained'
      : 'multi-field-or-single-field-usable')
      : evidenceOnly ? 'evidence-only-retained-not-market-data'
      : 'no-usable-field'};
}

function annotateCandidate(source, field, cap, primaryFamily) {
  const sameUpstream = primaryFamily != null &&
    source.upstreamFamily === primaryFamily;
  // 独立性相对主源判定:与主源不同上游家族且上游已披露,即算独立备份;
  // 同家族的另一通道(如通达信积分通道)对异族主源独立、对本族主源不独立。
  const independent = !sameUpstream && source.independence !== 'unproven';
  return {
    sourceId: source.id, label: source.label, field,
    role: cap.role, kind: cap.kind,
    calculated: cap.kind === 'calculated',
    kindLabel: cap.kind === 'calculated' ? 'calculated(自算)'
      : cap.kind === 'vendor-calculated' ? 'vendor-calculated(厂商计算)'
      : cap.kind === 'estimated' ? 'estimated(估算)' : cap.kind,
    window: cap.window ?? null,
    windowCalibrated: cap.windowCalibrated ?? null,
    requiresWindowLabel: CALC_FIELDS.has(field) && cap.kind === 'calculated',
    readiness: source.readiness, readyNow: READY.has(source.readiness),
    upstreamFamily: source.upstreamFamily, channel: source.channel,
    independence: source.independence,
    sameUpstreamAsPrimary: sameUpstream,
    backupType: primaryFamily == null ? 'primary-candidate'
      : sameUpstream ? 'same-upstream-channel'
      : source.independence === 'unproven' ? 'unproven-upstream-backup'
      : 'independent-backup',
    countsAsIndependentBackup: primaryFamily != null && independent,
    batchMax: cap.batchMax ?? null, maxSymbols: cap.maxSymbols ?? null,
    definition: cap.definition ?? null, unit: cap.unit ?? null,
    granularity: cap.granularity ?? null,
    adapter: source.adapter ?? null, note: cap.note ?? null,
    evidence: source.evidence ?? null, rank: cap.rank ?? 50,
  };
}

// 分字段分场景路由。options: {scenario, symbolCount, healthySourceIds,
// registry(测试注入), includePending=true}
export function routeField(field, rawOptions = {}) {
  // batch92:options=null 此前解构抛错；registry 非数组抛错；
  // healthySourceIds 传字符串此前被 Set 拆成字符集静默全不健康。
  // 非法形态一律降默认/空健康集，如实走 pending 口径。
  const options = rawOptions && typeof rawOptions === 'object'
    && !Array.isArray(rawOptions) ? rawOptions : {};
  const {scenario = FM, symbolCount = null,
    includePending = true} = options;
  const healthySourceIds = Array.isArray(options.healthySourceIds)
    ? options.healthySourceIds.filter((x) => typeof x === 'string')
    : null;
  const registry = Array.isArray(options.registry)
    ? options.registry : FIELD_SOURCE_REGISTRY;
  if (!ROUTER_FIELDS[field]) throw new Error(`unknown-field:${field}`);
  if (!ROUTER_SCENARIOS[scenario]) throw new Error(`unknown-scenario:${scenario}`);
  const candidates = [], retainedNotForScenario = [], rejected = [];
  for (const source of registry) {
    const cap = source.capabilities?.[field];
    const retention = evaluateSourceRetention(source);
    if (!cap) {
      if (retention.retained) retainedNotForScenario.push(
        {sourceId: source.id, reason: 'field-not-provided-source-retained',
          usableFields: retention.usableFields});
      continue;
    }
    if (field === 'mainForce') {
      const gate = mainForceGate(cap);
      if (!gate.accepted) {
        rejected.push({sourceId: source.id, reason: gate.reason,
          note: cap.note ?? null, retained: retention.retained,
          usableFields: retention.usableFields});
        continue;
      }
    }
    if (!isUsableCapability(cap)) {
      rejected.push({sourceId: source.id,
        reason: cap.role === 'locked' ? 'locked-or-paid'
          : cap.role === 'proxy-rejected' ? 'proxy-not-accepted'
          : 'capability-unavailable',
        note: cap.note ?? null, retained: retention.retained,
        usableFields: retention.usableFields});
      continue;
    }
    if (!cap.scenarios.includes(scenario)) {
      retainedNotForScenario.push({sourceId: source.id,
        reason: cap.role === 'focus-only' ? 'focus-only-retained-not-eliminated'
          : cap.role === 'daily-only' ? 'daily-only-retained-not-eliminated'
          : 'not-for-this-scenario-source-retained',
        role: cap.role, scenarios: [...cap.scenarios],
        usableFields: retention.usableFields});
      continue;
    }
    if (symbolCount != null && cap.maxSymbols != null &&
        symbolCount > cap.maxSymbols) {
      retainedNotForScenario.push({sourceId: source.id,
        reason: 'capacity-exceeded-retained-for-smaller-scope',
        maxSymbols: cap.maxSymbols, symbolCount,
        usableFields: retention.usableFields});
      continue;
    }
    if (!includePending && !READY.has(source.readiness)) {
      retainedNotForScenario.push({sourceId: source.id,
        reason: 'pending-excluded-by-caller', readiness: source.readiness,
        usableFields: retention.usableFields});
      continue;
    }
    candidates.push({source, cap});
  }
  candidates.sort((a, b) =>
    (READY.has(b.source.readiness) - READY.has(a.source.readiness)) ||
    ((a.cap.rank ?? 50) - (b.cap.rank ?? 50)) ||
    a.source.id.localeCompare(b.source.id));
  const healthy = healthySourceIds ? new Set(healthySourceIds) : null;
  const primaryEntry = candidates.find(({source}) =>
    READY.has(source.readiness) && (!healthy || healthy.has(source.id)));
  const primaryFamily = primaryEntry?.source.upstreamFamily ??
    candidates[0]?.source.upstreamFamily ?? null;
  const annotated = candidates.map(({source, cap}, i) => ({
    ...annotateCandidate(source, field, cap,
      source === primaryEntry?.source || (!primaryEntry && i === 0)
        ? null : primaryFamily),
    healthyNow: healthy ? healthy.has(source.id) : null,
    ...(source === primaryEntry?.source
      ? {backupType: 'primary', countsAsIndependentBackup: false,
         sameUpstreamAsPrimary: false} : {}),
  }));
  const primary = annotated.find(x => x.sourceId === primaryEntry?.source.id) ?? null;
  const backups = annotated.filter(x => x !== primary);
  const warnings = [];
  if (!primary && annotated.length)
    warnings.push('no-ready-source-pending-verification-only');
  if (!annotated.length) warnings.push('no-usable-source-for-field-scenario');
  if (primary && !backups.some(x => x.countsAsIndependentBackup))
    warnings.push('no-independent-backup-same-or-unproven-upstream-only');
  if (annotated.some(x => x.windowCalibrated === false))
    warnings.push('vendor-speed-window-uncalibrated-label-required');
  if (field === 'mainForce' && annotated.length)
    warnings.push('main-force-vendor-calculated-not-exchange-native-cross-vendor-not-interchangeable');
  return {
    field, fieldLabel: ROUTER_FIELDS[field].label,
    scenario, scenarioLabel: ROUTER_SCENARIOS[scenario].label,
    status: primary ? 'ok' : annotated.length ? 'pending-only' : 'missing',
    primary, pendingPrimary: primary ? null : (annotated[0] ?? null),
    candidates: annotated, backups,
    independentBackups: backups.filter(x => x.countsAsIndependentBackup),
    sameUpstreamBackups: backups.filter(x =>
      x.backupType === 'same-upstream-channel'),
    retainedNotForScenario, rejected, warnings,
  };
}

export function routeScenario(scenario, options = {}) {
  return Object.fromEntries(Object.keys(ROUTER_FIELDS).map(f =>
    [f, routeField(f, {...options, scenario})]));
}

// 字段×场景矩阵（供文档/前端展示；只含主源与备份类型摘要）
export function buildFieldScenarioMatrix(options = {}) {
  const matrix = {};
  for (const field of Object.keys(ROUTER_FIELDS)) {
    matrix[field] = {};
    for (const scenario of Object.keys(ROUTER_SCENARIOS)) {
      const r = routeField(field, {...options, scenario});
      matrix[field][scenario] = {
        status: r.status,
        primary: r.primary?.sourceId ?? null,
        pendingPrimary: r.pendingPrimary?.sourceId ?? null,
        primaryKind: (r.primary ?? r.pendingPrimary)?.kind ?? null,
        independentBackups: r.independentBackups.map(x => x.sourceId),
        sameUpstreamBackups: r.sameUpstreamBackups.map(x => x.sourceId),
        retainedCount: r.retainedNotForScenario.length,
      };
    }
  }
  return matrix;
}

// 注册表自检：防口径/标注/淘汰规则被后续编辑破坏。
export function validateRegistry(rawRegistry = FIELD_SOURCE_REGISTRY) {
  // batch92:registry 非数组此前迭代/.map 抛错，报 invalid 不抛。
  if (!Array.isArray(rawRegistry))
    return {ok: false, issues: ['registry-not-array'],
      sourceCount: 0, retained: []};
  const registry = rawRegistry.filter((s) => s
    && typeof s === 'object' && !Array.isArray(s));
  const issues = [], ids = new Set();
  if (registry.length !== rawRegistry.length)
    issues.push('registry-entry-not-object');
  for (const s of registry) {
    if (ids.has(s.id)) issues.push(`duplicate-source:${s.id}`);
    ids.add(s.id);
    if (!s.upstreamFamily) issues.push(`missing-upstream-family:${s.id}`);
    if (EXCLUDED_SOURCES.some(x => x.id === s.id))
      issues.push(`excluded-source-in-registry:${s.id}`);
    for (const [field, cap] of Object.entries(s.capabilities ?? {})) {
      if (!ROUTER_FIELDS[field]) issues.push(`unknown-field:${s.id}:${field}`);
      if (CALC_FIELDS.has(field) && s.id === 'self-calc-engine' &&
          isUsableCapability(cap) && cap.kind !== 'calculated')
        issues.push(`self-calc-not-labeled-calculated:${s.id}:${field}`);
      if (CALC_FIELDS.has(field) && cap.kind === 'calculated' &&
          isUsableCapability(cap) && !cap.window)
        issues.push(`calculated-without-window:${s.id}:${field}`);
      if (field === 'mainForce' && isUsableCapability(cap) &&
          !mainForceGate(cap).accepted)
        issues.push(`main-force-usable-but-caliber-not-explicit:${s.id}`);
      if (cap.role === 'focus-only' && Array.isArray(cap.scenarios)
          && cap.scenarios.includes(FM))
        issues.push(`focus-only-in-full-market:${s.id}:${field}`);
      if (cap.role === 'daily-only' && Array.isArray(cap.scenarios) &&
          cap.scenarios.some(x => [FM, FO, DE].includes(x)))
        issues.push(`daily-only-in-intraday:${s.id}:${field}`);
    }
    const r = evaluateSourceRetention(s);
    if (!r.retained)
      issues.push(`source-with-no-usable-field:${s.id}`);
  }
  return {ok: issues.length === 0, issues,
    sourceCount: registry.length,
    retained: registry.map(evaluateSourceRetention)};
}

// 探针健康判定：probes={sourceId:探针回包}，回包经判定真源
// 核查无拒绝才计 healthy；无探针/拒绝/非对象一律不计（不
// 自报健康）。返回值可直接作 routeField/planParallelDispatch
// 的 healthySourceIds。
export function healthySourceIdsFromProbes(probes) {
  if (!probes || typeof probes !== 'object' || Array.isArray(probes))
    return Object.freeze([]);
  // batch92:空回包体/ok 字符串/simulated 回包/未知源 id 此前
  // 全部计 healthy，东财空行式假健康。只认注册表内源 +
  // ok 严格 true + 判定真源无拒绝 + 非模拟。
  const known = new Set(FIELD_SOURCE_REGISTRY.map((s) => s.id));
  return Object.freeze(Object.entries(probes)
    .filter(([id, body]) => known.has(id) && body
      && typeof body === 'object' && !Array.isArray(body)
      && body.ok === true && !payloadRejection(body)
      && !simulatedMarker(body))
    .map(([id]) => id).sort());
}

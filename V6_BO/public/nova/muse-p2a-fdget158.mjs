import {datedMatchesIssue} from './close-scan-panel.mjs';
import { isRejectedOk, observationSimulated } from './muse-wiring-state.mjs'; // 判定真源(信封层;嵌套字段是数据)
// P2-A FD-GET 158 条分类与字段消费/提取补充（2026-12-19，#1149 独占文件）。
// 真源：docs/validation/fayo-parallel-b-1229-partial-20261219.md 附录 P2-A 编号；
// route/path 取 batch13/14/15/16 字段表与标题，type/permission 取 registry
// FIELD_BINDINGS（158/158 命中，本地文本解析核对，未改共享文件）。
// 分类口径（按最新代码完成难度，非业务重要性）：
//   simple  标量直读 + 注册表类型校验即可消费（fieldView/语义层已有同类消费）；
//   medium  数组行标量提取，或跨字段/时效复核（count/hasMore/preRate/快照等）；
//   complex 对象/整行契约、单位/样本定键（wire08 九条）、权限/配置后端真值，
//           本模块只判存在与形状，state=needs-backend，绝不冒充 ok/已接通。
// 缺失 != null != 空数组：missing / ok-null / 空行数组 ok(0行) / 数组标量空=missing。
// 脱敏字段（boundPhone/masked）永不回显原值；疑似未脱敏手机号判 invalid 且不回显。
// 红队 P2-A 高1-3 整改（简单/中等106条）：count/shown/totalSignals
// 与行数对账（零行谎报 invalid）、日期/时点绑定参考交易日（旧
// stale/未来 invalid，不取载荷自报日期自证）、symbol 行 roster
// 核存在与名称（999999 undetermined、串名 invalid）。
// 未接共享分发/正式入口，待中央攒批集成；正式签收仍归主工程，success 恒 false。

const ROWS = [["FD003","/api/diag","ts","ISO 8601","V","medium","跨字段/时效复核"],["FD006","/api/diag","financial","object | null","V","complex","对象/行契约 type=object | null"],["FD007","/api/diag","notificationArchive.receiverDeliveryCertified","false","V","simple","标量直读+类型校验"],["FD132","/api/state","snapshotSchemaVersion","1","M","simple","标量直读+类型校验"],["FD133","/api/state","sessionRole","edit | view","M","simple","标量直读+类型校验"],["FD134","/api/state","marketClock.day","YYYY-MM-DD","M","medium","跨字段/时效复核"],["FD135","/api/state","marketClock.trading","boolean","M","simple","标量直读+类型校验"],["FD136","/api/state","snapshotDay","YYYYMMDD | empty | null","M","medium","跨字段/时效复核"],["FD137","/api/state","dashboard.observedAt","epoch ms | null","M","medium","跨字段/时效复核"],["FD001","/api/diag","ok","boolean","V","simple","标量直读+类型校验"],["FD002","/api/diag","at","epoch ms","V","medium","跨字段/时效复核"],["FD004","/api/diag","backoff","object | null","V","complex","对象/行契约 type=object | null"],["FD005","/api/diag","dayGuard","object | null","V","complex","对象/行契约 type=object | null"],["FD138","/api/state","dashboard.indices[]","observation","M","complex","wire08定键/单位/样本"],["FD139","/api/state","dashboard.mood.upRatio","percentage points | null","M","medium","跨字段/时效复核"],["FD140","/api/state","dashboard.rows[]","candidate","M","complex","对象/行契约 type=candidate"],["FD141","/api/state","opportunityRadar.items[]","signal","M","complex","对象/行契约 type=signal"],["FD142","/api/state","external.items.margin.note","string","M","simple","标量直读+类型校验"],["FD143","/api/state","external.items.margin.rzBalance","CNY | null","M","simple","标量直读+类型校验"],["FD144","/api/state","external.items.margin.rqBalance","CNY | null","M","simple","标量直读+类型校验"],["FD145","/api/state","external.items.margin.totalBalance","CNY | null","M","medium","跨字段/时效复核"],["FD146","/api/state","external.items.margin.date","string | null","M","medium","跨字段/时效复核"],["FD147","/api/state","external.items.margin.partial","boolean","M","medium","跨字段/时效复核"],["FD148","/api/state","external.items.margin.sourceQuoteAt","null","M","medium","跨字段/时效复核"],["FD149","/api/state","closeSession","object | null","M","complex","对象/行契约 type=object | null"],["FD150","/api/state","closeSession.cards","object","M","complex","对象/行契约 type=object"],["FD151","/api/state","configRevisionHint","integer | null","M","simple","标量直读+类型校验"],["FD162","/api/fast-stock-moves/watch","limit","20","E","simple","标量直读+类型校验"],["FD159","/api/fast-stock-moves/watch","items[].code","symbol","E","medium","数组行标量提取"],["FD160","/api/fast-stock-moves/watch","items[].name","string","E","complex","wire08定键/单位/样本"],["FD161","/api/fast-stock-moves/watch","items[].condition","price condition, may be omitted","E","complex","对象/行契约 type=price condition, may be omitted"],["FD116","/api/shortline","candidates[]","candidate","V","complex","对象/行契约 type=candidate"],["FD117","/api/shortline","generatedAt","epoch ms","V","medium","跨字段/时效复核"],["FD118","/api/shortline","timing","object","V","complex","对象/行契约 type=object"],["FD119","/api/shortline","cycle","object","V","complex","对象/行契约 type=object"],["FD120","/api/shortline","marketFrozen","boolean","V","medium","跨字段/时效复核"],["FD121","/api/shortline","freezeUnavailable","boolean","V","medium","跨字段/时效复核"],["FD122","/api/shortline","snapshotRetained","boolean","V","medium","跨字段/时效复核"],["FD123","/api/shortline","snapshotDay","YYYYMMDD | null","V","medium","跨字段/时效复核"],["FD167","/api/v6/matches","snapshotId","opaque string","V","simple","标量直读+类型校验"],["FD168","/api/v6/matches","totalScanned","integer","V","medium","跨字段/时效复核"],["FD169","/api/v6/matches","totalStocks","integer","V","medium","跨字段/时效复核"],["FD170","/api/v6/matches","totalSignals","integer","V","medium","跨字段/时效复核"],["FD171","/api/v6/matches","hasMore","boolean","V","medium","跨字段/时效复核"],["FD172","/api/v6/matches","nextCursor","opaque string | null","V","medium","跨字段/时效复核"],["FD173","/api/v6/matches","items[]","candidate","V","complex","对象/行契约 type=candidate"],["FD174","/api/v6/matches","items[].hit[].id","string","V","medium","数组行标量提取"],["FD175","/api/v6/matches","items[].hit[].text","string","V","medium","数组行标量提取"],["FD176","/api/v6/matches","completeForScope","true","V","medium","跨字段/时效复核"],["FD177","/api/v6/matches","liveCertified","false","V","medium","跨字段/时效复核"],["FD178","/api/quant-picks","items[]","candidate","M","complex","对象/行契约 type=candidate"],["FD179","/api/quant-picks","count","integer","M","medium","跨字段/时效复核"],["FD180","/api/quant-picks","boardFallback","boolean","M","medium","跨字段/时效复核"],["FD181","/api/quant-picks","note","string","M","simple","标量直读+类型校验"],["FD182","/api/quant-picks","items[].currentCardObservation.quote","observation | null","M","complex","wire08定键/单位/样本"],["FD183","/api/quant-picks","marketFrozen","boolean","M","medium","跨字段/时效复核"],["FD184","/api/quant-picks","freezeUnavailable","boolean","M","medium","跨字段/时效复核"],["FD185","/api/quant-picks","snapshotRetained","boolean","M","medium","跨字段/时效复核"],["FD186","/api/quant-picks","snapshotDay","YYYYMMDD | null","M","medium","跨字段/时效复核"],["FD196","/api/auction-resonance","items[]","candidate","M","complex","对象/行契约 type=candidate"],["FD197","/api/auction-resonance","count","integer","M","medium","跨字段/时效复核"],["FD198","/api/auction-resonance","boardFallback","boolean","M","medium","跨字段/时效复核"],["FD199","/api/auction-resonance","note","string","M","simple","标量直读+类型校验"],["FD200","/api/auction-resonance","items[].currentCardObservation.quote","observation | null","M","complex","wire08定键/单位/样本"],["FD201","/api/auction-resonance","marketFrozen","boolean","M","medium","跨字段/时效复核"],["FD202","/api/auction-resonance","freezeUnavailable","boolean","M","medium","跨字段/时效复核"],["FD203","/api/auction-resonance","snapshotRetained","boolean","M","medium","跨字段/时效复核"],["FD204","/api/auction-resonance","snapshotDay","YYYYMMDD | null","M","medium","跨字段/时效复核"],["FD214","/api/preseal","day","YYYYMMDD","E","medium","跨字段/时效复核"],["FD215","/api/preseal","sealedN","integer | null","E","medium","跨字段/时效复核"],["FD216","/api/preseal","preN","integer | null","E","medium","跨字段/时效复核"],["FD217","/api/preseal","preRate","percentage points | null","E","medium","跨字段/时效复核"],["FD218","/api/preseal","items[].code","symbol","E","medium","数组行标量提取"],["FD219","/api/preseal","items[].via","string","E","medium","数组行标量提取"],["FD220","/api/preseal","items[].result","string","E","medium","数组行标量提取"],["FD221","/api/preseal","marketFrozen","boolean","E","medium","跨字段/时效复核"],["FD222","/api/preseal","freezeUnavailable","boolean","E","medium","跨字段/时效复核"],["FD223","/api/preseal","snapshotRetained","boolean","E","medium","跨字段/时效复核"],["FD224","/api/preseal","snapshotDay","YYYYMMDD | null","E","medium","跨字段/时效复核"],["FD225","/api/intraday-strong","items[]","candidate","M","complex","对象/行契约 type=candidate"],["FD226","/api/intraday-strong","count","integer","M","medium","跨字段/时效复核"],["FD227","/api/intraday-strong","boardFallback","boolean","M","medium","跨字段/时效复核"],["FD228","/api/intraday-strong","note","string","M","simple","标量直读+类型校验"],["FD229","/api/intraday-strong","items[].currentCardObservation.quote","observation | null","M","complex","wire08定键/单位/样本"],["FD230","/api/intraday-strong","marketFrozen","boolean","M","medium","跨字段/时效复核"],["FD231","/api/intraday-strong","freezeUnavailable","boolean","M","medium","跨字段/时效复核"],["FD232","/api/intraday-strong","snapshotRetained","boolean","M","medium","跨字段/时效复核"],["FD233","/api/intraday-strong","snapshotDay","YYYYMMDD | null","M","medium","跨字段/时效复核"],["FD243","/api/wash-trend","items[]","candidate","E","complex","对象/行契约 type=candidate"],["FD244","/api/wash-trend","count","integer","E","medium","跨字段/时效复核"],["FD245","/api/wash-trend","boardFallback","boolean","E","medium","跨字段/时效复核"],["FD246","/api/wash-trend","note","string","E","simple","标量直读+类型校验"],["FD247","/api/wash-trend","marketFrozen","boolean","E","medium","跨字段/时效复核"],["FD248","/api/wash-trend","freezeUnavailable","boolean","E","medium","跨字段/时效复核"],["FD249","/api/wash-trend","snapshotRetained","boolean","E","medium","跨字段/时效复核"],["FD250","/api/wash-trend","snapshotDay","YYYYMMDD | null","E","medium","跨字段/时效复核"],["FD024","/api/kline","rows[].volume","number | null","V","complex","wire08定键/单位/样本"],["FD027","/api/kline","hasMore","boolean","V","medium","跨字段/时效复核"],["FD028","/api/kline","nextEnd","YYYYMMDD | null","V","medium","跨字段/时效复核"],["FD030","/api/kline","dataQuality.learningEligible","boolean","V","simple","标量直读+类型校验"],["FD032","/api/kline","dataQuality.amountMethod","reported | close-times-volume-estimate","V","simple","标量直读+类型校验"],["FD025","/api/kline","rows[].amount","number | null","V","complex","wire08定键/单位/样本"],["FD046","/api/analyze","flowWhy","string | null","M","simple","标量直读+类型校验"],["FD090","/api/research/evidence-workbench","ok","boolean","E","simple","标量直读+类型校验"],["FD091","/api/research/evidence-workbench","result","mode-specific object","E","complex","对象/行契约 type=mode-specific object"],["FD092","/api/research/evidence-workbench","result.templates[]","template in templates mode","E","complex","对象/行契约 type=template in templates mode"],["FD096","/api/research/deep/capital-policy","result","object","E","complex","对象/行契约 type=object"],["FD097","/api/research/deep/capital-policy","result.mode","string","E","simple","标量直读+类型校验"],["FD098","/api/research/deep/capital-policy","result.researchOnly","true","E","simple","标量直读+类型校验"],["FD099","/api/research/deep/capital-policy","result.canNotify","false","E","simple","标量直读+类型校验"],["FD100","/api/research/deep/capital-policy","result.canTrade","false","E","simple","标量直读+类型校验"],["FD124","/api/opportunity-radar/receiver","result.receiver.status","available | unavailable","V","simple","标量直读+类型校验"],["FD125","/api/opportunity-radar/receiver","result.receiver.revision","integer | null","V","simple","标量直读+类型校验"],["FD126","/api/opportunity-radar/receiver","result.receiver.focus","array<symbol> | null","V","complex","对象/行契约 type=array<symbol> | null"],["FD127","/api/opportunity-radar/receiver","result.receiver.preferences.minimumPriority","1 | 2 | 3","V","simple","标量直读+类型校验"],["FD101","/api/holdings","items[]","holding","E","complex","对象/行契约 type=holding"],["FD102","/api/holdings","valuationStatus","pending | incomplete, may be omitted","E","simple","标量直读+类型校验"],["FD103","/api/holdings","summary.capital","CNY","E","medium","跨字段/时效复核"],["FD104","/api/holdings","summary.positionPct","percentage points | null","E","medium","跨字段/时效复核"],["FD105","/api/holdings","summary.market","CNY | null","E","complex","wire08定键/单位/样本"],["FD106","/api/holdings","summary.profit","CNY | null","E","medium","跨字段/时效复核"],["FD107","/api/holdings","cfg.maxPosPct","percentage points","E","simple","标量直读+类型校验"],["FD108","/api/holdings","cfg.stopPct","percentage points","E","simple","标量直读+类型校验"],["FD109","/api/holdings","cfg.reducePct","percentage points","E","simple","标量直读+类型校验"],["FD110","/api/holdings","cfg.takePct","percentage points","E","simple","标量直读+类型校验"],["FD111","/api/holdings","brokerVerified","false","E","simple","标量直读+类型校验"],["FD112","/api/holdings","canTrade","false","E","simple","标量直读+类型校验"],["FD013","/api/push-log","log[]","delivery","E","complex","对象/行契约 type=delivery"],["FD014","/api/push-log","count","integer","E","medium","跨字段/时效复核"],["FD015","/api/push-log","shown","integer","E","medium","跨字段/时效复核"],["FD016","/api/push-log","sentToday","integer","E","medium","跨字段/时效复核"],["FD017","/api/push-log","result","plan notice detail only","E","complex","对象/行契约 type=plan notice detail only"],["FD152","/api/decision-center/pick-review","result.day","YYYY-MM-DD | null","E","medium","跨字段/时效复核"],["FD153","/api/decision-center/pick-review","result.status","string","E","simple","标量直读+类型校验"],["FD154","/api/decision-center/pick-review","result.asOf","epoch ms","E","medium","跨字段/时效复核"],["FD155","/api/decision-center/pick-review","result.rows[].code","symbol","E","medium","数组行标量提取"],["FD156","/api/decision-center/pick-review","result.rows[].freezeHash","digest","E","medium","数组行标量提取"],["FD157","/api/decision-center/pick-review","result.rows[].price","price | null","E","complex","wire08定键/单位/样本"],["FD158","/api/decision-center/pick-review","result.rows[].windows[]","window","E","complex","对象/行契约 type=window"],["FD048","/api/lock/status","role","edit | view | null","A","complex","权限/配置后端真值"],["FD049","/api/lock/status","hasPassword","boolean","A","complex","权限/配置后端真值"],["FD050","/api/lock/status","hasViewPassword","boolean","A","complex","权限/配置后端真值"],["FD051","/api/lock/status","hasBoundPhone","boolean","A","complex","权限/配置后端真值"],["FD052","/api/lock/status","boundPhone","masked string | null","A","complex","权限/配置后端真值"],["FD053","/api/lock/status","appVer","string","A","complex","权限/配置后端真值"],["FD077","/api/lock/phone","bound","boolean","A","complex","权限/配置后端真值"],["FD078","/api/lock/phone","masked","masked string | null","A","complex","权限/配置后端真值"],["FD079","/api/lock/phone","ownershipVerified","false","A","complex","权限/配置后端真值"],["FD080","/api/lock/devices","items[].id","opaque device id","E","complex","权限/配置后端真值"],["FD081","/api/lock/devices","items[].role","edit | view","E","complex","权限/配置后端真值"],["FD082","/api/lock/devices","items[].ts","epoch ms","E","complex","权限/配置后端真值"],["FD083","/api/lock/devices","items[].idleLeftHours","number | null","E","complex","权限/配置后端真值"],["FD084","/api/lock/devices","viewIdleHours","number","E","complex","权限/配置后端真值"],["FD259","/api/config","revision","non-negative integer","E","complex","权限/配置后端真值"],["FD260","/api/config","writable","boolean","E","complex","权限/配置后端真值"],["FD261","/api/config","investmentAssistant","preferences","E","complex","对象/行契约 type=preferences"],["FD262","/api/config","cfgSet","server settings","E","complex","对象/行契约 type=server settings"],["FD263","/api/config","cfgRange","server ranges","E","complex","对象/行契约 type=server ranges"]];

export const P2A_FDGET158 = Object.freeze(ROWS.map(
  ([id, route, path, type, permission, complexity, reason]) =>
    Object.freeze({ id, route, path, type, permission, complexity, reason })));

const BY_ID = new Map(P2A_FDGET158.map(s => [s.id, s]));
export const P2A_COUNTS = Object.freeze({
  total: P2A_FDGET158.length,
  simple: P2A_FDGET158.filter(s => s.complexity === 'simple').length,
  medium: P2A_FDGET158.filter(s => s.complexity === 'medium').length,
  complex: P2A_FDGET158.filter(s => s.complexity === 'complex').length,
});
export const P2A_NEAR_COMPLETE_IDS = Object.freeze(
  P2A_FDGET158.filter(s => s.complexity !== 'complex').map(s => s.id));
export const P2A_REMAINING_COMPLEX_IDS = Object.freeze(
  P2A_FDGET158.filter(s => s.complexity === 'complex').map(s => s.id));

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const tail = path => String(path).split('.').pop().replace(/\[\]$/, '');

// 路径提取：返回 {found, value}；[] 展开为 values 数组（逐行，含 null 占位）。
function extract(payload, path) {
  const parts = String(path).split('.');
  let cur = [payload];
  let spread = false;
  for (const part of parts) {
    const isArr = part.endsWith('[]');
    const key = isArr ? part.slice(0, -2) : part;
    const next = [];
    for (const item of cur) {
      if (!isObj(item) && !Array.isArray(item)) return { found: false };
      if (!(key in item)) return { found: false };
      const v = item[key];
      if (isArr) {
        if (!Array.isArray(v)) return { found: true, value: v, notArray: true };
        spread = true;
        next.push(...v);
      } else next.push(v);
    }
    cur = next;
    if (spread && cur.length === 0 && part !== parts[parts.length - 1]) {
      return { found: true, value: [], spread: true, emptyMid: true };
    }
  }
  return spread
    ? { found: true, value: cur, spread: true }
    : { found: true, value: cur[0], spread: false };
}

function validDate8(s) {
  if (!/^\d{8}$/.test(s)) return false;
  const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function validDate10(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return validDate8(s.replaceAll('-', ''));
}

// 单值类型校验：返回 issue 字符串或 null。ctx.now 用于时点未来判定。
function checkValue(spec, v, ctx) {
  const t = spec.type;
  const now = fin(ctx?.now) ? ctx.now : Date.now();
  if (v === null) {
    return /(^|\|)\s*null\b/.test(t) || t === 'null' ? null : 'null 不合契约类型 ' + t;
  }
  if (t === 'null') return '契约恒 null，出现非 null 即结构变更须报警';
  if (t === 'pending | incomplete, may be omitted') {
    return v === 'pending' || v === 'incomplete' ? null : '须为 pending/incomplete';
  }
  if (t === 'boolean') return typeof v === 'boolean' ? null : '须为 boolean';
  if (t === 'false') return Object.is(v, false) ? null : '契约恒 false，出现非 false 即异常';
  if (t === 'true') return v === true ? null : '契约恒 true，出现非 true 即异常';
  if (t === '1' || t === '20') return v === Number(t) ? null : '契约恒 ' + t;
  if (/^integer/.test(t)) return Number.isInteger(v) ? null : '须为整数';
  if (t === 'non-negative integer') return Number.isInteger(v) && v >= 0 ? null : '须为非负整数';
  if (/^(number|CNY|price)/.test(t)) return fin(v) ? null : '须为有限数值';
  if (/^percentage points/.test(t)) {
    return fin(v) && v >= 0 && v <= 100 ? null : '百分比须在 0–100';
  }
  if (t === 'symbol') return typeof v === 'string' && /^\d{6}$/.test(v) ? null : '须为六位代码字符串';
  if (/^epoch ms/.test(t)) {
    if (!fin(v) || v <= 0) return '须为正 epoch ms';
    return v > now + 60000 ? '时点在未来' : null;
  }
  if (t === 'ISO 8601') {
    if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) return '须为 ISO 8601 时点';
    return Date.parse(v) > now + 60000 ? '时点在未来' : null;
  }
  if (/^YYYYMMDD/.test(t)) {
    if (v === '' && t.includes('empty')) return null;
    return typeof v === 'string' && validDate8(v) ? null : '须为合法 YYYYMMDD';
  }
  if (/^YYYY-MM-DD/.test(t)) {
    return typeof v === 'string' && validDate10(v) ? null : '须为合法 YYYY-MM-DD';
  }
  if (/^masked string/.test(t)) {
    if (typeof v !== 'string') return '须为脱敏字符串';
    if (/^1\d{10}$/.test(v.replace(/\s/g, ''))) return '疑似未脱敏手机号，拒绝展示';
    return v.includes('*') ? null : '脱敏值须含 *';
  }
  if (t.includes('|')) {
    const opts = t.split('|').map(s => s.trim()).filter(s => s !== 'null');
    const typeWords = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array']);
    if (!opts.some(o => typeWords.has(o)) && opts.length >= 2 && opts.length <= 4
      && opts.every(o => /^[a-zA-Z0-9 _-]+$/.test(o))) {
      const norm = opts.map(o => (o === '1' || o === '2' || o === '3' ? Number(o) : o));
      return norm.includes(v) ? null : '须为枚举 ' + opts.join('/');
    }
  }
  if (/string|opaque|digest|device id/.test(t)) {
    return typeof v === 'string' && v !== '' ? null : '须为非空字符串';
  }
  return null; // 对象类复杂型在 extractField 形状判定，不在此放行
}

// 红队 P2-A 高1-3（简单/中等106条此前无绑定）：零行 count 对账、
// 旧日期绑定、roster 核存在与名称。参考日只认 ctx.tradeDay/day，
// 缺省以 ctx.now（或系统时钟）的上海自然日为锚，不取载荷自报日期
// 自证新鲜。历史类日期（快照/两融/预封/复盘日）允许上一交易日
// 滞后，窗口 11 天（覆盖长假）；当日类（marketClock.day、生成/
// 观测时点）须与参考日一致，旧记 stale、未来记 invalid。
const normDay = v => {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  return validDate10(d) ? d : null;
};
const cstDay = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
// 可信 tradeDay 与 muse-p2a-card-candidate 同口径（P2-A45）：合法
// 日历日、不晚于上海今日、不早于 11 天前；畸形/未来/过旧不作锚点，
// 回落上海今日判 stale/invalid，不借自洽旧日期自证新鲜。
const refDay = ctx => {
  const day = normDay(ctx?.tradeDay ?? ctx?.day);
  const today = cstDay(fin(ctx?.now) ? ctx.now : Date.now());
  if (!day) return today;
  const diff = Math.round((Date.parse(today + 'T00:00:00Z')
    - Date.parse(day + 'T00:00:00Z')) / 86400000);
  return diff >= 0 && diff <= 11 ? day : today;
};
const dayDiff = (a, b) => Math.round(
  (Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
const EXACT_DAY_IDS = new Set(['FD134']); // marketClock.day
const WINDOW_DAY_IDS = new Set(['FD136', 'FD123', 'FD186', 'FD204',
  'FD224', 'FD233', 'FD250', 'FD146', 'FD214', 'FD152']);
const EPOCH_NOW_IDS = new Set(['FD002', 'FD003', 'FD117', 'FD137', 'FD154']);
const SNAPSHOT_RETAINED_IDS = new Set(['FD122', 'FD185', 'FD203',
  'FD223', 'FD232', 'FD249']);
// count 类：值须与同包行数组对账，大于行数仅分页证据下成立
const COUNT_ROWS = { FD179: 'items', FD197: 'items', FD226: 'items',
  FD244: 'items', FD014: 'log', FD170: 'items' };
const paged = p => p?.hasMore === true
  || (typeof p?.nextCursor === 'string' && p.nextCursor !== '');

function bindingIssue(spec, payload, value, ctx) {
  const ref = refDay(ctx);
  if (EXACT_DAY_IDS.has(spec.id) || WINDOW_DAY_IDS.has(spec.id)) {
    if (value === null || value === '') return null;
    const d = normDay(value);
    if (!d) return { state: 'invalid', issue: `${spec.path} 非合法日期，无法绑定交易日` };
    if (d > ref) return { state: 'invalid', issue: `${spec.path} ${d} 晚于交易日 ${ref}，未来日期不消费` };
    if (EXACT_DAY_IDS.has(spec.id) && d < ref)
      return { state: 'stale', issue: `${spec.path} ${d} 旧于交易日 ${ref}，旧日期记 stale 不冒充当日` };
    if (WINDOW_DAY_IDS.has(spec.id) && dayDiff(ref, d) > 11)
      return { state: 'stale', issue: `${spec.path} ${d} 距交易日 ${ref} 超 11 天，旧日期记 stale` };
    // 保留旧快照：snapshotDay 旧于参考日即 stale（与复杂52同口径）
    if (payload?.snapshotRetained === true && /snapshotDay$/.test(spec.path) && d < ref)
      return { state: 'stale', issue: `snapshotRetained 旧快照 ${d} 旧于交易日 ${ref}，记 stale` };
    return null;
  }
  if (EPOCH_NOW_IDS.has(spec.id)) {
    const t = fin(value) ? value
      : typeof value === 'string' ? Date.parse(value) : NaN;
    if (Number.isFinite(t) && t < Date.parse(ref + 'T00:00:00+08:00'))
      return { state: 'stale', issue: `${spec.path} 旧于交易日 ${ref}，旧时点记 stale` };
    return null;
  }
  if (SNAPSHOT_RETAINED_IDS.has(spec.id) && value === true) {
    const d = normDay(payload?.snapshotDay);
    if (!d) return { state: 'invalid', issue: 'snapshotRetained=true 须带合法 snapshotDay' };
    if (d < ref) return { state: 'stale', issue: `snapshotRetained 旧快照 ${d} 旧于交易日 ${ref}，记 stale` };
    if (d > ref) return { state: 'invalid', issue: `snapshotDay ${d} 晚于交易日 ${ref}` };
    return null;
  }
  if (spec.id === 'FD170' && isSixRulePage(payload)) return sixRulePageIssue(payload);
  const rowKey = COUNT_ROWS[spec.id];
  if (rowKey) {
    if (!Number.isSafeInteger(value) || value < 0)
      return { state: 'invalid', issue: `${spec.path} 须为非负整数` };
    const rows = payload?.[rowKey];
    if (!Array.isArray(rows))
      return { state: 'undetermined', issue: `${spec.path} 无同包 ${rowKey} 行数组可对账，未判定不消费` };
    if (value < rows.length)
      return { state: 'invalid', issue: `${spec.path}=${value} 小于实际行数 ${rows.length}` };
    if (value > rows.length && !paged(payload))
      return { state: 'invalid', issue: `${spec.path}=${value} 大于实际行数 ${rows.length} 且无分页证据（hasMore/nextCursor），计数不对账（零行谎报同此）` };
    return null;
  }
  if (spec.id === 'FD015') { // shown 须与 log 行数对账
    if (!Number.isSafeInteger(value) || value < 0)
      return { state: 'invalid', issue: 'shown 须为非负整数' };
    if (!Array.isArray(payload?.log))
      return { state: 'undetermined', issue: 'shown 无同包 log 行数组可对账，未判定不消费' };
    if (value !== payload.log.length)
      return { state: 'invalid', issue: `shown=${value} 与 log 实际行数 ${payload.log.length} 不对账` };
  }
  return null;
}

// symbol 行（FD159/FD218/FD155）：roster 已提供核存在与名称绑定，
// 未覆盖 undetermined、串名 invalid、重复 invalid；无 roster 不臆造。
function symbolRowsIssue(spec, payload, codes, ctx) {
  if (new Set(codes).size !== codes.length)
    return { state: 'invalid', issue: '代码行重复，疑似串行不消费' };
  if (!isObj(ctx?.roster)) return null;
  const parentPath = spec.path.replace(/\[\]\.code$/, '');
  let rows = [];
  try { const g = extract(payload, parentPath); if (Array.isArray(g.value)) rows = g.value; }
  catch { rows = []; }
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    if (!Object.hasOwn(ctx.roster, code))
      return { state: 'undetermined', issue: `roster 未覆盖代码 ${code}，存在性未核，不进证据` };
    const name = isObj(rows[i]) ? rows[i].name : undefined;
    if (name !== undefined && name !== null && name !== ''
      && name !== ctx.roster[code])
      return { state: 'invalid', issue: `代码 ${code} 名称与 roster 绑定不一致（疑似串股）` };
  }
  return null;
}

const OBJECT_TYPES = new Set(['object', 'object | null', 'observation', 'observation | null',
  'candidate', 'signal', 'holding', 'delivery', 'window', 'template in templates mode',
  'mode-specific object', 'preferences', 'server settings', 'server ranges',
  'plan notice detail only', 'price condition, may be omitted', 'array<symbol> | null']);

export function extractField(payload, specOrId, ctx = {}) {
  const spec = typeof specOrId === 'string'
    ? BY_ID.get(specOrId.trim().toUpperCase()) : specOrId; // batch84 编号归一
  if (!spec) return { id: String(specOrId), state: 'invalid', issues: ['未知编号'], success: false };
  const base = { id: spec.id, route: spec.route, path: spec.path, type: spec.type,
    permission: spec.permission, complexity: spec.complexity, success: false };
  if (observationSimulated(spec.route, payload))
    return { ...base, state: 'rejected', value: null, issues: ['模拟或回放数据不能证明真实字段'] };
  if (spec.path !== 'ok' && isRejectedOk(payload))
    return { ...base, state: 'rejected', value: null,
      issues: ['回包被判定真源拒绝，字段不消费'] };
  let got;
  try { got = extract(payload, spec.path); }
  catch { return { ...base, state: 'invalid', value: null, issues: ['字段读取异常（getter）'] }; }
  if (!got.found) return { ...base, state: 'missing', value: null, issues: ['字段缺失（非 null、非空）'] };
  if (got.notArray) return { ...base, state: 'invalid', value: null, issues: ['路径 [] 处非数组'] };

  const sensitive = /boundPhone|masked/.test(spec.path);
  const show = v => (sensitive ? '***' : v);

  if (spec.complexity === 'complex') {
    // 只判存在/形状：整行数组空=真实0行；对象须为普通对象；标量走类型校验。
    let issue = null;
    if (got.spread) {
      // 2026-12-19逐卡核验修正：复杂类数组标量(FD080/081/082设备id/role/ts、
      // FD160 name)逐值走类型校验，不再因标量非对象误判invalid；
      // 对象类整行仍须为对象/null。
      if (OBJECT_TYPES.has(spec.type)) {
        if (got.value.some(v => v !== null && typeof v !== 'object')) {
          issue = '行形状与契约不符';
        }
      } else {
        const bad = got.value.map(v => checkValue(spec, v, ctx)).find(Boolean);
        if (bad) issue = bad;
      }
    } else if (OBJECT_TYPES.has(spec.type)) {
      if (got.value !== null && !isObj(got.value) && !Array.isArray(got.value)) issue = '须为对象';
      if (spec.type === 'array<symbol> | null' && got.value !== null
        && !(Array.isArray(got.value) && got.value.every(x => /^\d{6}$/.test(x)))) {
        issue = '须为六位代码数组';
      }
    } else issue = checkValue(spec, got.value, ctx);
    if (issue) return { ...base, state: 'invalid', value: null, issues: [issue] };
    if (!got.spread && got.value === null) {
      return { ...base, state: 'ok-null', value: null, issues: ['null 合契约；' + spec.reason] };
    }
    return { ...base, state: 'needs-backend',
      value: got.spread ? got.value.length + ' 行（形状已判，子键待后端样本）'
        : (got.value !== null && typeof got.value === 'object'
          ? '对象（子键待后端样本，不回显原值）' : show(got.value)),
      issues: [spec.reason + '：后端真回包/子键契约未验，不计完成'] };
  }

  if (got.spread) {
    if (got.value.length === 0) {
      return { ...base, state: 'missing', value: null, issues: ['数组为空，无行值可消费（非真实零行结论）'] };
    }
    // project() 对旧版字符串命中投影为 {id:'',text}。保留命中说明，
    // 缺少的属性仍按缺失核对，不能将文本当作 ID。
    if (['FD174', 'FD175'].includes(spec.id) && isSixRulePage(payload) &&
        got.value.includes('') && !sixRulePageIssue(payload))
      return { ...base, state: 'missing', value: null, issues: ['该页部分命中缺少此属性'] };
    const issues = [];
    got.value.forEach((v, i) => {
      const e = checkValue(spec, v, ctx);
      if (e) issues.push('第' + (i + 1) + '行：' + e);
    });
    if (issues.length) return { ...base, state: 'invalid', value: null, issues };
    const allNull = got.value.every(v => v === null);
    if (!allNull && spec.type === 'symbol') {
      const hit = symbolRowsIssue(spec, payload, got.value, ctx);
      if (hit) return { ...base, state: hit.state, value: null, issues: [hit.issue] };
    }
    return { ...base, state: allNull ? 'ok-null' : 'ok', value: got.value.map(show), issues: [] };
  }

  const issue = checkValue(spec, got.value, ctx);
  if (issue) return { ...base, state: 'invalid', value: null, issues: [issue] };
  if (got.value !== null) {
    const hit = bindingIssue(spec, payload, got.value, ctx);
    if (hit) return { ...base, state: hit.state, value: show(got.value), issues: [hit.issue] };
  }
  return { ...base, state: got.value === null ? 'ok-null' : 'ok', value: show(got.value), issues: [] };
}

// src/core/v6-matches-snapshot.js 的生产者按股票分页，每只可命中多条。
// 旧离线样本把 totalStocks 当股票范围，两种分母不能互换。
export const isSixRulePage = p =>
  (p?.source === 'dated-close-scan' && p.kind === 'matches') || p?.scope === 'quant-picks-six-rules' || p?.source === 'quant-picks-scan';

export function sixRulePageIssue(p) {
  if (p.source === 'dated-close-scan') return datedMatchesIssue(p);
  const invalid = (field, issue) => ({ field, issue, state: 'invalid' });
  const missing = (field, issue) => ({ field, issue, state: 'undetermined' });
  if (p.scope !== 'quant-picks-six-rules' || p.source !== 'quant-picks-scan'
      || p.liveCertified !== false)
    return invalid('liveCertified', '六条件来源、范围或实时标记不符');
  const { totalScanned, totalStocks, totalSignals, offset, limit, items, hasMore, nextCursor } = p;
  for (const k of ['totalScanned', 'totalStocks', 'totalSignals', 'offset', 'limit']) {
    if (p[k] == null) return missing(k, '缺少 ' + k);
    if (!Number.isSafeInteger(p[k]) || p[k] < 0) return invalid(k, k + ' 须为非负整数');
  }
  if (totalStocks > 8000 || totalStocks > totalScanned || (p.scanCoverage && p.scanCoverage.evaluated !== totalScanned))
    return invalid('totalScanned', '命中股票超过已扫描股票或与扫描回执不符');
  if (!Array.isArray(items) || limit < 1 || limit > 100 || offset > totalStocks ||
      (offset > 0 && offset === totalStocks) ||
      items.length !== Math.min(limit, totalStocks - offset) ||
      hasMore !== (offset + items.length < totalStocks) ||
      (hasMore ? typeof nextCursor !== 'string' || !nextCursor.trim() : nextCursor !== null))
    return invalid('hasMore', '本页偏移、行数或翻页凭证与命中股数不符');
  let hits = 0;
  for (const item of items) {
    if (!Array.isArray(item?.hit) || !item.hit.length) return missing('totalSignals', '缺少逐股命中依据');
    if (item.hit.length > 64 || item.hit.some(h =>
      typeof h?.id !== 'string' || typeof h?.text !== 'string' || (!h.id.trim() && !h.text.trim())))
      return invalid('totalSignals', 'hit 条数或命中内容不合法');
    hits += item.hit.length;
  }
  // 未见页面不能冒充已经核完。全页按全部 hit 条数复算，分页仅核边界。
  if (totalSignals < hits + totalStocks - items.length ||
      totalSignals > hits + 64 * (totalStocks - items.length))
    return invalid('totalSignals', '总信号数与逐股 hit 条数不符');
  if (typeof p.completeForScope !== 'boolean' || (p.scanCoverage &&
      p.scanCoverage.completeForScope !== p.completeForScope))
    return invalid('completeForScope', '扫描范围与回执不符');
  if (typeof p.snapshotId !== 'string' || !/^[a-f0-9]{24}$/.test(p.snapshotId))
    return invalid('snapshotId', '快照编号与原生产者格式不符');
  if (hasMore && nextCursor !== btoa(p.snapshotId + ':' + (offset + items.length)).replace(/=+$/, ''))
    return invalid('nextCursor', '游标与本快照或分页位置不符');
  if (!p.snapshotDay || !p.scanCoverage || !p.asOf)
    return missing('completeForScope', '缺少归属日、扫描回执或快照时间');
  // 对齐原生产者 frozenScanDay。页面只验归档一致性，不产生实时许可。
  const day = normDay(p.snapshotDay), at = p.scanCoverage.stockSnapshotAt;
  const sameDay = n => Number.isSafeInteger(n) && n > 0 && n < 8e15 && cstDay(n) === day;
  if (!day || !sameDay(at) || !sameDay(p.asOf) || at > p.asOf ||
      items.some(r => !sameDay(r.quoteAt) || !sameDay(r.receivedAt) ||
        r.quoteAt > r.receivedAt || r.receivedAt > at ||
        typeof r.quoteSource !== 'string' || !r.quoteSource.trim()))
    return invalid('completeForScope', '原始报价、接收、快照时点或来源冲突');
  if (!p.completeForScope)
    return missing('completeForScope', '扫描范围未齐');
  return null;
}

// 跨字段复核（medium 接近完成项）：只在同包两端都存在且为数值时判定，不猜口径。
function crossCheck(payload, rows) {
  const byTail = new Map();
  for (const r of rows) if (!byTail.has(tail(r.path))) byTail.set(tail(r.path), r);
  const num = name => {
    const r = byTail.get(name);
    return r && fin(r.value) ? r.value : null;
  };
  const flag = (name, msg) => {
    const r = byTail.get(name);
    if (r && r.state === 'ok') { r.state = 'invalid'; r.issues = [...r.issues, msg]; }
  };
  const itemsLen = Array.isArray(payload?.items) ? payload.items.length
    : Array.isArray(payload?.candidates) ? payload.candidates.length
    : Array.isArray(payload?.log) ? payload.log.length : null;
  const count = num('count'), shown = num('shown');
  if (count !== null && itemsLen !== null && count < itemsLen) flag('count', 'count 小于实际行数');
  if (count !== null && itemsLen !== null && count > itemsLen && !paged(payload)) flag('count', 'count 大于实际行数且无分页证据，计数不对账');
  if (count !== null && shown !== null && shown > count) flag('shown', 'shown 大于 count');
  const sealedN = num('sealedN'), preN = num('preN'), preRate = num('preRate');
  if (preN !== null && preN > 0 && sealedN !== null && preRate !== null
    && Math.abs(preRate - sealedN / preN * 100) > 0.11) flag('preRate', 'preRate 与 sealedN/preN 复算不符');
  if (preN === 0 && byTail.get('preRate')?.state === 'ok') flag('preRate', 'preN=0 时 preRate 应为 null');
  const rz = num('rzBalance'), rq = num('rqBalance'), tot = num('totalBalance');
  if (rz !== null && rq !== null && tot !== null && Math.abs(tot - rz - rq) > 1) {
    flag('totalBalance', 'totalBalance 与 rz+rq 复算不符');
  }
  const cap = num('capital'), mkt = num('market'), pos = num('positionPct');
  if (cap !== null && cap > 0 && mkt !== null && pos !== null
    && Math.abs(pos - mkt / cap * 100) > 0.11) flag('positionPct', 'positionPct 与 market/capital 复算不符');
  const scanned = num('totalScanned'), stocks = num('totalStocks'), signals = num('totalSignals');
  if (isSixRulePage(payload)) {
    const issue = sixRulePageIssue(payload);
    if (issue?.state === 'invalid') flag(issue.field, issue.issue);
  } else {
    if (scanned !== null && stocks !== null && scanned > stocks) flag('totalScanned', 'totalScanned 大于 totalStocks');
    if (scanned !== null && signals !== null && signals > scanned) flag('totalSignals', 'totalSignals 大于 totalScanned，coverage 不对账');
    if (scanned !== null && itemsLen !== null && itemsLen > scanned) flag('totalScanned', '本页行数大于 totalScanned，coverage 不对账');
    if (byTail.get('completeForScope')?.value === true
      && scanned !== null && stocks !== null && scanned < stocks)
      flag('completeForScope', 'completeForScope=true 但 totalScanned 小于 totalStocks，coverage 矛盾');
    if (signals !== null && itemsLen !== null && signals < itemsLen) flag('totalSignals', 'totalSignals 小于本页行数');
    if (signals !== null && itemsLen !== null && signals > itemsLen && !paged(payload)) flag('totalSignals', 'totalSignals 大于本页行数且无分页证据，计数不对账');
  }
  const hasMore = byTail.get('hasMore')?.value;
  for (const nxt of ['nextCursor', 'nextEnd']) {
    const r = byTail.get(nxt);
    if (!r) continue;
    if (Object.is(hasMore, false) && r.state === 'ok') flag(nxt, 'hasMore=false 时应为 null');
    if (hasMore === true && (r.state === 'missing' || r.state === 'ok-null')) {
      r.state = 'invalid'; r.issues = [...r.issues, 'hasMore=true 时下一页游标缺失'];
    }
  }
  if (byTail.get('snapshotRetained')?.value === true
    && byTail.get('snapshotDay')?.state === 'missing') {
    const r = byTail.get('snapshotRetained');
    r.state = 'invalid'; r.issues = [...r.issues, 'snapshotRetained=true 须带 snapshotDay'];
  }
  return rows;
}

export function consumeRoute(payload, route, ctx = {}) {
  const specs = P2A_FDGET158.filter(s => s.route === route);
  const rows = specs.map(s => extractField(payload, s, ctx));
  return crossCheck(isObj(payload) ? payload : {}, rows);
}

export function summarizeP2A(rows) {
  const byState = {}, byComplexity = {};
  for (const r of rows) {
    byState[r.state] = (byState[r.state] ?? 0) + 1;
    byComplexity[r.complexity] = (byComplexity[r.complexity] ?? 0) + 1;
  }
  return { total: rows.length, byState, byComplexity,
    success: false, acceptance: 'not-formally-accepted', level: 'partial' };
}

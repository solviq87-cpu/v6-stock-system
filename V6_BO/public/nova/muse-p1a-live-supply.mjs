// 12再下一波：muse-live 宿主供数翻译（executionSupply 供给面）。
// 只翻译页面已取真实回包（fetched 路由表）里已有的扫描全集
// 字段为逐池分母，逐项标注 value+day+source；不造值：
// - 分母只认 denominator/totalScanned/totalStocks/
//   universeCount/scannedCount（扫描/名册全集口径，与
//   muse-p1a-closeout DENOM_KEYS 同口径）；totalSignals/
//   total/count 是命中数不是分母，明确不取；roster 汇总
//   （页面已取回包 code-name 计数）非权威全名册，不升格。
// - 每池只从自身来源取分母（路由池=自身路由回包；
//   dashboard 池=/api/state.dashboard；涨停图谱=
//   ztReviewPoolMeta），不把 matches 全集扩散到其余 21 池
//   冒充逐池扫描真源；多源/多字段不一致整池不供并登记
//   conflict，串日（回包日≠宿主交易日）不供。
// - 拒绝信封回包（判定真源 payloadRejection）整路不取数。
// - supplyById：直供视图条目（无声明路由）页面当前无生产
//   者，如实空供并在 notes 登记，不拿路由回包改名冒充直供
//   视图载荷；宿主后续生产后在此补映射。
// acceptance 恒 not-formally-accepted，partial≠转完整/签收。
import { payloadRejection } from './muse-wiring-state.mjs';
import { P1A_SPEC63_SUPPLY } from './muse-p1a-closeout.mjs';
import { p1aScanPublication } from './muse-p1a43-extract.mjs';
import { produceEV14, produceEV08, fetchEvidenceOf }
  from './muse-01-closeout4.mjs'; // 01闭环:EV14/EV08页面生产者

const DENOM_KEYS = ['denominator', 'totalScanned', 'totalStocks',
  'universeCount', 'scannedCount'];
const isObj = (v) => !!v && typeof v === 'object'
  && !Array.isArray(v);
const day10 = (v) => {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(v.trim());
  if (!m) return null;
  const t = Date.parse(m[1] + 'T00:00:00Z');
  return Number.isFinite(t)
    && new Date(t).toISOString().slice(0, 10) === m[1]
    ? m[1] : null;
};
const nonNegInt = (v) => Number.isSafeInteger(v) && v >= 0
  ? v : null;

// 单来源对象分母候选：{values:Set, sources:[], illegal:[]}
function denomFrom(obj, sourceLabel, scan) {
  const values = new Set(), sources = [], illegal = [];
  if (!isObj(obj) || payloadRejection(obj))
    return { values, sources, illegal, day: null };
  for (const k of DENOM_KEYS) {
    if (scan && k === 'totalStocks') continue;
    if (obj[k] === undefined || obj[k] === null) continue;
    const v = nonNegInt(obj[k]);
    if (v === null) { illegal.push(`${sourceLabel}.${k}`); continue; }
    values.add(v); sources.push(`${sourceLabel}.${k}=${v}`);
  }
  return { values, sources, illegal,
    day: day10(obj.day ?? obj.tradeDate ?? obj.snapshotDay
      ?? obj.auctionDay) };
}

// 池自身来源对象：路由池取自身路由回包；state 池只取与池
// 定义同源的 state 子对象（dashboard 两池/涨停图谱 meta），
// 其余 state 池无扫描全集字段真源，如实不供。
function poolSourceObject(spec, routeTable) {
  if (spec.poolRoute) {
    const body = routeTable[spec.poolRoute];
    return isObj(body)
      ? { obj: body, label: spec.poolRoute } : null;
  }
  const state = routeTable['/api/state'];
  if (!isObj(state)) return null;
  if (spec.id === 'POOL01' || spec.id === 'POOL10')
    return isObj(state.dashboard)
      ? { obj: state.dashboard, label: '/api/state.dashboard' }
      : null;
  if (spec.id === 'POOL19')
    return isObj(state.ztReviewPoolMeta)
      ? { obj: state.ztReviewPoolMeta,
          label: '/api/state.ztReviewPoolMeta' }
      : null;
  return null;
}

export function deriveP1aLiveSupply(fetchedByRoute, opts = {}) {
  const routeTable = isObj(fetchedByRoute) ? fetchedByRoute : {};
  const hostDay = day10(isObj(opts) ? opts.tradeDay : null);
  const poolDenominators = {};
  const denominatorSources = [];
  const conflicts = [];
  for (const spec of Object.values(P1A_SPEC63_SUPPLY)) {
    if (spec.supply !== 'poolBoard+denominator') continue;
    const src = poolSourceObject(spec, routeTable);
    if (!src) continue;
    const scan = p1aScanPublication(spec.poolRoute, src.obj, opts ?? {});
    if (scan === null) {
      conflicts.push(spec.id + ' 原扫描范围、分页或时点未通过核验');
      continue;
    }
    const { values, sources, illegal, day } =
      denomFrom(src.obj, src.label, scan);
    for (const f of illegal)
      conflicts.push(`${spec.id} 分母字段非法不供:${f}`);
    if (!values.size) continue;
    const supplyDay = day ?? hostDay;
    if (!supplyDay) {
      conflicts.push(`${spec.id} 分母无日期不供（须 value+day+source）`);
      continue;
    }
    if (hostDay && day && day !== hostDay) {
      conflicts.push(
        `${spec.id} 分母串日不供:${src.label} ${day}≠${hostDay}`);
      continue;
    }
    if (values.size > 1) {
      conflicts.push(`${spec.id} 分母多字段不一致不供:`
        + sources.join(','));
      continue;
    }
    const value = [...values][0];
    const legacy = !scan && (spec.id === 'POOL02' || spec.id === 'POOL11');
    // Older route dumps can corroborate an explicit scanned number, never
    // supply one from hit count alone and never authenticate the publication.
    if (legacy && src.obj.totalScanned !== value) continue;
    poolDenominators[spec.id] = Object.freeze({
      denominator: value, day: supplyDay,
      ...(legacy ? { publicationUnconfirmed: true } : {}),
      source: sources.join('+') });
    denominatorSources.push(Object.freeze({
      id: spec.id, poolName: spec.poolName, value,
      ...(legacy ? { publicationUnconfirmed: true } : {}),
      day: supplyDay, source: sources.join('+') }));
  }
  const directViewIds = Object.values(P1A_SPEC63_SUPPLY)
    .filter((s) => s.supply === 'direct-view')
    .map((s) => s.id);
  return Object.freeze({
    poolDenominators: Object.freeze(poolDenominators),
    // 01闭环：EV14/EV08 已有页面生产者（缺项上下文/池
    // 运行三态，由 fetched 路由表实际派生）；其余直供视图
    // 仍无生产者，空供如实登记，不改名冒充。
    supplyById: Object.freeze({
      ...(produceEV14(routeTable, opts)
        ? { EV14: produceEV14(routeTable, opts) } : {}),
      // 空表无真实取数证据不供 EV08，防 not-run 假绿
      ...(fetchEvidenceOf(routeTable, opts).ok
        ? { EV08: produceEV08(routeTable) } : {}),
    }),
    denominatorSources: Object.freeze(denominatorSources),
    conflicts: Object.freeze(conflicts),
    directViewUnsupplied: Object.freeze(directViewIds),
    notes: Object.freeze([
      '分母只取各池自身来源扫描全集字段，roster汇总不升格、'
        + 'matches全集不扩散其余池',
      `直供视图${directViewIds.length}条页面无生产者，`
        + 'supplyById空供如实missing',
    ]),
    acceptance: 'not-formally-accepted',
  });
}

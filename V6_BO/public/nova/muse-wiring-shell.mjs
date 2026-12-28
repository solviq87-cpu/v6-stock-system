import {stateMovement} from './pool-evidence.mjs';
import {focusedSelection,selectionUnconfirmed} from './system-picks.mjs';
import {shortlineExpiry,presealExpiry,boardPoolHeld,dailyPublicationWindow,dailyEmptyReceipt,poolArchiveDate,publicationVeto,closedPoolArchiveState,emptyPoolOutcome,poolReportedCount,receiptLayers} from './pool-receipt.mjs';
import { registry } from "./muse-wiring-registry.mjs";
import { payloadRejection, simulatedMarker, rowRejection, todayShanghai, isStrictDateString, hasAccessorProperty, readableSection } from './muse-wiring-state.mjs';
import {
  POOLS22,
  PATTERNS6,
  STATE_LABELS,
  classifyState,
  escapeHtml,
  formatField,
  filterRows,
  sortRows,
  paginate
} from "./muse-wiring-batch1.mjs";
import { stripSensitive } from "./muse-wiring-sensitive.mjs";
import { permissionFor } from "./muse-wiring-permissions.mjs";
import {
  READ_ONLY_ROUTES,
  planCardQuery,
  executeCardQuery,
  extractRows
} from "./muse-wiring-cards.mjs";

export const WRITE_CARDS = new Set([
  "C07",
  "C08",
  "C09",
  "C11",
  "C13",
  "C14",
  "C15",
  "C16",
  "C25",
  "C28",
  "C35",
  "C36"
]);

const hasOwn = (value, key) =>
  value != null && Object.prototype.hasOwnProperty.call(value, key);

const collectionValues = value => {
  if (value instanceof Map) return [...value.values()];
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.cards)) return value.cards;
  if (value && typeof value === "object") return Object.values(value);
  return [];
};

const findCard = cardId => {
  if (registry instanceof Map) return registry.get(cardId);

  if (hasOwn(registry, cardId)) return registry[cardId];

  return collectionValues(registry).find(
    card => card && String(card.id ?? card.cardId ?? card.code) === cardId
  );
};

const routePath = route => {
  if (typeof route === "string") return route;
  if (!route || typeof route !== "object") return null;
  return route.path ?? route.route ?? route.url ?? route.endpoint ?? null;
};

const routeList = value => {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return [...value];
  if (value instanceof Map) return [...value.values()];
  if (typeof value[Symbol.iterator] === 'function') return [...value]; // 权限不可变门面
  return [];
};

const readonlyRoutePaths = (() => {
  const values =
    READ_ONLY_ROUTES instanceof Set
      ? [...READ_ONLY_ROUTES]
      : routeList(READ_ONLY_ROUTES);

  return new Set(values.map(routePath).filter(Boolean));
})();

const plannedRoutes = cardId => {
  try {
    const plan = planCardQuery(cardId);
    if (!plan) return [];

    if (Array.isArray(plan)) return plan;

    return routeList(
      plan.routes ??
        plan.route ??
        plan.paths ??
        plan.queries ??
        plan.endpoints ??
        plan.path
    );
  } catch {
    return [];
  }
};

const cardRoutes = (card, cardId) => {
  const declared = routeList(
    card.routes ??
      card.apiRoutes ??
      card.endpoints ??
      card.route ??
      card.path ??
      card.api
  );

  const source = declared.length ? declared : plannedRoutes(cardId);
  const seen = new Set();

  return source
    .map(routePath)
    .filter(path => {
      if (!path || seen.has(path)) return false;
      seen.add(path);
      return true;
    })
    .map(path => {
      const readOnly = readonlyRoutePaths.has(path);
      return {
        path,
        readOnly,
        reason: readOnly
          ? "已确认只读可查询"
          : "写操作或待后台确认不自动调用"
      };
    });
};

export function cardShell(cardId, role = null) {
  const id = String(cardId);
  const card = findCard(id);

  if (!card) {
    throw new Error(`未知卡片: ${id}`);
  }

  const routes = cardRoutes(card, id);

  return {
    id,
    name: card.name ?? card.title ?? card.label ?? id,
    priority: card.priority ?? null,
    status: registry.bindingStatus(id),
    criteria:
      card.criteria ??
      card.acceptanceCriteria ??
      card.acceptance ??
      card.requirements ??
      null,
    routes: routes.map(r => ({
      ...r,
      allowed: permissionFor(role, 'GET', r.path).allow,
      reason: !r.readOnly ? r.reason
        : permissionFor(role, 'GET', r.path).allow ? r.reason
        : '编辑路由或角色未知：不发请求',
    })),
    writeCard: WRITE_CARDS.has(id),
    canQuery: routes.some(route => permissionFor(role, 'GET', route.path).allow)
  };
}

export function createCardSession() {
  let selected = null;
  let version = 0;
  let storedCardId = null;
  let storedResult;
  let hasStoredResult = false;

  const clearResult = () => {
    storedCardId = null;
    storedResult = undefined;
    hasStoredResult = false;
  };

  const resultGeneration = result => {
    if (!result || typeof result !== "object") return null;

    const value =
      result.generation ??
      result.__generation ??
      result.sessionGeneration ??
      result.meta?.generation;

    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  };

  return {
    select(cardId) {
      const shell = cardShell(cardId);
      selected = shell;
      version += 1;
      clearResult();

      return {
        ...shell,
        generation: version
      };
    },

    current() {
      return selected;
    },

    setResult(cardId, result) {
      const id = String(cardId);
      const suppliedGeneration = resultGeneration(result);

      if (
        !selected ||
        selected.id !== id ||
        suppliedGeneration === null ||
        suppliedGeneration !== version
      ) {
        return false;
      }

      storedCardId = id;
      storedResult = result;
      hasStoredResult = true;
      return true;
    },

    resultFor(cardId) {
      const id = String(cardId);

      if (
        !selected ||
        selected.id !== id ||
        storedCardId !== id ||
        !hasStoredResult
      ) {
        return undefined;
      }

      return storedResult;
    },

    invalidate() {
      version += 1;
      clearResult();
      return version;
    },

    generation() {
      return version;
    }
  };
}

const stateLabel = state => STATE_LABELS?.[state] ?? String(state);
const classifyPayload = payload => { try { return classifyState({ data: payload }); } catch { return "missing"; } };
const itemName = item => {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return String(item ?? "");
  return String(item.name ?? item.pool ?? item.pattern ?? item.label ?? item.title ?? item.id ?? "");
};
const rowsFrom = payload => {
  try { const rows = extractRows(payload); return Array.isArray(rows) ? rows : []; }
  catch { return []; }
};
// 主工程 18:40 C03 原 22 池读法：state 内池同读一份 /api/state，不另建池表/调度；
// 盘后先取 closeSession.cards[id]；编辑池查看者不发请求、显权限不足；
// freezeUnavailable/locked/缺档/未就绪不得计 0（count=null、rows=null）。
export const POOL_DEFS = [
  { id: "ranked", pool: "系统精选", source: "dashboard.rows（回退 pool）", kind: "ranked" },
  { id: "quant", pool: "量化发现", source: "/api/quant-picks", kind: "route", route: "/api/quant-picks" },
  { id: "auction", pool: "竞价引力", source: "/api/auction-resonance", kind: "route", route: "/api/auction-resonance" },
  { id: "intraday", pool: "盘中动量", source: "/api/intraday-strong", kind: "route", route: "/api/intraday-strong" },
  { id: "relay-first", pool: "一进二", source: "state.yierList", kind: "state", key: "yierList", editOnly: true },
  { id: "relay-second", pool: "二进三", source: "state.lianbanList(isSecondBoard)", kind: "state", key: "lianbanList", filter: r => r?.isSecondBoard === true, editOnly: true },
  { id: "relay-next", pool: "连板接力", source: "state.lianbanList", kind: "state", key: "lianbanList", editOnly: true },
  { id: "movement", pool: "异动轨迹", source: "state.abMove", kind: "state", key: "abMove" },
  { id: "conditions", pool: "十四条件", source: "state.myrules", kind: "state", key: "myrules" },
  { id: "focused", pool: "重点跟踪", source: "dashboard.rows(focused)", kind: "focused" },
  { id: "matches", pool: "全部命中", source: "/api/v6/matches", kind: "route", route: "/api/v6/matches" },
  { id: "trend", pool: "趋势轨道", source: "state.trendPool", kind: "state", key: "trendPool" },
  { id: "ztpre", pool: "形态前沿", source: "state.ztPre", kind: "state", key: "ztPre" },
  { id: "scan", pool: "全市场扫描", source: "state.trendScan", kind: "state", key: "trendScan" },
  { id: "steady", pool: "稳态上行", source: "state.steadyUp", kind: "state", key: "steadyUp" },
  { id: "smallyang", pool: "小阳线", source: "state.smallyang", kind: "state", key: "smallyang" },
  { id: "pre", pool: "蓄势池", source: "state.pre", kind: "state", key: "pre" },
  { id: "buzhang", pool: "补涨链", source: "state.buzhang", kind: "state", key: "buzhang" },
  { id: "limits", pool: "涨停图谱", source: "state.ztReviewPool", kind: "limits" },
  { id: "wash", pool: "洗盘观察", source: "/api/wash-trend", kind: "route", route: "/api/wash-trend", editOnly: true },
  { id: "preseal", pool: "封板前哨", source: "/api/preseal", kind: "route", route: "/api/preseal", editOnly: true },
  { id: "shortline", pool: "短线信号", source: "/api/shortline", kind: "route", route: "/api/shortline", editOnly: true },
];
const unavailable = payload =>
  payload?.freezeUnavailable === true || payload?.locked === true ||
  Object.is(payload?.ready, false) || payload?.unavailable === true ||
  !!payloadRejection(payload) || simulatedMarker(payload);
// An original receipt has both a first-knowable cutoff and a shorter
// supplier deadline. Check them independently, including nested vetoes.
export function poolSourceAvailable(source,day,now,cutoff=now) {
  if (!source||!day||!Number.isSafeInteger(now)||!Number.isSafeInteger(cutoff)||cutoff<=0||cutoff>now) return false;
  for (const v of receiptLayers(source)) {
    if(v==null)continue;
    if(!readableSection(v)||v.valid===false||v.complete===false||
       'sessionRole' in v&&v.sessionRole!=='edit'||'authenticated' in v&&v.authenticated!==true||
       ['day','tradeDate','snapshotDay','sourceTradeDate'].some(k=>v[k]!=null&&poolArchiveDate(v[k])!==day)||
       ['expired','revoked','withdrawn','invalidated','retracted','superseded','partial','conflict','sourceConflict',
        'quoteSourceConflict','quoteConflict','stale','delayed','simulated','synthetic','fixture','mock','testSample']
        .some(k=>v[k]!=null&&v[k]!==false)||
       ['expiredAt','revokedAt','withdrawnAt','invalidatedAt','retractedAt','supersededAt'].some(k=>v[k]!=null)||
       ['status','state','feedStatus','quoteStatus','evidenceStatus'].some(k=>typeof v[k]==='string'&&
        /^(?:expired|revoked|withdrawn|invalidated|retracted|superseded|partial|incomplete|conflict|conflicting|stale|delayed|invalid|unavailable|error)$/i.test(v[k].trim())))return false;
    for(const k of ['firstKnownAt','knownAt','availableAt','receivedAt','capturedAt','revisedAt','publishedAt',
        'recordedAt','generatedAt','asOf','expiresAt','validUntil','baseResearchUntil']) {
      if(v[k]==null)continue;
      const t=typeof v[k]==='string'&&isStrictDateString(v[k])&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v[k])?Date.parse(v[k]):v[k];
      const expiry=['expiresAt','validUntil','baseResearchUntil'].includes(k);
      if(!Number.isSafeInteger(t)||t<=0||t>=8e15||(expiry?t<now:t>cutoff))return false;
    }
  }
  return true;
}
const ordinaryList=rows=>Array.isArray(rows)&&Reflect.ownKeys(rows).length===rows.length+1&&
  rows.every((_,i)=>Object.hasOwn(rows,i));
function project(value,patch) {
  const properties=Object.getOwnPropertyDescriptors(value);
  for(const [key,next] of Object.entries(patch)){
    if(!properties[key]||!('value' in properties[key]))return value;
    if(next===undefined)delete properties[key];else properties[key].value=next;
  }
  const copy=Array.isArray(value)?[]:Object.create(Object.getPrototypeOf(value));
  return Object.defineProperties(copy,properties);
}
// The live scanner marks its basis as unverified and lists the unexpanded
// score inputs. Neither may be upgraded. Validate the unmodified opening
// first, then inspect its deeply nested provider receipt separately so the
// generic provenance depth limit remains unchanged for every other source.
const auctionResearch={researchOnly:true,canTrade:false,canNotify:false,liveCertified:false};
function auctionBoardReceipt(p,expected,now){
  if(hasAccessorProperty(p))return null;
  const a=p.auctionEvidence,s=p.screening,day=poolArchiveDate(p.snapshotDay);
  const start=Date.parse(day+'T00:00:00+08:00'),open=start+565*60000;
  const inDay=t=>Number.isSafeInteger(t)&&t>=start&&t<start+86400000&&t<=p.asOf;
  const current=v=>poolSourceAvailable(v,day,now,p.asOf);
  const basis=v=>current(v)&&v.status==='same-day-capture-unverified'&&v.phase===3&&v.stale===false&&
    v.eligibleForAuctionEvidence===true&&v.verifiedLive===false&&v.executedAmountCertified===false&&
    v.providerQuoteAt===null&&poolArchiveDate(v.auctionDay)===day&&poolArchiveDate(v.stockSnapshotDay)===day&&
    (v.capturedAt===null&&v.publishedAt==null||
      inDay(v.capturedAt)&&inDay(v.publishedAt)&&v.capturedAt>=open&&v.capturedAt<open+300000&&
      v.capturedAt<=v.publishedAt&&v.capturedAt<=p.stockSnapshotAt);
  if(!day||expected!=null&&poolArchiveDate(expected)!==day||!inDay(p.asOf)||!inDay(p.stockSnapshotAt)||
     !current(p)||!current(s)||!basis(a)||p.marketFrozen||p.isSnapshot||p.boardFallback||p.freezeUnavailable||
     p.canNotify===true||p.canTrade===true||p.liveCertified===true||
     !['all','main','gem'].includes(p.board)||!/^[a-f0-9]{64}$/.test(p.stockSnapshotVersion)||
     p.baseResearchUntil!=null&&p.baseResearchUntil>p.stockSnapshotAt+600000||
     !ordinaryList(p.items)||!p.items.length||p.items.length>50||p.items.length>p.count||
     ![s.policy,s.outside,s.unjudged,p.totalScanned,p.candidateCount,p.count].every(n=>Number.isSafeInteger(n)&&n>=0)||
     p.totalScanned!==s.policy+s.unjudged+s.outside+p.candidateCount||p.count>p.candidateCount||
     p.reportedCount!=null&&p.reportedCount!==p.count||poolReportedCount(p,'auction',{day,state:'live'})!==p.count)return null;
  const rows=[];
  for(const r of p.items){
    const stages=r.conditionInputs,c=r.conditionCoverage;
    if(!current(r)||!ordinaryList(stages)||stages.length!==1||
       c?.schemaVersion!==1||c.scope!=='producer-local-conditions'||c.status!=='partial'||
       !ordinaryList(c.producers)||c.producers.length!==1||c.producers[0]!=='auctionResonanceScan'||
       !ordinaryList(c.missing)||!c.missing.length||c.missing.some(g=>!g?.id||g.source!=='server.js#auctionResonanceScan')||
       !current(project(c,{status:undefined})))return null;
    const stage=stages[0],v=stage?.values,b=v?.auctionBasis,i=v?.auctionInput,e=r.openingEvidence;
    if(!current(stage)||!current(v)||stage.producer!=='auctionResonanceScan'||stage.evaluatedAt!==p.asOf||
       v.board!==p.board||!basis(b)||['capturedAt','publishedAt','restoredTiming'].some(k=>a[k]!==b[k]))return null;
    let input=i;
    if(i==null){
      if(r.auctionInputStatus!=='sector-only'||r.auctionEvidenceStatus!=='no-matching-auction-evidence'||
         e!=null||r.auctionQuoteAt!=null||r.auctionPct!=null)return null;
    }else{
      const orig=i.fourteenAuctionEvidence;
      if(!current(i)||unavailable(i)||i.code!==r.code||r.auctionPct!==i.auctionPct)return null;
      if(e==null){
        if(r.auctionInputStatus!=='auction-snapshot-unverified'||r.auctionEvidenceStatus!==a.status||
           orig!=null||r.auctionQuoteAt!=null||i.auctionEvidenceKind!=null)return null;
      }else{
        if(!current(e)||!current(orig)||r.auctionInputStatus!=='provider-opening-field'||
           i.auctionEvidenceKind!=='provider-opening-field-before-continuous'||r.auctionEvidenceStatus!==i.auctionEvidenceKind||
           !['eastmoney','tencent'].includes(e.source)||!(Number.isFinite(e.price)&&e.price>0)||
           !(Number.isFinite(e.amount)&&e.amount>0)||!Number.isFinite(i.auctionPct)||
           !inDay(e.quoteAt)||e.quoteAt<open||e.quoteAt>e.receivedAt||!inDay(e.receivedAt)||e.receivedAt>=open+300000||
           e.receivedAt>(a.capturedAt??p.asOf)||r.auctionQuoteAt!==e.quoteAt||
           [i,orig].some(x=>x.code!==e.code||x.price!==e.price||x.quoteAt!==e.quoteAt||
             x.receivedAt!==e.receivedAt||x.quoteSource!==e.source)||
           orig.pct!==i.auctionPct||orig.amount!==e.amount||i.auctionAmount!==e.amount)return null;
        input=project(i,{fourteenAuctionEvidence:project(orig,{quoteSource:undefined})});
      }
    }
    const probe=project(v,{auctionBasis:project(b,{status:undefined}),auctionInput:input});
    rows.push(project(r,{conditionCoverage:project(c,{status:undefined}),
      conditionInputs:project(stages,[project(stage,{values:probe})])}));
  }
  return project(p,{auctionEvidence:project(a,{status:undefined}),items:project(p.items,rows)});
}
// Only after shortlineExpiry has reconciled every original rank, an integer
// screening.truncated describes the ten-row display cap, not missing input.
// Keep inherited and non-enumerable vetoes and the original response intact.
function shortlineBoardReceipt(payload){
  const s=payload.screening;
  if(!s.reasons||!(s.truncated>0)||s.omittedRanks?.length!==s.truncated||'omittedQualifiedRows' in s)return payload;
  const envelope=Object.getOwnPropertyDescriptors(payload);
  const fields=Object.getOwnPropertyDescriptors(s);
  if(envelope.screening?.value!==s||fields.truncated?.value!==s.truncated)return payload;
  fields.omittedQualifiedRows=fields.truncated;
  delete fields.truncated;
  envelope.screening.value=Object.create(Object.getPrototypeOf(s),fields);
  return Object.create(Object.getPrototypeOf(payload),envelope);
}
// A valid wash scan can contain an uncalibrated repair study, an unavailable
// hypothetical cost and a notification integration still pending. These three
// producer fields do not reject the scan. Test the unmodified receipt first,
// then omit only the known descriptive labels from the generic status check.
// Keep the original response, all nested vetoes and disabled permissions.
function washBoardReceipt(payload,day){
  if(payload?.repairNotificationStatus!=='assistant-policy-integration-pending'||
     payload.washCoverage?.receivedRows==null||!ordinaryList(payload.items)||!ordinaryList(payload.repairSignals)||
     poolReportedCount(payload,'wash',closedPoolArchiveState(payload,day))==null)return payload;
  function study(signal){
    if(signal?.strategyVersion!=='fayo-repair-patterns-20261130-v1'||signal.schemaVersion!==1||
       signal.researchStatus!=='unverified'||signal.calibratedProbability!==false||
       signal.canTrade!==false||signal.canNotify!==false)return signal;
    const patch={researchStatus:undefined},v=signal.volumeProfile,c=v?.hypotheticalCost;
    if(v?.version==='fayo-volume-profile-20261130-v1'&&c?.status==='unavailable'&&
       c.reason==='historical-volume-profile-unavailable'&&c.actualCost===false&&c.method===null&&
       c.observedModelCoverage===null&&c.estimatedMeanAllocatedCost===null&&c.unobservedInitialMass===null)
      patch.volumeProfile=project(v,{hypotheticalCost:project(c,{status:undefined})});
    return project(signal,patch);
  }
  return project(payload,{repairNotificationStatus:undefined,
    items:project(payload.items,payload.items.map(row=>project(row,{repairSignal:study(row.repairSignal)}))),
    repairSignals:project(payload.repairSignals,payload.repairSignals.map(study))});
}
// 第八轮视图层：模拟载荷单独标 simulated（行清空、count=null 不计 0），
// 不混作 missing/empty/ready 透传。
const simResult = (def, extra = {}) =>
  poolResult(def, "simulated", "模拟数据（非真实，不计0）", null, extra);
function poolResult(def, state, label, rows, extra = {}) {
  // batch23 H6：所有池分支（ranked/focused/limits/shortline/route/state/
  // 收盘档案）统一在此过滤拒绝/模拟行，不再直读透传；全坏不 ready 不计 0。
  if (Array.isArray(rows) && (state === 'ready' || state === 'empty')) {
    // batch79: 池行代码非六位/日期在未来/同股重复此前 ready 且
    // count 虚增;中央过滤同口径(无 code 行保留,板块 BK 代码保留)
    const seenCode = new Set();
    const good = rows.filter((r) => {
      if (r && typeof r === 'object' && (simulatedMarker(r) || rowRejection(r)))
        return false;
      if (!r || typeof r !== 'object') return false;
      if (r.code != null) {
        const c = String(r.code);
        if (!/^\d{6}$/.test(c) && !/^BK\d{4}$/i.test(c)) return false;
        if (seenCode.has(c)) return false;
        seenCode.add(c);
      }
      const rd = r.date ?? r.tradeDate ?? r.day;
      if (rd != null && rd !== '') {
        const d = String(rd).slice(0, 10).replaceAll('-', '');
        // batch80: 非法日历日(2026-02-30)此前 ready
        if (!/^\d{8}$/.test(d) || d > todayShanghai().replaceAll('-', '') ||
            !isStrictDateString(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`))
          return false;
      }
      // batch80: 池行 pct=999/量额为负此前 ready
      // batch82: pct/volume/amount 为字符串等非数值此前 ready 透传
      const pct = r.pct ?? r.changePct;
      if (pct != null && (typeof pct !== 'number' ||
          !Number.isFinite(pct) || Math.abs(pct) > 35))
        return false;
      for (const k of ['volume', 'amount'])
        if (r[k] != null && (typeof r[k] !== 'number' ||
            !Number.isFinite(r[k]) || r[k] < 0))
          return false;
      return true;
    });
    if (rows.length && !good.length)
      return { id: def.id, pool: def.pool, source: def.source, state: 'error',
        label: '行数据拒绝（不计0）', rows: null, count: null, ...extra };
    rows = good;
    state = good.length ? 'ready' : 'empty';
    if (!good.length && def.id!=='shortline') label = '真实空池';
  }
  const okRows = Array.isArray(rows) ? stripSensitive(rows) : null;
  return { id: def.id, pool: def.pool, source: def.source, state, label,
    rows: okRows, count: okRows ? okRows.length : null, ...extra };
}
// Match the native C03 reader. A returned page is not the publisher's total.
const receiptPools = new Set(['quant','matches','auction','intraday','wash']);
function receiptResult(def,data,rows,expectDay,tradeDate,meta={},close=false) {
  if(publicationVeto(data,def.id))return poolResult(def,'missing','原扫描凭据失效（不计0）',null,{tradeDate});
  const archive=closedPoolArchiveState(data,expectDay);
  const reported=poolReportedCount(data,def.id,archive);
  const unconfirmed=['quant','matches','intraday','wash'].includes(def.id)&&reported==null;
  if(unconfirmed){
    meta.publicationUnconfirmed=true;
    // Preserve page rows as observations, never a claimed publisher total.
    delete meta.completeForScope;
    delete meta.totalStocks;
    delete meta.totalScanned;
    delete meta.totalSignals;
  }
  if (!rows.length) {
    const outcome=emptyPoolOutcome(data,def.id,archive);
    if(outcome.state!=='zero-hit')return poolResult(def,'missing',outcome.label,null,{tradeDate,meta});
    return poolResult(def,'empty',outcome.label,[],{tradeDate,meta});
  }
  const result=poolResult(def,'ready',close?'正常（收盘档案）':
    meta.boardFallback===true?'正常（板块兜底，非原生命中）':'正常',rows,{tradeDate,meta});
  if(unconfirmed&&result.state==='ready')
    result.label=(meta.boardFallback===true?'板块兜底，非原生命中。':'')+'已返回记录，扫描回执待核验';
  if(reported>0&&result.count===data.items.length&&result.rows.every((r,i)=>r.code===data.items[i].code))
    meta.reportedCount=reported;
  if(def.id==='auction'&&!close&&data.auctionEvidence){
    if(!meta.reportedCount||result.count!==data.items.length)
      return poolResult(def,'missing','竞价原始行不齐（不计0）',null,{tradeDate});
    Object.assign(meta,auctionResearch,{basisStatus:data.auctionEvidence.status});
    result.rows=result.rows.map(r=>({...r,...auctionResearch}));
    result.label='竞价观察（来源未认证，条件归因未齐，仅供研究）';
  }
  return result;
}
export function poolBoard(payloadByRoute = {}, role = null, opts = {}) {
  // batch79: null 入参此前抛错
  if (!payloadByRoute || typeof payloadByRoute !== 'object') payloadByRoute = {};
  if (!opts || typeof opts !== 'object') opts = {};
  const rawState = payloadByRoute["/api/state"] ?? null;
  const stateSim = simulatedMarker(rawState);
  const stateBad = unavailable(rawState);
  const state = stateBad ? null : rawState;
  const effRole = role ?? null; // 角色只认调用方会话，回包自报 sessionRole 不授权
  const expectDay = opts.expectDay ?? state?.marketClock?.day ?? null;
  const closeCards = state?.closeSession?.cards ?? null;
  // batch21 B-H5：snapshotDay 与 marketClock.day 矛盾三分支同口径不 ready
  const clockDay = state?.marketClock?.day ?? null;
  const snapDay = state?.snapshotDay ?? null;
  const day10 = (d) => { const t = String(d ?? '').trim();
    return /^\d{8}$/.test(t) ? `${t.slice(0,4)}-${t.slice(4,6)}-${t.slice(6,8)}`
      : t.slice(0, 10); };
  const dayContradiction = clockDay && snapDay && day10(clockDay) !== day10(snapDay);
  const stateDay = snapDay ?? clockDay ?? state?.closeSession?.tradeDate ?? null;
  return POOL_DEFS.map(def => {
    if (def.editOnly && effRole !== "edit")
      return poolResult(def, "forbidden", "权限不足（仅编辑，未请求）", null);
    // 盘后优先收盘档案卡
    const close = closeCards?.[def.id];
    if (close != null) {
      if (simulatedMarker(close)) return simResult(def);
      if (unavailable(close)) return poolResult(def, "missing", "收盘档案缺档/未就绪（不计0）", null);
      if (dayContradiction)
        return poolResult(def, "stale", "snapshotDay 与 marketClock 矛盾（不计0）", null, { tradeDate: snapDay });
      const closeDay = close?.snapshotDay ?? close?.tradeDate ?? close?.date ?? close?.day ??
        state?.closeSession?.tradeDate ?? null;
      if (expectDay && !closeDay)
        return poolResult(def, "missing", "收盘档案无日期，期望日已知不判 ready（不计0）", null);
      if (expectDay && closeDay && day10(closeDay) !== day10(expectDay))
        return poolResult(def, "stale", "收盘档案日期不一致（不计0）", null, { tradeDate: closeDay });
      if (def.id==='shortline')
        return poolResult(def,'stale','短线收盘资料仅供复盘，不能确认盘中入选（不计0）',null,{tradeDate:closeDay});
      if (!rowsFrom(close).length && !Array.isArray(close?.rows) && !Array.isArray(close?.items) && !Array.isArray(close?.candidates))
        return poolResult(def, "missing", "收盘档案缺档（不计0）", null);
      // 并行线E：candidates 也是行载体，extractRows 不认该键时不得误报空池
      let rows = rowsFrom(close);
      if (!rows.length && Array.isArray(close?.candidates)) rows = close.candidates.filter(r => r && typeof r === 'object' && !Array.isArray(r));
      if(receiptPools.has(def.id))return receiptResult(def,close,rows,expectDay,closeDay,{},true);
      return poolResult(def, rows.length ? "ready" : "empty",
        rows.length ? "正常（收盘档案）" : "真实空池（收盘档案）", rows,
        { tradeDate: close?.tradeDate ?? state?.closeSession?.tradeDate ?? null });
    }
    if (def.kind === "route") {
      if (!hasOwn(payloadByRoute, def.route))
        return poolResult(def, "missing", "未取数（手动查档 archiveOnly=1）", null);
      const payload = payloadByRoute[def.route];
      let checked=payload;
      if(def.id==='auction'&&payload&&typeof payload==='object'&&'auctionEvidence' in payload){
        checked=auctionBoardReceipt(payload,expectDay,opts.now??Date.now());
        if(!checked)return poolResult(def,'missing','竞价原池或依据无法核对（不计0）',null);
      }
      if (simulatedMarker(checked)) return simResult(def);
      // batch81: 池回包生成时点在未来/垃圾或交易日在未来此前 ready
      if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        for (const k of ['generatedAt', 'updatedAt']) {
          const v = payload[k];
          if (v == null || v === '') continue;
          const t = typeof v === 'number' ? v
            : typeof v === 'string' ? Date.parse(v) : NaN;
          if (!Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000)
            return poolResult(def, "error", "回包生成时点异常（不计0）", null);
        }
        const td = payload.tradeDate ?? payload.day;
        if (typeof td === 'string' && /^\d{4}-\d{2}-\d{2}/.test(td) &&
            td.slice(0, 10) > todayShanghai())
          return poolResult(def, "error", "回包交易日在未来（不计0）", null);
      }
      if (payload?.locked === true) return poolResult(def, "locked", "已锁定（非空池）", null);
      if (payload?.status==='not-ready') return poolResult(def,'missing','未判定 · 本批次尚未发布',null);
      let source=def.id==='wash'?washBoardReceipt(payload,expectDay):checked;
      if(def.id==='shortline'&&payload?.screening){
        try{
          if(!shortlineExpiry(payload,opts.now??Date.now())||
             !payload.candidates.length&&payload.screening.unjudged)
            return poolResult(def,"missing","短线来源待核实（不计0）",null);
          source=shortlineBoardReceipt(payload);
        }catch{return poolResult(def,"missing","短线原批次已失效或无法核实（不计0）",null);}
      }
      if (unavailable(source)) return poolResult(def, "missing", payload?.freezeUnavailable?'未判定 · 尚无该日策略归档（不计0）':'缺档/未就绪（不计0）', null);
      if(def.id==='preseal'&&payload&&!payload.marketFrozen){
        if(payload.sourceRecheckPending&&payload.sealedN==null)return poolResult(def,'missing','当日涨停池待核（不计0）',null);
        try{presealExpiry(payload,opts.now??Date.now());}
        catch{return poolResult(def,'missing','封板前哨的原池或留档时点待核（不计0）',null);}
      }
      // 并行线E：全部 route 池认 candidates（原仅 shortline 特判，
      // quant/matches 等仅 candidates 回包被误报真实空池）
      let rows = rowsFrom(source);
      if(def.id==='auction'&&checked!==payload){
        if(rows.length!==payload.items.length||rows.some((row,i)=>row.code!==payload.items[i].code))
          return poolResult(def,'missing','竞价原始行有冲突（不计0）',null);
        rows=payload.items;
      }
      if(def.id==='wash'&&source!==payload&&rows.length===payload.items.length&&
          rows.every((row,i)=>row.code===payload.items[i].code))rows=payload.items;
      if (!rows.length && Array.isArray(payload?.candidates))
        rows = payload.candidates.filter(r => r && typeof r === 'object' && !Array.isArray(r));
      const tradeDate = payload?.snapshotDay ?? payload?.day ?? payload?.tradeDate ?? null;
      const payloadClockDay = payload?.marketClock?.day ?? null;
      if (dayContradiction || (payloadClockDay && payload?.snapshotDay &&
          day10(payloadClockDay) !== day10(payload.snapshotDay)))
        return poolResult(def, "stale", "snapshotDay 与 marketClock 矛盾（不计0）", null, { tradeDate });
      if (expectDay && !tradeDate)
        return poolResult(def, "missing", "池回包无日期，期望日已知不判 ready（不计0）", null, { tradeDate });
      if (expectDay && tradeDate && day10(tradeDate) !== day10(expectDay)) {
        return poolResult(def, "stale", "日期不一致（不计0）", null, { tradeDate });
      }
      if (!Array.isArray(payload?.rows) && !Array.isArray(payload?.items) &&
          !Array.isArray(payload?.candidates) && !Array.isArray(payload)) {
        return poolResult(def, "missing", "缺档（无行数据，不计0）", null, { tradeDate });
      }
      // batch69 P2-A: 路由池元字段透传(标量), boardFallback明示兜底非原生命中
      const meta={}; for(const k of ['reportedCount','boardFallback','note','marketFrozen','freezeUnavailable','snapshotRetained','snapshotDay','generatedAt','sealedN','preN','preRate','totalScanned','totalStocks','totalSignals','hasMore','nextCursor','snapshotId','completeForScope','liveCertified'])
        if(payload?.[k]!=null && typeof payload[k]!=='object') meta[k]=payload[k];
      if(def.id==='shortline'){
        if(!rows.length){
          const outcome=emptyPoolOutcome(payload,def.id,closedPoolArchiveState(payload,expectDay),opts.now??Date.now());
          if(outcome.state!=='zero-hit')return poolResult(def,'missing',outcome.label,null,{tradeDate});
          meta.reportedCount=0;
          return poolResult(def,'empty',outcome.label,[],{tradeDate,meta});
        }
        if(!payload?.screening){
          const legacy=poolResult(def,'ready','原始短线观察',rows,{tradeDate});
          return legacy.state==='error'?legacy:poolResult(def,'missing','缺少原池判定回执（不计0）',null,{tradeDate});
        }
        const s=payload.screening;
        Object.assign(meta,{reportedCount:s.qualified,totalScanned:s.submitted,excluded:s.excluded,unjudged:s.unjudged,truncated:s.truncated});
      }
      if(receiptPools.has(def.id)){
        delete meta.reportedCount;
        return receiptResult(def,payload,rows,expectDay,tradeDate,meta);
      }
      if(typeof payload?.count==='number') meta.reportedCount=payload.count;
      return poolResult(def, rows.length ? "ready" : "empty",
        rows.length ? (meta.boardFallback===true?"正常（板块兜底，非原生命中）":"正常") : "真实空池", rows, { tradeDate, meta });
    }
    if (!state) return stateSim ? simResult(def)
      : poolResult(def, "missing", "未取 /api/state", null);
    if (dayContradiction)
      return poolResult(def, "stale", "snapshotDay 与 marketClock 矛盾（不计0）", null, { tradeDate: snapDay });
    if (expectDay && !stateDay)
      return poolResult(def, "missing", "state 无日期，期望日已知不判 ready（不计0）", null);
    if (expectDay && stateDay &&
        day10(stateDay) !== day10(expectDay))
      return poolResult(def, "stale", "state 日期与期望日不一致（不计0）", null, { tradeDate: stateDay });
    if (def.kind === "ranked" || def.kind === "focused") {
      const dash = state.dashboard;
      let rows = Array.isArray(dash?.rows) ? dash.rows : null;
      if (def.kind === "ranked" && !rows && (dash?.pool != null || state.pool != null)) {
        const poolRaw = dash?.pool ?? state.pool;
        rows = rowsFrom(poolRaw);
        if (!rows.length && Array.isArray(poolRaw?.candidates)) rows = poolRaw.candidates.filter(r => r && typeof r === 'object' && !Array.isArray(r));
        // pool 为 {count} 等无行数组结构不得误报真实空池
        if (!rows.length && !Array.isArray(poolRaw) &&
            !['rows','items','list','results','picks','stocks','alerts','records','candidates']
              .some(k => Array.isArray(poolRaw?.[k])))
          return poolResult(def, "missing", "缺档（dashboard.pool 无行数组，不计0）", null, { tradeDate: stateDay });
      }
      if (!rows) return poolResult(def, "missing", "缺档（dashboard.rows/pool 均无）", null, { tradeDate: stateDay });
      if (selectionUnconfirmed(state,opts.now??Date.now())) return poolResult(def,"missing","本批入选待核验（不计0）",null,{tradeDate:stateDay});
      if (def.kind === "focused") {
        const focus=focusedSelection(state,expectDay??stateDay,opts.now??Date.now());
        if(focus.count==null)return poolResult(def,"missing",focus.note||"重点跟踪未判定（不计0）",null,{tradeDate:stateDay});
        rows=focus.items;
      }
      return poolResult(def, rows.length ? "ready" : "empty", rows.length ? "正常" : "真实空池", rows, { tradeDate: stateDay });
    }
    if (def.kind === "limits") {
      const rows = state.ztReviewPool;
      if (!Array.isArray(rows)) return poolResult(def, "missing", "缺档（ztReviewPool 无）", null);
      const metaDay = state.ztReviewPoolMeta?.tradeDate ?? null;
      // 并行线E：涨停图谱池自带日期须与期望日一致，旧档不得 ready
      if (expectDay && !metaDay)
        return poolResult(def, "missing", "涨停图谱无池日期，期望日已知不判 ready（不计0）", null, { tradeDate: metaDay });
      if (expectDay && metaDay && day10(metaDay) !== day10(expectDay))
        return poolResult(def, "stale", "涨停图谱日期不一致（不计0）", null, { tradeDate: metaDay });
      return poolResult(def, rows.length ? "ready" : "empty", rows.length ? "正常" : "真实空池",
        rows, { tradeDate: metaDay ?? stateDay });
    }
    if(def.key==='abMove'&&(state.abMove?.scanCoverage||state.abMove?.status==='stale')){
      const movement=stateMovement(state,opts.now??Date.now());
      if(!movement||movement.expired||movement.scan.count==null)
        return poolResult(def,"missing","异动原批次未核实、已过期或命中数未知（不计0）",null);
      if(movement.scan.count===0){
        const scope=movement.scan.scanCoverage;
        return scope.completeForEligible===true&&scope.evaluated>0&&scope.reportedHits===0?
          poolResult(def,"empty","已判定样本未命中",[],{tradeDate:stateDay}):
          poolResult(def,"missing","异动扫描范围未核实（不计0）",null);
      }
    }
    const daily=['trendScan','steadyUp','ztPre'].includes(def.key);
    if(daily){
      const window=dailyPublicationWindow(state,def.key);
      if(window.invalid)return poolResult(def,'missing',window.message,null);
    }
    if(boardPoolHeld(state,def.key))
      return poolResult(def,"missing",emptyPoolOutcome({boardHeld:true},def.key).label,null);
    const raw = state[def.key];
    if (raw == null) return poolResult(def, "missing", `缺档（state.${def.key} 无）`, null);
    if (simulatedMarker(raw)) return simResult(def);
    if (unavailable(raw)) return poolResult(def, "missing", "未就绪（不计0）", null);
    let rows = rowsFrom(raw);
    if (!rows.length && Array.isArray(raw?.candidates)) rows = raw.candidates.filter(r => r && typeof r === 'object' && !Array.isArray(r));
    // 并行线E：raw 为 {count:3}/原始值等无行数组结构不得误报真实空池，
    // 仅识别到空行数组才 empty
    if (!rows.length && !Array.isArray(raw) &&
        !['rows','items','list','results','picks','stocks','alerts','records','candidates']
          .some(k => Array.isArray(raw?.[k])))
      return poolResult(def, "missing", `缺档（state.${def.key} 无行数组，不计0）`, null, { tradeDate: stateDay });
    if (def.filter) rows = rows.filter(def.filter);
    if(daily&&(state[def.key+'Basis']||state.dailyPoolRuns?.[def.key])){
      const basis=state[def.key+'Basis'],tradeDate=poolArchiveDate(basis?.day);
      const prior=tradeDate&&expectDay&&tradeDate!==day10(expectDay);
      if(!rows.length&&(prior||dailyEmptyReceipt(state,def.key)?.count!==0))
        return poolResult(def,'missing','日线原件不足以确认本批为空（不计0）',null,{tradeDate});
      const result=poolResult(def,rows.length?'ready':'empty',rows.length?'日线研究':'真实空池',rows,{tradeDate});
      // Preserve historical rows without assigning today's market date or
      // counting an earlier day as a current hit.
      if(prior&&result.state==='ready')return {...result,state:'stale',label:'历史日线，仅供回查',count:null};
      return result;
    }
    return poolResult(def, rows.length ? "ready" : "empty", rows.length ? "正常" : "真实空池", rows, { tradeDate: stateDay });
  });
}

const patternField = row =>
  [row?.pattern, row?.form, row?.shape]
    .filter(value => value != null)
    .map(String)
    .join(" ");

// 05: 缺省/空角色统一 unknown 默认拒绝，不冒充 view；显式 view/edit 不变。
export function evidenceBoard(payloadByRoute = {}, role = 'unknown') {
  if (!payloadByRoute || typeof payloadByRoute !== 'object') payloadByRoute = {};
  const matchesRoute = "/api/v6/matches";
  const strategyRoute = "/api/research/strategy36";
  const matchesPayload = hasOwn(payloadByRoute, matchesRoute)
    ? payloadByRoute[matchesRoute] : null;
  const matchesSim = simulatedMarker(matchesPayload);
  // batch81: 形态回包生成时点在未来/垃圾此前 ok 计命中
  const matchesStampBad = (() => {
    if (!matchesPayload || typeof matchesPayload !== 'object') return false;
    for (const k of ['generatedAt', 'updatedAt']) {
      const v = matchesPayload[k];
      if (v == null || v === '') continue;
      const t = typeof v === 'number' ? v
        : typeof v === 'string' ? Date.parse(v) : NaN;
      if (!Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000)
        return true;
    }
    return false;
  })();
  // batch82: 形态回包 tradeDate/day 在未来此前 ok 计命中
  const matchesDayBad = (() => {
    if (!matchesPayload || typeof matchesPayload !== 'object') return false;
    const td = matchesPayload.tradeDate ?? matchesPayload.day;
    return typeof td === 'string' && /^\d{4}-\d{2}-\d{2}/.test(td) &&
      td.slice(0, 10) > todayShanghai();
  })();
  const matchesBad = unavailable(matchesPayload) || matchesStampBad ||
    matchesDayBad;
  const matchRows = matchesPayload && !matchesBad ? rowsFrom(matchesPayload) : [];

  const effRole = (role && typeof role === 'object') ? role.role : role;
  const matchesAllowed = permissionFor(effRole ?? 'unknown', 'GET', matchesRoute).allow;
  const strategyAllowed = permissionFor(effRole ?? 'unknown', 'GET', strategyRoute).allow;
  const patternHit = (row, name) => {
    if (rowRejection(row)) return false;
    const text = patternField(row);
    let idx = text.indexOf(name);
    while (idx >= 0) {
      const before = text.slice(Math.max(0, idx - 8), idx);
      // batch22 H7：形态词后否定（箱体突破失败/N字反转未成立）与
      // 疑似前缀不计数
      const after = text.slice(idx + name.length, idx + name.length + 8);
      // batch23 M5：形态词后带连接词否定（箱体突破后失败/已失效）不计数
      if (!/(非|未|不|无|没有|尚未|未形成|未达|疑似|疑|可能|有望|冲击)/.test(before) &&
          !/^(后|已|又|最终|随后|继而)?(失败|未成立|未形成|不成立|无效|失效|落空|未确认|待确认|疑似)/.test(after))
        return true;
      idx = text.indexOf(name, idx + name.length);
    }
    return false;
  };
  const patterns = collectionValues(PATTERNS6).map(patternItem => {
    const name = itemName(patternItem);
    // batch80: 同股同形态同日重复/pct=999/非法日历日此前 ok 计命中
    const seenEv = new Set();
    const rows = matchesAllowed
      ? stripSensitive(matchRows.filter(row => patternHit(row, name) &&
          !simulatedMarker(row) &&
          // batch79: 代码非六位/日期在未来的形态行此前 ok 计命中
          (row.code == null || /^\d{6}$/.test(String(row.code))) &&
          !(typeof (row.pct ?? row.changePct) === 'number' &&
            (!Number.isFinite(row.pct ?? row.changePct) ||
             Math.abs(row.pct ?? row.changePct) > 35)) &&
          (() => { const rd = row.date ?? row.tradeDate ?? row.day;
            if (rd == null || rd === '') return true;
            const d = String(rd).slice(0, 10).replaceAll('-', '');
            return /^\d{8}$/.test(d) && d <= todayShanghai().replaceAll('-', '') &&
              isStrictDateString(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`); })() &&
          (() => { if (row.code == null) return true;
            const key = `${row.code}|${String(row.date ?? row.tradeDate ?? row.day ?? '').slice(0, 10)}`;
            if (seenEv.has(key)) return false;
            seenEv.add(key); return true; })())) : [];
    const state = !matchesAllowed ? "forbidden" : matchesSim ? "simulated" : matchesBad ? "error" : rows.length ? classifyPayload(rows) : "missing";

    return {
      name,
      state,
      label: state === 'forbidden' ? '权限不足（仅编辑，未请求）' : stateLabel(state),
      rows
    };
  });

  const hasStrategy = hasOwn(payloadByRoute, strategyRoute);
  const strategyState = !strategyAllowed ? "forbidden"
    : hasStrategy ? classifyPayload(payloadByRoute[strategyRoute]) : "missing";
  // 模块14: 十四条件状态只认 /api/analyze，不借 strategy36 路由。
  const analyzeRoute = "/api/analyze";
  const analyzeAllowed = permissionFor(effRole ?? 'unknown', 'GET', analyzeRoute).allow;
  const conditionsState = !analyzeAllowed ? "forbidden"
    : hasOwn(payloadByRoute, analyzeRoute)
      ? classifyPayload(payloadByRoute[analyzeRoute]) : "missing";

  return {
    patterns,
    conditions: {
      total: 14,
      state: conditionsState,
      label: conditionsState === 'forbidden' ? '权限不足（仅编辑，未请求）' : stateLabel(conditionsState),
      note: "十四条件逐项契约待后台确认"
    },
    rules: {
      total: 36,
      state: strategyState,
      label: strategyState === 'forbidden' ? '权限不足（仅编辑，未请求）' : stateLabel(strategyState),
      note: "36规则逐项契约待后台确认"
    }
  };
}

export function confirmWrite(cardId, action) {
  return {
    cardId,
    action,
    requiresConfirm: true,
    autoCall: false,
    message: "写操作须二次确认且待主工程确认契约，本页不自动调用"
  };
}

export function listView(rows, opts = {}) {
  // batch79: opts=null 此前解构抛错
  const { query = "", sortKey = null, dir = "asc", page = 1, size = 20 } =
    opts && typeof opts === 'object' ? opts : {};
  const source = Array.isArray(rows) ? rows : [];
  if (simulatedMarker(source))
    return { rows: [], total: 0, page: 1, pages: 0, state: "simulated" };
  const cleanSource = source.filter((r) =>
    !(r && typeof r === 'object' && (simulatedMarker(r) || rowRejection(r))));
  const filtered = filterRows(cleanSource, { query });
  const sorted = sortRows(filtered, sortKey, dir);
  // batch81: 页码越界此前返回空页且 page>pages,钳到末页
  // batch95: size 天文值此前整表 stripSensitive 返回,分页形同虚设。
  const safeSize0 = Number(size) > 0
    ? Math.min(500, Math.trunc(Number(size))) : 20;
  const maxPage = Math.max(1, Math.ceil(sorted.length / safeSize0));
  const effPage = Math.min(Math.max(1, Math.trunc(Number(page)) || 1), maxPage);
  const result = paginate(sorted, effPage, safeSize0);

  if (Array.isArray(result)) {
    const safeSize = safeSize0; // batch79/95
    const safePage = effPage;

    return {
      rows: stripSensitive(result),
      total: sorted.length,
      page: safePage,
      pages: Math.ceil(sorted.length / safeSize)
    };
  }

  return {
    rows: stripSensitive(Array.isArray(result?.rows)
      ? result.rows
      : Array.isArray(result?.items)
        ? result.items
        : []),
    total: Number(result?.total ?? sorted.length),
    page: Number(result?.page ?? page),
    pages: Number(
      result?.pages ??
        result?.totalPages ??
        Math.ceil(sorted.length / (Number(size) > 0 ? Math.trunc(Number(size)) : 20))
    )
  };
}

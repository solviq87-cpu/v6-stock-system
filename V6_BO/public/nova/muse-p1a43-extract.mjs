// P1-A43 提取补齐（2026-12-19）：原剩余 43 = 中等 21（已由
// muse-p1a-closeout 补提取，本模块只派发复用不重写）+ 复杂 22
// （本模块新增提取器）。复杂 22 此前卡后端契约/数据源/长样本/真机/
// 写链：本批补的是「真实载荷到达后如何提取、复算、防冒充」的接线层，
// 不造数据源、不执行写动作、不冒充真机/实发。缺字段一律 missing
// （未判定，null 不填零、不反推分母/家数）；矛盾标 conflict 并抑制
// 不可信结论；ready 只表示提取完整，正式签收仍为 0 新增。
// 中央集成2（2026-12-19）：本文件是复杂22提取的唯一真源（含模块09
// 子集8条，muse-p1a-m09x 只做形状适配委托本文件，不再双份实现）。
// 统一派发入口 dispatchP1a/dispatchP1a43/p1a43Candidate/
// p1a43CoreChain 在 muse-p1a-closeout（避免循环导入），集成 hub
// dispatchIntegrated 经 dispatchP1a 消费；真实回包/数据源/真机
// 仍归主工程集成，externalRemaining 不因提取接线消失。
import { payloadRejection, readableSection, hasAccessorProperty, simulatedMarker,
  isStrictDateString } from './muse-wiring-state.mjs';
import { closedPoolArchiveState, poolArchiveDate, poolReportedCount, receiptLayers, presealExpiry }
  from './pool-receipt.mjs';
import { quantResearchClock } from './close-scan-panel.mjs';
import { redactText } from './muse-wiring-sensitive.mjs';
import { poolBoard, poolSourceAvailable } from './muse-wiring-shell.mjs';
import { SPECS_423 } from './muse-semantics-423.mjs';

export const P1A43_COMPLEX22_IDS = Object.freeze([
  'C03', 'EV09', 'EV10', 'EV12', 'C26',
  'C04', 'C18', 'C19', 'R14', 'R15', 'R17', 'R18', 'R20', 'R22',
  'C22', 'C31', 'C37', 'C39', 'REVIEW09', 'REVIEW11', 'REVIEW12',
  'REVIEW13',
]);
// 中等21编号清单随43口径定义于此（提取器在 closeout），closeout
// 导入并 re-export，避免 closeout<->本文件循环导入的 TDZ。
export const P1A_MEDIUM21_IDS = Object.freeze([
  'EV08', 'FN085', 'FN015', 'FN079', 'FN080', 'FN084',
  'C02', 'C17', 'FN081', 'REVIEW06', 'REVIEW07',
  'C24', 'C30', 'C32', 'EV06', 'FN076', 'FN092', 'FN094', 'FN100',
  'FN102', 'REVIEW10',
]);
export const P1A43_IDS = Object.freeze(
  [...P1A_MEDIUM21_IDS, ...P1A43_COMPLEX22_IDS]);

const SPEC_BY_ID = new Map(SPECS_423.map(s => [s.id, s]));
// 每条复杂项提取齐后仍剩的外部阻断（数据源/真机/写链/长样本），
// 与提取完成分开统计，不因提取 ready 而消失。
export const P1A43_EXTERNAL_REMAINING = Object.freeze({
  C03: '七池分母/分页真实回包逐池核对',
  EV09: 'modelVersion/learningProfileDay 后端字段与池13/14 关联',
  EV10: '518/55 输入与失效隔离后端账本',
  EV12: '真实封单金额与晋级后端核验',
  C26: '采集/导入写动作显式触发与授权（本层不执行）',
  C04: '竞价冻结信号存档与交易日历来源',
  C18: 'ETF 份额/大资金成交数据源',
  C19: '政策新闻数据源与撤回标记来源',
  R14: '实时运行日志后端来源（通知日志不替代）',
  R15: '动态扫描任务后端状态来源',
  R17: '策略因子权重/总分正式口径',
  R18: '每日信号全集分母与命中账本',
  R20: '策略历史表现长周期样本',
  R22: '手机/电脑真机双端实测',
  C22: '回测任务运行与后台停止回读',
  C31: '缓存磁盘写入执行与回读（本层不写盘）',
  C37: '决策分母/实际到账后端账本',
  C39: '助手历史来源与送达回执',
  REVIEW09: '选股复盘分母/命中后端账本',
  REVIEW11: '策略胜率样本账本',
  REVIEW12: '明日观察计划来源',
  REVIEW13: '历史复盘档案来源',
});

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const bool = v => (typeof v === 'boolean' ? v : null);
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const nonNegInt = v => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const posInt = v => (Number.isSafeInteger(v) && v > 0 ? v : null);
const code6 = v => (typeof v === 'string' && /^\d{6}$/.test(v) ? v : null);
const day10 = v => {
  const t = str(v);
  if (!t || !/^\d{4}-\d{2}-\d{2}/.test(t)) return null;
  const d = t.slice(0, 10);
  const dt = new Date(`${d}T00:00:00Z`);
  return Number.isFinite(dt.getTime()) && dt.toISOString().slice(0, 10) === d
    ? d : null;
};
const timeMs = v => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  const t = str(v);
  if (!t) return null;
  const ms = Date.parse(t);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
};
const iso = ms => (ms ? new Date(ms).toISOString() : null);
const unwrap = p => (isObj(p?.result) ? { ...p.result } : p);
// present 但类型/形态无效标 conflict，不静默当缺失掩盖坏数据
// （合并 m09x 子集的严校验口径，8条与复杂22同一真源）。
const badPresent = (out, p, key, ok) => {
  if (p[key] !== undefined && p[key] !== null && !ok(p[key]))
    out.conflicts.push(`${key}类型/形态无效`);
};

function base(id, route = null) {
  return { id, route, state: 'missing', missing: [], conflicts: [],
    realPayloadVerified: false,
    externalRemaining: P1A43_EXTERNAL_REMAINING[id] ?? null };
}
function finish(out, required = []) {
  for (const k of required)
    if (out[k] === null || out[k] === undefined) out.missing.push(k);
  out.missing = [...new Set(out.missing)];
  if (out.state !== 'blocked' && out.state !== 'error')
    out.state = out.conflicts.length ? 'conflict'
      : out.missing.length ? 'missing' : 'ready';
  return out;
}
// 通用信封门：错误/模拟载荷不提取。exempt 为本条真实状态字段
// （frozenSignal、scanState=failed 等会被误判），仅域内值豁免后
// 由本条严校验，域外不豁免（与 closeout 中等21 同口径）。
function guard(out, payload, exempt = {}) {
  if (!isObj(payload)) { out.missing.push('payload'); return false; }
  const probe = { ...payload };
  for (const [k, ok] of Object.entries(exempt))
    if (ok(probe[k])) delete probe[k];
  if (payloadRejection(probe)) {
    out.state = 'error'; out.missing.push('payloadRejected'); return false;
  }
  return true;
}
function dayGate(out, day, opts) {
  const want = day10(opts?.day);
  if (want && day && want !== day) out.conflicts.push('day与目标日不一致(串日)');
}
function rateCheck(out, claimed, num, den, label) {
  // 率一律百分数口径（与 semantics rateRecalc 同容差 0.11），
  // 分母缺失/为零时不复算、不反推，claimed 保留原值待判定。
  out.recalculatedRate = (num !== null && den)
    ? num / den * 100 : null;
  if (claimed !== null && out.recalculatedRate !== null
      && Math.abs(claimed - out.recalculatedRate) > 0.11)
    out.conflicts.push(`${label}与复算${num}/${den}不符`);
}

export const p1aScanKind = route => route === '/api/quant-picks' ? 'quant'
  : route === '/api/v6/matches' ? 'matches' : null;
// C03 / FN003 / FN009. For the published six-rule list totalStocks is
// the hit count. Only totalScanned describes the evaluated universe.
// Undefined keeps pre-receipt evidence available for shape checks. Null
// means a declared native publication failed validation.
export function p1aScanPublication(route, data, opts = {}) {
  const kind = p1aScanKind(route);
  if (!kind || !isObj(data)) return undefined;
  if (hasAccessorProperty(data)) return null;
  if (!['scanCoverage','snapshotId','stockSnapshotVersion','stockSnapshotAt',
      'matchListComplete','asOf','offset'].some(k => k in data)) return undefined;
  const scope = data.scanCoverage;
  const now = timeMs(opts.nowAt ?? opts.now ?? Date.now());
  const archive = closedPoolArchiveState(data, opts.day ?? opts.tradeDay);
  if (!isObj(scope) || !readableSection(data) || payloadRejection(data)
      || simulatedMarker(data) || !archive.day || !['same-session','live'].includes(archive.state)
      || 'sessionRole' in data && data.sessionRole !== 'edit'
      || 'authenticated' in data && data.authenticated !== true
      || data.snapshotId != null && (typeof data.snapshotId !== 'string' || !/^[a-f0-9]{24}$/.test(data.snapshotId))
      || !Number.isSafeInteger(now) || !Number.isSafeInteger(data.asOf) || data.asOf > now
      || [data.day,data.tradeDate,opts.day,opts.tradeDay].some(
        d => d != null && poolArchiveDate(d) !== archive.day)) return null;
  const clock = quantResearchClock(data, now);
  if (clock && clock.state !== 'research') return null;
  const reported = poolReportedCount(data, kind, archive);
  if (reported == null || scope.evaluated !== data.totalScanned
      || [data.reportedCount,scope.reportedHits].some(n => n != null && n !== reported)
      || [data.denominator,data.universeCount,data.scannedCount].some(n => n != null && n !== data.totalScanned))
    return null;
  for (const source of [data,scope,data.coverage,...data.items]) {
    for (const layer of receiptLayers(source)) {
      if (layer == null) continue;
      if (!readableSection(layer)) return null;
      for (const k of ['firstKnownAt','knownAt','availableAt','capturedAt','revisedAt',
          'recordedAt','receivedAt','expiresAt','validUntil']) {
        const v = layer[k];
        if (v == null) continue;
        const at = typeof v === 'string' && isStrictDateString(v)
          && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(v) ? Date.parse(v) : v;
        const expiry = k === 'expiresAt' || k === 'validUntil';
        if (!Number.isSafeInteger(at) || at <= 0 || (expiry ? at < now : at > now)) return null;
      }
    }
  }
  const receipt = { snapshotId: data.snapshotId ?? null, snapshotDay: archive.day,
    asOf: data.asOf, totalScanned: data.totalScanned, reported, returned: data.items.length };
  if (kind === 'matches') {
    const { coverage, offset, limit } = data;
    if (coverage?.candidateUniverse !== 'server-available-stocks'
        || coverage.fullMarketCertified !== false || coverage.allStrategyEngines !== false
        || data.matchCoverage != null || offset % limit !== 0
        || data.page != null && data.page !== 1 + offset / limit
        || data.pageSize != null && data.pageSize !== limit) return null;
    Object.assign(receipt,{ offset,limit });
  }
  return receipt;
}

// Each of the seven publishers has a different population. A page size,
// retained list or totalStocks is never a substitute for a missing scope.
// Only the original route or its selected same-day archive may supply it.
const C03_ROUTES = Object.freeze([
  '/api/quant-picks', '/api/auction-resonance', '/api/intraday-strong',
  '/api/wash-trend', '/api/preseal', '/api/shortline', '/api/v6/matches',
]);
function c03Source(data,b,day,now) {
  const key=b.id, meta=b.meta??{};
  const list=key==='shortline'?data?.candidates:data?.items;
  const valid=v=>poolSourceAvailable(v,day,now);
  const sameDay=t=>Number.isSafeInteger(t)&&t>0&&t<=now&&t<8e15&&
    new Date(t+28800000).toISOString().slice(0,10)===day;
  if (!valid(data)||data.marketFrozen||data.freezeUnavailable||data.boardFallback||
      meta.publicationUnconfirmed||!Array.isArray(list)||list.length!==b.count||
      !Array.isArray(b.rows)||b.rows.length!==list.length||
      list.some((v,i)=>!valid(v)||!code6(v.code)||v.code!==b.rows[i].code)||
      poolArchiveDate(data.snapshotDay)!==day||
      data.marketClock?.day!=null&&poolArchiveDate(data.marketClock.day)!==day||
      data.asOf!=null&&!sameDay(data.asOf)||
      key!=='matches'&&(data.nextCursor!=null||data.hasMore!=null&&data.hasMore!==false&&key!=='quant'))return null;
  let denominator,denominatorField,reportedCount;
  const details={};
  if (p1aScanKind(b.source)) {
    const pub=p1aScanPublication(b.source,data,{day,now});
    if(!pub||!valid(data.scanCoverage)||pub.returned!==b.count||
       key==='quant'&&data.board==='all'&&!pub.snapshotId)return null;
    denominator=pub.totalScanned;denominatorField='scanCoverage.evaluated';
    reportedCount=pub.reported;
    Object.assign(details,{snapshotId:pub.snapshotId,asOf:pub.asOf,offset:pub.offset??0,
      stockSnapshotAt:data.scanCoverage.stockSnapshotAt,
      stockSnapshotVersion:data.scanCoverage.stockSnapshotVersion});
  } else if (key==='auction') {
    if(meta.basisStatus!=='same-day-capture-unverified'||meta.researchOnly!==true||
       meta.canTrade!==false||meta.canNotify!==false||meta.liveCertified!==false)return null;
    denominator=data.totalScanned;denominatorField='totalScanned';reportedCount=meta.reportedCount;
    Object.assign(details,{basisStatus:meta.basisStatus,unjudged:data.screening.unjudged});
  } else if (key==='intraday'||key==='wash') {
    const c=key==='intraday'?data.momentumScope:data.washCoverage;
    if(!valid(c)||!sameDay(data.stockSnapshotAt)||!sameDay(data.asOf)||data.stockSnapshotAt>data.asOf||
       !/^[a-f0-9]{64}$/.test(data.stockSnapshotVersion)||data.baseResearchUntil>data.stockSnapshotAt+600000||
       ![c.receivedRows,c.stockSnapshotAt??data.stockSnapshotAt].every(n=>posInt(n)!=null))return null;
    reportedCount=poolReportedCount(data,key,closedPoolArchiveState(data,day));
    if(key==='intraday'){
      denominator=c.inScope;denominatorField='momentumScope.inScope';
      Object.assign(details,{matched:c.qualified,unjudged:c.undetermined});
    }else{
      denominator=c.boardSymbols;denominatorField='washCoverage.boardSymbols';
      Object.assign(details,{matched:c.matched,unjudged:c.unjudged});
    }
  } else if (key==='preseal') {
    if(!valid(data.presealScope)||data.sourceRecheckPending||!sameDay(data.generatedAt))return null;
    try{if(!presealExpiry(data,now))return null;}catch{return null;}
    // The discovery numerator counts prior signals inside the original
    // sealed pool. Event rows can include out-of-pool sentinels.
    denominator=data.sealedN;denominatorField='sealedN';
    reportedCount=data.presealScope.eventStocks;details.priorCount=data.preN;
  } else if (key==='shortline') {
    const s=data.screening;
    if(!valid(s)||!sameDay(data.generatedAt)||!sameDay(s.finishedAt)||!s.reasons||
       !sameDay(s.stockSnapshotAt)||!Number.isSafeInteger(s.validUntil))return null;
    denominator=s.submitted;denominatorField='screening.submitted';reportedCount=s.qualified;
    Object.assign(details,{truncated:s.truncated,unjudged:s.unjudged,excluded:s.excluded});
  } else return null;
  if(posInt(denominator)==null||nonNegInt(reportedCount)==null||reportedCount<b.count||
      key!=='preseal'&&reportedCount>denominator||
      [data.denominator,data.totalScanned].some(n=>n!=null&&n!==denominator)||
      [data.reportedCount,meta.reportedCount].some(n=>n!=null&&n!==reportedCount)||
      key!=='matches'&&data.count!=null&&data.count!==reportedCount||
      key!=='preseal'&&reportedCount>0&&meta.reportedCount!==reportedCount)return null;
  return {denominator,denominatorField,reportedCount,...details};
}
function c03Clock(t) {
  if(typeof t==='string'&&isStrictDateString(t)&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(t))t=Date.parse(t);
  return posInt(t);
}
export function extractC03(payload, opts = {}) {
  const out = { ...base('C03', C03_ROUTES.join(' ')), day:null,
    pools:null,poolCount:null,denominatorTotal:null,rowTotal:null,dedupRemoved:null,
    researchOnly:true,canTrade:false,canNotify:false,countsAsReal:false };
  // The isolated ledger handle has its own read-only revision getter.
  // Only data properties may supply the clock, day or caller permissions.
  const contextKeys=['day','tradeDay','now','nowAt','role','authenticated','sessionRole','fetchedCrossDay'];
  if(!isObj(payload)||!isObj(opts)||hasAccessorProperty(payload)||
      contextKeys.some(k=>k in opts&&!Object.hasOwn(Object.getOwnPropertyDescriptor(opts,k)??{},'value'))){
    out.missing.push('payload');return finish(out);
  }
  const live=C03_ROUTES.some(r=>r in payload)||'/api/state' in payload;
  const state=payload['/api/state'];
  const dates=[opts.day,opts.tradeDay,payload.day,payload.snapshotDay,payload.tradeDate,
    state?.snapshotDay,state?.marketClock?.day,state?.closeSession?.tradeDate].filter(d=>d!=null);
  const day=poolArchiveDate(dates[0]);out.day=day;
  if(!day){out.missing.push('day');return finish(out);}
  if(dates.some(d=>poolArchiveDate(d)!==day)){
    out.conflicts.push('七池交易日与目标日矛盾');return finish(out);
  }
  const now=c03Clock(opts.nowAt??opts.now??Date.now());
  if(!now||[opts.now,opts.nowAt].some(t=>t!=null&&c03Clock(t)!==now)){
    out.conflicts.push('七池读取时点无效或相互矛盾');return finish(out);
  }
  if(!poolSourceAvailable(payload,day,now)||payload.fetchedCrossDay||opts.fetchedCrossDay||
     payload.ready===false||payload.error||payload.unavailable||payload.forbidden||
     'authenticated' in opts&&opts.authenticated!==true||'sessionRole' in opts&&opts.sessionRole!=='edit'||
     live&&opts.role!=='edit'||!live&&opts.role!=null&&opts.role!=='edit'||
     '/api/state' in payload&&(!Object.hasOwn(payload,'/api/state')||!poolSourceAvailable(state,day,now)||
       state.error||state.fetchedCrossDay||state.closeSession!=null&&!poolSourceAvailable(state.closeSession,day,now))){
    out.missing.push('sessionOrSource');return finish(out);
  }
  let pools;
  if(live){
    const board=poolBoard(payload,opts.role,{expectDay:day,now});
    const byRoute=new Map(board.map(b=>[b.source,b]));
    pools=C03_ROUTES.map(route=>{
      const b=byRoute.get(route);
      const available=['ready','empty'].includes(b?.state);
      const close=state?.closeSession?.cards?.[b?.id];
      const raw=close??(Object.hasOwn(payload,route)?payload[route]:null);
      const retained=close!=null||raw?.marketFrozen||raw?.isSnapshot||raw?.snapshotRetained;
      const proof=available&&!retained&&c03Source(raw,b,day,now);
      const publicationState=raw?.locked===true?'locked':raw?.freezeUnavailable===true?'unavailable':
        ['not-ready','computing','pending'].includes(raw?.status)?'unpublished':
        retained?'snapshot':proof?b.state==='empty'?'zero-hit':'published':
        available?'unconfirmed':b?.state??'missing';
      return {route,pool:b?.pool??null,state:proof?b.state:available?'missing':b?.state??'missing',
        publicationState,day:poolArchiveDate(b?.tradeDate??raw?.snapshotDay),count:proof?b.count:null,
        denominator:null,reportedCount:null,...proof,
        hasMore:proof?bool(raw.hasMore):null,nextCursor:proof?str(raw.nextCursor):null,
        codes:proof?b.rows.map(r=>r.code):null};
    });
    const q=pools[0],m=pools[6];
    if(q.snapshotId&&m.snapshotId&&payload[C03_ROUTES[0]]?.board==='all'){
      if(['snapshotId','asOf','stockSnapshotAt','stockSnapshotVersion','denominator','reportedCount'].some(k=>q[k]!==m[k])||
        m.codes.some((code,i)=>i+m.offset<q.codes.length&&q.codes[i+m.offset]!==code))
        out.conflicts.push('量化与全命中来自不同发布或行次');
    }
  } else if(Array.isArray(payload.pools)){
    // The isolated ledger has its own explicit, named denominator. Its
    // completeness never grants publisher verification or a real hit.
    pools=Array.from(payload.pools,p=>{
      if(!isObj(p)||!poolSourceAvailable(p,day,now)||payloadRejection(p)||simulatedMarker(p)||
         p.rows!=null&&p.codes!=null||p.count!=null&&p.rowCount!=null&&p.count!==p.rowCount||
         p.state!=null&&p.poolState!=null&&p.state!==p.poolState||
         p.denominator!=null&&p.totalScanned!=null&&p.denominator!==p.totalScanned||
         p.reportedCount!=null&&nonNegInt(p.reportedCount)==null||p.hasMore!=null&&bool(p.hasMore)==null)
        return {route:null,state:'missing',count:null,reportedCount:null,denominator:null,codes:null};
      const arr=p.rows??p.codes;
      return {route:str(p.route),pool:str(p.pool??p.poolId),state:str(p.state??p.poolState)??'missing',
        day:poolArchiveDate(p.day??p.tradeDate),count:nonNegInt(p.count??p.rowCount),
        denominator:nonNegInt(p.denominator??p.totalScanned),reportedCount:nonNegInt(p.reportedCount),
        hasMore:bool(p.hasMore),nextCursor:str(p.nextCursor),
        codes:Array.isArray(arr)?Array.from(arr,r=>code6(isObj(r)?r.code:r)):null};
    });
  } else {out.missing.push('pools');return finish(out);}
  out.pools=pools.map(({codes,...rest})=>rest);out.poolCount=pools.length;
  const routes=pools.map(p=>p.route);
  if(routes.length!==7||C03_ROUTES.some(route=>!routes.includes(route)))
    out.conflicts.push('七池须恰为7个不重复的已知route池');
  let dedup=0;
  for(const p of pools){
    const label=p.route??'pool';
    if(!['ready','empty'].includes(p.state))out.missing.push(label+':'+p.state);
    if(!p.day)out.missing.push(label+':day');
    else if(day!==p.day)out.conflicts.push(label+'池日与目标日不一致');
    if(p.denominator===null)out.missing.push(label+':denominator');
    if(p.count===null||!p.codes)out.missing.push(label+':rows');
    if(p.codes){
      if(p.codes.some(v=>!v)||p.codes.length!==p.count||
        (p.state==='empty')!==(p.count===0))out.conflicts.push(label+'行数、状态或证券代码不符');
      dedup+=p.codes.length-new Set(p.codes).size;
    }
    if(!live&&p.count!=null&&
       (p.denominator!=null&&p.count>p.denominator||
        p.reportedCount!=null&&(p.reportedCount<p.count||p.reportedCount>p.denominator||
          p.reportedCount!==p.count&&!p.hasMore)))
      out.conflicts.push(label+'账本行数、报告数或分母不符');
    if(p.hasMore===true&&!p.nextCursor)out.missing.push(label+':nextCursor');
    if(!p.hasMore&&p.nextCursor)out.conflicts.push(label+'末页仍有游标');
  }
  out.dedupRemoved=dedup;
  if(dedup)out.conflicts.push('池内重复代码'+dedup+'行未去重');
  if(!out.missing.length&&!out.conflicts.length){
    const rows=pools.reduce((n,p)=>n+p.count,0),den=pools.reduce((n,p)=>n+p.denominator,0);
    if(!Number.isSafeInteger(rows)||!Number.isSafeInteger(den))out.conflicts.push('七池计数溢出');
    else {out.rowTotal=rows;out.denominatorTotal=den;}
  }
  return finish(out,['day','pools']);
}

// EV09 学习池13/全市场池14：模型版本与学习档案日须显式给出，
// 池名与编号不符（如 13 称学习池但定义为形态前沿）如实冲突，
// 不以 learningBoard 存在冒充字段已补。
export function extractEV09(payload, opts = {}) {
  const out = { ...base('EV09'), poolId: null, poolNo: null,
    modelVersion: null, learningProfileDay: null, day: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  const raw = str(p.poolId) ?? (Number.isSafeInteger(p.poolId)
    ? String(p.poolId) : null);
  out.poolNo = raw ? raw.replace(/^POOL/i, '').padStart(2, '0') : null;
  out.poolId = out.poolNo ? `POOL${out.poolNo}` : null;
  if (out.poolNo && !['13', '14'].includes(out.poolNo))
    out.conflicts.push('poolId不在13|14范围');
  out.modelVersion = str(p.modelVersion);
  out.learningProfileDay = day10(p.learningProfileDay ?? p.profileDay);
  out.day = day10(p.day) ?? day10(opts.day);
  if (out.day && out.learningProfileDay
      && out.learningProfileDay > out.day)
    out.conflicts.push('learningProfileDay晚于目标日(未来档案)');
  const poolName = str(p.poolName);
  if (poolName && out.poolNo === '13' && poolName.includes('学习'))
    out.conflicts.push('POOL13定义为形态前沿,称学习池命名冲突待裁决');
  return finish(out, ['poolId', 'modelVersion', 'learningProfileDay']);
}

// EV10 系统精选输入/保留/失效隔离：三计数复算 + 代码级隔离
// （失效代码不得同时出现在保留集，重复代码标冲突）。
export function extractEV10(payload) {
  const out = { ...base('EV10'), inputCount: null, keptCount: null,
    invalidatedCount: null, keptRate: null, overlapCount: null };
  // invalidated* 为本条真实计数/代码字段，会被信封门误判，域内豁免。
  if (!guard(out, payload, {
    invalidatedCount: v => nonNegInt(v) !== null,
    invalidatedCodes: v => Array.isArray(v)
      && v.every(c => code6(c) !== null),
  })) return finish(out);
  const p = unwrap(payload);
  out.inputCount = nonNegInt(p.inputCount);
  out.keptCount = nonNegInt(p.keptCount);
  out.invalidatedCount = nonNegInt(p.invalidatedCount);
  if ([out.inputCount, out.keptCount, out.invalidatedCount]
      .every(v => v !== null)
      && out.keptCount + out.invalidatedCount !== out.inputCount)
    out.conflicts.push('keptCount+invalidatedCount≠inputCount');
  out.keptRate = out.inputCount
    ? out.keptCount / out.inputCount * 100 : null;
  const kept = Array.isArray(p.keptCodes) ? p.keptCodes.map(code6) : null;
  const inv = Array.isArray(p.invalidatedCodes)
    ? p.invalidatedCodes.map(code6) : null;
  if (kept && kept.some(c => !c)) out.conflicts.push('keptCodes含非六位代码');
  if (inv && inv.some(c => !c))
    out.conflicts.push('invalidatedCodes含非六位代码');
  if (kept && out.keptCount !== null
      && new Set(kept.filter(Boolean)).size !== out.keptCount)
    out.conflicts.push('keptCodes去重数与keptCount不一致');
  if (inv && out.invalidatedCount !== null
      && new Set(inv.filter(Boolean)).size !== out.invalidatedCount)
    out.conflicts.push('invalidatedCodes去重数与invalidatedCount不一致');
  if (kept && inv) {
    const invSet = new Set(inv.filter(Boolean));
    out.overlapCount = kept.filter(c => c && invSet.has(c)).length;
    if (out.overlapCount)
      out.conflicts.push('失效代码仍在保留集,隔离未生效');
  }
  return finish(out, ['inputCount', 'keptCount', 'invalidatedCount']);
}

// EV12 接力05/06/07 分开核封单与晋级：支持三池数组或单池形态；
// 晋级须 sealVerified 且封单金额为正，池成员身份不推断晋级。
export function extractEV12(payload) {
  const out = { ...base('EV12'), pools: null, sealedTotal: null,
    promotedPools: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  const rows = Array.isArray(p.pools) ? p.pools.filter(isObj) : [p];
  const pools = rows.map(r => {
    const raw = str(r.poolId) ?? (Number.isSafeInteger(r.poolId)
      ? String(r.poolId) : null);
    return { poolNo: raw ? raw.replace(/^POOL/i, '').padStart(2, '0') : null,
      sealedAmount: fin(r.sealedAmount), promoted: bool(r.promoted),
      sealVerified: bool(r.sealVerified) };
  });
  out.pools = pools;
  for (const q of pools) {
    if (!q.poolNo) out.missing.push('poolId');
    else if (!['05', '06', '07'].includes(q.poolNo))
      out.conflicts.push(`poolId ${q.poolNo}不在05|06|07范围`);
    if (q.sealedAmount === null) out.missing.push(`${q.poolNo}:sealedAmount`);
    else if (q.sealedAmount < 0)
      out.conflicts.push(`${q.poolNo}sealedAmount为负`);
    if (q.promoted === null) out.missing.push(`${q.poolNo}:promoted`);
    if (q.sealVerified === null) out.missing.push(`${q.poolNo}:sealVerified`);
    if (q.promoted === true && q.sealVerified !== true)
      out.conflicts.push(`${q.poolNo}未核封单不得称晋级`);
    if (q.promoted === true && !(q.sealedAmount > 0))
      out.conflicts.push(`${q.poolNo}称晋级但封单金额非正`);
  }
  if (Array.isArray(p.pools)
      && new Set(pools.map(q => q.poolNo)).size !== pools.length)
    out.conflicts.push('接力池重复,05/06/07须分开');
  out.sealedTotal = pools.every(q => q.sealedAmount !== null)
    ? pools.reduce((a, q) => a + q.sealedAmount, 0) : null;
  out.promotedPools = pools.filter(q => q.promoted === true)
    .map(q => q.poolNo);
  return finish(out, ['pools']);
}

// C26 数据采集与研究证据：read-archive 只读提取；capture/import
// 是写动作，本层不执行——无显式触发+授权标 blocked，未核影响
// 不得声称已采集/已导入。
export function extractC26(payload, opts = {}) {
  const out = { ...base('C26'), code: null, provider: null, mode: null,
    impactChecked: null, writeExecuted: false };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  if (p.code !== undefined && !code6(p.code))
    out.conflicts.push('code须为六位字符串(保留前导零)');
  out.code = code6(p.code);
  if (opts.code && out.code && opts.code !== out.code)
    out.conflicts.push('code与目标股不一致(串股)');
  out.provider = str(p.provider);
  out.mode = str(p.mode);
  if (out.mode && !['read-archive', 'capture', 'import'].includes(out.mode))
    out.conflicts.push('mode不在read-archive|capture|import枚举内');
  out.impactChecked = bool(p.impactChecked);
  if (out.mode && out.mode !== 'read-archive') {
    const triggered = bool(p.explicitTrigger) === true;
    const authorized = bool(p.authorized) === true;
    if (!triggered || !authorized) {
      out.state = 'blocked';
      out.missing.push(!triggered ? 'explicitTrigger' : 'authorized');
      out.conflicts.push(`${out.mode}为写动作,未显式触发/授权不执行`);
    } else if (out.impactChecked !== true)
      out.missing.push('impactChecked');
  }
  return finish(out, ['code', 'provider', 'mode', 'impactChecked']);
}

// C04 竞价复盘：冻结信号须带身份（信号值/哈希/冻结时点之一），
// 缺档须给原因且不冒充已有冻结信号；下个交易日严格晚于竞价日。
export function extractC04(payload, opts = {}) {
  const out = { ...base('C04', '/api/auction-review'), code: null,
    auctionDay: null, frozenSignal: null, nextTradingDay: null,
    missingReason: null, nextDayReturnPct: null };
  const frozenOk = v => (typeof v === 'string' && v.trim())
    || (isObj(v) && (str(v.signal) || str(v.hash) || str(v.frozenAt)));
  if (!guard(out, payload, { frozenSignal: frozenOk })) return finish(out);
  const p = unwrap(payload);
  if (p.code !== undefined && !code6(p.code))
    out.conflicts.push('code须为六位字符串(保留前导零)');
  out.code = code6(p.code);
  if (opts.code && out.code && opts.code !== out.code)
    out.conflicts.push('code与目标股不一致(串股)');
  out.auctionDay = day10(p.auctionDay ?? p.day);
  out.nextTradingDay = day10(p.nextTradingDay);
  out.missingReason = str(p.missingReason ?? p.archiveMissingReason);
  if (frozenOk(p.frozenSignal))
    out.frozenSignal = typeof p.frozenSignal === 'string'
      ? { signal: p.frozenSignal.trim() }
      : { signal: str(p.frozenSignal.signal),
          hash: str(p.frozenSignal.hash),
          frozenAt: iso(timeMs(p.frozenSignal.frozenAt)) };
  else if (p.frozenSignal !== undefined && p.frozenSignal !== null)
    out.conflicts.push('frozenSignal形态无效(须信号/哈希/冻结时点)');
  if (!out.frozenSignal && out.missingReason)
    out.missing.push('frozenSignal');
  if (out.frozenSignal && out.missingReason)
    out.conflicts.push('已有冻结信号又称缺档,状态矛盾');
  if (out.auctionDay && out.nextTradingDay
      && out.nextTradingDay <= out.auctionDay)
    out.conflicts.push('nextTradingDay须晚于auctionDay');
  out.nextDayReturnPct = fin(p.nextDayReturnPct);
  if (out.nextDayReturnPct !== null && !out.frozenSignal)
    out.conflicts.push('无冻结信号却给次日表现,不可归因');
  return finish(out,
    ['code', 'auctionDay', 'frozenSignal', 'nextTradingDay']);
}

// C18 ETF 及大资金：金额/比例带单位来源时钟；估计值冒充成交
// 标冲突并抑制成交结论；个股主力资金不冒充 ETF（caliber 须明示）。
export function extractC18(payload, opts = {}) {
  const out = { ...base('C18', '/api/research/deep/capital-policy'),
    amount: null, unit: null, source: null, clockAt: null,
    isEstimate: null, claimedAsTrade: null, ratioPct: null,
    tradeClaimAllowed: false };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.amount = fin(p.amount);
  out.unit = str(p.unit);
  badPresent(out, p, 'day', v => day10(v) !== null);
  badPresent(out, p, 'archiveDay', v => day10(v) !== null);
  badPresent(out, p, 'source', v => str(v) !== null);
  out.source = str(p.source) ? redactText(str(p.source)) : null;
  // Reject out-of-range numbers before ISO conversion. The historical
  // dispatcher supplies its own cut-off. Direct reads use the local clock.
  const readTime = v => {
    if (typeof v === 'string' && (!day10(v) ||
        !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v))) return null;
    const ms = timeMs(v);
    return Number.isSafeInteger(ms) && ms <= 8640000000000000 ? ms : null;
  };
  const clock = readTime(p.clockAt ?? p.asOf);
  out.clockAt = iso(clock);
  const now = readTime(opts.nowAt === undefined ? opts.now ?? Date.now() : opts.nowAt);
  if (!now || (opts.now !== undefined && readTime(opts.now) !== now))
    out.conflicts.push('读取时点无效或冲突');
  if (clock && now && clock > now)
    out.conflicts.push('clockAt在未来');
  out.isEstimate = bool(p.isEstimate);
  out.claimedAsTrade = bool(p.claimedAsTrade);
  out.ratioPct = fin(p.ratioPct ?? p.ratio);
  const caliber = str(p.caliber);
  if (caliber !== 'etf' && caliber !== 'large-fund'
      && p.claimedEtf === true)
    out.conflicts.push('非ETF口径冒充ETF大资金');
  if (out.isEstimate === true && out.claimedAsTrade === true)
    out.conflicts.push('估计值冒充成交记录');
  finish(out,
    ['amount', 'unit', 'source', 'clockAt', 'isEstimate', 'claimedAsTrade']);
  out.tradeClaimAllowed = out.state === 'ready' && out.isEstimate === false
    && out.claimedAsTrade === true;
  return out;
}

// C19 政策事件与新闻：发布时间≤可知时间；撤回/失效/缺源时
// 结论抑制为 null，不生成确定判断。
export function extractC19(payload) {
  const out = { ...base('C19', '/api/research/news-evidence'),
    publishedAt: null, knownAt: null, source: null, withdrawn: null,
    conclusion: null, conclusionSuppressed: false };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  const pub = timeMs(p.publishedAt);
  const known = timeMs(p.knownAt);
  out.publishedAt = iso(pub);
  out.knownAt = iso(known);
  if (pub && known && pub > known)
    out.conflicts.push('publishedAt晚于knownAt(未来函数)');
  out.source = str(p.source);
  out.withdrawn = bool(p.withdrawn);
  const expiredAt = timeMs(p.expiredAt ?? p.invalidAt);
  const rawConclusion = str(p.conclusion);
  const suppress = out.withdrawn === true || !out.source
    || (expiredAt && known && expiredAt <= known);
  if (rawConclusion && suppress) {
    out.conclusionSuppressed = true;
    out.conflicts.push('撤回/失效/缺源事件不得生成确定判断,结论已抑制');
  } else out.conclusion = rawConclusion;
  return finish(out,
    ['publishedAt', 'knownAt', 'source', 'withdrawn', 'conclusion']);
}

// R14 实时运行日志：只认 runId 绑定的日志行，行时点单调、
// 内容脱敏截断；通知日志（pushLog）不冒充运行日志。
export function extractR14(payload) {
  const out = { ...base('R14'), runId: null, logLineCount: null,
    logLines: null, startedAt: null, lastLineAt: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  if (p.source === 'push-log' || p.kind === 'pushLog')
    out.conflicts.push('通知日志不冒充实时运行日志');
  out.runId = str(p.runId);
  const started = timeMs(p.startedAt);
  const last = timeMs(p.lastLineAt);
  out.startedAt = iso(started);
  out.lastLineAt = iso(last);
  if (started && last && started > last)
    out.conflicts.push('startedAt晚于lastLineAt');
  if (Array.isArray(p.logLines)) {
    out.logLineCount = p.logLines.length;
    let prev = null;
    out.logLines = p.logLines.slice(0, 50).map(line => {
      const text = typeof line === 'string' ? line
        : isObj(line) ? str(line.text ?? line.message) : null;
      const at = isObj(line) ? timeMs(line.at ?? line.ts) : null;
      if (at && prev && at < prev)
        out.conflicts.push('日志行时点非单调');
      if (at) prev = at;
      return { at: iso(at),
        text: text ? redactText(text).slice(0, 200) : null };
    });
    if (out.logLines.some(l => !l.text))
      out.conflicts.push('日志行含空/无效行');
    if (last && prev && prev > last)
      out.conflicts.push('末行时点晚于lastLineAt');
  }
  return finish(out, ['runId', 'logLines', 'lastLineAt', 'startedAt']);
}

// R15 动态策略扫描：参数只输出键名（值可能敏感不透传）；
// scanning=true 须有新鲜扫描时点，过期称扫描中标冲突。
export function extractR15(payload, opts = {}) {
  const out = { ...base('R15'), strategyId: null, paramKeys: null,
    scanning: null, lastScanAt: null, scanAgeMs: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.strategyId = str(p.strategyId);
  if (isObj(p.params)) out.paramKeys = Object.keys(p.params).sort();
  else if (p.params !== undefined)
    out.conflicts.push('params须为对象');
  out.scanning = bool(p.scanning);
  const last = timeMs(p.lastScanAt);
  out.lastScanAt = iso(last);
  const now = timeMs(p.nowAt) ?? timeMs(opts.nowAt);
  if (last && now) {
    if (last > now) out.conflicts.push('lastScanAt在未来');
    else out.scanAgeMs = now - last;
  }
  const maxAge = fin(opts.maxScanAgeMs) ?? 15 * 60000;
  if (out.scanning === true && !last)
    out.missing.push('lastScanAt');
  if (out.scanning === true && out.scanAgeMs !== null
      && out.scanAgeMs > maxAge)
    out.conflicts.push('称扫描中但lastScanAt已过期');
  return finish(out, ['strategyId', 'paramKeys', 'scanning', 'lastScanAt']);
}

// R17 策略因子评分：因子逐项复算总分（无权重口径与 semantics
// factorSum 一致）；权重口径须全因子带权重且权重和为 1/100。
export function extractR17(payload) {
  const out = { ...base('R17'), strategyId: null, factors: null,
    totalScore: null, recalculatedTotal: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.strategyId = str(p.strategyId);
  out.totalScore = fin(p.totalScore);
  if (Array.isArray(p.factors)) {
    out.factors = p.factors.filter(isObj).map(f => ({
      name: str(f.name ?? f.factorId), score: fin(f.score),
      weight: fin(f.weight) }));
    if (!out.factors.length) out.missing.push('factors');
    if (out.factors.some(f => !f.name || f.score === null))
      out.conflicts.push('因子缺名称或分数');
    const names = out.factors.map(f => f.name).filter(Boolean);
    if (new Set(names).size !== names.length)
      out.conflicts.push('因子重复');
    const weighted = out.factors.length
      && out.factors.every(f => f.weight !== null);
    if (weighted) {
      const wSum = out.factors.reduce((a, f) => a + f.weight, 0);
      if (Math.abs(wSum - 1) > 0.011 && Math.abs(wSum - 100) > 1.1)
        out.conflicts.push('因子权重和不为1或100');
      out.recalculatedTotal = out.factors
        .reduce((a, f) => a + f.score * f.weight, 0)
        / (Math.abs(wSum - 100) <= 1.1 ? 100 : 1);
    } else if (out.factors.every(f => f.score !== null))
      out.recalculatedTotal = out.factors
        .reduce((a, f) => a + f.score, 0);
    if (out.totalScore !== null && out.recalculatedTotal !== null
        && Math.abs(out.totalScore - out.recalculatedTotal) > 0.11)
      out.conflicts.push('totalScore与因子复算不符');
  }
  return finish(out, ['strategyId', 'factors', 'totalScore']);
}

// R18 每日信号战绩：分母=signalCount 全集（不以局部窗口行数
// 冒充），hitCount≤signalCount，命中率百分数复算。
export function extractR18(payload, opts = {}) {
  const out = { ...base('R18'), day: null, signalCount: null,
    hitCount: null, claimedHitRate: null, recalculatedRate: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.day = day10(p.day);
  dayGate(out, out.day, opts);
  out.signalCount = posInt(p.signalCount);
  if (p.signalCount === 0)
    out.conflicts.push('signalCount=0无分母,命中率未判定');
  out.hitCount = nonNegInt(p.hitCount);
  if (out.signalCount && out.hitCount !== null
      && out.hitCount > out.signalCount)
    out.conflicts.push('hitCount超过signalCount');
  out.claimedHitRate = fin(p.claimedHitRate);
  rateCheck(out, out.claimedHitRate, out.hitCount, out.signalCount,
    'claimedHitRate');
  return finish(out, ['day', 'signalCount', 'hitCount', 'claimedHitRate']);
}

// R20 策略历史排行：按 rankedBy 指标降序复算，名次连续、
// 策略不重复；样本期缺失时排行只作提取不作历史结论。
export function extractR20(payload) {
  const out = { ...base('R20'), rows: null, rankedBy: null,
    sampleFrom: null, sampleTo: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.rankedBy = str(p.rankedBy);
  out.sampleFrom = day10(p.sampleFrom ?? p.fromDay);
  out.sampleTo = day10(p.sampleTo ?? p.toDay);
  if (out.sampleFrom && out.sampleTo && out.sampleFrom > out.sampleTo)
    out.conflicts.push('样本期起止倒置');
  if (Array.isArray(p.rows)) {
    out.rows = p.rows.filter(isObj).map((r, i) => ({
      rank: posInt(r.rank) ?? i + 1,
      strategyId: str(r.strategyId ?? r.id),
      value: fin(r.value ?? (out.rankedBy ? r[out.rankedBy] : null)) }));
    if (!out.rows.length) out.missing.push('rows');
    if (out.rows.some(r => !r.strategyId || r.value === null))
      out.conflicts.push('排行行缺strategyId或指标值');
    const ids = out.rows.map(r => r.strategyId).filter(Boolean);
    if (new Set(ids).size !== ids.length)
      out.conflicts.push('排行策略重复');
    for (let i = 1; i < out.rows.length; i++)
      if (out.rows[i - 1].value !== null && out.rows[i].value !== null
          && out.rows[i - 1].value < out.rows[i].value)
        out.conflicts.push('排行未按指标降序');
    out.rows.forEach((r, i) => {
      if (r.rank !== i + 1) out.conflicts.push('排行名次不连续');
    });
  }
  if (!out.sampleFrom || !out.sampleTo)
    out.missing.push('samplePeriod');
  return finish(out, ['rows', 'rankedBy']);
}

// R22 双端：同数据日由两端日期复算，不采信自报 sameDataDay；
// 提取 ready 不等于真机已验（externalRemaining 保留）。
export function extractR22(payload, opts = {}) {
  const out = { ...base('R22'), desktopOk: null, mobileOk: null,
    desktopDay: null, mobileDay: null, sameDataDay: null,
    realDeviceVerified: false };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.desktopOk = bool(p.desktopOk);
  out.mobileOk = bool(p.mobileOk);
  out.desktopDay = day10(p.desktopDay);
  out.mobileDay = day10(p.mobileDay);
  if (out.desktopDay && out.mobileDay)
    out.sameDataDay = out.desktopDay === out.mobileDay;
  if (bool(p.sameDataDay) !== null && out.sameDataDay !== null
      && bool(p.sameDataDay) !== out.sameDataDay)
    out.conflicts.push('自报sameDataDay与两端日期复算不符');
  if ((out.desktopOk === true && !out.desktopDay)
      || (out.mobileOk === true && !out.mobileDay))
    out.missing.push('deviceDay');
  dayGate(out, out.desktopDay, opts);
  out.realDeviceVerified = bool(p.realDeviceVerified) === true
    && Boolean(str(p.desktopDevice)) && Boolean(str(p.mobileDevice));
  return finish(out,
    ['desktopOk', 'mobileOk', 'sameDataDay', 'desktopDay', 'mobileDay']);
}

// C22 历史回测：结果归属 taskId 必须一致；取消查询/客户端取消
// 不得称后台已停止，须独立 stopped 回读（status+stoppedAt）。
export function extractC22(payload) {
  const out = { ...base('C22', '/api/backtest/result'), taskId: null,
    resultTaskId: null, cancelQueried: null, claimedStopped: null,
    backendStopped: false, resultCount: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.taskId = str(p.taskId);
  out.resultTaskId = str(p.resultTaskId);
  if (out.taskId && out.resultTaskId && out.taskId !== out.resultTaskId)
    out.conflicts.push('回测结果归属与任务身份不一致(串任务)');
  badPresent(out, p, 'taskId', v => str(v) !== null);
  badPresent(out, p, 'resultTaskId', v => str(v) !== null);
  badPresent(out, p, 'cancelQueried', v => bool(v) !== null);
  badPresent(out, p, 'claimedStopped', v => bool(v) !== null);
  badPresent(out, p, 'backendStopped', v => bool(v) !== null);
  out.cancelQueried = bool(p.cancelQueried);
  out.claimedStopped = bool(p.claimedStopped);
  // 后台停止证据二选一显式给出：backendStopped=true，或
  // status=stopped+stoppedAt 回读；取消查询本身不算证据。
  out.backendStopped = p.backendStopped === true
    || (str(p.status) === 'stopped' && Boolean(timeMs(p.stoppedAt)));
  if (out.claimedStopped === true && !out.backendStopped)
    out.conflicts.push('取消查询冒充后台已停止,无stopped回读');
  out.resultCount = nonNegInt(p.resultCount
    ?? (Array.isArray(p.results) ? p.results.length : null));
  return finish(out,
    ['taskId', 'resultTaskId', 'cancelQueried', 'claimedStopped']);
}

// C31 缓存磁盘实验：扫描/缓存/持久化三态分列；persisted 须
// 确认+回读，未持久化须保留原状态。本层只提取不写盘。
const C31_SCAN_STATES = ['not-run', 'idle', 'running', 'scanning',
  'done', 'failed', 'empty', 'ready', 'partial'];
const C31_CACHE_STATES = ['miss', 'hit', 'stale', 'unknown', 'idle',
  'empty', 'ready', 'partial', 'failed'];
export function extractC31(payload) {
  const out = { ...base('C31', '/api/research/cache-ledger'),
    scanState: null, cacheState: null, persisted: null,
    writeConfirmed: null, readbackOk: null, priorStateKept: null };
  const inScan = v => C31_SCAN_STATES.includes(String(v).toLowerCase());
  const inCache = v => C31_CACHE_STATES.includes(String(v).toLowerCase());
  if (!guard(out, payload,
    { scanState: inScan, cacheState: inCache })) return finish(out);
  const p = unwrap(payload);
  out.scanState = str(p.scanState)?.toLowerCase() ?? null;
  out.cacheState = str(p.cacheState)?.toLowerCase() ?? null;
  badPresent(out, p, 'scanState', v => str(v) !== null);
  badPresent(out, p, 'cacheState', v => str(v) !== null);
  if (out.scanState && !inScan(out.scanState))
    out.conflicts.push('scanState不在状态枚举内');
  if (out.cacheState && !inCache(out.cacheState))
    out.conflicts.push('cacheState不在状态枚举内');
  for (const k of ['persisted', 'writeConfirmed', 'readbackOk',
    'priorStateKept']) badPresent(out, p, k, v => bool(v) !== null);
  out.persisted = bool(p.persisted);
  out.writeConfirmed = bool(p.writeConfirmed);
  out.readbackOk = bool(p.readbackOk);
  out.priorStateKept = bool(p.priorStateKept);
  if (out.persisted === true
      && (out.writeConfirmed !== true || out.readbackOk !== true))
    out.conflicts.push('持久化写入未经确认+回读');
  if (Object.is(out.persisted, false) && out.priorStateKept !== true)
    out.conflicts.push('写入未持久化且未保留原状态');
  if (out.cacheState === 'failed' && out.persisted === true)
    out.conflicts.push('缓存失败却称已持久化');
  if (out.scanState === 'failed' && out.persisted === true)
    out.conflicts.push('扫描失败冒充已持久化');
  if (Object.is(out.readbackOk, false) && Object.is(out.priorStateKept, false))
    out.conflicts.push('回读失败未保留原状态');
  return finish(out, ['scanState', 'cacheState', 'persisted',
    'writeConfirmed', 'readbackOk', 'priorStateKept']);
}

// C37 决策中心：分母=入选+拒绝+待回验复算，实际到账≤入选，
// 决策/批次/版本三身份齐备才 ready；行数不推导分母。
export function extractC37(payload, opts = {}) {
  const out = { ...base('C37', '/api/decision-center'),
    decisionId: null, batchId: null, version: null, day: null,
    denominator: null, selected: null, rejected: null,
    pending: null, arrived: null, arrivedRate: null,
    selectedRatePct: null, selectedRateDerived: false };
  // rejected 为本条拒绝计数，会被信封门误判，域内豁免。
  if (!guard(out, payload,
    { rejected: v => nonNegInt(v) !== null })) return finish(out);
  const p = unwrap(payload);
  out.decisionId = str(p.decisionId);
  out.batchId = str(p.batchId);
  out.version = str(p.version)
    ?? (fin(p.version) !== null ? String(p.version) : null);
  out.day = day10(p.day);
  dayGate(out, out.day, opts);
  out.denominator = posInt(p.denominator);
  out.selected = nonNegInt(p.selected);
  out.rejected = nonNegInt(p.rejected);
  out.pending = nonNegInt(p.pending);
  out.arrived = nonNegInt(p.arrived);
  if ([out.denominator, out.selected, out.rejected, out.pending]
      .every(v => v !== null)
      && out.selected + out.rejected + out.pending !== out.denominator)
    out.conflicts.push('selected+rejected+pending≠denominator');
  if (out.arrived !== null && out.selected !== null
      && out.arrived > out.selected)
    out.conflicts.push('arrived超过selected');
  for (const k of ['denominator', 'selected', 'rejected', 'pending',
    'arrived']) badPresent(out, p, k, v => nonNegInt(v) !== null);
  if (p.denominator === 0) out.conflicts.push('denominator=0分母无效');
  out.arrivedRate = out.selected && out.arrived !== null
    ? out.arrived / out.selected * 100 : null;
  if (out.denominator > 0 && out.selected !== null
      && !out.conflicts.length) {
    out.selectedRatePct = out.selected / out.denominator * 100;
    out.selectedRateDerived = true;
  }
  return finish(out, ['decisionId', 'batchId', 'version',
    'denominator', 'selected', 'rejected', 'pending', 'arrived']);
}

// C39 投资助手：只读预览≠配置保存≠已送达；历史不可用不得
// 显示空历史，送达声称须回执身份。
export function extractC39(payload) {
  const out = { ...base('C39', '/api/investment-assistant'),
    mode: null, historyAvailable: null, historyShownEmpty: null,
    deliveredClaimed: null, deliveryReceiptId: null,
    paginationChanged: null, configSaved: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.mode = str(p.mode)?.toLowerCase() ?? null;
  badPresent(out, p, 'mode', v => str(v) !== null);
  if (out.mode && !['preview', 'config', 'config-save', 'read']
      .includes(out.mode))
    out.conflicts.push('mode不在preview|config|config-save|read枚举内');
  for (const k of ['historyAvailable', 'historyShownEmpty',
    'deliveredClaimed', 'paginationChanged', 'configSaved'])
    badPresent(out, p, k, v => bool(v) !== null);
  out.paginationChanged = bool(p.paginationChanged);
  out.configSaved = bool(p.configSaved);
  out.historyAvailable = bool(p.historyAvailable);
  out.historyShownEmpty = bool(p.historyShownEmpty);
  out.deliveredClaimed = bool(p.deliveredClaimed);
  out.deliveryReceiptId = str(p.deliveryReceiptId ?? p.receiptId);
  if (Object.is(out.historyAvailable, false) && out.historyShownEmpty === true)
    out.conflicts.push('历史不可用显示为空历史');
  if (out.mode === 'preview' && out.deliveredClaimed === true)
    out.conflicts.push('只读预览冒充已送达');
  if (out.deliveredClaimed === true && !out.deliveryReceiptId)
    out.conflicts.push('声称送达但无回执身份');
  if (Object.is(out.historyAvailable, false) && out.deliveredClaimed === true)
    out.conflicts.push('历史不可用冒充已送达');
  if (out.paginationChanged === true
      && (out.historyShownEmpty === true
        || out.deliveredClaimed === true))
    out.conflicts.push('分页变化时显示空历史或声称送达');
  if (out.mode === 'preview' && out.configSaved === true)
    out.conflicts.push('只读预览冒充配置已保存');
  return finish(out, ['mode', 'historyAvailable',
    'historyShownEmpty', 'deliveredClaimed']);
}

// REVIEW09 每日选股复盘：分母保留，hit≤selected≤denominator，
// 命中率由计数派生并标注 derived，不以行数冒充分母。
export function extractREVIEW09(payload, opts = {}) {
  const out = { ...base('REVIEW09'), day: null, denominator: null,
    selected: null, hitCount: null, hitRatePct: null,
    hitRateDerived: false };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.day = day10(p.day);
  dayGate(out, out.day, opts);
  out.denominator = posInt(p.denominator);
  out.selected = nonNegInt(p.selected);
  out.hitCount = nonNegInt(p.hitCount);
  if (out.denominator && out.selected !== null
      && out.selected > out.denominator)
    out.conflicts.push('selected超过denominator');
  if (out.selected !== null && out.hitCount !== null
      && out.hitCount > out.selected)
    out.conflicts.push('hitCount超过selected');
  badPresent(out, p, 'day', v => day10(v) !== null);
  for (const k of ['denominator', 'selected', 'hitCount'])
    badPresent(out, p, k, v => nonNegInt(v) !== null);
  if (p.denominator === 0) out.conflicts.push('denominator=0分母无效');
  if (out.selected > 0 && out.hitCount !== null
      && !out.conflicts.length) {
    out.hitRatePct = out.hitCount / out.selected * 100;
    out.hitRateDerived = true;
  }
  return finish(out, ['day', 'denominator', 'selected', 'hitCount']);
}

// REVIEW11 策略复盘：样本量为分母，胜率百分数复算。
export function extractREVIEW11(payload, opts = {}) {
  const out = { ...base('REVIEW11'), day: null, strategyId: null,
    sampleSize: null, winCount: null, claimedWinRate: null,
    recalculatedRate: null, recalculatedWinRate: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.day = day10(p.day);
  dayGate(out, out.day, opts);
  out.strategyId = str(p.strategyId);
  out.sampleSize = posInt(p.sampleSize);
  out.winCount = nonNegInt(p.winCount);
  if (out.sampleSize && out.winCount !== null
      && out.winCount > out.sampleSize)
    out.conflicts.push('winCount超过sampleSize');
  badPresent(out, p, 'day', v => day10(v) !== null);
  badPresent(out, p, 'strategyId', v => str(v) !== null);
  for (const k of ['sampleSize', 'winCount'])
    badPresent(out, p, k, v => nonNegInt(v) !== null);
  badPresent(out, p, 'claimedWinRate', v => fin(v) !== null);
  if (p.sampleSize === 0) out.conflicts.push('sampleSize=0分母无效');
  out.claimedWinRate = fin(p.claimedWinRate);
  if (out.claimedWinRate !== null
      && (out.claimedWinRate < 0 || out.claimedWinRate > 100))
    out.conflicts.push('claimedWinRate超出0-100');
  rateCheck(out, out.claimedWinRate, out.winCount, out.sampleSize,
    'claimedWinRate');
  out.recalculatedWinRate = out.recalculatedRate;
  return finish(out,
    ['day', 'strategyId', 'sampleSize', 'winCount', 'claimedWinRate']);
}

// REVIEW12 明日观察计划：planDay 严格晚于 day，观察代码去重
// 且保留前导零；22 池候选冒充计划须 planSource 明示。
export function extractREVIEW12(payload, opts = {}) {
  const out = { ...base('REVIEW12'), day: null, planDay: null,
    watchCodes: null, watchCount: null, planSource: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.day = day10(p.day) ?? day10(opts.day);
  if (p.day !== undefined && p.day !== null) dayGate(out, out.day, opts);
  out.planDay = day10(p.planDay);
  if (out.day && out.planDay && out.planDay <= out.day)
    out.conflicts.push('planDay须晚于day');
  badPresent(out, p, 'day', v => day10(v) !== null);
  badPresent(out, p, 'planDay', v => day10(v) !== null);
  if (p.watchCodes !== undefined && p.watchCodes !== null
      && !Array.isArray(p.watchCodes))
    out.conflicts.push('watchCodes非数组');
  out.planSource = str(p.planSource ?? p.source);
  if (Array.isArray(p.watchCodes)) {
    const codes = p.watchCodes.map(code6);
    if (codes.some(c => !c))
      out.conflicts.push('watchCodes含非六位字符串代码');
    out.watchCodes = [...new Set(codes.filter(Boolean))];
    if (out.watchCodes.length !== p.watchCodes.length)
      out.conflicts.push('watchCodes重复未去重');
    out.watchCount = out.watchCodes.length;
    if (!out.watchCodes.length && p.noWatch !== true)
      out.missing.push('watchCodes');
  }
  if (p.claimedPlan === true && !out.planSource)
    out.conflicts.push('称明日计划但无planSource,池候选不冒充计划');
  return finish(out, ['day', 'planDay', 'watchCodes']);
}

// REVIEW13 历史复盘：档案日不晚于复盘日，来源明示；
// 当前快照冒充历史档案标冲突。
export function extractREVIEW13(payload, opts = {}) {
  const out = { ...base('REVIEW13'), day: null, archiveDay: null,
    source: null, archiveId: null, rowCount: null };
  if (!guard(out, payload)) return finish(out);
  const p = unwrap(payload);
  out.day = day10(p.day) ?? day10(opts.day);
  if (p.day !== undefined && p.day !== null) dayGate(out, out.day, opts);
  out.archiveDay = day10(p.archiveDay);
  if (out.day && out.archiveDay && out.archiveDay > out.day)
    out.conflicts.push('archiveDay晚于day(未来档案)');
  out.source = str(p.source);
  out.archiveId = str(p.archiveId);
  out.rowCount = nonNegInt(p.rowCount
    ?? (Array.isArray(p.rows) ? p.rows.length : null));
  if ((p.snapshot === true || p.currentSnapshot === true)
      && (p.claimedArchive === true || !out.archiveDay
        || out.archiveDay === out.day))
    out.conflicts.push('当前快照冒充历史档案');
  return finish(out, ['day', 'archiveDay', 'source']);
}

export const P1A43_EXTRACTORS = Object.freeze({
  C03: extractC03, EV09: extractEV09, EV10: extractEV10,
  EV12: extractEV12, C26: extractC26, C04: extractC04,
  C18: extractC18, C19: extractC19, R14: extractR14,
  R15: extractR15, R17: extractR17, R18: extractR18,
  R20: extractR20, R22: extractR22, C22: extractC22,
  C31: extractC31, C37: extractC37, C39: extractC39,
  REVIEW09: extractREVIEW09, REVIEW11: extractREVIEW11,
  REVIEW12: extractREVIEW12, REVIEW13: extractREVIEW13,
});

// 规格覆盖自检：复杂22 每条在 SPECS_423 有规格且有提取器，
// 供测试/集成核对不是编号映射冒充。
export function p1a43SpecCoverage() {
  return P1A43_COMPLEX22_IDS.map(id => ({
    id, hasSpec: SPEC_BY_ID.has(id),
    required: SPEC_BY_ID.get(id)?.required ?? null,
    hasExtractor: typeof P1A43_EXTRACTORS[id] === 'function',
  }));
}

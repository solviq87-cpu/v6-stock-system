import {payloadRejection,simulatedMarker,isStrictDateString} from './muse-wiring-state.mjs';
import {decisionLedgerReadout,frozenReviewCounts,firstReviewWindowState,visibleWindow,reviewWindowLabel,coverageGapText} from './daily-pick-review.mjs';

const paths={C37:'/api/decision-center/pick-review',C38:'/api/opportunity-radar/receiver'};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&isStrictDateString(x);
const symbol=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<=Date.now();
const chinaDay=x=>new Date(x+28800000).toISOString().slice(0,10);
const record=x=>x!=null&&typeof x==='object'&&!Array.isArray(x);
const rejected=x=>payloadRejection(x)||simulatedMarker(x);

// Other independent reports may contain a locked account, an incomplete
// study or a failed scan. They are never used as evidence for these two
// checks. Keep unknown envelope flags and reject them centrally.
const annexes={
 C37:['rows','counts','producerReview','accountReview','reviewHistory','strategyEvaluation',
  'reviewReadWindow','producerStrategyEvaluation','caseIndex','controlCaseProjection',
  'diagnosticsHistory','hypothesisDrafts','caseFeatureEvidence','strategyDegradationEvidence',
  'fourTypeSampleStudy','recentStrategyCaseEvidence','frozenSignalResearch',
  'fourTypeHypothesisFormation','multiHorizonClassification','researchNextActions','diagnostics'],
 C38:['items','receiver','system','scanProgress','scanReceipt','categories','statusEvidenceMissing']
};
function header(id,result){
 const copy={...result};
 for(const key of annexes[id])delete copy[key];
 // The final-batch ledger's "rejected" and "pending" are counts, not
 // envelope flags. C23/C37 consume the frozen selected cohort separately.
 if(id==='C37'&&Object.hasOwn(copy,'decisionLedger')){
  const ledger=copy.decisionLedger;
  if(ledger?.kind!=='fayo-complete-decision-ledger-v1')return {ok:false};
  const {status}=decisionLedgerReadout(result);
  if(status==='conflict'||(status==='missing'&&(copy.decisionEntries!==null||
    ['denominator','selected','rejected','pending','blockedBeforeRanking'].some(k=>ledger[k]!==null))))return {ok:false};
  copy.decisionLedger={...ledger};
  for(const key of ['status','rejected','pending','blockedBeforeRanking'])delete copy.decisionLedger[key];
  if(status==='ready'){
   const counts={...ledger.entryStatusCounts};
   delete counts.rejected;
   delete counts.pending;
   copy.decisionLedger.entryStatusCounts=counts;
   // These archived market attributes are independent of session lock flags.
   if(!record(ledger.blockedKindCounts)||Object.values(ledger.blockedKindCounts)
     .some(n=>!Number.isSafeInteger(n)||n<0))return {ok:false};
   delete copy.decisionLedger.blockedKindCounts;
   copy.decisionEntries=copy.decisionEntries.map(({status,frozenWeather,...fields})=>fields);
  }
 }
 // Current radar snapshots carry a compound market frame key. It is not
 // the optimistic write counter in receiver.revision. Check its exact producer
 // format before removing it from the generic numeric revision check.
 if(id==='C38'&&Object.hasOwn(copy,'revision')){
  const frame=typeof copy.revision==='string'?copy.revision.split('|',1)[0]:null;
  if(!/^(0|[1-9]\d*)$/.test(frame)||!Number.isSafeInteger(Number(frame))||Number(frame)>result.asOf||
     !Array.isArray(result.items)||result.items.some(r=>!hash(r?.rootSignalId)||!Number.isSafeInteger(r.revision)||r.revision<1)||
     copy.revision!==frame+'|'+result.items.map(r=>r.rootSignalId+'/'+r.revision).join(','))return {ok:false};
  delete copy.revision;
 }
 // These status values have route-specific meanings, checked below.
 delete copy.status;
 return copy;
}

export function validReceiver(r){
 const p=r?.preferences;
 return record(r)&&r.status==='available'&&!rejected(r)&&Number.isSafeInteger(r.revision)&&r.revision>=0&&
   record(p)&&[1,2,3].includes(p.minimumPriority)&&
   ['popup','sound','desktop'].every(key=>typeof p[key]==='boolean')&&
   Array.isArray(r.focus)&&r.focus.length<=100&&r.focus.every(symbol)&&new Set(r.focus).size===r.focus.length;
}
function validRadar(data){
 return data.schemaVersion===1&&data.scope==='original-journal-observed-candidates'&&data.canTrade===false&&
   ['observed','valid-empty','not-yet-observed','data-unavailable','scanning','partial'].includes(data.status);
}
// A merged row can carry a later observation from a second source.
// Compare each revision to the original response, even after the UI clock advances.
export function radarRowClock(row,frame){
 const at=frame?.asOf,selectedDay=frame?.day;
 if(!record(row)||!stamp(at)||!day(selectedDay)||chinaDay(at)<selectedDay)return false;
 const known=t=>t==null||stamp(t)&&t<=at&&chinaDay(t)===selectedDay;
 const within=part=>record(part)&&[part.firstDiscoveredAt,part.firstQuoteAt,part.observedAt].every(known)&&
  (part.firstDiscoveredAt==null||part.observedAt==null||part.firstDiscoveredAt<=part.observedAt);
 return within(row)&&[row.currentQuoteAt,row.lastConfirmedAt,row.confirmedQuote?.quoteAt].every(known)&&
  (row.sourceConclusions==null||Array.isArray(row.sourceConclusions)&&row.sourceConclusions.every(within));
}
// A blocked same-price review describes the rule result, not the archive
// request. Keep every other status and all simulation checks intact.
function acceptedRadarRow(row,frame){
 const selectedDay=frame.day;
 if(!radarRowClock(row,frame))return false;
 const review=row.publicStrategyReview,c=review?.confluence;
 if(c?.status!=='blocked')return !rejected(row);
 if(review.schemaVersion!==1||review.scope!=='original-public-journal-strategy-review'||
    review.day!==selectedDay||review.available!==true||review.canTrade!==false||
    review.rankingModified!==false||review.combinedScore!==null||review.probability!==null||
    review.independentEvidenceCount!==null||!Array.isArray(review.conflicts)||
    c.scope!=='original-public-same-quote-price-v1'||c.canTrade!==false||c.independentEvidenceCount!==null||
    !['risk-review','evidence-review'].includes(review.priority)||
    (review.priority==='evidence-review'&&!review.conflicts.length&&!(Number.isSafeInteger(review.missingEvidenceCount)&&review.missingEvidenceCount>0)))return false;
 const {status,...facts}=c;
 return !rejected({...row,publicStrategyReview:{...review,confluence:facts}});
}
// A history query may not replace the previous dated view with a rejected,
// simulated or internally inconsistent snapshot, even on a successful HTTP read.
// The receiver revision is shared across actions. A matching revision alone
// does not prove that the exact signal versions on screen were marked read.
export function confirmsRadarRead(result,marks){
 return Array.isArray(result?.items)&&Array.isArray(marks)&&marks.length>0&&marks.every(mark=>{
  if(!hash(mark?.id)||typeof mark.version!=='string'||!mark.version)return false;
  const rows=result.items.filter(r=>r?.rootSignalId===mark.id);
  return rows.length===1&&rows[0].readVersion===mark.version&&rows[0].unread===false;
 });
}
export function checkedRadarResult(response,expectedDay){
 if(!record(response)||response.ok!==true)return null;
 const {result:r,...envelope}=response;
 if(rejected(envelope)||!record(r)||!validRadar(r)||rejected(header('C38',r))||
    !day(r.day)||r.day!==expectedDay||!stamp(r.asOf)||chinaDay(r.asOf)<r.day||
    !validReceiver(r.receiver)||!Array.isArray(r.items)||r.total!==r.items.length||
    !Array.isArray(r.categories)||r.categories.some(c=>typeof c!=='string')||
    (r.status==='observed'&&!r.total)||(r.status==='valid-empty'&&r.total))return null;
 if(!r.items.every(x=>record(x)&&symbol(x.code)&&typeof x.unread==='boolean'&&
      x.focused===r.receiver.focus.includes(x.code)&&acceptedRadarRow(x,r))||
    new Set(r.items.map(x=>x.code)).size!==r.total||
    r.items.filter(x=>x.unread).length!==r.system?.unreadCount)return null;
 return r;
}
// Only the nested numeric revision is the receiver's write counter. Keep
// the validated compound frame identity separate in the shared field reader.
export function receiverAuditReceipt(response,expectedDay){
 const r=checkedRadarResult(response,expectedDay);
 if(!r||r.error||Object.hasOwn(r,'marketFrameKey'))throw Error('雷达接收证据未通过核验');
 // checkedRadarResult has already checked every source and review on
 // its own clock. Do not interpret a blocked strategy as a blocked receiver,
 // or traverse nested source evidence a second time inside a deeper envelope.
 // Keep the original response intact for the strategy and evidence views.
 const frame=Object.hasOwn(r,'revision');
 if(!frame&&!r.items.length)return response;
 const {revision,...rest}=r;
 const items=r.items.map(({sourceConclusions,publicStrategyReview,...row})=>row);
 return {...response,result:{...rest,items,...(frame?{marketFrameKey:revision}:{})}};
}
function receiver(data,code){
 const r=data.receiver,p=r?.preferences;
 if(!validRadar(data)||!validReceiver(r))
  return ['雷达接收设置缺失或版本、提醒阈值、关注范围无法核对。'];
 const lines=['接收设置版本 '+r.revision+'，最低提醒优先级 '+p.minimumPriority+'，关注 '+r.focus.length+' 只。'];
 // publicOnly 范围旗：字段存在（布尔）才呈现，未下发不猜身份范围。
 if(typeof data.publicOnly==='boolean')
  lines.push('雷达范围 publicOnly='+(data.publicOnly?'true，仅公开市场发现（只读范围）':'false，含编辑私有记录（编辑范围）')+'。');
 if(symbol(code))lines.push(r.focus.includes(code)?'当前证券在关注范围内。':'当前证券未列入关注范围。');
 if(data.status!=='observed'&&data.status!=='valid-empty'){
  lines.push('雷达扫描尚无完整观察证据，不能据此判断市场零命中。');
  return lines;
 }
 const rows=data.items;
 if(!Array.isArray(rows)||data.total!==rows.length||(data.status==='observed')!==(rows.length>0)||
    !rows.length||!rows.every(x=>record(x)&&symbol(x.code)&&typeof x.unread==='boolean'&&
      x.focused===r.focus.includes(x.code)&&acceptedRadarRow(x,data.day))||
    new Set(rows.map(x=>x.code)).size!==rows.length||
    rows.filter(x=>x.unread).length!==data.system?.unreadCount)
  lines.push('未读数量缺少逐条核对依据，暂不展示。');
 else lines.push('当前雷达记录 '+rows.length+' 条，其中未读 '+data.system.unreadCount+' 条。');
 return lines;
}

const horizons=[1,3,5,10,20];
// No attribution from the price of the freeze or the absence of a corporate-action record.
function observed(row,w,asOf){
 const dates=w.windowEvidenceDates;
 if(w.corporateActionEvidence!=='declared-no-action'||w.corporateActionDates?.length||
    w.corporateActionUnknownDates?.length||w.windowEvidenceVersion!=='complete-original-window-v1'||
    !Array.isArray(dates)||dates.length!==w.days||dates.at(-1)!==w.target||
    !dates.every((d,i)=>day(d)&&d>(i?dates[i-1]:chinaDay(row.at))))return false;
 const o=w.ohlc;
 return day(w.target)&&w.target>chinaDay(row.at)&&record(o)&&
  [o.open,o.high,o.low,o.close].every(x=>Number.isFinite(x)&&x>0)&&
  o.high>=Math.max(o.open,o.close)&&o.low<=Math.min(o.open,o.close)&&
  row.priceBasis==='unadjusted'&&w.source===row.source&&stamp(w.receivedAt)&&w.receivedAt<=asOf&&
  w.receivedAt>=Date.parse(w.target+'T15:10:00+08:00')&&hash(w.archiveHash)&&hash(w.observationHash)&&
  !rejected(w)&&Number.isFinite(w.changePct)&&Math.abs(w.changePct-(o.close/row.price-1)*100)<=1e-8;
}
function windowLine(row,saved,asOf){
 const w=visibleWindow(row,saved,asOf),label='T+'+saved.days+' ';
 if(w.status==='calendar-unknown'&&!w.target)return label+reviewWindowLabel(w);
 if(!day(w.target)||w.target<=chinaDay(row.at))return label+'目标日待核';
 const due=Date.parse(w.target+'T15:10:00+08:00')<=asOf;
 if(w.status==='observed')return label+w.target+' '+(observed(row,w,asOf)?
   '相对冻结价 '+w.changePct.toFixed(2)+'%':'原始凭据待核');
 if((w.status==='pending-close')===due||w.changePct!=null)return label+'时点或变动待核';
 return label+w.target+' '+reviewWindowLabel(w);
}
function review(data,code){
 const invalid=['冻结名单与逐股身份、价格、回验窗口或汇总数量不一致，暂不采信。'];
 if(!Array.isArray(data.rows))return invalid;
 if(data.status==='no-freeze'){
  if(data.rows.length||data.counts!==null||data.freezeCount||data.lastFreezeHash)return invalid;
  return [data.day+' 未留存决策中心冻结名单，入选数量和后续表现未知。'];
 }
 if(!Number.isSafeInteger(data.freezeCount)||data.freezeCount<1||!hash(data.lastFreezeHash)||
    data.fullSessionCertified!==false||!record(data.counts)||rejected(data.counts))return invalid;
 const counts=frozenReviewCounts(data);
 if(!counts)return invalid;
 const seen=new Set(),picked=new Set();
 let invalidReturns=0;
 const totals={observed:0,unknown:0,pending:0,up:0,down:0,flat:0};
 for(const row of data.rows){
  if(!record(row)||!symbol(row.code)||!hash(row.freezeHash)||!stamp(row.at)||
    chinaDay(row.at)!==data.day||row.at>data.asOf||
    !['selected','blocked','near','contrast'].includes(row.role)||
    seen.has(row.role+row.code)||!Array.isArray(row.windows)||row.windows.length!==horizons.length||
    !horizons.every(n=>row.windows.some(w=>w?.days===n)))return invalid;
  seen.add(row.role+row.code);
  if(row.role!=='selected')continue;
  if(!Number.isFinite(row.price)||row.price<=0||typeof row.source!=='string'||!row.source.trim()||
    !stamp(row.quoteAt)||!stamp(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>row.at||
    row.at-row.quoteAt>15000||!hash(row.decisionId)||simulatedMarker(row))return invalid;
  picked.add(row.code);
  const state=firstReviewWindowState(row,data.asOf),first=row.windows.find(w=>w.days===1);
  if(state==='unknown'&&first.status==='observed'&&visibleWindow(row,first,data.asOf)?.status==='invalid-return')invalidReturns++;
  if(state==='observed'){
   if(!observed(row,first,data.asOf))return invalid;
   totals[first.changePct>0?'up':first.changePct<0?'down':'flat']++;
  }
  if(state==='pending'&&(!day(first.target)||first.target<=data.day||
    Date.parse(first.target+'T15:10:00+08:00')<=data.asOf))return invalid;
  totals[state]++;
 }
 if(picked.size!==data.counts.selected||Object.keys(totals).some(k=>totals[k]!==counts[k]))return invalid;
 if(counts.selected===null)return ['当日扫描覆盖不全，冻结名单的入选总数未知。',...coverageGapText(data).slice(0,1)];
 const lines=[data.day+' 原冻结入选 '+counts.selected+' 只，下一交易日已回验 '+counts.observed+
  ' 只，待收盘 '+counts.pending+' 只，未知 '+counts.unknown+' 只。'];
 if(invalidReturns)lines.push(invalidReturns+' 只的次日变动与原始价格不符，暂不采信，已计入未知。');
 if(counts.observed)lines.push('相对冻结参考价上涨 '+counts.up+' 只，下跌 '+counts.down+' 只，持平 '+counts.flat+' 只。');
 if(symbol(code))lines.push(picked.has(code)?'当前证券在原冻结入选名单内。':'当前证券不在原冻结入选名单内。');
 const row=data.rows.find(r=>r.role==='selected'&&r.code===code);
 if(row){
  lines.push(row.code+' · 冻结记录 '+row.freezeHash+' · 原参考价 '+row.price.toFixed(2)+' 元');
  lines.push(horizons.map(n=>windowLine(row,row.windows.find(w=>w.days===n),data.asOf)).join(' · '));
  lines.push('仅核对原冻结价格，未按首次提示计算收益或成功率。');
 }
 return lines;
}

export function radarCardCheck(cardId,table,{code,date}={}){
 if(!Object.hasOwn(paths,cardId))return [];
 const label=cardId==='C37'?'选股复盘':'雷达接收';
 const fail=[label+'回包缺失、被拒绝或证据不足，暂无法核对。'];
 try{
  const response=table?.[paths[cardId]];
  if(!record(response)||response.ok!==true)return fail;
  const {result,...envelope}=response;
  if(rejected(envelope)||!record(result)||rejected(header(cardId,result)))return fail;
  if(!day(date)||result.day!==date||!stamp(result.asOf)||chinaDay(result.asOf)<date)
   return [label+'日期或查询时点与当前核验范围不一致，未采信。'];
  return cardId==='C37'?review(result,code):receiver(result,code);
 }catch{return fail;}
}

// FD141 is an observation list. Queue health, notification preferences and
// nested rule vetoes are separate contracts, never a market-wide verdict.
export function radarItemReceipt(frame,date){
 const r=checkedRadarResult({ok:true,result:frame},date);
 if(!r||r.error||!['observed','valid-empty'].includes(r.status)||typeof r.revision!=='string')return null;
 const items=[];
 for(const x of r.items){
  if(x.canTrade!==false||!hash(x.rootSignalId)||!hash(x.stateEvidenceId)||!stamp(x.firstDiscoveredAt)||
     !stamp(x.observedAt)||x.observedAt>r.asOf||x.firstDiscoveredAt>x.observedAt||
     chinaDay(x.firstDiscoveredAt)!==date||chinaDay(x.observedAt)!==date||
     !['unknown','invalid','waiting','conflict','observed'].includes(x.kind))return null;
  items.push({code:x.code,revision:x.revision,rootSignalId:x.rootSignalId,stateEvidenceId:x.stateEvidenceId,
   firstDiscoveredAt:x.firstDiscoveredAt,observedAt:x.observedAt,kind:x.kind,canTrade:false});
 }
 return {day:date,asOf:r.asOf,total:r.total,items,canTrade:false};
}
export function radarItemFacts(r,date){
 if(!r||r.day!==date||r.total!==r.items?.length||r.canTrade!==false)return [];
 const at=t=>new Date(t).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
 return ['雷达原档 '+date+' · 读取 '+at(r.asOf)+' · '+r.total+' 只 · 仅核对本批记录，不表示当前有效信号或全市场覆盖',
  ...r.items.map(x=>x.code+' · 首次发现 '+at(x.firstDiscoveredAt)+' · 记录 '+at(x.observedAt)+' · 修订 '+x.revision+' · '+
    ({unknown:'待核验',invalid:'已失效',waiting:'等待确认',conflict:'来源冲突',observed:'原条件确认'}[x.kind]||'待核验'))];
}

// Only a contiguous pair of recorded changes for the same signal proves
// confirmation followed by invalidation. This does not attribute a cause.
export function recordedInvalidation(row,date,asOf,from=0){
 if(!row||!symbol(row.code)||!hash(row.rootSignalId)||!hash(row.stateEvidenceId)||
    row.canTrade!==false||!stamp(asOf)||!Number.isSafeInteger(row.revision)||!stamp(row.observedAt)||row.observedAt>asOf||!Array.isArray(row.history))return null;
 const valid=e=>stamp(e?.at)&&stamp(e.quoteAt)&&e.quoteAt>=from&&e.quoteAt<=e.at&&
    e.at-e.quoteAt<=15000&&e.at<=row.observedAt&&chinaDay(e.quoteAt)===date&&chinaDay(e.at)===date&&
    Number.isSafeInteger(e.revision)&&e.revision>0&&e.revision<=row.revision&&
    Number.isFinite(e.price)&&e.price>0&&hash(e.signalId)&&!rejected(e);
 for(let i=row.history.length-1;i>0;i--){
  const a=row.history[i-1],b=row.history[i];
  if(a?.kind==='observed'&&b?.kind==='invalid'&&valid(a)&&valid(b)&&a.signalId===b.signalId&&
     b.at>a.at&&b.quoteAt>a.quoteAt&&b.revision===a.revision+1&&
     Array.isArray(b.eventTypes)&&b.eventTypes.includes('invalidated'))
    return {confirmedAt:a.at,invalidAt:b.at,elapsedMs:b.at-a.at,fromQuoteAt:a.quoteAt,toQuoteAt:b.quoteAt,fromPrice:a.price,toPrice:b.price};
 }
 return null;
}

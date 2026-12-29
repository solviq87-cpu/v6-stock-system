import {receiptOk,readableSection} from './muse-wiring-state.mjs';
import {corporateActionDatesText} from './producer-review-contract.mjs';
import {daySeriesChart} from './review-day-series.mjs';
import {createFrozenOpportunities} from './frozen-opportunities.mjs';
import {h,dateTime,format ,createLocalRenderQueue} from './ui.js';
import {createProducerReviewReadout,frozenScanText,readProducerReview} from './producer-review-readout.mjs';
import {createProducerStrategyEvaluation,completeDaySpread} from './producer-strategy-evaluation.mjs';

const labels={'calendar-unknown':'日历缺失','pending-close':'待收盘','missing-bar':'缺少同口径收盘档案',
 'awaiting-review':'等待后台回验','invalid-bar':'原始日线证据无效',conflict:'多个原始版本冲突','suspended-or-no-volume':'停牌或无成交',
 'invalid-return':'原价变动待核对','source-unavailable':'原档案不可用或超出复核范围','basis-unknown':'参考价口径未知','volume-unknown':'成交量未知','corporate-action-present':'原档声明发生公司行为，未计入表现','corporate-action-unknown':'公司行为待核验',observed:'已回验'};
export function reviewPathText(path){
 const prefix='T+'+path.days+' · ';
 if(path.status!=='observed'){
  const label=path.status==='source-unavailable'?'原档案不可用或超出复核范围':
    Object.hasOwn(labels,path.status)?labels[path.status]:'暂不能核实';
  return prefix+(path.issueDay?path.issueDay+' · ':'')+label;
 }
 if(![path.high,path.low,path.mfePct,path.maePct].every(Number.isFinite)||path.high<path.low||path.low<=0||
    path.mfePct<0||path.maePct>0||!path.start||!path.target||!path.highDay||!path.lowDay)return prefix+'区间证据待核';
 const stop=path.firstStop,target=path.firstTarget;
 const levels=path.levelsVerified!==true?'原目标或止损位待核':
  stop&&stop===target?stop+' 触及两线，日内先后未知':
  stop&&target?(stop<target?stop+' 先触及止损，'+target+' 触及目标':target+' 先触及目标，'+stop+' 触及止损'):
  stop?stop+' 触及止损':target?target+' 触及目标':'两线均未触及';
 return prefix+path.start+(path.days>1?' 至 '+path.target:'')+
  ' · 最高 '+format(path.high,2)+' 元（'+path.highDay+'） · 最低 '+format(path.low,2)+' 元（'+path.lowDay+'）'+
  ' · 最大有利变动 '+format(path.mfePct,2)+'% · 最大不利变动 '+format(path.maePct,2)+'% · '+levels;
}
// Reconcile declared receipt clocks against the requested read and the
// original observation, even when a label still says observed. Older
// receipts can omit optional declarations. Never repair a contradictory one.
const reviewDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function matchesFreezeDay(row,day){
 const dated=t=>Number.isSafeInteger(t)&&t>0&&t<8e15&&new Date(t+28800000).toISOString().slice(0,10)===day;
 return !!row&&[row.day,row.market?.day,row.tradeDate].every(v=>v==null||v===day)&&
  [row.at,row.quoteAt].every(t=>t===undefined||dated(t))&&
  !(row.quoteAt>row.at);
}
function windowSourceProblem(row,w,asOf){
 const clock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
 const end=asOf===undefined?Date.now():asOf;
 if(!clock(end)||end>Date.now()||!reviewDay(w.target))return 'invalid-bar';
 const close=Date.parse(w.target+'T15:10:00+08:00');
 if(close>end||w.source!=null&&w.source!==row.source||w.receivedAt!=null&&
   (!clock(w.receivedAt)||w.receivedAt<close||w.receivedAt>end))return 'invalid-bar';
 const origin=clock(row.at)?new Date(row.at+28800000).toISOString().slice(0,10):null;
 if(asOf!==undefined){
  const o=w.ohlc;
  if(!origin||!w.source||!clock(w.receivedAt)||!validFreeze(w.archiveHash)||!validFreeze(w.observationHash)||
    !o||![o.open,o.high,o.low,o.close].every(x=>Number.isFinite(x)&&x>0)||
    o.high<Math.max(o.open,o.close,o.low)||o.low>Math.min(o.open,o.close,o.high))return 'invalid-bar';
  if(!verifiedChange(w,row.price,origin))return 'invalid-return';
 }
 const limit=w.receivedAt??end;
 const layers=[w,w.ohlc,w.quality,w.feed,w.feed?.quality,w.sourceReceipt,w.sourceReceipt?.quality];
 for(const x of layers){
  if(x==null)continue;
  if(typeof x!=='object'||Array.isArray(x)||x.source!=null&&x.source!==row.source||
    x.code!=null&&x.code!==row.code||x.symbol!=null&&x.symbol!==row.code||
    x.priceBasis!=null&&x.priceBasis!=='unadjusted'||x.date!=null&&x.date!==w.target||
    ['withdrawn','revoked','retracted','invalidated','expired','superseded','sourceConflict','conflict','simulated','partial'].some(k=>Object.hasOwn(x,k)&&x[k]!==false)||
    ['withdrawnAt','revokedAt','retractedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>x[k]!=null)||
    ['final','complete','usable','valid','closed','isClosed'].some(k=>Object.hasOwn(x,k)&&x[k]!==true)||
    ['status','feedStatus','evidenceStatus'].some(k=>/^(?:withdrawn|revoked|invalidated|partial|incomplete|stale|superseded|retracted|conflict|expired|invalid|unknown|simulated)$/i.test(String(x[k]??'').trim()))||
    ['observedAt','sourceTimestamp'].some(k=>x[k]!=null&&(!clock(x[k])||x[k]>limit))||
    ['knownAt','firstKnownAt','firstObservedAt','priceKnownAt','amountKnownAt','availableAt','capturedAt','revisedAt','recordedAt','receivedAt','retrievedAt'].some(k=>x[k]!=null&&
      (!clock(x[k])||x[k]<close||x[k]>limit))||
    x.firstKnownAt!=null&&x.knownAt!=null&&x.firstKnownAt>x.knownAt)return 'invalid-bar';
 }
 if(w.windowEvidenceVersion!=null||w.windowEvidenceDates!=null){
  const dates=w.windowEvidenceDates;
  if(w.windowEvidenceVersion!=='complete-original-window-v1'||!Array.isArray(dates)||
    dates.length!==w.days||dates.at(-1)!==w.target||!dates.every((d,i)=>reviewDay(d)&&(i?d>dates[i-1]:!origin||d>origin)))return 'conflict';
 }
 if(w.corporateActionEvidence!=null&&w.corporateActionEvidence!=='declared-no-action'||
    w.corporateActionDates?.length||w.corporateActionUnknownDates?.length)return 'corporate-action-unknown';
 if(w.rawChangePct!==undefined&&(!Number.isFinite(w.rawChangePct)||!Number.isFinite(w.changePct)||
    Math.abs(w.rawChangePct-w.changePct)>1e-8))return 'invalid-return';
 return null;
}
// On a full read the same worker also rechecks the original unadjusted bars.
// A withdrawal invalidates the current display, not the saved receipt. A missing
// previous close affects the comparison only: never use nextSession as this gate.
export function visibleWindow(row,w,asOf){
 if(row?.role!=='selected'||![1,3,5,10,20].includes(w?.days)||w.status!=='observed'||!Array.isArray(row.reviewPaths))return w;
 const matches=row.reviewPaths.filter(path=>path?.days===w.days);
 const path=matches.length===1?matches[0]:null;
 const status=path?.target===w.target&&path?.days===w.days?
  (path.status==='observed'?windowSourceProblem(row,w,asOf)||'observed':path.status):'conflict';
 if(status==='observed')return w;
 return {days:w.days,target:w.target,status:Object.hasOwn(labels,status)&&status!=='pending-close'?status:'source-unavailable'};
}
const reviewDays=[1,3,5,10,20];
function byDays(row,days){
 const matches=Array.isArray(row?.windows)?row.windows.filter(w=>w?.days===days):[];
 return matches.length===1?matches[0]:{days,status:matches.length?'conflict':'source-unavailable'};
}
export function coverageGapText(result){
 const gap=result?.coverageGap;
 if(result?.status!=='coverage-incomplete'||!gap||gap.day!==result.day||
    !Number.isSafeInteger(result.freezeCount)||!Number.isSafeInteger(gap.incomplete)||gap.incomplete<1||
    gap.incomplete>result.freezeCount||typeof gap.freezeHash!=='string'||!/^[a-f0-9]{64}$/.test(gap.freezeHash)||
    ![gap.at,gap.recordedAt,result.asOf].every(t=>Number.isSafeInteger(t)&&t>0&&t<8e15)||
    gap.at>gap.recordedAt||gap.recordedAt>result.asOf||
    new Date(gap.at+28800000).toISOString().slice(0,10)!==result.day||
    !Array.isArray(gap.reasons)||gap.reasons.some(r=>typeof r!=='string'||!r.trim()))return [];
 return ['当日冻结 '+result.freezeCount+' 批，其中 '+gap.incomplete+' 批覆盖不完整。最近一次缺口发生于 '+dateTime(gap.at)+
  '，原记录 '+gap.freezeHash.slice(0,12)+'。',...gap.reasons];
}
// Only the original frozen selected sample and its T+1 follow-up window.
export function frozenReviewCounts(result){
 const c=result?.counts,keys=['selected','observed','up','down','flat','unknown','pending'];
 if(!c||!['selected','coverage-incomplete','risk-blocked','screened-empty'].includes(result.status)||
    !keys.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||
    c.up+c.down+c.flat!==c.observed||c.observed+c.unknown+c.pending!==c.selected||
    (result.status==='selected')!==(c.selected>0))return null;
 const resultCounts=Object.fromEntries(keys.map(k=>[k,k==='selected'&&result.status==='coverage-incomplete'?null:c[k]]));
 // Never promote an unverified row or mutate the saved totals. Summary-only
 // reads have no row-level recheck; label that boundary in the panel below.
 for(const row of Array.isArray(result.rows)?result.rows:[]){
  if(row?.role==='selected'&&!matchesFreezeDay(row,result.day))return null;
  if(row?.role!=='selected'||!Array.isArray(row.windows))continue;
  const w=byDays(row,1);
  if(row.windows.filter(item=>item?.days===1).length!==1)return null;
  if(visibleWindow(row,w,result.asOf)===w)continue;
  const direction=w.changePct>0?'up':w.changePct<0?'down':'flat';
  if(!Number.isFinite(w.changePct)||resultCounts[direction]===0)return null;
  resultCounts[direction]--;resultCounts.observed--;resultCounts.unknown++;
 }
 return resultCounts;
}

export function reviewWindowLabel(w){return Object.hasOwn(labels,w.status)?labels[w.status]:'待核验';}
export function reviewWindowText(row,saved,asOf){
 const w=visibleWindow(row,saved,asOf),o=w.ohlc;
 if(w!==saved)return 'T+'+w.days+' '+(w.target||'日期未知')+' · '+labels[w.status];
 return 'T+'+w.days+' '+(w.target||'日期未知')+' · '+reviewWindowLabel(w)+
     corporateActionDatesText(w)+(o?' · 开 '+format(o.open,2)+' 高 '+format(o.high,2)+' 低 '+format(o.low,2)+' 收 '+format(o.close,2):'')+
     (Number.isFinite(w.rawChangePct)?' · 原价变动 '+format(w.rawChangePct,2)+'%（未扣费）':'')+(w.benchmark?.status==='observed'?' · 同起点指数变动 '+format(w.benchmark.changePct,2)+'%':' · 同起点指数待核对')+(w.order?' · 同日触及目标与止损，先后未知':'');
}
function verifiedChange(w,price,day){
 return Number.isFinite(price)&&price>0&&Number.isFinite(w.changePct)&&Number.isFinite(w.ohlc?.close)&&w.ohlc.close>0&&
  validFreeze(w.archiveHash)&&/^\d{4}-\d{2}-\d{2}$/.test(w.target)&&w.target>day&&
  Number.isFinite(Date.parse(w.target))&&new Date(w.target).toISOString().slice(0,10)===w.target&&
  Math.abs((w.ohlc.close/price-1)*100-w.changePct)<=1e-8;
}
// Project only the server's first selected row per symbol. Retain each
// denominator even when its stored result is withdrawn or no longer provable.
export function reviewIdentityLines({day,status,asOf}){
 const valid=Number.isSafeInteger(asOf)&&asOf>0&&asOf<=Date.now();
 return ['复盘日 '+(day??'未知'),'冻结状态 '+(status||'未知'),
  '查阅截至 '+(valid?dateTime(asOf)+'（北京时间 · '+asOf+'）':'待核对')];
}
export function selectedCardRows(result,requested){
 const day=result?.day,rows=result?.rows;
 if(result?.status==='unavailable')return null;
 if(!requested&&day===null&&result.status==='calendar-unknown'&&result.counts===null&&Array.isArray(rows)&&!rows.length)return [];
 if(!Array.isArray(rows)||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
    !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||
    requested&&String(requested).replaceAll('-','')!==day.replaceAll('-',''))return null;
 const selected=rows.filter(row=>row?.role==='selected');
 if(!selected.length)return result.status==='selected'||result.counts?.selected>0?null:[];
 if(result.status!=='selected'||result.counts?.selected!==selected.length||
    new Set(selected.map(row=>row.code)).size!==selected.length||
    selected.some(row=>typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||
      !matchesFreezeDay(row,day)||!validFreeze(row.freezeHash)||
      !Array.isArray(row.versions)||row.versions[0]!==row.freezeHash))return null;
 return selected.map(row=>{
  const price=Number.isFinite(row.price)&&row.price>0?row.price:null;
  const windows=reviewDays.map(days=>{
   const w=visibleWindow(row,byDays(row,days),result.asOf);
   let status=w.status;
   if(status==='pending-close'&&result.asOf!==undefined&&
      (!Number.isSafeInteger(result.asOf)||result.asOf<=0||result.asOf>Date.now()||!reviewDay(w.target)||w.target<=day||
       Date.parse(w.target+'T15:10:00+08:00')<=result.asOf||w.changePct!=null||w.rawChangePct!=null||w.ohlc!=null))status='conflict';
   if(status==='observed'){
    if(!Array.isArray(row.reviewPaths))status='source-unavailable';
    else if(row.priceBasis!=='unadjusted')status='basis-unknown';
    else if(!verifiedChange(w,price,day))status='invalid-return';
   }
   return {days,status,label:reviewWindowLabel({status}),value:status==='observed'?w.changePct:null};
  });
  return {row,price,windows};
 });
}
// Input is the complete selectedCardRows projection, before display filters.
export function selectedDistributions(rows){
 return reviewDays.map(days=>{
  const values=[];
  let pending=0;
  for(const row of rows){
   const w=row.windows.find(x=>x.days===days);
   if(w?.status==='pending-close')pending++;
   if(w?.status==='observed'&&Number.isFinite(w.value))values.push(w.value);
  }
  values.sort((a,b)=>a-b);
  const n=values.length,up=values.filter(v=>v>0).length;
  const quartiles=n?[.25,.5,.75].map(q=>{
   const at=q*(n-1),lo=Math.floor(at);
   return values[lo]+(at-lo)*(values[Math.ceil(at)]-values[lo]);
  }):null;
  return {days,total:rows.length,mature:n,pending,unknown:rows.length-n-pending,
   up,upPct:n?100*up/n:null,quartiles};
 });
}
function validFreeze(value){return typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);}
export function matchingRevision(result,day,row,revision){
 return result?.status==='observed'&&result.day===day&&result.code===row.code&&result.role===row.role&&
   matchesFreezeDay(result,day)&&matchesFreezeDay(row,day)&&
   validFreeze(revision)&&result.revision===revision&&row.versions.includes(revision)&&
   Number.isFinite(result.price)&&result.price>0;
}
export function revisionOutcomeReadout(result,day,row,revision){
 if(!matchingRevision(result,day,row,revision))return null;
 const absent={missing:'该冻结版本缺少已保存到期回执；不借用首次版本结果。',
  unknown:'该冻结版本回执结构待核验；不借用首次版本结果。',conflict:'该冻结版本回执存在冲突；不借用首次版本结果。'};
 if(result.outcomeStatus!=='available')return Object.hasOwn(absent,result.outcomeStatus)?{status:result.outcomeStatus,lines:[absent[result.outcomeStatus]]}:null;
 if(!Array.isArray(result.windows)||result.windows.length!==reviewDays.length)return null;
 const lines=[];
 for(const days of reviewDays){
  const matches=result.windows.filter(w=>w?.days===days);if(matches.length!==1)return null;
  let saved=matches[0];
  const raw=saved.ohlc?.close/result.price*100-100,rawValid=saved.rawChangePct===undefined||
   Number.isFinite(saved.rawChangePct)&&Math.abs(saved.rawChangePct-raw)<=1e-8;
  if(saved.status==='observed'&&(result.priceBasis!=='unadjusted'||!rawValid||!verifiedChange(saved,result.price,day)))
   saved={...saved,status:result.priceBasis==='unadjusted'?'invalid-return':'basis-unknown'};
  lines.push(reviewWindowText(result,saved));
 }
 return {status:'available',lines};
}
export function firstReviewWindowState(row,asOf){
 const w=visibleWindow(row,byDays(row,1),asOf);
 if(w?.days!==1)return 'unknown';
 if(w.status==='pending-close')return 'pending';
 return w.status==='observed'&&typeof w.changePct==='number'&&Number.isFinite(w.changePct)?'observed':'unknown';
}
export function filterFrozenReviewRows(rows,{query='',role='all',state='all'}={}){
 if(!Array.isArray(rows))return [];
 const term=typeof query==='string'?query.trim().toLowerCase():'';
 const roles=['all','selected','blocked','near','contrast'],states=['all','observed','pending','unknown'];
 if(!roles.includes(role)||!states.includes(state))return [];
 return rows.filter(r=>r&&typeof r==='object'&&(role==='all'||r.role===role)&&(state==='all'||firstReviewWindowState(r)===state)&&
   [r.code,r.name,...(Array.isArray(r.strategies)?r.strategies.flatMap(s=>[s?.id,s?.label]):[])].some(v=>String(v??'').toLowerCase().includes(term)));
}
export function settledReturnText(result){
 if(result?.status==='not-executed')return '人工记录未执行，无法计算成交收益';
 if(result?.status!=='reconciled-manual-outcome'||result.basis!=='manual-reconciled-round-trip'||
    result.brokerVerified!==false||![result.netPnlCny,result.netReturnPct,result.costBasisCny,result.feesCny].every(Number.isFinite)||
    result.costBasisCny<=0||result.feesCny<0)return '人工记录净收益未知';
 return '人工记录已对账 · 净盈亏 '+format(result.netPnlCny,2)+' 元 · 净收益率 '+format(result.netReturnPct,2)+'% · 买入含费成本 '+
  format(result.costBasisCny,2)+' 元 · 买卖费用 '+format(result.feesCny,2)+' 元 · 券商核验未知';
}
function accountReviewReadout(value,{limit,more}){
 if(!value)return null;
 const node=h('section',{'data-daily-account-review':true,style:'overflow-wrap:anywhere'},h('h3',{},'当日持仓与操作'));
 const safe=value.mode==='original-daily-account-review-v1'&&value.researchOnly===true&&value.canTrade===false&&
  value.canNotify===false&&value.accountWrites===false&&value.brokerVerified===false&&value.selectedDenominatorChanged===false;
 if(!safe){node.append(h('p',{},'当日账务复盘口径待核验'));return node;}
 const cents=n=>Number.isSafeInteger(n)?format(n/100,2)+' 元':'未知';
 const quantity=n=>Number.isSafeInteger(n)&&n>=0?String(n)+' 股':'未知';
 node.append(h('p',{},value.day+' · 操作截止 '+dateTime(value.period?.through)+' · 档案知晓截止 '+dateTime(value.knowledgeAsOf)),
  h('p',{},'人工记录来自本人录入的原日志，未获券商核验；独立于冻结选股样本及模拟账户。'),
  h('p',{'data-broker-arrival-unknown':true},BROKER_ARRIVAL_UNKNOWN_TEXT+'。'));
 const manual=value.manual,c=manual?.counts;
 const known=['available','verified-empty'].includes(manual?.status)&&c&&
  ['openingHoldings','closingHoldings','fills','buyFills','sellFills','recordChanges','feesCents'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)&&
  Number.isSafeInteger(c.realizedPnlCents)&&Array.isArray(manual.positions)&&Array.isArray(manual.operations)&&Array.isArray(manual.recordChanges);
 if(!known)node.append(h('p',{'data-daily-manual-status':manual?.status||'unknown'},manual?.reason||'原人工成交日志尚不可核对，持仓、操作及盈亏未知'));
 else{
  node.append(h('p',{'data-daily-manual-counts':true},'人工持仓期初 '+c.openingHoldings+' 只 · 期末 '+c.closingHoldings+' 只 · 当日成交 '+c.fills+' 条（买 '+c.buyFills+'、卖 '+c.sellFills+'）'),
   h('p',{},'当日已实现盈亏 '+cents(c.realizedPnlCents)+' · 当日录入成交费用 '+cents(c.feesCents)),
   h('p',{},'市值与浮动盈亏未知：未取得同日同口径的估值证据。已实现盈亏沿用原日志实际费用与 FIFO 成本分摊。'));
  for(const p of manual.positions.slice(0,limit))node.append(h('article',{class:'fy-pick-review-row','data-daily-manual-position':p.code},
   h('h4',{},p.code+' '+(p.name||'')+' · 持仓期 '+p.period),
   h('p',{},'期初 '+quantity(p.openingQuantity)+' → 期末 '+quantity(p.closingQuantity)+' · '+({holding:'持有',closed:'本持仓期已清仓','partially-settled':'部分卖出'}[p.status]||'状态待核验')),
   h('p',{},'当日已实现盈亏 '+cents(p.realizedPnlCents)+' · 期末含费成本 '+cents(p.closingCostCents)+' · 当日成交费用 '+cents(p.feesCents)),
   ...(p.deviations?.length?[h('p',{},'原日志偏离：'+p.deviations.join('；'))]:[])));
  for(const o of manual.operations.slice(0,limit))node.append(h('p',{'data-daily-manual-operation':o.eventId},
   o.code+' · '+(o.kind==='fill'?(o.side==='buy'?'买入 ':'卖出 ')+quantity(o.quantity)+' · 价格 '+
    (Number.isSafeInteger(o.priceUnits)?format(o.priceUnits/10000,4)+' 元':'未知')+' · 费用 '+cents(o.feeCents):'公司行为 · 原记录现金 '+cents(o.cashCents))+
   ' · 执行 '+dateTime(o.executedAt)+' · 录入 '+dateTime(o.recordedAt)+(o.lateRecorded?' · 所选日期之后补录或更正':'')));
  const changes=manual.recordChanges.filter(r=>r.type!=='fill');
  const changesText={freeze:'冻结原计划','freeze-participation':'冻结原参与计划','correct-fill':'更正成交','void-fill':'撤销成交记录',
   'not-executed':'记录未执行','revise-plan':'修订计划','corporate-action':'登记公司行为',reconcile:'记录人工对账',review:'记录复盘',reopen:'重开复核',propose:'提出研究假设',validate:'记录研究验证'};
  for(const change of changes.slice(0,limit))node.append(h('p',{'data-daily-record-change':change.eventId},
   (change.code?change.code+' · ':'')+(changesText[change.type]||'原日志变更')+' · '+dateTime(change.recordedAt)+
   (change.reason?' · '+change.reason:'')+(change.note?' · '+change.note:'')));
  if(!manual.positions.length&&!manual.operations.length&&!manual.recordChanges.length)node.append(h('p',{},'原日志可读；所选日期未见持仓、成交或记录变更。'));
  if(Math.max(manual.positions.length,manual.operations.length,changes.length)>limit)node.append(h('button',{type:'button',class:'fy-button quiet',onClick:more},'显示更多当日账务记录'));
  node.append(h('small',{},'人工日志修订 '+manual.sourceReceipt?.revision+' · 原凭据 '+(manual.sourceReceipt?.headHash?.slice(0,12)||'已核空日志')));
 }
 node.append(h('h4',{},'当日模拟账务'),h('p',{'data-daily-paper-status':value.paper?.status||'unknown'},
  value.paper?.reason||'缺少可证明所选日期与知晓时点的原模拟账务读回；模拟收益未知。'));
 const activity=value.paper?.activity,ac=activity?.counts,receipt=activity?.sourceReceipt;
 if(value.paper?.status==='dated-ledger-activity'&&activity?.mode==='original-paper-day-activity-v1'&&activity.day===value.day&&
    activity.fullAccountCoverage===false&&activity.accountWrites===false&&activity.canTrade===false&&activity.brokerVerified===false&&
    Array.isArray(activity.operations)&&Number.isSafeInteger(ac?.datedFills)&&ac.datedFills===activity.operations.length&&
    Number.isSafeInteger(receipt?.recordedAt)&&receipt.recordedAt<=value.knowledgeAsOf){
  node.append(h('p',{'data-daily-paper-counts':true},'原模拟账本当日已核流水 '+ac.datedFills+' 条（买 '+ac.buyFills+'、卖 '+ac.sellFills+'） · 未纳入 '+ac.excluded+' 条'),
   h('p',{},'本切片账面费用 '+cents(ac.feesCents)+' · 本切片账面已实现盈亏 '+cents(ac.realizedPnlCents)+' · 全账户结算、持仓和收益率仍未知'),
   h('small',{},'原执行日报版本 '+receipt.reportVersion+' · 归档 '+dateTime(receipt.recordedAt)+' · 原账本读取 '+dateTime(receipt.ledgerReadAt)));
  for(const o of activity.operations.slice(0,limit))node.append(h('p',{'data-daily-paper-operation':o.eventId,'data-daily-paper-period':o.periodIndex},
    '账本期次 '+(Number.isSafeInteger(o.periodIndex)&&o.periodIndex>=0?o.periodIndex+1:'未知')+' · '+o.code+' · '+(o.side==='buy'?'模拟买入 ':'模拟卖出 ')+quantity(o.quantity)+' · 价格 '+format(o.price,2)+' 元 · 费用 '+cents(o.feeCents)+
    ' · 执行 '+dateTime(o.executedAt)+(o.planId?' · 原冻结计划 '+o.planId:' · 计划归属未核验')));
  if(activity.operations.length>limit)node.append(h('button',{type:'button',class:'fy-button quiet',onClick:more},'显示更多模拟流水'));
 }
 return node;
}
function matchedPaperSettlement(row){
 const e=row?.execution,r=e?.observationExecution,p=r?.paperSettlement,f=r?.paperFill,s=e?.paperReturn;
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 if(!p||!f||r.symbol!==row.code||r.decisionId!==row.decisionId||p.symbol!==row.code||p.decisionId!==row.decisionId||
    p.basis!=='original-paper-ledger-round-trip'||p.account!=='pool'||p.brokerVerified!==false||p.researchOnly!==true||
    r.canTrade!==false||r.canNotify!==false||r.accountMutated!==false||p.entryEventId!==f.eventId||p.planId!==f.planId||
    p.entryAt!==f.executionAt||p.entryPrice!==f.price||p.quantity!==f.quantity||!hash(p.reportHash)||p.reportHash!==f.reportHash||
    !hash(p.sourceFingerprint)||!hash(p.ledgerFingerprint)||!Number.isSafeInteger(p.exitAt)||p.exitAt<=p.entryAt||
    !Number.isSafeInteger(p.ledgerReadAt)||p.exitAt>p.ledgerReadAt||!Number.isSafeInteger(p.recordedAt)||p.ledgerReadAt>p.recordedAt||
    !Number.isFinite(p.costBasisCny)||p.costBasisCny<=0||!Number.isFinite(p.netPnlCny)||!Number.isFinite(p.feesCny)||p.feesCny<0||
    !Number.isFinite(p.netReturnPct)||Math.abs(p.netReturnPct-100*p.netPnlCny/p.costBasisCny)>1e-8||
    r.paperLedgerNetReturnPct!==p.netReturnPct||s?.status!=='reconciled-paper-outcome'||s.brokerVerified!==false||
    s.netReturnPct!==p.netReturnPct||s.netPnlCny!==p.netPnlCny||s.costBasisCny!==p.costBasisCny||s.feesCny!==p.feesCny||s.reportHash!==p.reportHash)return null;
 return p;
}
function observationExecutionReadout(row){
 const detail=h('details',{class:'fy-details','data-observation-execution':true,style:'overflow-wrap:anywhere'},h('summary',{},'原发现与执行证据（分口径）'));
 const r=row.execution?.observationExecution,time=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
 const price=v=>positive(v)?format(v,2)+' 元':'未知',stamp=t=>time(t)?dateTime(t):'未知';
 if(!r||r.version!==1||r.symbol!==row.code||!hash(r.decisionId)||r.decisionId!==row.decisionId||r.researchOnly!==true||
  r.canTrade!==false||r.canNotify!==false||r.accountMutated!==false||r.brokerVerified!==false){
  detail.append(h('p',{},'此原记录缺少可核对的分口径执行回执，保持未知；不从后续涨跌推断成交。'));return detail;
 }
 const discovery=r.discovery,known=discovery?.kind==='first-frozen-selection-price'&&discovery.freezeHash===row.freezeHash&&
  positive(discovery.price)&&discovery.price===row.price&&discovery.quoteAt===row.quoteAt&&discovery.receivedAt===row.receivedAt&&discovery.observedAt===row.at&&
  typeof discovery.source==='string'&&!!discovery.source.trim()&&time(discovery.quoteAt)&&time(discovery.receivedAt)&&time(discovery.observedAt)&&discovery.quoteAt<=discovery.receivedAt&&discovery.receivedAt<=discovery.observedAt;
 detail.append(h('p',{},known?'原冻结发现价 '+price(discovery.price)+' · 报价 '+stamp(discovery.quoteAt)+' · 接收 '+stamp(discovery.receivedAt)+' · 发现 '+stamp(discovery.observedAt)+' · '+discovery.source:'原冻结发现价或时点未知'),
  h('small',{},known?'原发现封存 '+discovery.freezeHash:'原发现凭据未匹配'),
  h('p',{},'研究目标 '+price(r.researchTarget?.target)+' · 观察区间 '+price(r.researchTarget?.buyLow)+'–'+price(r.researchTarget?.buyHigh)+' · 失效参考 '+price(r.researchTarget?.stop)+'（研究价格，不代表可成交）'));
 const intent=r.intent,statuses={pending:'原记录等待模拟条件',executed:'原模拟意图已执行',cancelled:'原模拟意图已取消',expired:'原模拟意图已到期',unauthorized:'原模拟意图授权失效'};
 const validIntent=intent?.source==='original-paper-conditional-intent'&&intent.exchangeSubmissionCertified===false&&Object.hasOwn(statuses,intent.status)&&time(intent.createdAt)&&time(intent.updatedAt)&&intent.updatedAt>=intent.createdAt;
 detail.append(h('p',{},validIntent?'订单意图：'+statuses[intent.status]+' · 创建 '+stamp(intent.createdAt)+' · 更新 '+stamp(intent.updatedAt)+' · 到期 '+stamp(intent.expiresAt):'订单意图：缺少匹配的原模拟条件回执'),
  h('small',{},'意图仅代表原更新时间的状态，不认证当前仍可执行。'),
  h('p',{},r.submission===null?'交易所申报：未知（未取得原始申报回执；意图不等于申报）':'交易所申报：原回执仍需独立核验'));
 const fill=r.paperFill,validPaper=fill?.source==='original-paper-ledger'&&typeof fill.eventId==='string'&&hash(fill.reportHash)&&positive(fill.price)&&Number.isSafeInteger(fill.quantity)&&fill.quantity>0&&time(fill.executionAt);
 detail.append(h('p',{},validPaper?'原模拟入场 '+price(fill.price)+' × '+fill.quantity+' 股 · 成交 '+stamp(fill.executionAt)+' · 费用 '+(Number.isFinite(fill.feeCny)&&fill.feeCny>=0?format(fill.feeCny,2)+' 元':'未知'):'原模拟成交：未知（缺少唯一匹配的原账本入场回执）'),
  ...(validPaper?[h('small',{},'原模拟事件 '+fill.eventId+' · 执行报告 '+fill.reportHash)]:[]),
  h('p',{},matchedPaperSettlement(row)?'原模拟账本净收益 '+format(r.paperSettlement.netReturnPct,2)+'% · 净盈亏 '+format(r.paperSettlement.netPnlCny,2)+' 元 · 含费成本 '+format(r.paperSettlement.costBasisCny,2)+' 元 · 往返费用 '+format(r.paperSettlement.feesCny,2)+' 元（仅模拟账本）':'原模拟账本净收益：未知；本回执未提供完整模拟往返结算。'));
 if(matchedPaperSettlement(row))detail.append(h('small',{},'原离场 '+stamp(r.paperSettlement.exitAt)+' · 归档 '+stamp(r.paperSettlement.recordedAt)+' · 结算凭据 '+r.paperSettlement.sourceFingerprint));
 const manual=Array.isArray(r.manualFills)&&r.manualFills.every(f=>f?.source==='user-entered-manual-journal'&&f.brokerVerified===false&&hash(f.id)&&
  ['buy','sell'].includes(f.side)&&positive(f.price)&&Number.isSafeInteger(f.quantity)&&f.quantity>0&&Number.isFinite(f.feeCny)&&f.feeCny>=0&&time(f.executedAt)&&time(f.recordedAt)&&f.recordedAt>=f.executedAt)?r.manualFills:null;
 detail.append(h('p',{},manual===null?'人工成交记录：未取得唯一匹配的原人工档案':manual.length?'原人工录入成交 '+manual.length+' 条（未获券商核验）':'原人工档案明确 0 条成交'),
  ...(manual||[]).map(f=>h('p',{},'人工录入 '+(f.side==='buy'?'买入':'卖出')+' '+price(f.price)+' × '+f.quantity+' 股 · 费用 '+format(f.feeCny,2)+' 元 · 执行 '+stamp(f.executedAt)+' · 录入 '+stamp(f.recordedAt))));
 const settlement=r.manualSettlement,validSettlement=settlement?.basis==='reconciled-user-manual-round-trip'&&settlement.brokerVerified===false&&settlement.paperLedgerReturn===false&&
  manual!==null&&manual.length>0&&manual.every(f=>f.planRecordId===settlement.planRecordId)&&
  hash(settlement.planRecordId)&&hash(settlement.reconciliationId)&&hash(settlement.sourceFingerprint)&&positive(settlement.costBasisCny)&&
  [settlement.netPnlCny,settlement.netReturnPct,settlement.feesCny].every(Number.isFinite)&&settlement.feesCny>=0;
 detail.append(h('p',{},validSettlement?'人工对账净盈亏 '+format(settlement.netPnlCny,2)+' 元 · 人工净收益率 '+format(settlement.netReturnPct,2)+'% · 买入含费成本 '+format(settlement.costBasisCny,2)+' 元 · 往返费用 '+format(settlement.feesCny,2)+' 元':'人工净收益：未知（缺少当前匹配的人工往返对账）'),
  h('small',{},validSettlement?'人工对账引用 '+settlement.reconciliationId+' · 来源指纹 '+settlement.sourceFingerprint:'人工对账凭据未匹配'),
  h('p',{},'人工对账不是模拟账本收益或券商核验成交。次日价格观察在上方独立展示，本执行回执未提供已认证的后续路径极值。'));
 return detail;
}
// The current selection and controls share one response and an as-of clock.
// A missing freeze is not an empty cohort, even if the projection has zero rows.
export function reviewCaseLines(data){
 const c=data?.caseFeatureEvidence,p=data?.controlCaseProjection;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const pct=n=>Number.isFinite(n)?format(n,2)+'%':'未知';
 const limit='共同上涨不能证明统计优势，排除后下跌也不能证明过滤有效。仅供复核，不自动调整规则。';
 if(data?.status==='no-freeze'&&data.counts==null&&(!data.rows||!data.rows.length))return ['当日没有冻结名单。成功、漏选及正确拒绝数量未知，无法比较基准收益或判断过滤效果。',limit];
 const invalid=['案例身份、时点或样本分母未核齐，暂不展示分类结论。',limit];
 if(!frozenReviewCounts(data)||!Array.isArray(data.rows)||!/^\d{4}-\d{2}-\d{2}$/.test(data.day)||!Number.isSafeInteger(data.asOf)||data.asOf<=0||data.asOf>=8e15||
    p?.kind!=='dtl-review-control-case-projection'||p.day!==data.day||p.asOf!==data.asOf||
    ![1,3,5,10,20].includes(p.horizonDays)||c?.kind!=='dtl-case-feature-evidence'||c.reconciled!==true||c.researchOnly!==true||c.canTrade!==false||c.canNotify!==false||
    ![c.denominator,c.verifiedCases,c.unverifiedExcluded,c.duplicateExcluded].every(count)||
    c.denominator!==c.verifiedCases+c.unverifiedExcluded+c.duplicateExcluded)return invalid;
 const lines=['T+'+p.horizonDays+' · 原始案例 '+c.denominator+'，核对 '+c.verifiedCases+'，未核实 '+c.unverifiedExcluded+'，重复排除 '+c.duplicateExcluded+'。同日多股可能相关。'];
 const gates={'held-position':'已持有','sealed-limit':'封板','plan-incomplete':'计划不完整','risk-reward-discipline':'盈亏比','conclusion-not-watchable':'非关注结论','weather-position-cap':'仓位限制','quote-gate':'报价门禁','score-or-evidence-insufficient':'评分或依据不足'};
 // Rechecked control windows are independent of the selected denominator.
 // Do not infer a missed pick or filter effect from the sign of a return.
 const roles={near:'接近入选',contrast:'策略对照',blocked:'排除'};
 const controls=data.rows.filter(row=>Object.hasOwn(roles,row?.role));
 if(!Array.isArray(p.cases)||p.cases.length!==controls.length||p.denominator?.controlRows!==controls.length||
    c.denominator!==data.rows.length||data.rows.length-controls.length!==data.counts.selected)return invalid;
 const seen=new Set();
 for(const [i,row] of controls.entries()){
  const x=p.cases[i],key=[row.freezeHash,row.code,row.role].join('/');
  if(!x||!validFreeze(row.freezeHash)||row.versions?.[0]!==row.freezeHash||seen.has(key)||!/^\d{6}$/.test(row.code)||row.day!=null&&row.day!==data.day||
     x.code!==row.code||x.role!==row.role||x.exclusionKindStatus==='known'&&x.exclusionKind!==(row.exclusionKind??row.exclusion?.kind)||x.freezeHash!==row.freezeHash||x.horizonDays!==p.horizonDays)return invalid;
  seen.add(key);
  const gate=x.exclusionKindStatus==='known'&&Object.hasOwn(gates,x.exclusionKind)?gates[x.exclusionKind]:'门禁待核对';
  const label=x.role==='blocked'?'排除 · '+gate:roles[x.role];
  const w=byDays(row,p.horizonDays);
  const observed=x.priceBasis==='unadjusted'&&row.priceBasis===x.priceBasis&&verifiedChange(w,row.price,data.day)&&w.status==='observed'&&w.target===x.target&&
    x.target<=new Date(data.asOf+28800000).toISOString().slice(0,10)&&
    Number.isFinite(x.changePct)&&x.changePct===w.changePct;
  const excess=observed&&Number.isFinite(x.benchmarkPct)&&Number.isFinite(x.excessPct)&&
    Math.abs(x.changePct-x.benchmarkPct-x.excessPct)<1e-9?x.excessPct:null;
  lines.push(x.code+' · '+label+' · 冻结 '+x.freezeHash.slice(0,12)+' · T+'+p.horizonDays+
   (observed?' '+x.target+' 毛变动 '+pct(x.changePct)+' · 超额 '+pct(excess):' 后效待核对'));
 }
 if(controls.length)lines.push('对照仅限冻结留样，不计入入选分母。毛变动未扣费，不代表可成交收益。');
 if(p.thresholdsStatus!=='caller-declared'||!Number.isFinite(p.thresholds?.successPct)||!Number.isFinite(p.thresholds?.missedPct))
  return [...lines,'成功与漏选阈值未预先声明，分类及效果未知。',limit];
 lines.push('成功阈值 '+pct(p.thresholds.successPct)+' · 漏选阈值 '+pct(p.thresholds.missedPct));
 const labels={success:'成功',failure:'失败',missed:'漏选','correct-rejection':'正确拒绝','ordinary-non-hit':'普通未命中',unknown:'未判定'};
 let sum=0;
 for(const [key,label] of Object.entries(labels)){
  const group=c.classes?.[key],x=group?.excessPct;
  if(!count(group?.samples)||!count(group.changePct?.known)||!count(group.changePct.missing)||group.changePct.known+group.changePct.missing!==group.samples||!count(x?.known)||!count(x.missing)||x.known+x.missing!==group.samples)return invalid;
  sum+=group.samples;
  lines.push(label+' '+group.samples+' · 变动均值 '+pct(group.changePct?.known>0?group.changePct.mean:null)+
   ' · 超额均值 '+pct(x.known?x.mean:null)+'（可核 '+x.known+'，缺 '+x.missing+'）');
 }
 if(sum!==c.verifiedCases)return invalid;
 const reasons={'normal-exclusion':'正常排除','missing-data':'数据缺失','missed-scan':'漏扫','late-signal':'信号滞后','out-of-scope':'范围外','design-defect':'设计缺陷',unknown:'未核实'};
 let misses=0;
 for(const [key,label] of Object.entries(reasons)){
  const m=c.missedReasons?.[key];
  if(!count(m?.samples)||m.denominator!==c.classes.missed.samples)return invalid;
  misses+=m.samples;
  if(m.samples)lines.push('漏选原因记录 · '+label+' '+m.samples+' / '+m.denominator+'，仍须核对原始证据');
 }
 if(misses!==c.classes.missed.samples)return invalid;

 let blocked=0;
 for(const [gate,g] of Object.entries(c.exclusionStrataByKind||{})){
  if(![g?.samples,g?.correctRejection,g?.missed,g?.excessPctKnown].every(count)||
    g.correctRejection+g.missed>g.samples||g.excessPctKnown>g.samples)return invalid;
  blocked+=g.samples;
  lines.push('排除后效 · '+(Object.hasOwn(gates,gate)?gates[gate]:'归属未核实')+' '+g.samples+'，正确拒绝 '+g.correctRejection+'，漏选 '+g.missed+
   '，超额均值 '+pct(g.excessPctKnown?g.meanExcessPct:null)+'（可核 '+g.excessPctKnown+'）');
 }
 if(blocked!==c.blockedDenominator)return invalid;
 if(!blocked)lines.push('无可观察的排除样本，过滤效果未知。');
 lines.push(c.benchmarkComparison?.status==='descriptive-only'?'基准比较仅有描述性结果。':'样本或基准依据不足，统计优势未知。',limit);
 return lines;
}

export function decisionLedgerReadout(data){
 const conflict=()=>({status:'conflict',summary:'完整决策总账存在冲突或缺项；入选、拒绝和决策时待评估数量未知。',entries:[]});
 const ledger=data?.decisionLedger;
 if(!ledger||ledger.status==='missing')return {status:'missing',summary:'该历史冻结未保存完整决策总账；入选、拒绝和决策时待评估总数未知。',entries:[]};
 if(ledger.status!=='ready')return conflict();
 const count=n=>Number.isSafeInteger(n)&&n>=0,keys=['denominator','selected','rejected','pending','qualified','blockedBeforeRanking','controlSampleCount'];
 if(ledger.kind!=='fayo-complete-decision-ledger-v1'||!validFreeze(data.lastFreezeHash)||!keys.every(k=>count(ledger[k]))||
  ledger.denominator!==ledger.selected+ledger.rejected+ledger.pending||ledger.selected>ledger.qualified||ledger.qualified>ledger.denominator||
  ledger.blockedBeforeRanking+ledger.qualified!==ledger.denominator||!Array.isArray(data.decisionEntries)||data.decisionEntries.length!==ledger.denominator)return conflict();
 const counts={selected:0,rejected:0,pending:0},seen=new Set();let qualified=0,identified=0,pendingWithoutIdentity=0;
 for(const row of data.decisionEntries){
  if(!row||!/^\d{6}$/.test(row.code||'')||seen.has(row.code)||!Object.hasOwn(counts,row.status)||typeof row.qualified!=='boolean')return conflict();
  seen.add(row.code);counts[row.status]++;if(row.qualified)qualified++;
  if(row.status==='pending'){
   pendingWithoutIdentity++;if(row.decisionId!==null||row.identityStatus!=='insufficient-evidence')return conflict();
  }else if(!validFreeze(row.decisionId)||row.identityStatus!=='stable')return conflict();else identified++;
 }
 if(!['selected','rejected','pending'].every(k=>counts[k]===ledger[k]&&counts[k]===ledger.entryStatusCounts?.[k])||
  qualified!==ledger.qualified||seen.size!==ledger.denominator||
  ledger.identityCoverage?.identified!==identified||ledger.identityCoverage?.pendingWithoutIdentity!==pendingWithoutIdentity)return conflict();
 return {status:'ready',summary:'最后冻结批次 '+data.lastFreezeHash.slice(0,12)+' · 已审 '+ledger.denominator+' 条 · 入选 '+ledger.selected+
  ' · 拒绝 '+ledger.rejected+' · 决策时待评估 '+ledger.pending+' · 展示留样 '+ledger.controlSampleCount+
  ' 条（仅为子集）。入选后的待回验另列，不混入此分母。',entries:data.decisionEntries};
}

export function executionOutcomeSummaryText(s){
 const keys=['selected','manualSettled','manualReconciled','manualNonexecution','paperSettled','executionUnknown'];
 if(!s||!keys.every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)||s.manualReconciled!==s.manualSettled||
  s.manualReconciled+s.manualNonexecution+s.executionUnknown!==s.selected||s.paperSettled>s.selected||s.brokerArrived!==null)return null;
 return '原价变化未扣费用；人工对账 '+s.manualReconciled+' 条、人工未执行 '+s.manualNonexecution+' 条、人工执行未知 '+s.executionUnknown+
  ' 条；模拟账本已结算 '+s.paperSettled+' 条；券商实际到账未知（未取得原始券商回执）。上述口径可重叠，不相加；正式权重保持不变，独立效果和策略净收益尚未认证。';
}

// C37 read-only presentation contract. The decision board and the account
// summary are separate receipts: an empty selection, an unavailable section
// or a failed sibling read must never hide data that was actually acquired,
// and a missing section is unknown, never a verified zero. Broker arrival
// has no receipt in this system by design, so it stays unknown and is never
// replaced by the manual journal or the paper ledger.
export const BROKER_ARRIVAL_UNKNOWN_TEXT='券商实际到账未知（未取得原始券商回执，恒未知；不以人工记录或模拟账本替代）';
export const REVIEW_READONLY_TEXT='只读呈现：本卡只读取决策与复盘档案，不下单、不改账户、不发通知；'+BROKER_ARRIVAL_UNKNOWN_TEXT+'。';
const reviewTime=value=>Number.isSafeInteger(value)&&value>0&&value<=Date.now()?dateTime(value):null;
const reviewCount=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const reviewText=value=>typeof value==='string'&&value.trim()?value.trim():null;
function visibleSummary(input){
 if(!readableSection(input))return null;
 if(!('summary' in input))return input;
 if(receiptOk(input)!==true)return null;
 const summary=Object.getOwnPropertyDescriptor(input,'summary')?.value;
 return readableSection(summary)?summary:null;
}
// A decision timestamp confirms a calculation, while its scan receipt determines
// whether an empty display represents an observed zero.
export function decisionSelectionSummary(board){
 if(!Number.isSafeInteger(board?.calculatedAt)||board.calculatedAt<=0||!Array.isArray(board.cards))return {count:null,title:'等待决策数据',metric:'待核验'};
 const count=board.cards.length,scan=board.scan;
 if(count)return {count,title:'关注当期入选的 '+count+' 只股票',metric:count+' / 3 只'};
 if(scan?.outcome==='disabled')return {count:null,title:'决策模块未启用',metric:'未运行'};
 if(scan?.outcome==='session-closed'||board.sessionOpen===false)return {count:null,title:'已休市，等待有效决策时段',metric:'已休市'};
 if(scan?.status==='finished'&&['screened-empty','risk-blocked'].includes(scan.outcome)){
  return {count:0,title:scan.outcome==='risk-blocked'?'市场风险拦截，本次零入选':'本次有效筛选零入选',metric:'0 / 3 只'};
 }
 const status={partial:'部分行情或证据缺失',stale:'上次扫描已过期','source-unavailable':'行情源未取得样本',finished:'复核证据不足'};
 return {count:null,title:status[scan?.status]||'扫描完成情况未知',metric:'待核验'};
}

function decisionCenterRows(input){
 const board=readableSection(input)?input:null;
 if(!board)return [['决策中心','本次未取得（未知，不等于零入选）']];
 const rows=[['决策中心',(reviewText(board.day)||'日期未知')+' · 计算 '+(reviewTime(board.calculatedAt)||'时点待核验')+
  ' · '+(board.sessionOpen===true?'交易时段':board.sessionOpen===false?'非交易时段':'时段待核验')]];
 const weather=board.weather;
 rows.push(['市场环境',weather&&typeof weather==='object'?
  [reviewText(weather.label)||'状态待核验',reviewText(weather.summary),
   typeof weather.canConsider==='boolean'?(weather.canConsider?'可考虑参与':'不可考虑参与'):null,
   Number.isFinite(weather.positionCapPct)&&weather.positionCapPct>=0&&weather.positionCapPct<=100?
    '仓位上限 '+format(weather.positionCapPct,1)+'%':null,
   Array.isArray(weather.missing)&&weather.missing.length?'缺项 '+weather.missing.filter(reviewText).join('、'):null
  ].filter(Boolean).join(' · '):'未取得（未知）']);
 const scan=board.scan,selection=decisionSelectionSummary(board);
 // Earlier replies supplied the displayed list without a session or scan.
 // Preserve its size while separating that fact from a confirmed screening.
 const legacy=scan===undefined&&board.sessionOpen===undefined&&reviewTime(board.calculatedAt)&&reviewText(board.day);
 if(Array.isArray(board.cards)&&!board.cards.length){
  if(legacy)rows.push(['当期入选','0 只'],['扫描依据','仅原回包列表为空，未取得筛选完成回执']);
  else rows.push(['当期入选',selection.count===0?'0 只 · '+selection.title:selection.title+' · 入选数未知']);
 }else if(Array.isArray(board.cards)){
  const names=board.cards.map(card=>/^\d{6}$/.test(card?.code||'')?
   card.code+(reviewText(card.name)?' '+card.name.trim():''):null).filter(Boolean);
  // 畸形回包：任意数组不得直接计数；无有效身份不标 N 只（M8）。
  rows.push(['当期入选',board.cards.length&&!names.length?'身份待核验（回包 '+board.cards.length+
    ' 条均无有效代码，不标入选数）':names.length+' 只'+(names.length?' · '+names.join('、'):'')+
   (names.length!==board.cards.length?' · 另 '+(board.cards.length-names.length)+' 条身份待核验':'')]);
 }else rows.push(['当期入选','未取得（入选数未知，不标 0 只）']);
 if(scan&&typeof scan==='object')rows.push(['扫描回执',
  [reviewText(scan.status)&&'状态 '+scan.status,reviewText(scan.outcome)&&'结果 '+scan.outcome,
   selection.count!==null&&reviewCount(board.qualifiedCount)!==null&&'合格 '+board.qualifiedCount+' 只'].filter(Boolean).join(' · ')||'待核验']);
 const reasons=Array.isArray(board.reasons)?board.reasons.map(reviewText).filter(Boolean).slice(0,3):[];
 if(reasons.length)rows.push(['决策说明',reasons.join('；')]);
 return rows;
}
function accountSummaryRows(input){
 const summary=visibleSummary(input);
 if(!summary)return [['账户摘要','本次未取得（未知，不等于空仓或零流水）']];
 if(summary.schemaVersion!==1||!reviewTime(summary.asOf))
  return [['账户摘要','口径或读时待核验，数量未知（不标 0）']];
 const rows=[['账户摘要','读于 '+dateTime(summary.asOf)+'（北京时间）']];
 const issue={'WORKSPACE_BUSY':'确认成交档案繁忙','WORKSPACE_HOME_TIMEOUT':'确认成交档案读取超时'}[summary.archiveIssue];
 if(issue)rows.push(['档案状态',issue+'；受影响部分未知，其余已取得部分照常展示']);
 const positions=summary.positions;
 const posContradiction=(positions?.state==='empty'&&reviewCount(positions.open)>0)||
  (positions?.state==='observed'&&positions.open===0);
 rows.push(['确认成交持仓',positions?.state==='unavailable'?'原档案不可读（未知，不标空仓）':
  posContradiction?'状态与数量矛盾，待核验（不标空仓/数量）':
  (positions?.state==='observed'||positions?.state==='empty')&&reviewCount(positions.open)!==null?
   positions.open+' 个持仓期'+(reviewTime(positions.lastFillAt)?' · 最近确认成交 '+dateTime(positions.lastFillAt):' · 最近成交时点未知'):
   '待核验（数量未知）']);
 for(const [key,label] of [['pool','精选模拟账本'],['pre','预选模拟账本']]){
  const account=summary[key];
  if(account?.state==='unavailable'||!account){rows.push([label,'不可读（未知，不标 0 条）']);continue;}
  if(account.state==='empty'){
   if(reviewCount(account.count)>0){rows.push([label,'状态与数量矛盾，待核验（不标 0 条）']);continue;}
   rows.push([label,(account.authoritative?'':'副本 · ')+'已核现存 0 条'+
   (reviewCount(account.dropped)?'（有更早流水 '+account.dropped+' 条）':'')]);continue;}
  const last=account.last;
  rows.push([label,account.state==='observed'?
   (account.authoritative?'':'副本 · ')+(reviewCount(account.count)!==null?'现存 '+account.count+' 条 · ':'')+
   (last&&/^\d{6}$/.test(last.code||'')?(last.side==='BUY'?'买入 ':last.side==='SELL'?'卖出 ':'')+last.code+
     ' · '+(reviewTime(last.at)||reviewText(account.lastDay)||'时点未知'):
     (reviewText(account.lastDay)?account.lastDay+' 日内顺序未知':'最近流水待核验')):'待核验（数量未知）']);
 }
 const notice=summary.notice;
 rows.push(['私密通知',notice?.state==='unavailable'||!notice?'回执不可读（未知）':
  (notice.state==='observed'||notice.state==='empty')?
   '最近 '+(reviewCount(notice.window)??'未知')+' 条 · 网关受理 '+(reviewTime(notice.acceptedAt)||'未见记录')+
   ' · 未确认 '+(reviewTime(notice.unknownAt)||'未见记录')+' · 失败 '+(reviewTime(notice.failedAt)||'未见记录')+
   ' · 设备送达与已读未知（受理不等于送达）':'待核验']);
 const pick=summary.pickReview;
 rows.push(['选股复盘摘要',pick&&typeof pick==='object'?
  (reviewText(pick.day)||'日期未知')+' · 状态 '+(reviewText(pick.status)||'未知')+
  (reviewCount(pick.counts?.selected)!==null?' · 已冻结入选 '+pick.counts.selected+' 只':' · 入选数未知'):
  '本次未取得（未知，不等于零入选）']);
 return rows;
}
// Structured [label,value] rows for the C37 card, replacing a raw truncated
// dump in which the decision board, the account summary and learning data
// competed for the same row budget and could crowd each other out.
export function decisionAccountReviewRows({decisionCenter=null,accountSummary=null}={}){
 return [['只读提示',REVIEW_READONLY_TEXT],
  ...decisionCenterRows(decisionCenter),...accountSummaryRows(accountSummary),
  ['券商到账',BROKER_ARRIVAL_UNKNOWN_TEXT]];
}
// Envelope state for a review read: 'empty' only when nothing at all was
// acquired. An empty selection with an acquired decision board, account
// summary or case evidence is a real result ('ok', or 'stale' when a
// sibling read failed), never an empty card hiding that data.
export function reviewEnvelopeState({selectedCount=null,decisionCenter=null,accountSummary=null,
 cases=null,partialErrors=null,acquired=false}={}){
 const summary=visibleSummary(accountSummary);
 const has=acquired===true||reviewCount(selectedCount)>0||
  !!(readableSection(decisionCenter)&&
   (reviewText(decisionCenter.day)||reviewTime(decisionCenter.calculatedAt)||
    (Array.isArray(decisionCenter.cards)&&decisionCenter.cards.some(card=>/^\d{6}$/.test(card?.code||'')))||
    (decisionCenter.weather&&typeof decisionCenter.weather==='object'&&
     (reviewText(decisionCenter.weather.label)||reviewText(decisionCenter.weather.summary)))))||
  !!(summary&&summary.schemaVersion===1&&reviewTime(summary.asOf)&&
   [summary.positions,summary.pool,summary.pre,summary.notice].some(part=>
    part&&typeof part==='object'&&reviewText(part.state)))||
  !!(cases&&typeof cases==='object'&&(cases.empty===true||cases.identity?.length||cases.lines?.length||cases.independent));
 if(!has)return 'empty';
 const rejected=(accountSummary!=null&&!summary)||(decisionCenter!=null&&!readableSection(decisionCenter));
 return rejected||Array.isArray(partialErrors)&&partialErrors.length?'stale':'ok';
}

function appendOriginalEvaluation(ctx,data,body){
  const evaluation=data.strategyEvaluation;
  if(evaluation?.mode==='original-frozen-strategy-evidence-v1'){
   const s=evaluation.summary,groups=Array.isArray(evaluation.groups)?evaluation.groups:[];
   body.append(h('section',{'data-review-strategy-evaluation':true,style:'overflow-wrap:anywhere'},h('h3',{},'原策略的后续结果'),
    h('p',{'data-review-strategy-cutoff':true},'按查阅截止 '+dateTime(data.asOf)+' 重核原行情档案；本区使用该时点可核对的原证据。'),
    h('p',{},(evaluation.period?.from||'日期未知')+' 至 '+(evaluation.period?.through||'日期未知')+' · 冻结 '+s.selected+' 条 · '+s.noFreezeDays+' 天缺少冻结 · '+s.unavailableDays+' 天档案不可读'),
    h('p',{},evaluation.status==='available'?'按原规则版本、来源、价格口径与期限分组。':'部分证据待核对，缺项保留在样本分母。'),
    h('details',{},h('summary',{},'查看 '+groups.length+' / '+evaluation.totalGroups+' 组只读评估'),...groups.flatMap(g=>[h('p',{},g.strategy+' · T+'+g.horizon+' · 原规则 '+(g.ruleFingerprint?.slice(0,12)||'未知')+' · '+(g.source||'来源未知')+' / '+(g.priceBasis==='unadjusted'?'未复权':'价格口径未知')+
     ' · '+(g.protocolPhase||'未预登记窗口')+' · 样本 '+g.expectedSamples+'，已回验 '+g.observed+'，收低 '+g.down+'，未知 '+g.unknown+'，待收盘 '+g.pending+
     ' · 完整日 '+g.completeDays+'/'+g.selectedDays+' · 完整日平均原价变动 '+(Number.isFinite(g.meanCompleteDayGrossPct)?format(g.meanCompleteDayGrossPct,2)+'%':'未知')+
     ' '+completeDaySpread(g,g.versionVerified===true&&evaluation.sourceStatus==='available'?g.meanCompleteDayGrossPct:null)),
     evaluation.asOf===data.asOf?daySeriesChart(ctx,g,evaluation):null])),
    h('p',{},'同日先取均值，完整日等权。不同期限可能重叠，分布只描述已有样本，不能推断独立效果。'),
    evaluation.truncatedGroups?h('p',{},'另有 '+evaluation.truncatedGroups+' 组本次未展开，原档案与完整成员摘要保留。'):null,
    h('p',{},executionOutcomeSummaryText(s)||'执行分类口径待核验；人工、模拟和券商实际到账保持未知，不用合计数替代原证据。')));
  }
}

// The frozen home and learning cards share the same dated response. Keep
// independent publication versions outside the central selection denominator.
export function independentReviewSummary(data){
 const v=readProducerReview(data?.producerReview);
 if(!v||v.omitted||v.rows.some(row=>row.sourceDay!==data.day))return '原发布待核验';
 if(v.status==='no-producer-freeze')return '当日未取得独立发布档案';
 return data.day+' · 信号版本 '+v.rows.length+' · 回验窗口 '+v.taskCount+' · 不计入中心入选';
}

export function showReviewSources(ctx,data,continuity,strategies){
 if(ctx.role!=='edit'||ctx.signal?.aborted)return;
 const publications=createProducerReviewReadout(ctx);
 const evaluation=createProducerStrategyEvaluation(ctx);
 const raw=data.producerReview;
 publications.update(raw?.rows?.every?.(row=>row?.sourceDay===data.day)?raw:null);
 evaluation.update(data.producerStrategyEvaluation,{asOf:data.asOf});
 continuity.replaceChildren(h('h3',{},data.day+' · 持续性复盘'),publications.node);
 strategies.replaceChildren(h('h3',{},data.day+' · 策略复盘'),evaluation.node);
 appendOriginalEvaluation(ctx,data,strategies);
}

export function createDailyPickReview(ctx,{embedded=false,linked=ctx.researchLink?.target==='assets/daily-review'?ctx.researchLink:null}={}){
 if(ctx.role!=='edit')linked=null;
 const title=h('h2',{},'上一交易日选股复盘'),summary=h('p',{class:'fy-pick-review-summary','aria-live':'polite'},ctx.role==='edit'?'正在读取冻结名单':'仅编辑可见');
 const readonlyHint=h('p',{class:'fy-muted','data-review-readonly':true},REVIEW_READONLY_TEXT);
 const body=h('div',{class:'fy-pick-review-results'}),day=h('input',{type:'date','aria-label':'冻结名单日期'}),filter=h('input',{type:'search','aria-label':'按股票或策略筛选',placeholder:'股票代码或策略'});
 const optionSelect=(label,options)=>h('select',{'aria-label':label},options.map(([value,text])=>h('option',{value},text)));
 const roleFilter=optionSelect('冻结记录角色',[['all','全部角色'],['selected','首次入选'],['blocked','风控对照'],['near','接近门槛'],['contrast','排序对照']]);
 const stateFilter=optionSelect('次日回验状态',[['all','全部 T+1 状态'],['observed','T+1 已回验'],['pending','T+1 待收盘'],['unknown','T+1 待核验']]);
 const caseCode=h('input',{type:'search',inputmode:'numeric',maxLength:6,'aria-label':'案例证券代码',placeholder:'六位证券代码'});
 const caseCategory=optionSelect('案例类型',[['','全部案例'],['loss','后续收低'],['missing','证据缺失'],['nonexecution','未执行记录'],['modelCounterexample','原模型反例'],['pending','等待成熟']]);
 const caseHistory=optionSelect('回验记录',[['','最新已保存回验记录']]);
 const caseNotice=h('p',{role:'status'});
 const caseForm=h('form',{class:'fy-review-filter-bar',onSubmit:e=>{e.preventDefault();if(caseCode.value&&!/^\d{6}$/.test(caseCode.value)){caseNotice.textContent='请输入六位证券代码';return;}caseNotice.textContent='';caseOffset=0;void refresh();}},
  h('label',{class:'fy-field'},h('span',{},'案例证券'),caseCode),h('label',{class:'fy-field'},h('span',{},'案例类型'),caseCategory),
  h('label',{class:'fy-field'},h('span',{},'回验记录'),caseHistory),h('button',{type:'submit',class:'fy-button quiet'},'检索原案例'),caseNotice);
 const filterStatus=h('p',{class:'fy-review-filter-status',role:'status'},'尚未读取冻结名单');
 const reset=h('button',{type:'button',class:'fy-button quiet',onClick:()=>{clearScan();producers.filterCode('');filter.value='';roleFilter.value='all';stateFilter.value='all';limit=15;redraw();}},'清除筛选');
 const filterBar=h('div',{class:'fy-review-filter-bar'},h('label',{class:'fy-field'},h('span',{},'冻结名单日期'),day),
  h('label',{class:'fy-field'},h('span',{},'股票或策略'),filter),h('label',{class:'fy-field'},h('span',{},'冻结角色'),roleFilter),
  h('label',{class:'fy-field'},h('span',{},'次日回验状态'),stateFilter),reset);
 const scanInfo=h('p',{class:'fy-muted',role:'status',style:'overflow-wrap:anywhere'});
 let scanGeneration=0;
 const clearScan=()=>{scanGeneration++;scanInfo.textContent='';};
 day.addEventListener('input',clearScan);filter.addEventListener('input',clearScan);
 const scan=h('button',{type:'button',class:'fy-button quiet',onClick:async()=>{
  const code=filter.value.trim(),date=day.value,token=++scanGeneration;
  if(ctx.role!=='edit'||ctx.signal?.aborted)return;
  if(!/^\d{6}$/.test(code)){scanInfo.textContent='请在股票或策略中输入六位股票代码。';return;}
  if(!date||data?.day!==date||reviewAsOf){scanInfo.textContent='请先读取该日最新复盘，历史版本不引入后续扫描。';return;}
  scanInfo.textContent='正在读取原扫描档案…';
  const current=()=>token===scanGeneration&&!ctx.signal?.aborted&&ctx.role==='edit'&&day.value===date&&filter.value.trim()===code;
  try{
   const value=await ctx.api('/api/decision-center?scanCode='+code+'&scanDay='+date,{signal:ctx.signal});
   if(current())scanInfo.textContent=frozenScanText(value,code,date);
  }catch{if(current())scanInfo.textContent='原扫描档案暂不可读。';}
 }},'核对当日最后一次冻结扫描');
 const reload=h('button',{type:'button',class:'fy-button quiet',onClick:()=>{if(!reload.disabled)void refresh();}},'重新读取原复盘');
 const detail=h('details',{class:'fy-details fy-pick-review-detail'},h('summary',{},'逐股依据和后续走势'),h('div',{class:'fy-toolbar'},reload),filterBar,scan,scanInfo,filterStatus,body);
 let node;
 if(embedded){
  detail.firstElementChild.replaceChildren(title);
  detail.insertBefore(summary,filterBar);
  detail.insertBefore(readonlyHint,filterBar);
  summary.textContent='展开读取冻结名单与后续走势';node=detail;
 }else node=h('section',{class:'fy-section fy-panel fy-pick-review','aria-label':'冻结名单与回验'},title,summary,readonlyHint,detail);
 let data=null,fullRead=false,sequence=0,limit=15,accountLimit=15,requested=linked?.day||'',busyRetry=null,caseOffset=0,reviewAsOf='';
 const producers=createProducerReviewReadout(ctx);
 const opportunities=createFrozenOpportunities(ctx,code=>{
  clearScan();filter.value=code;roleFilter.value=stateFilter.value='all';limit=15;
  producers.filterCode(code);opportunities.node.open=false;redraw();filter.focus();
 });
 const producerEvaluation=createProducerStrategyEvaluation(ctx);
 caseHistory.addEventListener('change',()=>{reviewAsOf=caseHistory.value;caseOffset=0;void refresh();});
 if(linked){day.value=requested;filter.value=linked.code;summary.textContent='同股冻结名单 · '+linked.code+' · '+requested+'；正在读取原档案。';}

 const retry=h('button',{type:'button',onClick:()=>{void refresh();}},'重新读取冻结名单');retry.hidden=true;detail.append(retry);
 function cancelRetry(){clearTimeout(busyRetry);busyRetry=null;}
 ctx.signal?.addEventListener('abort',()=>{cancelRetry();reload.disabled=true;},{once:true});
 const redraw=()=>{
  redrawQueue.cancel();
  body.replaceChildren();
  opportunities.update(fullRead?data:null,frozenReviewCounts(data));body.append(opportunities.node);
  const gaps=fullRead?coverageGapText(data):[];
  if(gaps.length)body.append(h('section',{'data-review-gap':data.coverageGap.freezeHash},
   h('h3',{},'原决策覆盖不足 · 入选数未知'),...gaps.map(line=>h('p',{},line))));
  const ledger=fullRead&&data&&(data.decisionLedger||data.lastFreezeHash)?decisionLedgerReadout(data):null;
  if(ledger){
   const section=h('section',{'data-decision-ledger':ledger.status,style:'overflow-wrap:anywhere'},h('h3',{},'完整决策总账 · 按最后冻结批次'),
    h('p',{},ledger.summary),h('small',{},'分母仅限该批已审候选，不代表全市场；决策时待评估不等于入选后的到期回验。'));
   if(ledger.entries.length)section.append(h('details',{},h('summary',{},'查看全部 '+ledger.entries.length+' 条逐股决策'),
    ...ledger.entries.map(row=>h('p',{'data-decision-entry':row.code,'data-decision-status':row.status},row.code+' · '+
     ({selected:'入选',rejected:'拒绝',pending:'决策时待评估'}[row.status]||'未知')+' · '+(row.reason||'原因待核验')+
     (row.exclusionKind?' · '+row.exclusionKind:'')+' · 决策ID '+(row.decisionId?row.decisionId.slice(0,12):'无（证据不足）')))));
   body.append(section);
  }
  const account=accountReviewReadout(data?.accountReview,{limit:accountLimit,more:()=>{accountLimit+=15;redraw();}});
  if(account)body.append(account);
  producerEvaluation.update(data?.producerStrategyEvaluation,{asOf:data?.asOf});body.append(producerEvaluation.node);
  producers.update(data?.producerReview);body.append(producers.node);
  if(fullRead&&data&&ctx.readOnlyPreview===true&&ctx.role==='edit'){
   const panel=h('details',{'data-review-case-study':true,style:'overflow-wrap:anywhere'},
    h('summary',{},'成功、漏选与排除后效 · '+(data.day||'日期待核对')),
    h('p',{},'依据当日入选和对照档案 · 查阅截止 '+dateTime(data.asOf)+' · 不代表全市场分母'),
    ...reviewCaseLines(data).map(line=>h('p',{},line)));
   body.prepend(panel);
  }
  // Acquired sections above (ledger, account review, producer evaluation)
  // and the original strategy evaluation stay visible even when the frozen
  // selection itself is empty or its counts/rows could not be verified;
  // only the per-stock frozen records are withheld in that case.
  if(data)appendOriginalEvaluation(ctx,data,body);
  if(!data?.counts||!Array.isArray(data.rows)){
   filterStatus.textContent=data?'冻结入选记录数未知；已取得的总账、账务与评估在上方分别展示，不以空入选掩盖':'冻结名单尚不可读取，记录数未知';
   return;
  }
  const diag=data.diagnostics;
  const cases=data.caseIndex;
  if(cases?.mode==='original-review-case-index-v1'){
   caseHistory.replaceChildren(h('option',{value:''},'最新已保存回验记录'),...(data.reviewHistory?.rows||[]).map(r=>h('option',{value:String(r.recordedAt)},dateTime(r.recordedAt)+' · '+r.reviewHash.slice(0,10))));caseHistory.value=reviewAsOf;
   const receiptHash=typeof cases.reviewHash==='string'&&/^[a-f0-9]{64}$/.test(cases.reviewHash)?cases.reviewHash:null;
   const matches=(data.reviewHistory?.rows||[]).filter(r=>receiptHash&&r.reviewHash===receiptHash);
   const receipt=matches.length===1&&Number.isSafeInteger(matches[0].recordedAt)&&matches[0].recordedAt>0&&matches[0].recordedAt<=data.asOf?matches[0]:null;
   const c=cases.counts,p=cases.pagination,names={'window-loss':'后续收低','window-evidence':'证据缺失','window-pending':'等待成熟','manual-nonexecution':'人工未执行','paper-nonexecution':'模拟意图结束','execution-evidence':'执行证据缺失','model-counterexample':'相关原模型反例'};
   const states={'current-research':'当前原版本',withdrawn:'已撤回',expired:'已过期',superseded:'已被后续版本替代','source-unavailable':'原来源不可用','recorded-not-executed':'原人工记录未执行',cancelled:'原模拟意图已取消',unauthorized:'原模拟意图授权失效'};
   const section=h('section',{'data-review-case-index':true,style:'overflow-wrap:anywhere'},h('h3',{},'复盘案例'),
    h('p',{'data-review-case-receipt':true,'data-recorded-at':receipt?.recordedAt??''},'案例所用原回验：'+(receipt?'保存时点 '+dateTime(receipt.recordedAt):'保存时点未知，未找到唯一匹配的原回验记录')+' · '+(receiptHash?'完整哈希 '+receiptHash:'回验哈希未知')),
    h('p',{'data-review-case-basis':true},'窗口结果和执行案例按所用已保存回验读取；模型反例按查阅截止时点的原知识版本读取。旧回验记录不认证当前价格来源仍有效。'),
    h('p',{},'原范围 '+c.total+' 条：收低 '+c.loss+'、缺证 '+c.missing+'、未执行 '+c.nonexecution+'、模型反例 '+c.modelCounterexample+'、待成熟 '+c.pending+'。案例数不等于独立样本数。'),
    h('p',{},(cases.status==='available'?'原冻结、执行和知识引用可回查。':'部分案例证据或知识档案不可核对，保留未知状态。')+'查阅截至 '+dateTime(data.asOf)+(data.reviewHistory?.earlierOmitted?'；更早 '+data.reviewHistory.earlierOmitted+' 份原档案仍保留。':'')),caseForm,
    h('p',{},'匹配 '+p.total+' 条 · 当前 '+Math.min(p.total,p.offset+1)+'–'+Math.min(p.total,p.offset+p.limit)));
   for(const item of cases.cases||[])section.append(h('article',{'data-review-case':item.kind},h('h4',{},item.code+' · '+(names[item.kind]||'待核对案例')+(item.horizon?' · T+'+item.horizon:'')),
    h('p',{},(item.target||cases.day)+' · '+(states[item.status]||labels[item.status]||(item.usableForResearch?'原回执已核对':'原证据待核对'))+(item.nonexecutionReason?' · '+item.nonexecutionReason:'')+(Number.isFinite(item.changePct)?' · 原价变化 '+format(item.changePct,2)+'%':'')),
    item.kind==='model-counterexample'?h('p',{},'原模型误差 '+format(item.absoluteError,4)+'，同输入参考误差 '+format(item.naiveError,4)+'；仅按同股同源关联，不认证该次选股误判。'):null,
    h('details',{},h('summary',{},'原证据引用'),...Object.entries({freezeHash:'冻结记录',archiveHash:'原行情归档',planRecordId:'人工计划',reportHash:'执行回执',forecastId:'原预测',modelKey:'模型版本',outcomeRunId:'结果归档',knowledgeRecordId:'知识记录',knowledgeKey:'知识身份',sourceId:'原来源',sourceFingerprint:'来源摘要'}).filter(([k])=>item[k]).map(([k,label])=>h('p',{},label+' · '+item[k])),
     h('p',{},(item.kind==='model-counterexample'?'结果知晓时点 '+dateTime(item.outcomeKnownAt)+' · 知识记录时点 '+dateTime(item.knowledgeRecordedAt)+' · 知识有效期至 '+dateTime(item.validUntil):'原知晓时点 '+dateTime(item.knownAt))+(item.knowledgeVersion?' · 知识版本 '+item.knowledgeVersion:'')))));
   const page=(offset,text)=>h('button',{type:'button',class:'fy-button quiet',onClick:()=>{caseOffset=offset;void refresh();}},text);
   if(p.offset>0)section.append(page(Math.max(0,p.offset-p.limit),'上一页案例'));
   if(p.hasMore)section.append(page(p.nextOffset,'下一页案例'));
   body.append(section);
  }
  if(diag){
   const controls=diag.controls,paired=diag.pairedDay;
   const long=diag.horizonDiagnostics;
   if(long?.scope==='descriptive-original-frozen-gross-change'&&long.asOf===data.asOf&&long.changesWeights===false&&
      long.preRegisteredLongWindowEffect===false&&Array.isArray(long.horizons)){
    const sections=[];
    for(const w of long.horizons){
     if(![3,5,10,20].includes(w?.days)||w.denominator!=='unique-security-per-original-freeze-not-independent-trades')continue;
     const counts=(label,c)=>{
      if(![c?.total,c?.observed,c?.up,c?.down,c?.flat,c?.unknown,c?.pending].every(n=>Number.isSafeInteger(n)&&n>=0)||
       c.up+c.down+c.flat!==c.observed||c.observed+c.unknown+c.pending!==c.total)return label+'计数待核对';
      return label+' '+c.total+' 条 · 收高 '+c.up+' / 收低 '+c.down+' / 持平 '+c.flat+' · 待收盘 '+c.pending+' · 未知 '+c.unknown;
     };
     sections.push(h('article',{},h('h4',{},'T+'+w.days),h('p',{},counts('入选',w.selected)),h('p',{},counts('对照',w.controls))));
    }
    if(sections.length)body.append(h('details',{'data-horizon-diagnostics':true},h('summary',{},'长期限入选与对照'),
     h('p',{},'按原冻结及已保存回执统计，不是下方逐股原档案复核结果。每次冻结内按股票去重。同股多次冻结分别计数，缺少原回执计为未知。收高或收低相对原参考价，不代表独立交易。'),...sections));
   }
   body.append(h('details',{},h('summary',{},'漏选、拦截及策略对照'),
    h('p',{},'当时冻结的对照 '+controls.total+' · 有结果 '+controls.observed+' · 后续上涨 '+controls.up+' · 下跌 '+controls.down),
    paired?h('p',{},'季度预登记 · '+({training:'开发窗口',validation:'验证窗口',holdout:'最终留出窗口',purge:'相邻窗口隔离期'}[paired.phase])+
     (Number.isFinite(paired.matchedGrossDeltaPct)?' · 首次入选对同截面基准毛差 '+format(paired.matchedGrossDeltaPct,2)+' 个百分点':' · 缺少完整配对')):null,
    ...diag.warnings.map(w=>h('p',{},dateTime(w.at)+' · '+w.reason)),
    h('p',{},'同日分组 '+diag.cohortDays+' 天。尚无经独立验证的净收益增量。')));
  }
  const term=filter.value.trim().toLowerCase(),filtered=!!term||roleFilter.value!=='all'||stateFilter.value!=='all';
  const rows=filterFrozenReviewRows(data.rows,{query:term,role:roleFilter.value,state:stateFilter.value});
  filterStatus.textContent='冻结记录 '+data.rows.length+' 条（含对照） · '+(filtered?'筛选匹配 ':'当前范围 ')+rows.length+' 条 · 展示 '+Math.min(rows.length,limit)+' 条；上方 T+1 统计不随筛选变化。';
  for(const row of rows.slice(0,limit)){
   const plan=row.plan,strategies=(row.strategies||[]).map(s=>s.label).join('、');
   const section=h('article',{class:'fy-pick-review-row'},h('h3',{},row.code+' '+(row.name||'')+' · '+({selected:'首次入选',blocked:'风控对照',near:'接近门槛',contrast:'排序对照'}[row.role]||'研究')),
    h('p',{},dateTime(row.at)+' · '+(row.reason||'原因未知')+(strategies?' · '+strategies:'')),
    h('p',{class:'fy-pick-review-reference'},'原参考价 '+format(row.price,2)+' · '+(row.source||'来源未知')+' · 报价 '+dateTime(row.quoteAt)),
    plan?h('p',{},'确认区间 '+format(plan.buyLow,2)+'–'+format(plan.buyHigh,2)+' · 止损 '+format(plan.stop,2)+' · 目标 '+format(plan.target,2)):null,
    typeof ctx.navigateResearch==='function'&&ctx.role==='edit'?h('button',{type:'button',class:'fy-button quiet',onClick:()=>ctx.navigateResearch('lab/records',{code:row.code,day:data.day})},'查看同股研究档案'):null);
   if(row.role==='selected'&&row.nextSession?.text)
    section.append(h('p',{class:'fy-pick-review-reference'},'T+1 原档案复核 · '+row.nextSession.text+' · '+(row.nextSession.entry||'较入选待核')+'（不复权）'));
   if(row.role==='selected'&&Array.isArray(row.reviewPaths)&&row.reviewPaths.length)
    section.append(h('details',{class:'fy-pick-review-path'},h('summary',{},'查看区间高低点与首次触线日期'),
     h('p',{},'从入选后首个交易日起核对完整日线。相对入选价计算，未向该方向变动记 0。高低点取首次出现日。入选当天盘中不计，触线不代表成交。'),
     ...row.reviewPaths.map(path=>h('p',{class:'fy-pick-review-window'},reviewPathText(path)))));
   if(row.versions.length>1){
    const list=h('select',{'aria-label':'选择冻结版本'},row.versions.map((v,i)=>h('option',{value:v},(i+1)+' · '+v.slice(0,12))));
    const receipt=h('p'),outcomes=h('div',{'data-frozen-revision-outcomes':true});let selected=0;
    async function read(){
     const ticket=++selected,visibleSequence=sequence;
     receipt.textContent='正在读取原记录';outcomes.replaceChildren();
     try{
      const query=new URLSearchParams({day:data.day,code:row.code,revision:list.value});
      const result=(await ctx.api('/api/decision-center/pick-review?'+query,{signal:ctx.signal}))?.result;
      if(ctx.signal?.aborted||visibleSequence!==sequence||ticket!==selected)return;
      const readout=revisionOutcomeReadout(result,data.day,row,list.value);
      receipt.textContent=readout?dateTime(result.at)+' · '+result.reason+
       ' · 原价 '+format(result.price,2)+' · '+result.source+' · 规则 '+result.rule:'该版本证据无法核对';
      if(readout)outcomes.replaceChildren(...(readout.status==='available'?[h('p',{},'以下是该冻结版本自己的已保存回执，不是当前原档案复核，也不借用首次版本价格。')]:[]),
       ...readout.lines.map(line=>h('p',{class:'fy-pick-review-window'},line)));
     }catch{if(ticket===selected&&!ctx.signal?.aborted){receipt.textContent='原记录读取失败';outcomes.replaceChildren();}}
    }
    list.addEventListener('change',read);
    section.append(h('details',{onToggle:e=>{if(e.currentTarget.open)void read();}},h('summary',{},'查看 '+row.versions.length+' 份原始记录'),list,receipt,outcomes));
   }
   if(row.sharedQuoteGroups?.length)section.append(h('p',{},'共同使用同一份原始报价 · '+row.sharedQuoteGroups.map(ids=>ids.map(id=>row.strategies?.find(s=>s.id===id)?.label||id).join('、')).join(' / ')));
   if(row.study?.without?.length&&row.role==='selected'){
    const stayed=row.study.without.filter(x=>x.codes.includes(row.code)).length;
    section.append(h('p',{},'保留相同个股门禁，逐组移除策略投票后，仍入选 '+stayed+' / '+row.study.without.length+' 组。独立收益待验证。'));
   }
   for(const days of reviewDays){
    const saved=byDays(row,days);
    const w=visibleWindow(row,saved,data.asOf);
    section.append(h('p',{class:'fy-pick-review-window','data-review-status':Object.hasOwn(labels,w.status)?w.status:'unknown'},reviewWindowText(row,saved,data.asOf)));
   }
   if(row.scenario)section.append(h('details',{},h('summary',{},'周五至周二的四个研究时点'),
    ...row.scenario.stages.map(stage=>h('p',{},stage.label+' · '+dateTime(stage.cutoff)+' · '+
      ({observed:'有当时留存的证据',conflict:'原始记录冲突',pending:'时点未到'}[stage.status]||'当时证据未知')+(stage.missing?' · '+stage.missing:''))),
    ...row.scenario.hypotheses.map(hyp=>h('p',{},hyp.name+' · 核对 '+hyp.confirm+' · 失效 '+hyp.invalidate+' · '+(hyp.evidence||[hyp.friday,hyp.monday].join(' / '))))));
   const execution=row.execution, paper=execution?.paper;
   if(execution?.plan)section.append(h('p',{},'原执行计划 · '+execution.plan.reason));
   section.append(h('p',{class:'fy-pick-review-execution'},(paper?'模拟买入 '+format(paper.price,2)+' × '+paper.quantity+' · '+dateTime(paper.at):'模拟成交缺少原决策关联回执')+(matchedPaperSettlement(row)?' · 模拟净收益 '+format(execution.paperReturn.netReturnPct,2)+'%':' · 模拟净收益未知')),
    h('p',{},execution?.confirmed?.length?'人工确认 '+execution.confirmed.map(f=>(f.side==='buy'?'买入 ':'卖出 ')+format(f.price,2)+' × '+f.quantity+'，费用 '+format(f.fee,2)).join('；'):'人工确认成交未知'),
    h('p',{},settledReturnText(execution?.settledReturn)),
    observationExecutionReadout(row),
    h('small',{},'冻结记录 '+row.freezeHash.slice(0,12)));
   body.append(section);
  }
  if(!rows.length)body.append(h('p',{},filtered?'当前筛选没有匹配记录。已核对 '+data.rows.length+' 条冻结记录；其余股票当时是否扫描或未入选，缺少逐股证据。':data.status==='coverage-incomplete'?'当日扫描覆盖不足，无法确认入选记录。':'当日没有可展示的冻结记录。'));
  if(rows.length>limit)body.append(h('button',{type:'button',class:'fy-button quiet',onClick:()=>{limit+=15;redraw();}},'显示更多记录（'+Math.min(rows.length,limit)+'/'+rows.length+'）'));
 };
 const redrawQueue=createLocalRenderQueue(redraw,{signal:ctx.signal});
 function paint(){
   if(data.day)day.value=data.day;
   title.textContent=(requested?'所选日期':'上一交易日')+'选股复盘'+(data.day?' · '+data.day:'');
   const c=frozenReviewCounts(data);
   if(c){
    const entries=[['已冻结入选',c.selected,'selected'],['T+1 已回验',c.observed,'observed'],['上涨',c.up,'up'],['下跌',c.down,'down'],['持平',c.flat,'flat'],['未知',c.unknown,'unknown'],['待收盘',c.pending,'pending']];
    summary.replaceChildren(h('span',{class:'fy-review-count-scope'},(c.selected===null?'扫描覆盖不完整，入选总数未知；':'')+(fullRead?'':'已保存的回验摘要，展开后复核原档案。')+'T+1 统计仅限原冻结入选名单及留存时段，不代表交易收益。涨跌相对入选价，逐股另列较昨收变化。'),
     ...entries.map(([label,value,kind])=>h('span',{class:'fy-review-count','data-review-count':kind},h('span',{},label+' '),h('strong',{},value===null?'未知':String(value)))));
   }else summary.textContent=(data.status==='unavailable'?'冻结档案与交易日不一致，入选数和复盘结果待核验。':data.counts?'冻结统计口径待核验，数量未知':data.status==='calendar-unknown'?'所属交易日历缺失':'后台正式决策当日没有冻结名单，入选数未知；独立策略发布在下方分别回验。')+
    (data.accountReview||data.decisionLedger||data.strategyEvaluation||data.producerReview?
     '已取得的总账、账务与评估在下方分别展示，不因入选为空或待核而隐藏。':'');
   redraw();
 }
 async function refresh(attempt=0){
  clearScan();
  cancelRetry();retry.hidden=true;reload.disabled=true;const id=++sequence;
  if(ctx.role!=='edit'||ctx.signal?.aborted||typeof ctx.api!=='function'){data=null;detail.hidden=true;summary.textContent=ctx.role!=='edit'?'仅编辑可见':'复盘读取通道不可用';redraw();return;}
  detail.hidden=false;
  try{
   const params=new URLSearchParams();if(requested)params.set('day',requested);
   if(reviewAsOf)params.set('asOf',reviewAsOf);
   if(caseOffset)params.set('caseOffset',String(caseOffset));if(caseCode.value)params.set('caseCode',caseCode.value);if(caseCategory.value)params.set('caseCategory',caseCategory.value);
   const query=params.toString(),response=await ctx.api('/api/decision-center/pick-review'+(query?'?'+query:''),{signal:ctx.signal});
   if(id!==sequence||ctx.signal?.aborted||ctx.role!=='edit')return;
   if(response?.ok!==true||!response.result||requested&&response.result.day!==requested)throw Error();
   data=response.result;
   if(Array.isArray(data.rows)&&data.rows.some(row=>row?.role==='selected'&&!matchesFreezeDay(row,data.day)))
    data={day:data.day,status:'unavailable',counts:null,rows:[],accountReview:data.accountReview};
   fullRead=true;
   paint();
  }catch(error){
   if(id!==sequence||ctx.signal?.aborted)return;
   const busy=error.body?.code==='WORKSPACE_BUSY';
   // A failed re-read must not discard data already acquired for the same
   // day; keep it visible and label it as not this attempt's receipt.
   const keep=data&&(!requested||data.day===requested);
   if(!keep){data=null;fullRead=false;}
   redraw();
   summary.textContent=(busy?'研究档案正在处理其他请求':'冻结名单读取失败')+
    (keep?'；沿用上次已取得复盘（非本次回执），已取得数据不因本次失败或空入选隐藏':'');
   if(busy&&attempt<2&&detail.open){
    busyRetry=setTimeout(()=>{if(id===sequence&&detail.open&&!ctx.signal?.aborted)void refresh(attempt+1);},(attempt+1)*600);
   }else retry.hidden=false;
  }finally{if(id===sequence&&!ctx.signal?.aborted&&ctx.role==='edit')reload.disabled=false;}
 }
 day.addEventListener('change',()=>{requested=day.value;data=null;fullRead=false;limit=15;accountLimit=15;caseOffset=0;reviewAsOf='';summary.textContent='正在读取所选日期';redraw();void refresh();});
 filter.addEventListener('input',()=>{limit=15;redrawQueue.schedule();});
 for(const control of [roleFilter,stateFilter])control.addEventListener('change',()=>{limit=15;redraw();});
 // A state/account summary deliberately omits producer rows even when the
 // central rows is []. Expanding it must read the original full API contract.
 detail.addEventListener('toggle',()=>{if(detail.open&&!fullRead)void refresh();else if(!detail.open)cancelRetry();});
 detail.hidden=ctx.role!=='edit';
 if(linked&&!detail.hidden)detail.open=true;
 return {node,snapshot(value){
  if(ctx.role!=='edit'||ctx.signal?.aborted||requested||detail.open)return;
  // An account-summary read that returns no pick-review summary must not
  // erase a review already acquired; only a real summary replaces it.
  if(!value&&data){summary.textContent='本次账户摘要未取得选股复盘摘要；沿用上次已取得复盘（非本次回执）';redraw();return;}
  data=value||null;fullRead=false;
  if(data)paint();else{summary.textContent='复盘读取失败，展开可重试';redraw();}
 }};
}

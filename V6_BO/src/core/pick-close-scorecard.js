'use strict';

const {savedWindow}=require('./pick-review-horizons');
const {digest,readEvents}=require('./research-workspace-store');
const {readResearchCalendar}=require('./research-calendar-source');
const {aShareCalendarDate}=require('./a-share-calendar');
const {dailyReview,reviewOriginalPriceWindow}=require('./daily-pick-review');

const reasons={
 'calendar-unknown':'交易日未核实','pending-close':'尚未收盘','missing-bar':'缺少原日线',
 'invalid-bar':'原日线无效或已撤回',conflict:'资料冲突或撤回','suspended-or-no-volume':'停牌或无成交',
 'basis-unknown':'价格口径未知','volume-unknown':'成交量未知','corporate-action-present':'原档声明发生公司行为，未计入表现','corporate-action-unknown':'公司行为待核',
 'invalid-return':'价格变动无效','source-unavailable':'原档案不可用'
};
const reason=status=>Object.hasOwn(reasons,status)?reasons[status]:'待核实';
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'待核实';
const clean=(s,limit)=>typeof s==='string'?s.replace(/[<>\x00-\x1f\x7f@]/g,' ').trim().slice(0,limit):'';

// Use the same validated, unadjusted bars as the five-window evaluator.
// A missing prior close must never turn the entry price into yesterday's close.
function nextSessionComparison(row,day,current,events,now){
 if(current?.status!=='observed')return {status:current?.status||'calendar-unknown',text:'次日涨跌待核 · '+reason(current?.status)};
 const entry='较入选 '+pct(current.changePct);
 const prior=reviewOriginalPriceWindow(row,[day],1,events,now);
 if(prior.status!=='observed')return {status:prior.status,entry,text:'次日涨跌待核 · 昨收'+reason(prior.status)};
 const previousClose=prior.ohlc.close,changePct=(current.ohlc.close/previousClose-1)*100;
 if(!Number.isFinite(changePct))return {status:'invalid-return',text:'次日涨跌待核 · 价格变动无效'};
 return {status:'observed',entry,previousClose,changePct,archiveHash:prior.archiveHash,
  text:'昨收 '+previousClose+' · 次日涨跌 '+pct(changePct)};
}

function detail(row,w,comparison){
 const labels=(row.strategies||[]).map(s=>clean(s.label,20)).filter(Boolean);
 const at=new Date(row.quoteAt+8*3600000).toISOString().slice(11,19);
 const header=[row.code,clean(row.name,16),at,row.price+'元',clean(row.source,20),
  '评分'+(Number.isFinite(row.score)?row.score:'未知'),labels.join('、')||'策略待核',clean(row.reason,64)].filter(Boolean).join(' ');
 const o=w.ohlc,b=w.benchmark;
 const index=b?.status==='observed'&&Number.isFinite(b.changePct)&&b.target===w.target&&
  b.startAt===row.quoteAt&&w.status==='observed'&&Number.isFinite(w.changePct)?
   '同期指数 '+pct(b.changePct)+' · 较指数 '+(w.changePct-b.changePct).toFixed(2)+' 个百分点':'同期指数待核';
 const risk=w.status!=='observed'||!w.touches?'触线待核':w.order?'目标与止损均触及，顺序未知':w.touches?.stop?'触及止损':w.touches?.target?'触及目标':'两线均未触及';
 return [header,o?'开高低收 '+[o.open,o.high,o.low,o.close].join('/'):'',
  comparison.text,comparison.entry||'较入选待核',
  index,clean(row.sector,20),risk].filter(Boolean).join(' · ');
}

// Called inside the existing private worker. No account, control, independent
// producer, simulation or new signal can enter this central cohort.
function readCloseScorecard(options){
 const {calendarFile,workspaceRoot,closeDay,now=Date.now()}=options;
 const calendar=readResearchCalendar({asOf:now,calendarFile});
 const i=calendar.tradeDates.indexOf(closeDay);
 if(i<1||closeDay>aShareCalendarDate(now)||now<Date.parse(closeDay+'T15:10:00+08:00'))
  return {closeDay,summary:'昨日入选成绩待核 · 日历缺失或尚未收盘'};
 const day=calendar.tradeDates[i-1];
 const review=dailyReview({...options,now,day,save:false,includeAccountReview:false,centralOnly:true});
 const title='【入选成绩】'+day+' → '+closeDay;
 const rows=review.rows.filter(r=>r.role==='selected');
 if(!rows.length){
  const status={'screened-empty':'已冻结批次无入选','risk-blocked':'风控拦截','no-freeze':'缺少冻结记录'}[review.status]||'筛选覆盖不完整';
  return {closeDay,day,summary:title+' · '+status+'，全天覆盖未确认',identity:review.lastFreezeHash||null};
 }
 const groups=new Map(rows.map(r=>[r.code,[]]));
 try{
  for(const e of readEvents(workspaceRoot,{asOf:now}))if(e.kind==='analysis')groups.get(e.data.symbol)?.push(e);
 }catch{groups.clear();}
 const counts={up:0,down:0,flat:0,unknown:0},lines=[],proof=[],changes=[];
 for(const row of rows){
  const first=savedWindow(row.windows,1),events=groups.get(row.code);
  const w=first?.status==='conflict'?{status:'conflict'}:first?.days!==1||first.target!==closeDay?{status:'calendar-unknown'}:
   !events?{status:'source-unavailable'}:reviewOriginalPriceWindow(row,[closeDay],1,events,now);
  // Before the first outcome write, a read-only review can still be
  // awaiting-review. Match the local close against the frozen index directly.
  if(first?.target===closeDay)w.benchmark=first.benchmark??
   require('./pick-review-benchmark').closingIndex(row.benchmarkAnchor,closeDay,options.indexSeries,now);
  const comparison=nextSessionComparison(row,day,w,events,now);
  const change=comparison.changePct;
  counts[!Number.isFinite(change)?'unknown':change>0?'up':change<0?'down':'flat']++;
  if(w.status==='observed')changes.push(w.changePct);
  lines.push(detail(row,w,comparison));
  proof.push([row.freezeHash,row.decisionId,w,comparison]);
 }
 const distribution=require('./gross-change-summary').describeGrossChanges(changes);
 const spread=distribution?'较入选价 · 可核 '+distribution.n+'/'+rows.length+' 只，中位 '+pct(distribution.medianPct)+
  '，最低 '+pct(distribution.minPct)+'，最高 '+pct(distribution.maxPct):'较入选价 · 尚无可核样本';
 const summary=title+' · 首次入选 '+rows.length+' 只（北京时间，全天覆盖未确认）\n'+
  '较昨收 涨'+counts.up+' 跌'+counts.down+' 平'+counts.flat+' 待核'+counts.unknown+
  ' · 不复权，非交易收益。板块相对表现待核。\n'+spread;
 return {closeDay,day,counts,summary,lines,identity:digest([calendar.metadata.sha256,review.lastFreezeHash,proof])};
}

// Reserve room for the original private webhook envelope, signature and replay
// prefix. Never split a row or create a second delivery outside its day lock.
function appendScorecard(text,sheet){
 if(!sheet)return text;
 let header=text+'\n\n'+sheet.summary;
 const fits=s=>Buffer.byteLength(JSON.stringify(s))<=18500;
 const lines=sheet.lines||[];
 const all=header+'\n'+lines.join('\n');
 if(fits(all))return lines.length?all:header;
 // The old market summary must not consume the entire private message and
 // silently hide yesterday's cohort. Keep its title for the existing daily
 // identity, with the complete original summary available in the panel.
 const title=Array.from(text.split('\n',1)[0]).slice(0,200).join('');
 header=title+'\n\n'+sheet.summary+'\n行情摘要因消息长度限制省略，完整内容请查看面板。';
 if(!fits(header))return text;
 if(!lines.length)return header;
 if(fits(header+'\n'+lines.join('\n')))return header+'\n'+lines.join('\n');
 const suffix=n=>'\n消息长度受限，另 '+(lines.length-n)+' 只请在选股复盘按 '+sheet.day+' 查看。';
 let value=header,n=0;
 for(const line of lines){
  if(!fits(value+'\n'+line+suffix(n+1)))break;
  value+='\n'+line;n++;
 }
 return fits(value+suffix(n))?value+suffix(n):text;
}
module.exports={readCloseScorecard,nextSessionComparison,appendScorecard};

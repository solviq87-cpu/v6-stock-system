'use strict';
const {declaredObservationProblem}=require('./research-workspace-decision');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const time=(day,clock)=>Date.parse(day+'T'+clock+':00+08:00');
// A later rewrite of the original auction cache cannot establish what was on disk at the opening cutoff.
function openingArchive(root,date){
 if(!root)return null;
 const path=require('node:path'),fs=require('node:fs'),store=require('./research-workspace-store');
 const file=path.join(store.privateRoot(root),date+'.json');
 if(!fs.existsSync(file))return null;
 try{
  const {data,stat,raw}=require('./bounded-evidence-json').readBoundedJsonEvidence(file,{maxBytes:256*1024,rejectPublic:true,localOnly:true});
  if(!Array.isArray(data)||stat.mtimeMs>time(date,'09:30'))return null;
  return {rows:data,fingerprint:require('node:crypto').createHash('sha256').update(raw).digest('hex')};
 }catch{return null;}
}
function trendEvidence(stage) {
 return stage.status === 'observed' ? (stage.priceUp && stage.volumeUp ? '支持' : '反证') : '证据未知';
}
function missingPrevious(date) {
 return date ? '缺少与上一交易日 '+date+' 同口径且当时可见的收盘记录' : '交易所日历缺少上一交易日';
}
// Old receipts remain immutable. Validate their dated facts before showing a current interpretation.
function scenarioForCalendar(scenario,tradeDates) {
 if(!scenario)return null;
 let changed=false;
 const stages=scenario.stages.map(stage=>{
  if(stage.status!=='observed'||stage.label==='周二开盘')return stage;
  const i=tradeDates.indexOf(stage.date),prior=i>0?tradeDates[i-1]:null;
  if(prior&&stage.facts?.length&&stage.facts.every(f=>f.priorDate===prior))return stage;
  changed=true;
  return {date:stage.date,label:stage.label,cutoff:stage.cutoff,status:'unavailable-at-cutoff',facts:[],missing:missingPrevious(prior)};
 });
 if(!changed)return scenario;
 const hypotheses=scenario.hypotheses.map((h,i)=>i===0?{...h,friday:trendEvidence(stages[0]),monday:trendEvidence(stages[1])}:h);
 return {...scenario,stages,hypotheses};
}
function expectationGapReplay(pick,day,sessions,history,now,opening,previousSession){
 const [monday,tuesday]=sessions;
 if(new Date(day).getUTCDay()!==5||!monday||new Date(monday).getUTCDay()!==1||!tuesday||new Date(tuesday).getUTCDay()!==2)return null;
 const stages=[[day,'15:10','周五收盘'],[monday,'15:10','周一收盘'],[tuesday,'09:30','周二开盘'],[tuesday,'15:10','周二收盘']].map(([date,clock,label])=>{
  const cutoff=time(date,clock),out={date,label,cutoff,status:'unavailable-at-cutoff',facts:[]};
  if(cutoff>now)return {...out,status:'pending'};
  if(clock==='09:30'){
   const rows=(opening?.rows||[]).filter(r=>r.code===pick.code&&r.day===date&&r.source==='腾讯逐笔成交与当日分时'&&
    r.quoteAt===time(date,'09:25')&&Number.isSafeInteger(r.knownAt)&&r.knownAt>=r.quoteAt&&r.knownAt<=cutoff&&
    finite(r.price)&&r.price>0&&finite(r.openPct)&&r.lots>0&&r.amountYuan>0&&!r.retracted&&!r.sourceConflict&&!r.simulated&&
    !marketEvidenceAdverse(r));
   if(rows.length!==1)return {...out,missing:'缺少当时已收到的唯一原始开盘撮合回执'};
   const r=rows[0];return {...out,status:'observed',facts:[{price:r.price,openingGapPct:r.openPct,receivedAt:r.knownAt,archive:opening.fingerprint}]};
  }
  const candidates=history.filter(e=>e.kind==='analysis'&&e.recordedAt<=cutoff&&e.data.asOf<=e.recordedAt&&
   e.data.symbol===pick.code&&e.data.provider===pick.source&&e.data.priceBasis==='unadjusted');
  const priorDate=date===day?previousSession:date===monday?day:monday;
  if(!priorDate)return {...out,missing:missingPrevious(priorDate)};
  const observations=[];
  for(const e of candidates){
   if(!Array.isArray(e.data.bars))continue;
   const i=e.data.bars.findIndex(bar=>bar?.date===date),current=e.data.bars[i],previous=e.data.bars[i-1];
   if(!current||previous?.date!==priorDate)continue;
   const identity={symbol:pick.code,source:pick.source,provider:pick.source,priceBasis:'unadjusted',currency:'CNY'};
   if([previous,current].some(b=>declaredObservationProblem(b,identity,e.data.asOf)||!finite(b.knownAt)||b.knownAt<time(b.date,'15:00')||b.knownAt>cutoff||
    !finite(b.close)||b.close<=0||!finite(b.volume)||b.volume<=0||b.suspended===true))continue;
   observations.push({archive:e.hash,receivedAt:e.recordedAt,close:current.close,volume:current.volume,
    priorDate:previous.date,priorClose:previous.close,priorVolume:previous.volume});
  }
  const first=observations[0];
  if(!first)return {...out,missing:missingPrevious(priorDate)};
  if(observations.some(x=>x.close!==first.close||x.volume!==first.volume||x.priorDate!==first.priorDate||
    x.priorClose!==first.priorClose||x.priorVolume!==first.priorVolume))return {...out,status:'conflict'};
  return {...out,status:'observed',facts:[first],priceUp:first.close>first.priorClose,volumeUp:first.volume>first.priorVolume};
 });
 const trend=stages.slice(0,2).map(trendEvidence);
 return {stages,hypotheses:[
  {name:'放量趋势延续',friday:trend[0],monday:trend[1],confirm:'同口径价格和成交量连续上升',invalidate:'成交量或价格未延续'},
  {name:'放量但广度未跟随',confirm:'当时同范围上涨家数与成交量分化',invalidate:'同范围成分普涨',evidence:'缺同一时点市场分母'},
  {name:'板块内部分歧',confirm:'当时板块成分参与率下降，领涨集中',invalidate:'同成分上涨比例同步扩大',evidence:'缺同一时点成分及权重'},
  {name:'隔夜变化',confirm:'周一盘后至开盘前已接收的原始事件及首笔报价',invalidate:'首次披露或接收晚于开盘',evidence:'缺隔夜事件与撮合对应证据'}
 ],cause:'unknown'};
}
module.exports={expectationGapReplay,openingArchive,scenarioForCalendar};

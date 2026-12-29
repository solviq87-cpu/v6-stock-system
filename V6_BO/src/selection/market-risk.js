'use strict';
// f70ee237 server.js 858–986. Restore the domestic mood inputs and the
// original defensive branches. Supporting observations carry no new
// weights. A withdrawal or missing session can never constitute recovery.
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {indexEvidence,sectorEvidence,breadthEvidence,boardEvidence,clock,sha,usable}=require('./market-risk-evidence');
const {updateTurnover}=require('./market-risk-turnover');
const {restrictions}=require('./directory');
const files=Object.freeze([]);

function marketMood(b,flow){
 if(!b||b.sample||!b.observed)return null;
 const upRatio=b.up/b.observed; // Flat securities remain in this denominator.
 const amount=flow?flow.amount/1e8:null;
 const temp=(upRatio-.5)*100*(amount==null?1:4/7)+(amount==null?0:Math.min(amount,50)/50*10*(3/7));
 const mood=temp>3?'偏暖':temp< -3?'偏冷':'中性';
 let advice='观望';
 if(mood==='偏暖'&&amount>0&&upRatio>.45&&b.limitUpEstimate>=b.limitDownEstimate)advice='加仓';
 else if(mood==='偏冷'&&amount<0&&upRatio<.35)advice='空仓';
 else if(mood==='偏冷'||mood==='中性'&&!(amount>0)&&upRatio<.4)advice='减仓';
 return {mood,advice,upRatio,cold:mood==='偏冷'};
}
// Compare only contiguous observations of the same sources and roster.
// This fingerprint is internal consistency evidence, never a permission.
function stamp(r){
 return sha([r.day,r.level,r.blocked,r.sourceAt,r.expiresAt,r.checkedAt,r.breadth,r.indices,r.industry,
  r.boards,r.trend,r.mood,r.transition,r.triggered,r.previous,r.reasons,r.impact]);
}
function compare(out,previous){
 const {breadth:b,indices:i,industry:f}=out;
 if(!previous||previous.day!==out.day||previous.level==='unknown'||out.level==='unknown'||
    !clock(previous.checkedAt)||previous.checkedAt>=out.checkedAt||previous.expiresAt<=out.checkedAt||
    previous.breadth?.roster!==b.roster||previous.breadth?.source!==b.source||
    previous.indices?.source!==i.source||previous.industry?.scope!==f?.scope||
    previous.fingerprint!==stamp(previous)||previous.sourceAt>out.sourceAt||
    previous.breadth.sourceAt>b.sourceAt||previous.indices.sourceAt>i.sourceAt||
    f&&previous.industry.sourceAt>f.sourceAt)return;
 const prior=previous.breadth;
 if(prior.sourceAt===b.sourceAt&&prior.stockSnapshot!==b.stockSnapshot||
    i.items.some((x,n)=>x.quoteAt<previous.indices.items[n].quoteAt||
     x.quoteAt===previous.indices.items[n].quoteAt&&x.price!==previous.indices.items[n].price)||
    f&&f.sourceAt===previous.industry.sourceAt&&f.receipt!==previous.industry.receipt)return;
 if(i.sourceAt>previous.indices.sourceAt&&i.amount>0&&previous.indices.amount>0&&i.amount>=previous.indices.amount)
  out.turnoverChange={from:previous.indices.sourceAt,to:i.sourceAt,addedCny:i.amount-previous.indices.amount};
 if(f&&f.sourceAt>previous.industry.sourceAt&&f.positive<previous.industry.positive)
  out.reasons.push('同批行业净流入家数由 '+previous.industry.positive+' 降至 '+f.positive);
 if(previous.level===out.level||prior.sourceAt>=b.sourceAt&&(!f||f.sourceAt<=previous.industry.sourceAt))return;
 out.previous=previous.fingerprint;
 out.transition=out.level==='normal'?'recovered':previous.level==='high'?'easing':
  out.level==='high'?'strong-defense':'weaker';
 // A transition into the original strongest defensive condition is a
 // risk event only. It grants no new independent right to send a message.
 out.triggered=out.transition==='strong-defense';
}
function marketRisk(state,results,now,previous,prior){
 const day=clock(now)?aShareCalendarDate(now):null;
 const active=day&&tradeDay(day)&&state?.day===day&&usable(state)&&continuousDeadline(now);
 const turnover=updateTurnover(active?state:null,now,previous,prior);
 const out={day,level:'unknown',blocked:false,checkedAt:day?now:null,sourceAt:null,expiresAt:null,
  reasons:[],missing:[],impact:'市场风险无法判断，个股风险照常核验',coverage:'缺同日可核对的全市场报价',
  triggered:false,transition:null,previous:null,breadth:null,indices:null,industry:null,boards:null,
  trend:null,turnoverChange:null,mood:null,turnover:turnover.view,turnoverHistory:turnover.history,...restrictions};
 const {missing,reasons}=out;
 if(!active){
  missing.push('当日连续交易时段和有效原件');
  return out;
 }
 function read(fn,label){
  try{
   const v=fn();
   if(v)return v;
  }catch{ /* Reject this component while preserving the other witnesses. */ }
  missing.push(label);
  return null;
 }
 const b=out.breadth=read(()=>breadthEvidence(state,now),'同批全市场行情与逐板块名册覆盖');
 const i=out.indices=read(()=>indexEvidence(state,now),'同批四项指数及源端时点');
 const f=out.industry=read(()=>sectorEvidence(state,now),'同日行业资金原始时点');
 const z=out.boards=read(()=>boardEvidence(state,results,now),'完整涨停池与连板梯队');
 if(b){
  out.coverage=(b.sample?'局部样本 ':'名册覆盖 ')+b.observed+'/'+(b.universe??'未知')+' 只';
  reasons.push((b.sample?'样本':'同批')+'涨 '+b.up+' / 跌 '+b.down+' / 平 '+b.flat);
  if(b.sample)missing.push('完整名册同批 15 秒有效报价');
  else reasons.push('按板块限幅估算涨停 '+b.limitUpEstimate+'、跌停 '+b.limitDownEstimate);
 }
 if(i){
  reasons.push(i.items.map(x=>x.name+' '+(x.pct>0?'+':'')+x.pct+'%').join(' · '));
  if(i.amount!=null)reasons.push('沪深累计成交额 '+(i.amount/1e8).toFixed(2)+' 亿元');
  else missing.push('沪深指数成交额');
 }
 const relative=out.turnover;
 if(Number.isFinite(relative?.relativeChangePct))
  reasons.push('成交额较同名册同期 20 日中位数 '+relative.relativeChangePct.toFixed(2)+'%');
 else missing.push('同口径历史同期量能基准'+(relative?' '+relative.comparableDays+'/'+relative.required+' 日':''));
 if(f)reasons.push('已观测 '+f.observed+' 个行业，资金净额 '+(f.amount/1e8).toFixed(2)+' 亿元');
 if(z){
  reasons.push('一次封板 '+z.hard+'、开板回封 '+z.resealed+'，最高 '+Math.max(...Object.keys(z.levels).map(Number))+' 板');
  if(z.breakCountMissing)missing.push(z.breakCountMissing+' 只开板次数');
 }
 if(z?.brokenPool){
  const {breakRate,unsealed,sealed}=z.brokenPool;
  reasons.push('炸板未回封 '+unsealed+' 只，炸板率 '+(breakRate*100).toFixed(1)+'%（封板 '+sealed+' 只）');
 }else missing.push('同日期、同口径封板与炸板双池');
 const timing=results?.shortline?.timing;
 if(timing?.through===day&&clock(timing.receivedAt)&&timing.receivedAt<=now&&typeof timing.pass==='boolean'&&
    timing.receivedAt===state.shortlinePacket?.index?.receivedAt&&Number.isFinite(timing.ma20)){
  out.trend={pass:timing.pass,ma20:timing.ma20,receivedAt:timing.receivedAt};
  reasons.push(timing.pass?'上证指数站上 20 日线':'上证指数位于 20 日线下方');
 }else missing.push('上证指数连续日线趋势');
 const inputs=[b,i,f].filter(Boolean);
 if(inputs.length){
  out.sourceAt=Math.min(...inputs.map(v=>v.sourceAt));
  out.expiresAt=Math.min(continuousDeadline(now)+1,...inputs.map(v=>v.expiresAt),z?.expiresAt??Infinity);
 }
 if(!b||b.sample||!i)return out;
 const mood=out.mood=marketMood(b,f);
 reasons.push('原市场温度'+mood.mood+'，上涨占比 '+(mood.upRatio*100).toFixed(1)+'%');
 if(mood.advice==='空仓'){
  out.level='high';
  out.blocked=true;
  reasons.push('市场偏冷、行业资金净流出且上涨占比低于 35%');
  out.impact='拦截机会提醒，继续跟踪个股风险';
 }else if(mood.advice==='减仓'){
  out.level='elevated';
  out.impact=mood.cold?'市场偏冷，机会提醒按原规则收紧，保留风险跟踪':'市场走弱，重点核对已有跟踪';
 }else if(!missing.length){
  out.level='normal';
  out.impact='原市场防守条件未触发，个股仍须独立复核';
 }
 compare(out,previous);
 out.fingerprint=stamp(out);
 return out;
}
function reviewMarketRisk(frozen,state,results,now){
 try{
  if(frozen?.triggered!==true||frozen.level!=='high'||!frozen.blocked||frozen.transition!=='strong-defense'||
     !clock(frozen.checkedAt)||frozen.checkedAt>now||!clock(frozen.expiresAt)||frozen.expiresAt<=now||
     frozen.fingerprint!==stamp(frozen))return false;
  const current=marketRisk(state,results,now);
  return current.blocked&&current.level==='high'&&current.day===frozen.day&&current.sourceAt===frozen.sourceAt&&
   current.expiresAt===frozen.expiresAt&&current.breadth.stockSnapshot===frozen.breadth.stockSnapshot&&
   current.industry.receipt===frozen.industry.receipt&&sha(current.indices)===sha(frozen.indices)&&
   sha(current.boards)===sha(frozen.boards);
 }catch{return false;}
}
module.exports={files,marketRisk,reviewMarketRisk};
